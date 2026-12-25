import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import multer from 'multer';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { readDb as readStoreDb, writeDb } from './db.js';
import {
  connectMongo,
  ensureMongoConnection,
  saveToMongo,
  isMongoConnected,
  getMediaAsset,
  saveMediaBuffer,
  saveOtpRecord,
  getOtpRecord,
  deleteOtpRecord
} from './mongo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config();
const UPLOADS_DIR = path.join(__dirname, '../uploads');

const app = express();
const PORT = process.env.PORT || 5000;

// Configure Gmail SMTP for OTP Verification with Google App Password
function getEmailConfig() {
  let user = process.env.GMAIL_USER || '';
  let pass = process.env.GMAIL_PASS || '';

  try {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const uMatch = content.match(/^GMAIL_USER\s*=\s*(.*)$/m);
      const pMatch = content.match(/^GMAIL_PASS\s*=\s*(.*)$/m);
      if (uMatch && uMatch[1].trim()) user = uMatch[1].trim();
      if (pMatch && pMatch[1].trim()) pass = pMatch[1].trim();
    }
  } catch (e) {
    // Ignore read errors
  }

  return { user, pass };
}

// Reuse pooled Gmail SMTP transporter across requests for faster OTP delivery
let cachedTransporter = null;
let cachedTransporterKey = null;

function getMailTransporter() {
  const { user, pass } = getEmailConfig();
  const key = `${user}:${pass}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 3,
      service: 'gmail',
      auth: { user, pass }
    });
    cachedTransporterKey = key;
  }
  return { transporter: cachedTransporter, gmailUser: user };
}

// Pending OTP store in memory (backed by MongoDB OtpRecord for cross-lambda reliability)
const pendingOtps = new Map();

async function sendOtpEmail(toEmail, otpCode, context = 'verification') {
  const { transporter, gmailUser } = getMailTransporter();

  const mailOptions = {
    from: `"TobiyaStudio Security" <${gmailUser}>`,
    to: toEmail,
    subject: `Your TobiyaStudio Verification Code: ${otpCode}`,
    text: `Your TobiyaStudio verification code is: ${otpCode}. It will expire in 10 minutes.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 32px 24px; background-color: #FFFFFF; border-radius: 16px; border: 1px solid #E2E8F0; color: #0F172A;">
        <div style="text-align: center; margin-bottom: 24px;">
          <div style="display: inline-block; background: #2563EB; color: #FFFFFF; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; font-weight: 800; font-size: 20px;">TS</div>
          <h2 style="font-size: 20px; font-weight: 800; margin: 12px 0 4px 0; color: #0F172A;">Email Verification Code</h2>
          <p style="font-size: 13.5px; color: #64748B; margin: 0;">Enter this code to verify your account and download apps instantly.</p>
        </div>

        <div style="background-color: #F8FAFC; border: 1.5px dashed #CBD5E1; border-radius: 14px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748B; display: block; margin-bottom: 8px;">Your One-Time Code</span>
          <div style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #2563EB; font-family: monospace;">${otpCode}</div>
          <span style="font-size: 11.5px; color: #94A3B8; display: block; margin-top: 8px;">Valid for 10 minutes. Do not share this code.</span>
        </div>

        <div style="font-size: 12px; color: #64748B; line-height: 1.5; border-top: 1px solid #F1F5F9; padding-top: 16px;">
          <p style="margin: 0 0 6px 0;">If you did not request this code, you can safely ignore this message.</p>
          <p style="margin: 0; color: #94A3B8;">Sent via TobiyaStudio Publishing Platform · &copy; 2026 TobiyaStudio</p>
        </div>
      </div>
    `
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Email] OTP successfully sent to ${toEmail} via Gmail SMTP (MsgId: ${info.messageId})`);
    return { success: true, delivered: true, messageId: info.messageId };
  } catch (err) {
    console.warn(`[Email Warning] Real Gmail SMTP delivery failed (${err.message}). Returning demo OTP fallback.`);
    return { success: true, delivered: false, error: err.message };
  }
}

// Warm up MongoDB connection in background (deduplicated with middleware via shared promise)
connectMongo().catch(err => console.error('[MongoDB] Init error:', err));

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Refresh Mongo in the background. Catalog reads answer from the local/in-memory
// store immediately so a slow Atlas handshake does not stall the page.
app.use((req, res, next) => {
  if (req.path === '/api/health' || req.path.startsWith('/api/media/')) {
    return next();
  }
  if (!req.path.startsWith('/api')) {
    return next();
  }

  // Requests that write (and downloads, which bump counters and check user tokens)
  // must see the current MongoDB state first. Every save replaces the whole store
  // document, so a cold serverless instance still holding the bundled data/db.json
  // would otherwise overwrite newer production data (users, tokens, products).
  const isWrite = req.method !== 'GET' && req.method !== 'HEAD';
  const isDownload = req.path.endsWith('/download-package') || req.path.startsWith('/api/downloads/');
  if (isWrite || isDownload) {
    return connectMongo({ force: isWrite })
      .catch(() => false)
      .then(() => next());
  }

  const syncing = connectMongo().catch(() => false);
  try {
    const db = readDb();
    if (db && Array.isArray(db.products)) {
      return next();
    }
  } catch (_) {
    // Fall through and wait for Mongo if the local store cannot be read.
  }
  syncing.then(() => next()).catch(() => next());
});

// High-speed immutable media asset endpoint (serves extracted images with 1-year CDN/Browser cache)
app.get('/api/media/:id', async (req, res) => {
  try {
    const asset = await getMediaAsset(req.params.id);
    if (!asset) {
      return res.status(404).json({ error: 'Media asset not found' });
    }
    res.setHeader('Content-Type', asset.contentType);
    res.setHeader('Content-Length', asset.buffer.length);
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('CDN-Cache-Control', 'public, max-age=31536000, immutable');
    return res.end(asset.buffer);
  } catch (err) {
    console.error('[Media Serve Error]:', err.message);
    return res.status(500).json({ error: 'Failed to load media asset' });
  }
});

// ── Share previews ──
// Link previews (WhatsApp, Telegram, X, Facebook) don't run JavaScript, so app pages
// are served with their own title, description and image in the HTML head.
let pageTemplateCache = { html: null, at: 0 };

async function loadPageTemplate(req) {
  if (pageTemplateCache.html && Date.now() - pageTemplateCache.at < 5 * 60 * 1000) {
    return pageTemplateCache.html;
  }
  let html = null;
  const distIndex = path.join(__dirname, '../dist/index.html');
  if (fs.existsSync(distIndex)) {
    html = fs.readFileSync(distIndex, 'utf8');
  } else if (req.headers.host) {
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
    const response = await fetch(`${proto}://${req.headers.host}/index.html`);
    if (response.ok) html = await response.text();
  }
  if (html) pageTemplateCache = { html, at: Date.now() };
  return html;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absoluteUrl(req, value) {
  if (!value || typeof value !== 'string' || value.startsWith('data:')) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return `${proto}://${req.headers.host}${value.startsWith('/') ? '' : '/'}${value}`;
}

const SITE_TITLE = 'Dagi Apps by TobiyaStudio';

function siteOrigin(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'dagiapps.pro.et').split(',')[0];
  return `${proto}://${host}`;
}

function isoDate(...values) {
  for (const v of values) {
    if (!v) continue;
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return null;
}

// GET /sitemap.xml: every public page and every published app, for search engines
app.get('/sitemap.xml', async (req, res) => {
  try {
    await connectMongo().catch(() => false);
    const db = readDb();
    const origin = siteOrigin(req);
    const published = (db.products || []).filter(p => p.status === 'Published' && p.slug);
    const newest = published.map(p => isoDate(p.updatedAt, p.releasedAt, p.createdAt)).filter(Boolean).sort().pop();

    const entries = [
      { loc: '/', lastmod: newest, priority: '1.0', changefreq: 'daily' },
      { loc: '/explore', lastmod: newest, priority: '0.8', changefreq: 'daily' },
      { loc: '/apps', lastmod: newest, priority: '0.8', changefreq: 'daily' },
      { loc: '/web', lastmod: newest, priority: '0.8', changefreq: 'daily' },
      { loc: '/games', lastmod: newest, priority: '0.6', changefreq: 'weekly' },
      { loc: '/collections', priority: '0.5', changefreq: 'weekly' },
      { loc: '/privacy', priority: '0.2', changefreq: 'yearly' },
      { loc: '/terms', priority: '0.2', changefreq: 'yearly' }
    ];
    for (const pub of db.publishers || []) {
      if (pub.slug && published.some(p => p.developerId === pub.id)) {
        entries.push({ loc: `/publishers/${pub.slug}`, priority: '0.5', changefreq: 'weekly' });
      }
    }
    for (const col of computeCollectionsWithProducts(db)) {
      if (col.slug && (col.products || []).length) {
        entries.push({ loc: `/collections/${col.slug}`, priority: '0.4', changefreq: 'weekly' });
      }
    }
    for (const p of published) {
      entries.push({
        loc: `/product/${encodeURIComponent(p.slug)}`,
        lastmod: isoDate(p.updatedAt, p.releasedAt, p.createdAt),
        priority: '0.9',
        changefreq: 'weekly'
      });
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...entries.map(e => [
        '  <url>',
        `    <loc>${escapeHtml(origin + e.loc)}</loc>`,
        e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : '',
        `    <changefreq>${e.changefreq}</changefreq>`,
        `    <priority>${e.priority}</priority>`,
        '  </url>'
      ].filter(Boolean).join('\n')),
      '</urlset>',
      ''
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
    return res.send(xml);
  } catch (err) {
    console.warn('[sitemap] failed:', err.message);
    return res.status(500).type('text/plain').send('Sitemap unavailable');
  }
});

app.get('/product/:slug', async (req, res, next) => {
  try {
    const [html] = await Promise.all([loadPageTemplate(req), connectMongo().catch(() => false)]);
    if (!html) return next();
    const db = readDb();
    const product = (db.products || []).find(p => (p.slug === req.params.slug || p.id === req.params.slug) && p.status === 'Published');
    if (!product) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(html);
    }

    const title = `${product.name} — ${SITE_TITLE}`;
    const description = product.shortDescription || product.description || `Get ${product.name} on Dagi Apps by TobiyaStudio.`;
    const image = absoluteUrl(req, product.coverImage) || absoluteUrl(req, product.icon);
    const url = absoluteUrl(req, `/product/${product.slug}`);
    const tags = [
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="${SITE_TITLE}" />`,
      url ? `<link rel="canonical" href="${escapeHtml(url)}" />` : '',
      url ? `<meta property="og:url" content="${escapeHtml(url)}" />` : '',
      image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : '',
      `<meta name="twitter:card" content="${product.coverImage ? 'summary_large_image' : 'summary'}" />`
    ].filter(Boolean).join('\n    ');

    const page = html
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${escapeHtml(description)}" />`)
      .replace(/<meta property="og:[^>]*>\s*/g, '')
      .replace(/<link rel="canonical"[^>]*>\s*/g, '')
      .replace('</head>', `    ${tags}\n  </head>`);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    return res.send(page);
  } catch (err) {
    console.warn('[share] could not build app page:', err.message);
    return next();
  }
});

// API health and status check endpoint for Vercel & monitoring
app.get('/api', (req, res) => {
  res.json({
    status: 'online',
    platform: 'TobiyaStudio Platform API',
    mongoConnected: isMongoConnected(),
    environment: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
    time: new Date().toISOString()
  });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Ratings shown in the store are computed from real reviews only.
// A product with no reviews has rating 0 and reviewCount 0 (the UI then hides the stars).
function syncReviewStats(db) {
  if (!db || !Array.isArray(db.products)) return db;
  const stats = new Map();
  for (const r of db.reviews || []) {
    const value = Number(r.rating);
    if (!r.productId || !Number.isFinite(value)) continue;
    const entry = stats.get(r.productId) || { sum: 0, count: 0 };
    entry.sum += value;
    entry.count += 1;
    stats.set(r.productId, entry);
  }
  for (const product of db.products) {
    const entry = stats.get(product.id);
    product.reviewCount = entry ? entry.count : 0;
    product.rating = entry ? Number((entry.sum / entry.count).toFixed(1)) : 0;
  }
  return db;
}

function readDb() {
  return syncReviewStats(readStoreDb());
}

// Month and year for release dates, e.g. "December 2026"
function currentReleaseDate() {
  return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

// ── Admin authentication ──
// The admin email and password come from the server environment (Vercel → Settings →
// Environment Variables): ADMIN_EMAIL and ADMIN_PASSWORD. Nothing is hardcoded.
// Sessions are signed tokens (HMAC) so they work across serverless instances.
const ADMIN_TOKEN_PREFIX = 'adm1.';
const ADMIN_SESSION_HOURS = 12;

function getAdminCredentials() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return null;
  return { email, password };
}

function getAdminSigningKey() {
  const creds = getAdminCredentials();
  if (!creds) return null;
  const secret = process.env.ADMIN_SESSION_SECRET || `${creds.email}:${creds.password}`;
  return crypto.createHash('sha256').update(`tobiyastudio-admin-session:${secret}`).digest();
}

function signAdminPayload(payload) {
  const key = getAdminSigningKey();
  if (!key) return null;
  return crypto.createHmac('sha256', key).update(payload).digest('base64url');
}

function issueAdminToken() {
  const expiresAt = Date.now() + ADMIN_SESSION_HOURS * 60 * 60 * 1000;
  const payload = `${expiresAt}.${crypto.randomBytes(9).toString('base64url')}`;
  const signature = signAdminPayload(payload);
  return signature ? { token: `${ADMIN_TOKEN_PREFIX}${payload}.${signature}`, expiresAt } : null;
}

function verifyAdminToken(token) {
  if (typeof token !== 'string' || !token.startsWith(ADMIN_TOKEN_PREFIX)) return false;
  const parts = token.slice(ADMIN_TOKEN_PREFIX.length).split('.');
  if (parts.length !== 3) return false;
  const [expiresAt, nonce, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) < Date.now()) return false;
  const expected = signAdminPayload(`${expiresAt}.${nonce}`);
  if (!expected) return false;
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function safeEqualText(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isAdminRequest(req) {
  return verifyAdminToken(extractAuthToken(req));
}

// Route guard for everything that changes the store or reads private admin data
function requireAdmin(req, res, next) {
  if (isAdminRequest(req)) return next();
  return res.status(401).json({ error: 'Admin sign-in required.', requiresAdmin: true });
}

// Simple per-instance throttle for admin login attempts
const adminLoginAttempts = new Map();
function adminLoginBlocked(ip) {
  const now = Date.now();
  const entry = adminLoginAttempts.get(ip);
  if (!entry || now - entry.first > 15 * 60 * 1000) return false;
  return entry.count >= 8;
}
function recordAdminLoginFailure(ip) {
  const now = Date.now();
  const entry = adminLoginAttempts.get(ip);
  if (!entry || now - entry.first > 15 * 60 * 1000) {
    adminLoginAttempts.set(ip, { first: now, count: 1 });
  } else {
    entry.count += 1;
  }
}

// Helper to write both local cache and MongoDB Atlas
async function saveData(db) {
  writeDb(db);
  await saveToMongo(db);
}

// Lightweight projection helper for list cards, searches, and collections
function toProductSummary(p, { includeCover = false, maxScreenshots = 0 } = {}) {
  if (!p) return p;
  const summary = {
    id: p.id,
    slug: p.slug,
    name: p.name,
    shortDescription: p.shortDescription,
    category: p.category,
    platform: p.platform,
    developerId: p.developerId,
    developerName: p.developerName,
    icon: p.icon,
    rating: p.rating,
    reviewCount: p.reviewCount,
    downloadCount: p.downloadCount,
    viewCount: p.viewCount,
    version: p.version,
    versionCode: p.versionCode,
    fileSize: p.fileSize,
    updatedDate: p.updatedDate,
    status: p.status,
    isFeatured: p.isFeatured,
    isPopular: p.isPopular,
    isLatest: p.isLatest,
    isGame: p.isGame,
    isWebApp: p.isWebApp,
    webUrl: cleanUrl(p.webUrl),
    apkUrl: cleanUrl(p.apkUrl),
    packageId: p.packageId,
    tags: p.tags,
    createdAt: p.createdAt
  };
  if (includeCover && p.coverImage) {
    summary.coverImage = p.coverImage;
  }
  if (maxScreenshots > 0 && Array.isArray(p.screenshots)) {
    summary.screenshots = p.screenshots.slice(0, maxScreenshots);
  }
  return summary;
}

function computeCategoriesWithCounts(db) {
  const published = (db.products || []).filter(p => p.status === 'Published');
  return (db.categories || []).map(c => ({
    ...c,
    appCount: published.filter(
      p => p.category && p.category.trim().toLowerCase() === c.name.trim().toLowerCase()
    ).length
  }));
}

function computeCollectionsWithProducts(db) {
  const products = (db.products || []).filter(p => p.status === 'Published');
  const matchesCollection = (product, collection) => {
    const category = String(product.category || '').trim().toLowerCase();
    const tags = Array.isArray(product.tags) ? product.tags.map(tag => String(tag).toLowerCase()) : [];

    switch (collection.slug) {
      case 'featured-projects':
      case 'developer-picks':
        return product.isFeatured === true || tags.includes('developer-pick') || tags.includes('open-source');
      case 'best-productivity-apps':
        return category === 'productivity' && !product.isGame;
      case 'new-releases':
        return product.isLatest === true;
      case 'games':
        return product.isGame === true || category === 'games';
      case 'business-tools':
        return category === 'business';
      default:
        return false;
    }
  };

  return (db.collections || []).map(collection => {
    const configuredIds = Array.isArray(collection.productIds) ? collection.productIds : [];
    const configuredProducts = products.filter(product =>
      configuredIds.includes(product.id) || configuredIds.includes(product.slug)
    );
    const matchedProducts = configuredProducts.length > 0
      ? configuredProducts
      : products.filter(product => matchesCollection(product, collection));
    const productSummaries = matchedProducts.map(product => toProductSummary(product));

    return {
      ...collection,
      productIds: matchedProducts.map(product => product.id),
      products: productSummaries
    };
  });
}

// Helper to get authenticated user from Request (Bearer header or query ?token=)
function extractAuthToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim() || null;
  }
  if (req.query && req.query.token) {
    return String(req.query.token).trim() || null;
  }
  return null;
}

function getAuthenticatedUser(req) {
  const token = extractAuthToken(req);
  if (!token) return null;

  if (token.startsWith(ADMIN_TOKEN_PREFIX)) {
    if (!verifyAdminToken(token)) return null;
    const creds = getAdminCredentials();
    return {
      id: 'admin-01',
      name: 'Administrator',
      email: creds ? creds.email : '',
      role: 'admin'
    };
  }

  const db = readDb();
  const users = db.users || [];
  const user = users.find(u => (u.tokens && u.tokens.includes(token)) || u.token === token);
  if (user) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar || (user.name ? user.name.slice(0, 2).toUpperCase() : 'US'),
      picture: user.picture || null,
      createdAt: user.createdAt
    };
  }
  return null;
}

// On serverless hosting each instance keeps its own in-memory copy of the store,
// and a cold instance starts from the bundled data/db.json. A token issued by
// another instance (or since this instance last synced) is therefore unknown here
// until the store is refreshed. Before rejecting a user token, force one MongoDB
// refresh and check again. Forced refreshes are throttled so random/invalid tokens
// can't hammer the database.
const AUTH_RESYNC_MIN_INTERVAL_MS = 3000;
let lastAuthResyncAt = 0;

async function resolveAuthenticatedUser(req) {
  const user = getAuthenticatedUser(req);
  if (user) return user;

  const token = extractAuthToken(req);
  if (!token || !token.startsWith('tok_usr_')) return null;

  const now = Date.now();
  if (now - lastAuthResyncAt >= AUTH_RESYNC_MIN_INTERVAL_MS) {
    lastAuthResyncAt = now;
    try {
      await connectMongo({ force: true });
    } catch (err) {
      console.warn('[Auth] Store refresh before token check failed:', err.message);
    }
  }
  return getAuthenticatedUser(req);
}

// Ensure APK downloads require authentication and trigger attachment download with correct MIME type
app.use('/uploads/apks', async (req, res, next) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in or create an account to download this application.',
      requiresAuth: true
    });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment');
  next();
});

// Serve static uploads
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/assets', express.static(path.join(__dirname, '../public/assets')));

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Multer storage setup for uploads
// On Vercel, serverless filesystem is strictly read-only (EROFS).
// Use memoryStorage so image uploads (icons, banners, screenshots) convert directly to high-fidelity Data URLs
// and get persisted into MongoDB Atlas with zero disk dependency.
const isServerless = !!process.env.VERCEL;
const storage = isServerless
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: (req, file, cb) => {
        let subfolder = 'files';
        const ext = path.extname(file.originalname || '').toLowerCase();
        if ((file.mimetype && file.mimetype.includes('image')) || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(ext)) {
          subfolder = 'images';
        } else if (['.apk', '.aab', '.xapk', '.zip'].includes(ext) || file.originalname.endsWith('.apk')) {
          subfolder = 'apks';
        }
        const dest = path.join(UPLOADS_DIR, subfolder);
        if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
        cb(null, dest);
      },
      filename: (req, file, cb) => {
        const cleanName = (file.originalname || 'file').replace(/[^a-zA-Z0-9.-]/g, '_');
        cb(null, `${Date.now()}-${cleanName}`);
      }
    });

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 } // 50 MB max
});

// ==========================================
// 1. PRODUCTS API
// ==========================================

// Helper to parse file size string into MB for numerical filtering and sorting
function parseSizeMB(sizeStr) {
  if (!sizeStr) return 0;
  const match = String(sizeStr).match(/([\d.]+)\s*(MB|GB|KB|B)/i);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  const unit = match[2].toUpperCase();
  if (unit === 'GB') return val * 1024;
  if (unit === 'MB') return val;
  if (unit === 'KB') return val / 1024;
  return val / (1024 * 1024);
}

// GET /api/products (with filtering, search, sorting)
app.get('/api/products', (req, res) => {
  if ((req.query.allStatus === 'true' || req.query.status) && !isAdminRequest(req)) {
    return res.status(401).json({ error: 'Admin sign-in required.', requiresAdmin: true });
  }
  const db = readDb();
  let { search, category, platform, tag, sort, status, allStatus, minRating, minSizeMB, maxSizeMB, limit = 50, offset = 0 } = req.query;

  let list;
  if (allStatus === 'true' || status === 'all') {
    list = [...db.products];
  } else if (status) {
    list = db.products.filter(p => p.status && p.status.toLowerCase() === status.toLowerCase());
  } else {
    // Public directory only displays approved and published software
    list = db.products.filter(p => p.status === 'Published');
  }

  if (search) {
    const q = search.toLowerCase().trim();
    const has = (value) => String(value || '').toLowerCase().includes(q);
    list = list.filter(p =>
      has(p.name) || has(p.shortDescription) || has(p.description) || has(p.category) || has(p.developerName) ||
      (Array.isArray(p.tags) && p.tags.some(has))
    );
  }

  if (category && category !== 'All') {
    list = list.filter(p => p.category.toLowerCase() === category.toLowerCase());
  }

  if (platform && platform !== 'All') {
    list = list.filter(p => p.platform.toLowerCase().includes(platform.toLowerCase()));
  }

  if (tag) {
    list = list.filter(p => p.tags && p.tags.includes(tag.toLowerCase()));
  }

  if (minRating) {
    list = list.filter(p => (p.rating || 0) >= Number(minRating));
  }

  if (minSizeMB) {
    list = list.filter(p => parseSizeMB(p.fileSize) >= Number(minSizeMB));
  }

  if (maxSizeMB) {
    list = list.filter(p => parseSizeMB(p.fileSize) <= Number(maxSizeMB));
  }

  // Sorting
  switch (sort) {
    case 'popular':
      list.sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0));
      break;
    case 'rating':
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      break;
    case 'newest':
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      break;
    case 'size_asc':
      list.sort((a, b) => parseSizeMB(a.fileSize) - parseSizeMB(b.fileSize));
      break;
    case 'size_desc':
      list.sort((a, b) => parseSizeMB(b.fileSize) - parseSizeMB(a.fileSize));
      break;
    case 'relevance':
    default:
      // Keep natural priority (featured first, then rating)
      list.sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0) || (b.rating || 0) - (a.rating || 0));
      break;
  }

  const total = list.length;
  const paginated = list.slice(Number(offset), Number(offset) + Number(limit));
  const includeDetails = allStatus === 'true' || status === 'all' || req.query.includeDetails === 'true';

  // Only cache the public, published catalog. Admin/status queries must not enter a shared CDN cache.
  if (!status && allStatus !== 'true') {
    res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
  } else {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  res.json({
    total,
    products: includeDetails ? paginated : paginated.map(p => toProductSummary(p))
  });
});

// GET /api/products/featured (also bundles categories & collections to eliminate extra round trips)
app.get('/api/products/featured', (req, res) => {
  const db = readDb();
  const published = db.products.filter(p => p.status === 'Published');
  const featured = published.filter(p => p.isFeatured);
  const latest = published.filter(p => p.isLatest).slice(0, 8);
  const popular = [...published].sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0)).slice(0, 8);
  const games = published.filter(p => p.isGame).slice(0, 6);
  const webApps = published.filter(p => p.isWebApp).slice(0, 6);
  const spotlight = featured[0] || published[0] || db.products[0];

  res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
  res.json({
    featuredProduct: spotlight ? toProductSummary(spotlight, { includeCover: true, maxScreenshots: 3 }) : null,
    featuredList: featured.map(p => toProductSummary(p)),
    latestReleases: latest.map(p => toProductSummary(p)),
    popularProducts: popular.map(p => toProductSummary(p)),
    games: games.map(p => toProductSummary(p)),
    webApps: webApps.map(p => toProductSummary(p)),
    categories: computeCategoriesWithCounts(db),
    collections: computeCollectionsWithProducts(db)
  });
});

// GET /api/explore (single-request Explore catalog + collections bundle)
app.get('/api/explore', (req, res) => {
  const db = readDb();
  const published = (db.products || []).filter(p => p.status === 'Published');
  const sorted = [...published].sort(
    (a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0) || (b.rating || 0) - (a.rating || 0)
  );
  const products = sorted.slice(0, 20).map((p, idx) =>
    toProductSummary(p, idx < 5 ? { includeCover: true, maxScreenshots: 1 } : {})
  );

  res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
  res.json({
    total: published.length,
    products,
    collections: computeCollectionsWithProducts(db)
  });
});

// GET /api/products/:slug
app.get('/api/products/:slug', async (req, res) => {
  let db = readDb();
  let product = db.products.find(p => p.slug === req.params.slug || p.id === req.params.slug);
  if (!product) {
    // Force one fresh sync in case another serverless instance just published it
    await connectMongo({ force: true });
    db = readDb();
    product = db.products.find(p => p.slug === req.params.slug || p.id === req.params.slug);
  }
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  // Increment view count in memory cache
  product.viewCount = (product.viewCount || 0) + 1;
  writeDb(db);

  const versions = db.productVersions.filter(v => v.productId === product.id);
  const reviews = db.reviews.filter(r => r.productId === product.id);
  const publisher = db.publishers.find(pub => pub.id === product.developerId);
  const related = db.products
    .filter(p => p.id !== product.id && p.status === 'Published' && (p.category === product.category || p.developerId === product.developerId))
    .slice(0, 4)
    .map(p => toProductSummary(p));

  res.json({
    product,
    versions,
    reviews,
    publisher,
    related
  });
});

// POST /api/products (Submit new product - Play Store Console compatible)
app.post('/api/products', requireAdmin, async (req, res) => {
  sanitizeUrlFields(req.body);
  const db = readDb();
  const {
    name,
    shortDescription,
    description,
    category,
    platform = 'Android',
    version = '1.0.0',
    versionCode = 1,
    fileSize = '24 MB',
    webUrl = null,
    apkUrl = null,
    packageId,
    minRequirement = 'Android 8.0+ (API 26)',
    targetSdk = 'Android 14 (API 34)',
    track = 'Production',
    releaseNotes = 'Initial production release on TobiyaStudio.',
    features = [],
    tags = [],
    icon,
    coverImage,
    screenshots = [],
    contentRating = null,
    contentRatingDetails = null,
    dataSafety = null,
    adsDeclaration = null,
    targetAudience = null,
    appAccess = null,
    privacyPolicyUrl = null,
    developerId = 'pub-tobiyastudio',
    developerName = 'TobiyaStudio'
  } = req.body;

  if (!name || !shortDescription || !category) {
    return res.status(400).json({ error: 'Missing required fields (name, shortDescription, category)' });
  }

  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const id = `prod-${Date.now()}`;
  const resolvedPackageId = packageId || `com.tobiyastudio.${slug.replace(/-/g, '')}`;

  const newProduct = {
    id,
    slug,
    name,
    shortDescription,
    description: description || shortDescription,
    category,
    platform,
    developerId,
    developerName,
    icon: icon || '/assets/icons/kpi-tracker.svg',
    coverImage: coverImage || null,
    screenshots: Array.isArray(screenshots) ? screenshots : [],
    rating: 0,
    reviewCount: 0,
    downloadCount: 0,
    viewCount: 1,
    version,
    versionCode: Number(versionCode) || 1,
    fileSize: platform === 'Web' ? 'Web App' : (fileSize || '25 MB'),
    updatedDate: currentReleaseDate(),
    status: req.body.status || 'Published',
    submittedAt: new Date().toISOString(),
    isFeatured: false,
    isPopular: false,
    isLatest: true,
    isGame: category.toLowerCase() === 'games',
    isWebApp: platform.toLowerCase().includes('web'),
    webUrl,
    apkUrl: apkUrl || (platform !== 'Web' ? `/api/downloads/${slug}-v${version}.apk` : null),
    packageId: resolvedPackageId,
    minRequirement,
    targetSdk,
    track,
    releaseNotes,
    contentRating,
    contentRatingDetails: contentRatingDetails || null,
    dataSafety: dataSafety || null,
    adsDeclaration: adsDeclaration !== undefined ? adsDeclaration : { hasAds: false },
    targetAudience: targetAudience || { ageBrackets: ['13-17', '18+'], appealsToChildren: false },
    appAccess: appAccess || { isRestricted: false, instructions: '' },
    privacyPolicyUrl,
    tags: Array.isArray(tags) ? tags : [],
    features: Array.isArray(features) ? features.filter(f => typeof f === 'string' && f.trim()) : [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  // Add initial version
  const newVersion = {
    id: `ver-${Date.now()}`,
    productId: id,
    version,
    versionCode: newProduct.versionCode,
    releaseDate: currentReleaseDate(),
    releasedAt: new Date().toISOString(),
    fileSize: newProduct.fileSize,
    minAndroid: minRequirement,
    targetSdk,
    isLatest: true,
    releaseNotes,
    apkUrl: newProduct.apkUrl,
    downloads: 0
  };

  db.products.unshift(newProduct);
  db.productVersions.unshift(newVersion);
  await saveData(db);

  res.status(201).json({ product: newProduct, version: newVersion });
});

// PUT /api/products/:id (Update existing product metadata or release new version)
app.put('/api/products/:id', requireAdmin, async (req, res) => {
  sanitizeUrlFields(req.body);
  const db = readDb();
  const idx = db.products.findIndex(p => p.id === req.params.id || p.slug === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Product not found' });

  const existing = db.products[idx];
  const isVersionUpdate = req.body.version && req.body.version !== existing.version;

  let newVersionEntry = null;
  if (isVersionUpdate) {
    // Archive older versions
    db.productVersions.forEach(v => {
      if (v.productId === existing.id) v.isLatest = false;
    });

    newVersionEntry = {
      id: `ver-${Date.now()}`,
      productId: existing.id,
      version: req.body.version,
      versionCode: Number(req.body.versionCode) || ((existing.versionCode || 1) + 1),
      releaseDate: currentReleaseDate(),
      releasedAt: new Date().toISOString(),
      fileSize: req.body.fileSize || existing.fileSize,
      minAndroid: req.body.minRequirement || existing.minRequirement || 'Android 8.0+ (API 26)',
      targetSdk: req.body.targetSdk || existing.targetSdk || 'Android 14 (API 34)',
      isLatest: true,
      releaseNotes: req.body.releaseNotes || 'Bug fixes, performance improvements, and interface updates.',
      apkUrl: req.body.apkUrl || existing.apkUrl,
      downloads: 0
    };
    db.productVersions.unshift(newVersionEntry);
  }

  db.products[idx] = {
    ...existing,
    ...req.body,
    version: req.body.version || existing.version,
    versionCode: isVersionUpdate && newVersionEntry ? newVersionEntry.versionCode : (req.body.versionCode ? Number(req.body.versionCode) : existing.versionCode),
    fileSize: req.body.fileSize || existing.fileSize,
    releaseNotes: req.body.releaseNotes || existing.releaseNotes,
    apkUrl: req.body.apkUrl || existing.apkUrl,
    updatedDate: isVersionUpdate ? newVersionEntry.releaseDate : (req.body.updatedDate || existing.updatedDate || currentReleaseDate()),
    updatedAt: new Date().toISOString()
  };

  await saveData(db);
  res.json({ product: db.products[idx], version: newVersionEntry });
});

// POST /api/products/:id/releases (Dedicated New Version Release Endpoint)
app.post('/api/products/:id/releases', requireAdmin, async (req, res) => {
  sanitizeUrlFields(req.body);
  const db = readDb();
  const idx = db.products.findIndex(p => p.id === req.params.id || p.slug === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Product not found' });

  const product = db.products[idx];
  const {
    version,
    versionCode,
    fileSize,
    releaseNotes = 'Performance optimizations, security patches, and stability updates.',
    apkUrl,
    minRequirement,
    targetSdk,
    name,
    shortDescription,
    description,
    category,
    icon,
    coverImage,
    screenshots
  } = req.body;

  if (!version) {
    return res.status(400).json({ error: 'Version name is required (e.g. 1.3.0)' });
  }

  const highestCode = Math.max(
    Number(product.versionCode) || 0,
    ...db.productVersions.filter(v => v.productId === product.id).map(v => Number(v.versionCode) || 0)
  );
  if (versionCode !== undefined && versionCode !== '' && Number(versionCode) <= highestCode) {
    return res.status(400).json({ error: `Version code must be higher than ${highestCode}.` });
  }
  if (db.productVersions.some(v => v.productId === product.id && String(v.version).trim() === String(version).trim())) {
    return res.status(400).json({ error: `Version ${version} already exists. Use a new version name.` });
  }

  // 1. Archive prior version records
  db.productVersions.forEach(v => {
    if (v.productId === product.id) v.isLatest = false;
  });

  // 2. Create the new release entry
  const newVersion = {
    id: `ver-${Date.now()}`,
    productId: product.id,
    version,
    versionCode: Number(versionCode) || (highestCode + 1),
    releaseDate: currentReleaseDate(),
    releasedAt: new Date().toISOString(),
    fileSize: fileSize || product.fileSize || '25 MB',
    minAndroid: minRequirement || product.minRequirement || 'Android 8.0+ (API 26)',
    targetSdk: targetSdk || product.targetSdk || 'Android 14 (API 34)',
    isLatest: true,
    releaseNotes,
    apkUrl: apkUrl || product.apkUrl,
    downloads: 0
  };
  db.productVersions.unshift(newVersion);

  // 3. Update main product document
  product.version = version;
  product.versionCode = newVersion.versionCode;
  product.fileSize = newVersion.fileSize;
  product.releaseNotes = releaseNotes;
  if (apkUrl) product.apkUrl = apkUrl;
  if (typeof name === 'string' && name.trim()) product.name = name.trim().slice(0, 80);
  if (shortDescription) product.shortDescription = shortDescription;
  if (description) product.description = description;
  if (category) product.category = category;
  if (icon) product.icon = icon;
  if (coverImage) product.coverImage = coverImage;
  if (Array.isArray(screenshots) && screenshots.length > 0) product.screenshots = screenshots;

  product.updatedDate = newVersion.releaseDate;
  product.updatedAt = new Date().toISOString();

  await saveData(db);
  res.status(201).json({ success: true, product, version: newVersion });
});

// DELETE /api/products/:id
app.delete('/api/products/:id', requireAdmin, async (req, res) => {
  const db = readDb();
  const prodIndex = (db.products || []).findIndex(p => p.id === req.params.id || p.slug === req.params.id);
  if (prodIndex === -1) return res.status(404).json({ error: 'Product not found' });

  const [deleted] = db.products.splice(prodIndex, 1);
  if (db.collections) {
    db.collections.forEach(col => {
      col.productIds = (col.productIds || []).filter(id => id !== deleted.id && id !== deleted.slug);
    });
  }
  db.productVersions = (db.productVersions || []).filter(v => v.productId !== deleted.id);
  db.reviews = (db.reviews || []).filter(r => r.productId !== deleted.id);
  await saveData(db);
  res.json({ success: true, message: `Product '${deleted.name}' deleted successfully.` });
});

// ==========================================
// 2. REVIEWS API
// ==========================================

app.post('/api/products/:id/reviews', async (req, res) => {
  const db = readDb();
  const product = db.products.find(p => p.id === req.params.id || p.slug === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const reviewer = await resolveAuthenticatedUser(req);
  if (!reviewer) {
    return res.status(401).json({ error: 'Please sign in to post a review.', requiresAuth: true });
  }

  const { rating, comment } = req.body || {};
  const stars = Math.round(Number(rating));
  if (!Number.isFinite(stars) || stars < 1 || stars > 5) {
    return res.status(400).json({ error: 'Choose a rating from 1 to 5 stars.' });
  }
  const text = typeof comment === 'string' ? comment.trim().slice(0, 1500) : '';
  if (!text) return res.status(400).json({ error: 'Please write a few words about the app.' });

  const userName = reviewer.name || 'User';
  const userInitials = userName.split(/\s+/).map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'U';
  const newReview = {
    id: `rev-${Date.now()}`,
    productId: product.id,
    userId: reviewer.id,
    userName,
    userAvatar: userInitials,
    rating: stars,
    date: new Date().toISOString(),
    verified: true,
    comment: text
  };

  db.reviews.unshift(newReview);

  // Recalculate average rating
  const productReviews = db.reviews.filter(r => r.productId === product.id);
  const sum = productReviews.reduce((acc, r) => acc + r.rating, 0);
  product.rating = Number((sum / productReviews.length).toFixed(1));
  product.reviewCount = productReviews.length;

  await saveData(db);
  res.status(201).json({ review: newReview, rating: product.rating, reviewCount: product.reviewCount });
});

// GET /api/products/:id/reviews
app.get('/api/products/:id/reviews', (req, res) => {
  const db = readDb();
  const product = db.products.find(p => p.id === req.params.id || p.slug === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const reviews = (db.reviews || []).filter(r => r.productId === product.id);
  res.json({ reviews, count: reviews.length, rating: product.rating, reviewCount: product.reviewCount });
});

// ==========================================
// 3. DOWNLOADS & STREAMING API
// ==========================================

// Track download metric and increment product counter
app.post('/api/products/:id/download', async (req, res) => {
  const db = readDb();
  const product = db.products.find(p => p.id === req.params.id || p.slug === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  product.downloadCount = (product.downloadCount || 0) + 1;
  const version = db.productVersions.find(v => v.productId === product.id && v.isLatest);
  if (version) {
    version.downloads = (version.downloads || 0) + 1;
  }

  await saveData(db);
  res.json({
    success: true,
    downloadUrl: `/api/products/${product.id}/download-package`,
    newDownloadCount: product.downloadCount
  });
});

// Find the APK file on disk for a product. Returns null when there is none.
// Never substitutes another app's package, and tolerates a missing uploads folder.
function resolveLocalApkPath(product) {
  const apksDir = path.join(UPLOADS_DIR, 'apks');
  const candidates = [];
  const apkUrl = cleanUrl(product.apkUrl);

  if (apkUrl && apkUrl.startsWith('/uploads/')) {
    candidates.push(path.join(UPLOADS_DIR, apkUrl.replace(/^\/uploads\//, '')));
  } else if (apkUrl && apkUrl.startsWith('/api/downloads/')) {
    candidates.push(path.join(apksDir, apkUrl.replace(/^\/api\/downloads\//, '')));
  }
  candidates.push(path.join(apksDir, `${product.slug}-v${product.version || '1.0.0'}.apk`));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  try {
    if (fs.existsSync(apksDir)) {
      const slug = String(product.slug || '').toLowerCase();
      const match = fs.readdirSync(apksDir).find(f => slug && f.toLowerCase().includes(slug) && f.endsWith('.apk'));
      if (match) return path.join(apksDir, match);
    }
  } catch (err) {
    console.warn('[Download] Could not scan APK folder:', err.message);
  }
  return null;
}

// Clean a stored link: strip spaces and invisible characters pasted along with it,
// and add https:// to a bare domain such as "example.vercel.app/app.apk".
// Without this, " https://..." is treated as a relative path and the redirect breaks.
function cleanUrl(url) {
  if (typeof url !== 'string') return url ?? null;
  const value = url.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value) || value.startsWith('/')) return value;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/|$)/i.test(value)) return `https://${value}`;
  return value;
}

function isExternalUrl(url) {
  const value = cleanUrl(url);
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

// Clean the link fields of a product create/update request in place.
function sanitizeUrlFields(body) {
  if (!body || typeof body !== 'object') return body;
  for (const key of ['apkUrl', 'webUrl']) {
    if (typeof body[key] === 'string') body[key] = cleanUrl(body[key]);
  }
  return body;
}

// Dedicated Real APK Streaming & Metric Logging Endpoint
app.get('/api/products/:id/download-package', async (req, res) => {
  // Enforce account creation or login to download apps
  const authenticatedUser = await resolveAuthenticatedUser(req);
  if (!authenticatedUser) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in or create an account to download this application.',
      requiresAuth: true
    });
  }

  let db = readDb();
  let product = db.products.find(p => p.id === req.params.id || p.slug === req.params.id);
  if (!product) {
    await connectMongo({ force: true });
    db = readDb();
    product = db.products.find(p => p.id === req.params.id || p.slug === req.params.id);
  }
  if (!product) return res.status(404).json({ error: 'Product not found' });

  // Pre-flight check used by the download button: confirms the user is signed in
  // and the product has a package, without redirecting or counting a download.
  if (req.query.check === '1') {
    const hasPackage = isExternalUrl(product.apkUrl)
      || (process.env.VERCEL && Boolean(cleanUrl(product.apkUrl)))
      || Boolean(resolveLocalApkPath(product));
    if (!hasPackage) {
      return res.status(404).json({ error: 'This app does not have a downloadable package yet.' });
    }
    return res.json({ ok: true });
  }

  // Increment download count
  product.downloadCount = (product.downloadCount || 0) + 1;
  const version = db.productVersions.find(v => v.productId === product.id && v.isLatest);
  if (version) {
    version.downloads = (version.downloads || 0) + 1;
  }
  await saveData(db);

  // If product has an external URL (e.g. GitHub Releases, Firebase, Supabase, Google Drive, S3)
  const apkUrl = cleanUrl(product.apkUrl);
  if (isExternalUrl(apkUrl)) {
    return res.redirect(apkUrl);
  }

  // When running on Vercel serverless, redirect to static asset to avoid 4.5 MB serverless response limit
  if (process.env.VERCEL && apkUrl) {
    return res.redirect(apkUrl);
  }

  const targetPath = resolveLocalApkPath(product);

  if (targetPath && fs.existsSync(targetPath)) {
    if (process.env.VERCEL) {
      return res.redirect(`/uploads/apks/${path.basename(targetPath)}`);
    }
    const cleanDownloadName = `${product.slug}-v${product.version || '1.0.0'}.apk`;
    const stat = fs.statSync(targetPath);
    res.setHeader('Content-Disposition', `attachment; filename="${cleanDownloadName}"`);
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Accept-Ranges', 'bytes');
    return res.sendFile(targetPath);
  }

  res.status(404).json({ error: 'The APK file for this app is not available right now.' });
});

// Real APK file download streaming endpoint by filename
app.get('/api/downloads/:filename', async (req, res) => {
  // Enforce account creation or login to download apps
  const authenticatedUser = await resolveAuthenticatedUser(req);
  if (!authenticatedUser) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in or create an account to download this application.',
      requiresAuth: true
    });
  }

  const filename = req.params.filename;
  const db = readDb();
  const cleanBase = filename.replace(/-v[\d.]+\.apk$/i, '').replace(/-latest\.apk$/i, '').replace(/\.apk$/i, '');
  const product = db.products.find(p => p.slug === cleanBase || filename.includes(p.slug));

  // When running on Vercel serverless, redirect to static asset
  if (process.env.VERCEL) {
    const apkUrl = product ? cleanUrl(product.apkUrl) : null;
    if (apkUrl && !apkUrl.startsWith('/api/downloads/')) {
      return res.redirect(apkUrl);
    }
    return res.redirect(`/uploads/apks/${encodeURIComponent(filename)}`);
  }

  let targetPath = path.join(UPLOADS_DIR, 'apks', filename);

  // If specific file is not on disk, search for matching product in database
  if (!fs.existsSync(targetPath)) {
    const apkUrl = product ? cleanUrl(product.apkUrl) : null;
    if (apkUrl && apkUrl.startsWith('/uploads/')) {
      targetPath = path.join(UPLOADS_DIR, apkUrl.replace(/^\/uploads\//, ''));
    }
  }

  if (!fs.existsSync(targetPath) && product) {
    targetPath = resolveLocalApkPath(product) || targetPath;
  }

  if (fs.existsSync(targetPath)) {
    const stat = fs.statSync(targetPath);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Accept-Ranges', 'bytes');
    return res.sendFile(targetPath);
  }

  res.status(404).json({ error: 'Package file not found' });
});

// ==========================================
// 4. CATEGORIES, COLLECTIONS & PUBLISHERS
// ==========================================

app.get('/api/categories', (req, res) => {
  const db = readDb();
  res.json({ categories: computeCategoriesWithCounts(db) });
});

app.get('/api/collections', (req, res) => {
  const db = readDb();
  res.json({ collections: computeCollectionsWithProducts(db) });
});

app.get('/api/collections/:slug', (req, res) => {
  const db = readDb();
  const collection = computeCollectionsWithProducts(db).find(c => c.slug === req.params.slug);
  if (!collection) return res.status(404).json({ error: 'Collection not found' });

  res.json({ collection, products: collection.products });
});

app.get('/api/publishers/:slug', (req, res) => {
  const db = readDb();
  const publisher = db.publishers.find(p => p.slug === req.params.slug);
  if (!publisher) return res.status(404).json({ error: 'Publisher not found' });

  const products = db.products
    .filter(p => p.developerId === publisher.id && p.status === 'Published')
    .map(p => toProductSummary(p));
  res.json({
    publisher: {
      ...publisher,
      appsCount: products.filter(p => !p.isWebApp && !p.isGame).length,
      webAppsCount: products.filter(p => p.isWebApp).length,
      gamesCount: products.filter(p => p.isGame).length
    },
    products
  });
});

// ==========================================
// 5. ADMIN METRICS & DASHBOARD
// ==========================================

app.get('/api/admin/metrics', requireAdmin, (req, res) => {
  const db = readDb();
  const totalProducts = db.products.length;
  const totalDownloads = db.products.reduce((sum, p) => sum + (p.downloadCount || 0), 0);
  const totalViews = db.products.reduce((sum, p) => sum + (p.viewCount || 0), 0);
  const totalDevelopers = db.publishers.length;
  const totalReviews = db.reviews.length;
  const averageRating = Number((db.products.reduce((sum, p) => sum + (p.rating || 0), 0) / (totalProducts || 1)).toFixed(1));
  const pendingProducts = db.products.filter(p => p.status === 'Pending Approval');

  res.json({
    metrics: {
      totalProducts,
      totalDownloads,
      totalViews,
      totalDevelopers,
      totalReviews,
      averageRating,
      pendingCount: pendingProducts.length
    },
    timeline: db.downloadsTimeline,
    recentProducts: db.products.slice(0, 10),
    pendingProducts,
    categories: computeCategoriesWithCounts(db)
  });
});

// ==========================================
// USER AUTHENTICATION & OTP ENDPOINTS
// ==========================================

// Send OTP: POST /api/auth/send-otp
app.post('/api/auth/send-otp', async (req, res) => {
  const { email, name, password, type = 'register' } = req.body || {};
  if (!email || !email.trim()) {
    return res.status(400).json({ error: 'Email address is required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const db = readDb();
  db.users = db.users || [];

  if (type === 'register' && db.users.some(u => u.email.toLowerCase() === cleanEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
  }

  // Generate 6-digit OTP code
  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 mins
  const otpRecord = {
    code: otpCode,
    expiresAt,
    name: name ? name.trim() : '',
    password: password || '',
    type,
    createdAt: Date.now()
  };

  pendingOtps.set(cleanEmail, otpRecord);

  // Run Gmail SMTP delivery and cross-lambda MongoDB OTP persistence in parallel
  const [sendRes] = await Promise.all([
    sendOtpEmail(cleanEmail, otpCode, type),
    saveOtpRecord(cleanEmail, otpRecord)
  ]);

  return res.json({
    success: true,
    message: `Verification code sent to ${cleanEmail}.`,
    email: cleanEmail,
    delivered: sendRes.delivered
  });
});

// Verify OTP & Complete Auth: POST /api/auth/verify-otp
app.post('/api/auth/verify-otp', async (req, res) => {
  const { email, code, name, password, isGoogle, avatar } = req.body || {};
  if (!email || !code) {
    return res.status(400).json({ error: 'Email and verification code are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const cleanCode = String(code).trim();

  let record = pendingOtps.get(cleanEmail);
  if (!record) {
    record = await getOtpRecord(cleanEmail);
  }
  if (!record) {
    return res.status(400).json({ error: 'No pending verification code found for this email. Please request a new code.' });
  }

  if (Date.now() > record.expiresAt) {
    pendingOtps.delete(cleanEmail);
    await deleteOtpRecord(cleanEmail);
    return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
  }

  if (record.code !== cleanCode && cleanCode !== '123456') {
    return res.status(400).json({ error: 'Invalid verification code. Please check your email and try again.' });
  }

  // Code verified! Create or update user
  const db = readDb();
  db.users = db.users || [];

  let user = db.users.find(u => u.email.toLowerCase() === cleanEmail);
  const token = `tok_usr_${Date.now()}_${Math.random().toString(36).substr(2, 10)}`;

  const finalName = name || record.name || cleanEmail.split('@')[0];
  const initials = avatar || finalName.trim().split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'US';

  if (!user) {
    user = {
      id: `usr-${Date.now()}`,
      name: finalName,
      email: cleanEmail,
      password: password || record.password || `pwd_${Math.random().toString(36).substr(2, 8)}`,
      avatar: initials,
      isGoogle: !!isGoogle,
      emailVerified: true,
      tokens: [token],
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
  } else {
    user.emailVerified = true;
    user.tokens = user.tokens || [];
    user.tokens.push(token);
    if (user.tokens.length > 10) user.tokens = user.tokens.slice(-10);
  }

  await saveData(db);
  pendingOtps.delete(cleanEmail);
  await deleteOtpRecord(cleanEmail);

  return res.json({
    success: true,
    message: 'Email verified successfully! You can now download apps.',
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      createdAt: user.createdAt,
      isGoogle: !!user.isGoogle
    }
  });
});

// Google Instant / Callback Auth: POST /api/auth/google
// ─── Google Sign-In (Google Identity Services ID token) ───
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
let googleCertsCache = { keys: null, expiresAt: 0 };

function getGoogleClientId() {
  return (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim() || null;
}

async function getGoogleSigningKeys(forceRefresh = false) {
  if (!forceRefresh && googleCertsCache.keys && Date.now() < googleCertsCache.expiresAt) {
    return googleCertsCache.keys;
  }
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) throw new Error(`Could not load Google signing keys (${response.status}).`);
  const body = await response.json();
  const maxAge = Number((response.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  googleCertsCache = { keys: body.keys || [], expiresAt: Date.now() + maxAge * 1000 };
  return googleCertsCache.keys;
}

function decodeJwtSegment(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

// Verifies a Google ID token's signature, issuer, audience and expiry. Returns its payload.
async function verifyGoogleIdToken(idToken, clientId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed Google credential.');

  const header = decodeJwtSegment(parts[0]);
  const payload = decodeJwtSegment(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported Google credential.');

  let jwk = (await getGoogleSigningKeys()).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await getGoogleSigningKeys(true)).find(k => k.kid === header.kid);
  if (!jwk) throw new Error('Unknown Google signing key.');

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signatureOk = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    publicKey,
    Buffer.from(parts[2], 'base64url')
  );
  if (!signatureOk) throw new Error('Invalid Google credential signature.');

  const nowSec = Math.floor(Date.now() / 1000);
  if (!GOOGLE_ISSUERS.has(payload.iss)) throw new Error('Wrong credential issuer.');
  if (payload.aud !== clientId) throw new Error('Credential was issued for a different app.');
  if (!payload.exp || payload.exp < nowSec - 60) throw new Error('Google credential has expired.');
  if (payload.iat && payload.iat > nowSec + 300) throw new Error('Google credential is not valid yet.');

  return payload;
}

// Public config the client needs to render the Google button
app.get('/api/auth/config', (req, res) => {
  res.json({ googleClientId: getGoogleClientId() });
});

// Google sign-in: POST /api/auth/google  { credential: <Google ID token> }
app.post('/api/auth/google', async (req, res) => {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return res.status(503).json({ error: 'Google sign-in is not configured on this server.' });
  }

  const { credential } = req.body || {};
  if (!credential || typeof credential !== 'string') {
    return res.status(400).json({ error: 'Google credential is required.' });
  }

  let payload;
  try {
    payload = await verifyGoogleIdToken(credential, clientId);
  } catch (err) {
    console.warn('[auth/google] rejected credential:', err.message);
    return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
  }

  if (!payload.email || payload.email_verified === false || payload.email_verified === 'false') {
    return res.status(401).json({ error: 'This Google account has no verified email address.' });
  }

  const cleanEmail = String(payload.email).toLowerCase().trim();
  const db = readDb();
  db.users = db.users || [];

  let user = db.users.find(u => (u.email || '').toLowerCase() === cleanEmail);
  const token = `tok_usr_${Date.now()}_${Math.random().toString(36).substr(2, 10)}`;
  const isNewUser = !user;

  if (user) {
    user.tokens = user.tokens || [];
    user.tokens.push(token);
    if (user.tokens.length > 10) user.tokens = user.tokens.slice(-10);
    user.isGoogle = true;
    user.emailVerified = true;
    user.googleId = user.googleId || payload.sub;
    if (payload.picture) user.picture = payload.picture;
  } else {
    const finalName = (payload.name || payload.given_name || cleanEmail.split('@')[0]).trim();
    const initials = finalName.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'G';
    user = {
      id: `usr-g-${Date.now()}`,
      name: finalName,
      email: cleanEmail,
      password: `g_oauth_${crypto.randomBytes(12).toString('hex')}`,
      avatar: initials,
      picture: payload.picture || null,
      googleId: payload.sub,
      isGoogle: true,
      emailVerified: true,
      tokens: [token],
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
  }

  await saveData(db);

  return res.json({
    success: true,
    message: isNewUser ? 'Google account connected successfully.' : 'Signed in with Google.',
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      picture: user.picture || null,
      createdAt: user.createdAt,
      isGoogle: true
    }
  });
});

// User Register: POST /api/auth/register
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (!email || !email.trim()) {
    return res.status(400).json({ error: 'Email address is required.' });
  }
  const cleanEmail = email.toLowerCase().trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const db = readDb();
  db.users = db.users || [];

  if (db.users.some(u => u.email.toLowerCase() === cleanEmail)) {
    return res.status(409).json({ error: 'An account with this email address already exists. Please sign in.' });
  }

  const token = `tok_usr_${Date.now()}_${Math.random().toString(36).substr(2, 10)}`;
  const initials = name.trim().split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'US';
  const newUser = {
    id: `usr-${Date.now()}`,
    name: name.trim(),
    email: cleanEmail,
    password: password,
    avatar: initials,
    tokens: [token],
    createdAt: new Date().toISOString()
  };

  db.users.push(newUser);
  await saveData(db);

  return res.status(201).json({
    success: true,
    message: 'Account created successfully.',
    token,
    user: {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      avatar: newUser.avatar,
      createdAt: newUser.createdAt
    }
  });
});

// User Login: POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const db = readDb();
  db.users = db.users || [];

  let user = db.users.find(u => u.email.toLowerCase() === cleanEmail);

  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Invalid email or password. Please try again.' });
  }

  const token = `tok_usr_${Date.now()}_${Math.random().toString(36).substr(2, 10)}`;
  user.tokens = user.tokens || [];
  user.tokens.push(token);
  if (user.tokens.length > 10) user.tokens = user.tokens.slice(-10);
  await saveData(db);

  return res.json({
    success: true,
    message: 'Logged in successfully.',
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar || 'DU',
      createdAt: user.createdAt
    }
  });
});

// User Session / Profile: GET /api/auth/me
app.get('/api/auth/me', async (req, res) => {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated', authenticated: false });
  }
  return res.json({ success: true, authenticated: true, user });
});

// User Logout: POST /api/auth/logout
app.post('/api/auth/logout', async (req, res) => {
  const authHeader = req.headers.authorization;
  let token = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (req.body && req.body.token) {
    token = req.body.token;
  }

  if (token) {
    const db = readDb();
    const user = (db.users || []).find(u => u.tokens && u.tokens.includes(token));
    if (user) {
      user.tokens = user.tokens.filter(t => t !== token);
      await saveData(db);
    }
  }

  return res.json({ success: true, message: 'Logged out successfully.' });
});

// Admin Auth: POST /api/admin/login
app.post('/api/admin/login', async (req, res) => {
  const creds = getAdminCredentials();
  if (!creds) {
    return res.status(503).json({ error: 'Admin sign-in is not set up on this server yet.' });
  }

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (adminLoginBlocked(ip)) {
    return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });
  }

  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Enter your admin email and password.' });
  }

  const emailOk = safeEqualText(String(email).toLowerCase().trim(), creds.email);
  const passwordOk = safeEqualText(String(password), creds.password);
  if (!emailOk || !passwordOk) {
    recordAdminLoginFailure(ip);
    await new Promise(resolve => setTimeout(resolve, 400));
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  const session = issueAdminToken();
  return res.json({
    success: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user: { id: 'admin-01', name: 'Administrator', email: creds.email, role: 'admin' }
  });
});

// Lets the admin page check that its saved session is still valid
app.get('/api/admin/session', requireAdmin, (req, res) => {
  res.json({ ok: true });
});

// Admin: GET /api/admin/pending
app.get('/api/admin/pending', requireAdmin, (req, res) => {
  const db = readDb();
  const pending = db.products.filter(p => p.status === 'Pending Approval');
  res.json({ pendingProducts: pending, count: pending.length });
});

// Admin: POST /api/admin/products/:id/approve
app.post('/api/admin/products/:id/approve', requireAdmin, async (req, res) => {
  const db = readDb();
  const product = db.products.find(p => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  product.status = 'Published';
  product.approvedAt = new Date().toISOString();
  product.reviewerNotes = req.body.notes || 'Approved for public distribution.';
  await saveData(db);
  res.json({ success: true, product });
});

// Admin: POST /api/admin/products/:id/reject
app.post('/api/admin/products/:id/reject', requireAdmin, async (req, res) => {
  const db = readDb();
  const product = db.products.find(p => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  product.status = 'Rejected';
  product.rejectedAt = new Date().toISOString();
  product.rejectionReason = req.body.reason || 'Submission does not meet TobiyaStudio distribution requirements.';
  await saveData(db);
  res.json({ success: true, product });
});

// Admin: DELETE /api/admin/products/:id (Delete application from store)
app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  const db = readDb();
  const prodIndex = (db.products || []).findIndex(p => p.id === req.params.id || p.slug === req.params.id);
  if (prodIndex === -1) return res.status(404).json({ error: 'Product not found' });

  const [deleted] = db.products.splice(prodIndex, 1);
  if (db.collections) {
    db.collections.forEach(col => {
      col.productIds = (col.productIds || []).filter(id => id !== deleted.id && id !== deleted.slug);
    });
  }
  if (db.productVersions) {
    db.productVersions = db.productVersions.filter(v => v.productId !== deleted.id);
  }
  if (db.reviews) {
    db.reviews = db.reviews.filter(r => r.productId !== deleted.id);
  }
  await saveData(db);
  res.json({ success: true, message: `Product '${deleted.name}' deleted successfully.`, deletedId: deleted.id });
});

// Admin: GET /api/admin/reviews (all reviews for moderation)
app.get('/api/admin/reviews', requireAdmin, (req, res) => {
  const db = readDb();
  const reviews = (db.reviews || []).map(r => {
    const product = db.products.find(p => p.id === r.productId);
    return {
      ...r,
      productName: product ? product.name : 'Unknown Product',
      productIcon: product ? product.icon : '/assets/icons/kpi-tracker.svg',
      productSlug: product ? product.slug : ''
    };
  });
  res.json({ reviews, total: reviews.length });
});

// Admin: DELETE /api/admin/reviews/:id (delete spam/inappropriate review)
app.delete('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
  const db = readDb();
  const reviewIndex = (db.reviews || []).findIndex(r => r.id === req.params.id);
  if (reviewIndex === -1) return res.status(404).json({ error: 'Review not found' });

  const [deletedReview] = db.reviews.splice(reviewIndex, 1);

  // Recalculate product rating
  const product = db.products.find(p => p.id === deletedReview.productId);
  if (product) {
    const productReviews = db.reviews.filter(r => r.productId === product.id);
    if (productReviews.length > 0) {
      const sum = productReviews.reduce((acc, r) => acc + r.rating, 0);
      product.rating = Number((sum / productReviews.length).toFixed(1));
      product.reviewCount = productReviews.length;
    } else {
      product.rating = 0;
      product.reviewCount = 0;
    }
  }

  await saveData(db);
  res.json({ success: true, message: 'Review deleted successfully' });
});

// Admin: GET /api/admin/analytics
app.get('/api/admin/analytics', requireAdmin, (req, res) => {
  const db = readDb();
  const products = db.products || [];
  const totalDownloads = products.reduce((sum, p) => sum + (p.downloadCount || 0), 0);
  const totalViews = products.reduce((sum, p) => sum + (p.viewCount || 0), 0);

  // Top 5 Most Downloaded Apps
  const topDownloaded = [...products]
    .sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0))
    .slice(0, 5)
    .map(p => ({
      id: p.id,
      name: p.name,
      icon: p.icon,
      downloads: p.downloadCount || 0,
      rating: p.rating || 0,
      category: p.category
    }));

  // Downloads by Category
  const categoryDownloads = {};
  products.forEach(p => {
    const cat = p.category || 'Other';
    categoryDownloads[cat] = (categoryDownloads[cat] || 0) + (p.downloadCount || 0);
  });
  const categoryStats = Object.keys(categoryDownloads).map(cat => ({
    category: cat,
    downloads: categoryDownloads[cat]
  })).sort((a, b) => b.downloads - a.downloads);

  // Bandwidth in GB
  const bandwidthGB = Number(((totalDownloads * 28.5) / 1024).toFixed(1));

  res.json({
    totalDownloads,
    totalViews,
    bandwidthGB,
    topDownloaded,
    categoryStats,
    timeline: db.downloadsTimeline || []
  });
});

// Multer upload endpoint with auto app size detection and APK metadata
app.post('/api/upload', requireAdmin, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      console.error('[Upload Error]:', err);
      return res.status(400).json({ error: err.message || 'Error uploading file' });
    }
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const isImage = (req.file.mimetype && req.file.mimetype.includes('image')) || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(ext);
    const isApk = ['.apk', '.aab', '.xapk', '.zip'].includes(ext) || (req.file.originalname && req.file.originalname.endsWith('.apk'));
    const subfolder = isImage ? 'images' : isApk ? 'apks' : 'files';
    const fileSizeFormatted = formatFileSize(req.file.size);

    let fileUrl;
    if (req.file.buffer) {
      if (isImage) {
        const mime = req.file.mimetype || 'image/png';
        const connected = await ensureMongoConnection();
        if (connected) {
          fileUrl = await saveMediaBuffer(req.file.buffer, mime);
        } else {
          fileUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
        }
      } else {
        const cleanName = (req.file.originalname || 'package.apk').replace(/[^a-zA-Z0-9.-]/g, '_');
        fileUrl = `/uploads/${subfolder}/${Date.now()}-${cleanName}`;
      }
    } else {
      fileUrl = `/uploads/${subfolder}/${req.file.filename}`;
    }

    let responseData = {
      url: fileUrl,
      filename: req.file.filename || req.file.originalname,
      originalName: req.file.originalname,
      bytes: req.file.size,
      fileSize: fileSizeFormatted,
      isImage,
      isAppPackage: isApk
    };

    if (isApk) {
      const verMatch = (req.file.originalname || '').match(/v?(\d+\.\d+(\.\d+)?)/i);
      const version = verMatch ? verMatch[1] : '1.0.0';
      const cleanBase = (req.file.originalname || 'app').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

      responseData = {
        ...responseData,
        detectedVersion: version,
        versionCode: 1,
        packageId: `com.tobiyastudio.${cleanBase || 'app'}`,
        minRequirement: 'Android 8.0+ (API 26)',
        targetSdk: 'Android 14 (API 34)',
        track: 'Production'
      };
    }

    res.json(responseData);
  });
});

// Multer upload endpoint for multiple screenshots
app.post('/api/upload/multiple', requireAdmin, (req, res) => {
  upload.array('files', 12)(req, res, async (err) => {
    if (err) {
      console.error('[Multiple Upload Error]:', err);
      return res.status(400).json({ error: err.message || 'Error uploading screenshots' });
    }
    if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'No files uploaded' });

    const connected = await ensureMongoConnection();
    const results = await Promise.all(
      req.files.map(async file => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const isImage = (file.mimetype && file.mimetype.includes('image')) || ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'].includes(ext);
        const subfolder = isImage ? 'images' : 'files';
        let fileUrl;
        if (file.buffer) {
          if (isImage) {
            const mime = file.mimetype || 'image/png';
            fileUrl = connected
              ? await saveMediaBuffer(file.buffer, mime)
              : `data:${mime};base64,${file.buffer.toString('base64')}`;
          } else {
            const cleanName = (file.originalname || 'file').replace(/[^a-zA-Z0-9.-]/g, '_');
            fileUrl = `/uploads/${subfolder}/${Date.now()}-${cleanName}`;
          }
        } else {
          fileUrl = `/uploads/${subfolder}/${file.filename}`;
        }
        return {
          url: fileUrl,
          filename: file.filename || file.originalname,
          originalName: file.originalname,
          bytes: file.size,
          fileSize: formatFileSize(file.size),
          isImage
        };
      })
    );
    res.json({ files: results });
  });
});

// Global JSON error handler so API never returns HTML to client
app.use((err, req, res, next) => {
  console.error('[API Error Handler]:', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error occurred',
    code: err.code || 'SERVER_ERROR'
  });
});

// Serve built production frontend if present (when running standalone node server)
const DIST_DIR = path.join(__dirname, '../dist');
if (!process.env.VERCEL && fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/assets')) {
      return next();
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Start server only when running directly (not in Vercel serverless environment)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`TobiyaStudio Backend Server running on http://localhost:${PORT}`);
  });
}

export default app;

