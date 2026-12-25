import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Star, Download, ExternalLink, Heart, Share2, Check, ChevronRight, X } from 'lucide-react';
import ProductCard, { formatCount, reviewLabel } from '../components/ProductCard';
import QRCodeWidget from '../components/QRCodeWidget';
import ReviewSection from '../components/ReviewSection';
import { useAppActions } from '../hooks/useAppActions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { showToast } from '../utils/download';

const WISHLIST_KEY = 'tobiyastudio_wishlist';

function compareVersionNames(a = '', b = '') {
  const pa = String(a).split(/[^0-9]+/).filter(Boolean).map(Number);
  const pb = String(b).split(/[^0-9]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// One entry per version name, newest first.
export function tidyVersions(versions = []) {
  const byName = new Map();
  versions.forEach(v => {
    const key = String(v.version || '').trim();
    if (!key) return;
    const prev = byName.get(key);
    if (!prev || Number(v.versionCode || 0) > Number(prev.versionCode || 0)) byName.set(key, v);
  });
  return [...byName.values()].sort((a, b) => {
    const code = Number(b.versionCode || 0) - Number(a.versionCode || 0);
    return code || compareVersionNames(b.version, a.version);
  });
}

function useSaved(product) {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!product) return undefined;
    const check = () => {
      try {
        const list = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
        setSaved(list.some(item => item.id === product.id));
      } catch { setSaved(false); }
    };
    check();
    window.addEventListener('wishlist-updated', check);
    return () => window.removeEventListener('wishlist-updated', check);
  }, [product?.id]);

  const toggle = () => {
    try {
      let list = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
      list = saved ? list.filter(item => item.id !== product.id) : [...list, product];
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(list));
      setSaved(!saved);
      window.dispatchEvent(new Event('wishlist-updated'));
    } catch { /* storage full or blocked */ }
  };
  return [saved, toggle];
}

function DetailSkeleton() {
  return (
    <div className="container pd" aria-busy="true" aria-label="Loading app">
      <div className="pd-head">
        <div className="skeleton pd-skel-icon" />
        <div style={{ flex: 1 }}>
          <div className="skeleton skeleton-line" style={{ width: '40%', height: 28 }} />
          <div className="skeleton skeleton-line" style={{ width: '70%' }} />
          <div className="skeleton skeleton-line" style={{ width: '30%' }} />
        </div>
      </div>
    </div>
  );
}

export default function ProductDetailPage() {
  const { slug } = useParams();
  const { getApp } = useAppActions();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [shot, setShot] = useState(null);
  const [copied, setCopied] = useState(false);

  const product = data?.product;
  const [saved, toggleSaved] = useSaved(product);
  useDocumentTitle(product ? product.name : status === 'missing' ? 'App not found' : null);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    fetch(`/api/products/${encodeURIComponent(slug)}`)
      .then(res => {
        if (res.status === 404) throw Object.assign(new Error('missing'), { missing: true });
        if (!res.ok) throw new Error('failed');
        return res.json();
      })
      .then(json => { if (alive) { setData(json); setStatus('ready'); window.scrollTo(0, 0); } })
      .catch(err => { if (alive) { setData(null); setStatus(err.missing ? 'missing' : 'error'); } });
    return () => { alive = false; };
  }, [slug]);

  useEffect(() => {
    if (!shot) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setShot(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shot]);

  if (status === 'loading') return <DetailSkeleton />;

  if (status !== 'ready' || !product) {
    const missing = status === 'missing';
    return (
      <div className="container empty-state" style={{ padding: '72px 0' }}>
        <h1 className="catalog-title">{missing ? 'App not found' : "This app didn't load"}</h1>
        <p className="catalog-lead">
          {missing ? 'It may have been removed, or the link has a typo.' : 'Check your connection and try again.'}
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          {!missing && <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>}
          <Link to="/explore" className={`btn ${missing ? 'btn-primary' : 'btn-outline'}`}>Browse all apps</Link>
        </div>
      </div>
    );
  }

  const { versions = [], publisher, related = [] } = data;
  const isWeb = product.isWebApp || product.platform === 'Web';
  const kind = isWeb ? 'web app' : product.isGame ? 'game' : 'app';
  const hasRating = Number(product.reviewCount) > 0 && Number(product.rating) > 0;
  const downloads = formatCount(product.downloadCount);
  const history = tidyVersions(versions);
  const latest = history[0];
  const whatsNew = (latest && latest.releaseNotes) || product.releaseNotes || '';
  const screenshots = (product.screenshots || []).filter(Boolean);
  const features = (product.features || []).filter(f => f && String(f).trim());
  const safety = product.dataSafety;
  const collected = safety?.collectedTypes?.filter(Boolean) || [];
  const publisherSlug = publisher ? publisher.slug : 'tobiyastudio';

  const sections = [
    screenshots.length && ['pd-shots', 'Screenshots'],
    ['pd-about', 'About'],
    whatsNew && ['pd-new', "What's new"],
    ['pd-info', 'Details'],
    ['pd-reviews', 'Reviews']
  ].filter(Boolean);

  const share = async () => {
    const url = `${window.location.origin}/product/${product.slug}`;
    if (navigator.share) {
      try { await navigator.share({ title: product.name, text: product.shortDescription || product.name, url }); } catch { /* cancelled */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast('Link copied.', 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast(url, 'info');
    }
  };

  return (
    <div className="pd">
      <div className="container">
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link to={isWeb ? '/web' : product.isGame ? '/games' : '/apps'}>
            {isWeb ? 'Web apps' : product.isGame ? 'Games' : 'Android apps'}
          </Link>
          <ChevronRight size={14} aria-hidden="true" />
          <Link to={`/explore?category=${encodeURIComponent(product.category || '')}`}>{product.category}</Link>
        </nav>

        <header className="pd-head">
          <img
            className="pd-icon"
            src={product.icon}
            alt=""
            width="112"
            height="112"
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = '/assets/icons/kpi-tracker.svg'; }}
          />
          <div className="pd-id">
            <h1 className="pd-name">{product.name}</h1>
            <p className="pd-dev">
              <Link to={`/publishers/${publisherSlug}`}>{product.developerName || publisher?.name || 'TobiyaStudio'}</Link>
            </p>
            {product.shortDescription && <p className="pd-short">{product.shortDescription}</p>}

            <dl className="pd-facts">
              {hasRating && (
                <div>
                  <dt>Rating</dt>
                  <dd><Star size={14} fill="currentColor" aria-hidden="true" className="pd-star" /> {Number(product.rating).toFixed(1)} <span className="pd-fact-sub">({reviewLabel(product.reviewCount)})</span></dd>
                </div>
              )}
              {downloads && (<div><dt>Downloads</dt><dd>{downloads}</dd></div>)}
              <div><dt>Type</dt><dd>{isWeb ? 'Web app' : 'Android'}</dd></div>
              {!isWeb && product.fileSize && (<div><dt>Size</dt><dd>{product.fileSize}</dd></div>)}
              {product.version && (<div><dt>Version</dt><dd>{product.version}</dd></div>)}
            </dl>
          </div>

          <div className="pd-cta">
            <button type="button" className="btn btn-primary btn-lg pd-get" onClick={() => getApp(product)}>
              {isWeb
                ? (<>Open {product.name.length > 18 ? 'web app' : product.name} <ExternalLink size={17} aria-hidden="true" /></>)
                : (<><Download size={18} aria-hidden="true" /> Download{product.fileSize && <span className="pd-get-size">{product.fileSize}</span>}</>)}
            </button>
            <div className="pd-cta-row">
              <button
                type="button"
                className={`btn btn-outline pd-icon-btn${saved ? ' is-saved' : ''}`}
                onClick={toggleSaved}
                aria-pressed={saved}
              >
                <Heart size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" /> {saved ? 'Saved' : 'Save'}
              </button>
              <button type="button" className="btn btn-outline pd-icon-btn" onClick={share}>
                {copied ? <Check size={17} aria-hidden="true" /> : <Share2 size={17} aria-hidden="true" />} Share
              </button>
            </div>
            {!isWeb && <p className="pd-cta-note">Free. Sign in with Google to download.</p>}
          </div>
        </header>
      </div>

      {sections.length > 2 && (
        <div className="pd-jump">
          <nav className="container pd-jump-row" aria-label="On this page">
            {sections.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="pd-jump-link">{label}</a>
            ))}
          </nav>
        </div>
      )}

      <div className="container pd-body">
        <div className="pd-main">
          {screenshots.length > 0 && (
            <section id="pd-shots" className="pd-section" aria-label="Screenshots">
              <div className="pd-shots">
                {screenshots.map((src, i) => (
                  <button key={src + i} type="button" className="pd-shot" onClick={() => setShot(src)} aria-label={`Enlarge screenshot ${i + 1} of ${screenshots.length}`}>
                    <img
                      src={src}
                      alt=""
                      loading={i < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }}
                    />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section id="pd-about" className="pd-section">
            <h2 className="pd-h2">About this {kind}</h2>
            <p className="pd-prose">{product.description || product.shortDescription}</p>
            {features.length > 0 && (
              <ul className="pd-features">
                {features.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            )}
          </section>

          {whatsNew && (
            <section id="pd-new" className="pd-section">
              <h2 className="pd-h2">What's new</h2>
              {latest && (
                <p className="pd-version-line">
                  Version {latest.version}{latest.releaseDate ? `, ${latest.releaseDate}` : ''}
                </p>
              )}
              <p className="pd-prose">{whatsNew}</p>

              {history.length > 1 && (
                <details className="pd-history">
                  <summary>Earlier versions ({history.length - 1})</summary>
                  <ol>
                    {history.slice(1).map(v => (
                      <li key={v.id || v.version}>
                        <p className="pd-history-head">
                          <strong>{v.version}</strong>
                          {v.releaseDate && <span>{v.releaseDate}</span>}
                        </p>
                        {v.releaseNotes && <p className="pd-history-notes">{v.releaseNotes}</p>}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </section>
          )}

          {(collected.length > 0 || safety?.encryptedInTransit || safety?.deletionRequested) && (
            <section className="pd-section">
              <h2 className="pd-h2">Data and privacy</h2>
              <p className="pd-muted">What the developer says about this {kind}:</p>
              <ul className="pd-safety">
                {collected.length > 0 && <li><strong>Data it may use:</strong> {collected.join(', ')}</li>}
                {safety?.encryptedInTransit && <li>Data is sent over an encrypted connection.</li>}
                {safety?.deletionRequested && <li>You can ask the developer to delete your data.</li>}
              </ul>
            </section>
          )}

          <div id="pd-reviews" className="pd-section">
            <ReviewSection
              product={product}
              initialReviews={data.reviews}
              onRatingUpdated={(rating, reviewCount) => {
                setData(prev => (prev ? { ...prev, product: { ...prev.product, rating, reviewCount } } : prev));
              }}
            />
          </div>
        </div>

        <aside className="pd-side">
          <section id="pd-info" className="pd-panel">
            <h2 className="pd-h3">Details</h2>
            <dl className="pd-info">
              {product.version && (<div><dt>Version</dt><dd>{product.version}</dd></div>)}
              {product.updatedDate && (<div><dt>Updated</dt><dd>{product.updatedDate}</dd></div>)}
              {product.minRequirement && (<div><dt>{isWeb ? 'Works on' : 'Requires'}</dt><dd>{product.minRequirement}</dd></div>)}
              {product.category && (<div><dt>Category</dt><dd>{product.category}</dd></div>)}
              {product.contentRating && (<div><dt>Content rating</dt><dd>{product.contentRating}</dd></div>)}
              {!isWeb && product.packageId && (<div><dt>Package</dt><dd className="pd-mono">{product.packageId}</dd></div>)}
              {product.privacyPolicyUrl && (
                <div><dt>Privacy</dt><dd><a href={product.privacyPolicyUrl} target="_blank" rel="noopener noreferrer">Privacy policy</a></dd></div>
              )}
            </dl>
          </section>

          {!isWeb && <QRCodeWidget product={product} />}

          <section className="pd-panel pd-dev-card">
            <img src={publisher?.avatar || '/assets/publishers/tobiyastudio.svg'} alt="" width="44" height="44" />
            <div>
              <h2 className="pd-h3">{publisher?.name || product.developerName}</h2>
              {publisher?.tagline && <p className="pd-muted">{publisher.tagline}</p>}
              <Link to={`/publishers/${publisherSlug}`} className="text-link">All apps by this developer</Link>
            </div>
          </section>
        </aside>
      </div>

      {related.length > 0 && (
        <section className="container section" aria-labelledby="related-title">
          <div className="section-head">
            <h2 id="related-title" className="section-title">More like this</h2>
          </div>
          <div className="card-grid">
            {related.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}

      {shot && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Screenshot" onClick={() => setShot(null)}>
          <button type="button" className="lightbox-close" onClick={() => setShot(null)} aria-label="Close" autoFocus>
            <X size={22} aria-hidden="true" />
          </button>
          <img src={shot} alt={`${product.name} screenshot`} onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
