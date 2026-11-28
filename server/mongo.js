import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { readDb, writeDb } from './db.js';

function getMongoUri() {
  // Resolve this lazily because server.js loads dotenv after importing this module.
  return process.env.MONGODB_URL || process.env.MONGODB_URI || '';
}

// Lightweight platform state document (stores metadata, never multi-MB binary images)
const PlatformDataSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main_store', unique: true },
    data: { type: Object, required: true },
    updatedAt: { type: Date, default: Date.now }
  },
  { strict: false }
);

// Dedicated binary media collection so icons/banners/screenshots load via cacheable /api/media/:id
const MediaAssetSchema = new mongoose.Schema({
  mediaId: { type: String, required: true, unique: true, index: true },
  contentType: { type: String, required: true },
  data: { type: Buffer, required: true },
  size: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

// Cross-lambda OTP store with automatic 10-minute MongoDB TTL expiration
const OtpRecordSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, index: true },
  code: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  name: { type: String, default: '' },
  password: { type: String, default: '' },
  type: { type: String, default: 'register' },
  createdAt: { type: Date, default: Date.now }
});

export const PlatformData =
  mongoose.models.PlatformData || mongoose.model('PlatformData', PlatformDataSchema);
export const MediaAsset =
  mongoose.models.MediaAsset || mongoose.model('MediaAsset', MediaAssetSchema);
export const OtpRecord =
  mongoose.models.OtpRecord || mongoose.model('OtpRecord', OtpRecordSchema);

let connectPromise = null;
let syncPromise = null;
let lastSyncAt = 0;
let lastKnownUpdatedAt = 0;

// Warm containers reuse cached store, then validate updatedAt with a tiny projection.
// Long enough that browsing home → explore → search does not round-trip Atlas each time.
const SYNC_CHECK_COOLDOWN_MS = 20000;

// Bounded in-memory cache for hot media assets to avoid repeated DB fetches
const mediaCache = new Map();
const MAX_MEDIA_CACHE_ENTRIES = 60;
const MAX_CACHEABLE_BYTES = 1024 * 1024; // 1 MB max per entry

function cacheMediaEntry(mediaId, contentType, buffer) {
  if (!buffer || buffer.length > MAX_CACHEABLE_BYTES) return;
  if (mediaCache.has(mediaId)) {
    mediaCache.delete(mediaId);
  } else if (mediaCache.size >= MAX_MEDIA_CACHE_ENTRIES) {
    const oldestKey = mediaCache.keys().next().value;
    mediaCache.delete(oldestKey);
  }
  mediaCache.set(mediaId, { contentType, buffer });
}

function toNodeBuffer(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val)) return val;
  if (val.buffer && (Buffer.isBuffer(val.buffer) || val.buffer instanceof Uint8Array)) {
    return Buffer.from(val.buffer);
  }
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (typeof val === 'string') return Buffer.from(val, 'base64');
  return null;
}

function parseImageDataUrl(value) {
  if (!value || typeof value !== 'string' || !value.startsWith('data:image/')) {
    return null;
  }
  const base64Match = value.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (base64Match) {
    const contentType = base64Match[1].toLowerCase();
    const buffer = Buffer.from(base64Match[2].replace(/\s+/g, ''), 'base64');
    if (!buffer || buffer.length === 0) return null;
    return { contentType, buffer };
  }
  const utf8Match = value.match(/^data:(image\/svg\+xml)(?:;charset=utf-8)?,(.+)$/is);
  if (utf8Match) {
    let raw = utf8Match[2];
    try {
      raw = decodeURIComponent(raw);
    } catch (_) {
      // Keep raw SVG string if not URI-encoded
    }
    const buffer = Buffer.from(raw, 'utf8');
    if (!buffer || buffer.length === 0) return null;
    return { contentType: 'image/svg+xml', buffer };
  }
  return null;
}

function makeMediaId(buffer) {
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20);
  return `img-${hash}`;
}

export function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Ensures Mongoose has an active connection, deduplicating concurrent cold-start calls.
 */
export async function ensureMongoConnection() {
  if (mongoose.connection.readyState === 1) return true;
  if (connectPromise) return connectPromise;

  const mongoUri = getMongoUri();
  if (!mongoUri) {
    console.warn('[MongoDB] No MongoDB URI configured; using the local database cache.');
    return false;
  }

  connectPromise = (async () => {
    try {
      console.log('[MongoDB] Connecting to MongoDB Atlas...');
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 6000,
        connectTimeoutMS: 8000,
        socketTimeoutMS: 20000,
        maxPoolSize: 5
      });
      console.log('[MongoDB] Successfully connected to MongoDB Atlas!');
      return true;
    } catch (err) {
      console.error('[MongoDB] Connection warning (running in hybrid local-cache mode):', err.message);
      return false;
    } finally {
      connectPromise = null;
    }
  })();

  return connectPromise;
}

/**
 * Extracts any embedded Base64 data:image URLs from the store document into MediaAsset docs
 * and replaces them with lightweight /api/media/:id URLs.
 */
export async function extractAndStoreMediaInDb(dbData) {
  if (!dbData || !isMongoConnected()) return { migratedCount: 0, savedBytes: 0 };

  const pendingAssets = new Map();

  const collectAndReplace = (val) => {
    const parsed = parseImageDataUrl(val);
    if (!parsed) return val;
    const mediaId = makeMediaId(parsed.buffer);
    if (!pendingAssets.has(mediaId)) {
      pendingAssets.set(mediaId, parsed);
    }
    cacheMediaEntry(mediaId, parsed.contentType, parsed.buffer);
    return `/api/media/${mediaId}`;
  };

  let savedBytes = 0;
  let migratedCount = 0;

  if (Array.isArray(dbData.products)) {
    for (const product of dbData.products) {
      if (!product) continue;
      if (typeof product.icon === 'string' && product.icon.startsWith('data:image/')) {
        savedBytes += product.icon.length;
        product.icon = collectAndReplace(product.icon);
        migratedCount++;
      }
      if (typeof product.coverImage === 'string' && product.coverImage.startsWith('data:image/')) {
        savedBytes += product.coverImage.length;
        product.coverImage = collectAndReplace(product.coverImage);
        migratedCount++;
      }
      if (Array.isArray(product.screenshots)) {
        product.screenshots = product.screenshots.map((sc) => {
          if (typeof sc === 'string' && sc.startsWith('data:image/')) {
            savedBytes += sc.length;
            migratedCount++;
            return collectAndReplace(sc);
          }
          return sc;
        });
      }
    }
  }

  if (Array.isArray(dbData.publishers)) {
    for (const pub of dbData.publishers) {
      if (pub && typeof pub.avatar === 'string' && pub.avatar.startsWith('data:image/')) {
        savedBytes += pub.avatar.length;
        pub.avatar = collectAndReplace(pub.avatar);
        migratedCount++;
      }
    }
  }

  if (pendingAssets.size > 0) {
    const ops = [];
    for (const [mediaId, { contentType, buffer }] of pendingAssets.entries()) {
      ops.push({
        updateOne: {
          filter: { mediaId },
          update: {
            $setOnInsert: {
              mediaId,
              contentType,
              data: buffer,
              size: buffer.length,
              createdAt: new Date()
            }
          },
          upsert: true
        }
      });
    }
    await MediaAsset.bulkWrite(ops, { ordered: false });
  }

  return { migratedCount, savedBytes };
}

/**
 * Stores a single uploaded buffer in MediaAsset and returns its immutable API URL.
 */
export async function saveMediaBuffer(buffer, contentType = 'image/png') {
  const mediaId = makeMediaId(buffer);
  cacheMediaEntry(mediaId, contentType, buffer);

  const ok = await ensureMongoConnection();
  if (ok) {
    await MediaAsset.updateOne(
      { mediaId },
      {
        $setOnInsert: {
          mediaId,
          contentType,
          data: buffer,
          size: buffer.length,
          createdAt: new Date()
        }
      },
      { upsert: true }
    );
  }
  return `/api/media/${mediaId}`;
}

/**
 * Fetches a media buffer by ID from memory cache or MongoDB MediaAsset collection.
 */
export async function getMediaAsset(mediaId) {
  if (!mediaId) return null;
  const cached = mediaCache.get(mediaId);
  if (cached) return cached;

  const ok = await ensureMongoConnection();
  if (!ok) return null;

  const doc = await MediaAsset.findOne({ mediaId }).lean();
  if (!doc) return null;

  const buffer = toNodeBuffer(doc.data);
  if (!buffer) return null;

  const asset = {
    contentType: doc.contentType || 'image/png',
    buffer
  };
  cacheMediaEntry(mediaId, asset.contentType, asset.buffer);
  return asset;
}

/**
 * Connects to MongoDB Atlas and ensures the store cache is synced.
 * Deduplicates concurrent callers so cold starts only connect & sync once.
 */
export async function connectMongo({ force = false } = {}) {
  const connected = await ensureMongoConnection();
  if (!connected) return false;

  const now = Date.now();
  if (!force && lastSyncAt > 0 && now - lastSyncAt < SYNC_CHECK_COOLDOWN_MS) {
    return true;
  }

  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      // On warm containers after cooldown, do a tiny updatedAt check before pulling full document
      if (!force && lastSyncAt > 0 && lastKnownUpdatedAt > 0) {
        const meta = await PlatformData.findOne({ key: 'main_store' }, { updatedAt: 1 }).lean();
        if (meta && meta.updatedAt && new Date(meta.updatedAt).getTime() <= lastKnownUpdatedAt) {
          lastSyncAt = Date.now();
          return true;
        }
      }

      const existing = await PlatformData.findOne({ key: 'main_store' }).lean();
      if (!existing) {
        console.log('[MongoDB] Initializing MongoDB with current database seed...');
        const localData = readDb();
        await extractAndStoreMediaInDb(localData);
        const created = await PlatformData.create({
          key: 'main_store',
          data: localData,
          updatedAt: new Date()
        });
        lastKnownUpdatedAt = created.updatedAt ? new Date(created.updatedAt).getTime() : Date.now();
        lastSyncAt = Date.now();
        console.log('[MongoDB] Initial seed stored in MongoDB.');
        return true;
      }

      if (existing.data) {
        const { migratedCount, savedBytes } = await extractAndStoreMediaInDb(existing.data);
        if (migratedCount > 0) {
          const mbSaved = (savedBytes / (1024 * 1024)).toFixed(2);
          console.log(
            `[MongoDB] Extracted ${migratedCount} embedded media images to MediaAsset collection (shrank main_store by ${mbSaved} MB).`
          );
          const updatedDoc = await PlatformData.findOneAndUpdate(
            { key: 'main_store' },
            { data: existing.data, updatedAt: new Date() },
            { returnDocument: 'after' }
          ).lean();
          lastKnownUpdatedAt = updatedDoc?.updatedAt
            ? new Date(updatedDoc.updatedAt).getTime()
            : Date.now();
        } else {
          lastKnownUpdatedAt = existing.updatedAt
            ? new Date(existing.updatedAt).getTime()
            : Date.now();
        }

        writeDb(existing.data);
        lastSyncAt = Date.now();
        const productCount = Array.isArray(existing.data.products) ? existing.data.products.length : 0;
        console.log(`[MongoDB] Synced ${productCount} products from MongoDB Atlas.`);
      }
      return true;
    } catch (err) {
      console.error('[MongoDB] Sync warning:', err.message);
      return false;
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}

export async function saveToMongo(dbData) {
  try {
    const ok = await ensureMongoConnection();
    if (!ok) return false;

    await extractAndStoreMediaInDb(dbData);
    writeDb(dbData);

    const updated = await PlatformData.findOneAndUpdate(
      { key: 'main_store' },
      { data: dbData, updatedAt: new Date() },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    lastSyncAt = Date.now();
    lastKnownUpdatedAt = updated?.updatedAt ? new Date(updated.updatedAt).getTime() : Date.now();
    return true;
  } catch (err) {
    console.error('[MongoDB] Failed to persist update:', err.message);
    return false;
  }
}

export async function saveOtpRecord(email, record) {
  try {
    const ok = await ensureMongoConnection();
    if (!ok) return false;
    await OtpRecord.findOneAndUpdate(
      { email },
      {
        email,
        code: record.code,
        expiresAt: new Date(record.expiresAt),
        name: record.name || '',
        password: record.password || '',
        type: record.type || 'register',
        createdAt: new Date(record.createdAt || Date.now())
      },
      { upsert: true }
    );
    return true;
  } catch (err) {
    console.warn('[MongoDB] OTP persist warning:', err.message);
    return false;
  }
}

export async function getOtpRecord(email) {
  try {
    const ok = await ensureMongoConnection();
    if (!ok) return null;
    const doc = await OtpRecord.findOne({ email }).lean();
    if (!doc) return null;
    return {
      code: doc.code,
      expiresAt: new Date(doc.expiresAt).getTime(),
      name: doc.name || '',
      password: doc.password || '',
      type: doc.type || 'register',
      createdAt: new Date(doc.createdAt).getTime()
    };
  } catch (err) {
    console.warn('[MongoDB] OTP lookup warning:', err.message);
    return null;
  }
}

export async function deleteOtpRecord(email) {
  try {
    if (!isMongoConnected()) return;
    await OtpRecord.deleteOne({ email });
  } catch (_) {
    // Non-critical cleanup
  }
}
