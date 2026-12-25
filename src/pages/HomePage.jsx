import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Download, Star, ExternalLink, RefreshCw } from 'lucide-react';
import ProductCard, { formatCount, reviewLabel } from '../components/ProductCard';
import { useAppActions } from '../hooks/useAppActions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const FALLBACK_ICON = '/assets/icons/kpi-tracker.svg';

function isWeb(p) {
  return Boolean(p?.isWebApp) || p?.platform === 'Web';
}

/**
 * The store's one bold moment: real app icons on a slowly turning 3D ring.
 * Pure CSS transforms (no 3D library), paused on hover or focus, and still
 * for visitors who turn off motion.
 */
function IconRing({ apps, onPick }) {
  const items = apps.slice(0, 10);
  if (items.length < 3) return null;
  const step = 360 / items.length;
  return (
    <div className="ring-stage" role="group" aria-label="Apps on TobiyaStudio">
      <div className="ring-tilt">
        <ul className="ring">
          {items.map((p, i) => (
            <li key={p.id} className="ring-slot" style={{ '--a': `${i * step}deg` }}>
              <button type="button" className="ring-face" onClick={() => onPick(p)} aria-label={`Open ${p.name}`}>
                <img
                  src={p.icon || FALLBACK_ICON}
                  alt=""
                  width="76"
                  height="76"
                  decoding="async"
                  onError={(e) => { e.currentTarget.src = FALLBACK_ICON; }}
                />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="ring-floor" aria-hidden="true" />
    </div>
  );
}

function FeaturedApp({ product }) {
  const { openApp, getApp } = useAppActions();
  if (!product) return null;
  const shots = (product.screenshots || []).filter(Boolean).slice(0, 3);
  const hasRating = Number(product.reviewCount) > 0;

  return (
    <section className="featured" aria-labelledby="featured-title">
      <div className="featured-copy">
        <p className="featured-kicker">Featured app</p>
        <div className="featured-id">
          <img src={product.icon || FALLBACK_ICON} alt="" width="64" height="64" onError={(e) => { e.currentTarget.src = FALLBACK_ICON; }} />
          <div>
            <h2 id="featured-title">{product.name}</h2>
            <p className="featured-meta">
              {product.category}
              <span>{isWeb(product) ? 'Web app' : 'Android'}</span>
              {hasRating && <span><Star size={13} fill="currentColor" aria-hidden="true" /> {Number(product.rating).toFixed(1)} ({reviewLabel(product.reviewCount)})</span>}
            </p>
          </div>
        </div>
        {product.shortDescription && <p className="featured-desc">{product.shortDescription}</p>}
        <div className="featured-actions">
          <button type="button" className="btn btn-primary" onClick={() => getApp(product)}>
            {isWeb(product)
              ? <>Open app <ExternalLink size={16} aria-hidden="true" /></>
              : <><Download size={16} aria-hidden="true" /> Get{product.fileSize ? `, ${product.fileSize}` : ''}</>}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => openApp(product)}>
            See details
          </button>
        </div>
      </div>
      {shots.length > 0 && (
        <div className="featured-shots" aria-hidden="true">
          {shots.map((src, i) => (
            <img key={src + i} src={src} alt="" loading="lazy" decoding="async" style={{ '--i': i }} />
          ))}
        </div>
      )}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="container home-skeleton" role="status" aria-label="Loading apps">
      <span className="skeleton home-skeleton-feature" />
      <div className="card-grid">
        {[0, 1, 2, 3].map(i => <div key={i} className="app-card is-skeleton skeleton" />)}
      </div>
    </div>
  );
}

export default function HomePage() {
  useDocumentTitle(null);
  const navigate = useNavigate();
  const { openApp } = useAppActions();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [query, setQuery] = useState('');

  const load = () => {
    setStatus('loading');
    fetch('/api/products/featured')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(res.statusText))))
      .then(json => {
        setData(json);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  };
  useEffect(load, []);

  const sections = useMemo(() => {
    if (!data) return null;
    const featured = data.featuredProduct;
    const all = new Map();
    [...(data.latestReleases || []), ...(data.popularProducts || []), ...(data.featuredList || [])]
      .forEach(p => { if (p && !all.has(p.id)) all.set(p.id, p); });

    // Each app appears once on the page: featured, then new, then most downloaded
    const shown = new Set(featured ? [featured.id] : []);
    const fresh = [...all.values()]
      .filter(p => !shown.has(p.id))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 4);
    fresh.forEach(p => shown.add(p.id));

    const popular = [...all.values()]
      .filter(p => !shown.has(p.id) && Number(p.downloadCount) > 0)
      .sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0))
      .slice(0, 5);

    const categories = (data.categories || [])
      .filter(c => Number(c.appCount) > 0)
      .sort((a, b) => b.appCount - a.appCount);
    const collections = (data.collections || []).filter(c => (c.products || []).length > 0);
    const ringApps = [featured, ...all.values()]
      .filter((p, i, arr) => p && arr.findIndex(x => x && x.id === p.id) === i);
    return { featured, fresh, popular, categories, collections, ringApps };
  }, [data]);

  const submit = (e) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/explore');
  };

  return (
    <div className="home">
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <h1 className="hero-title">Apps from TobiyaStudio, ready to install.</h1>
            <p className="hero-lead">
              Download Android apps straight to your phone, or open web apps in your browser.
              Sign in once with Google and you're set.
            </p>
            <form className="hero-search" onSubmit={submit} role="search">
              <Search size={20} aria-hidden="true" />
              <label htmlFor="hero-search-input" className="sr-only">Search apps</label>
              <input
                id="hero-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or what it does"
              />
              <button type="submit" className="btn btn-primary">Search</button>
            </form>
            <p className="hero-links">
              <Link to="/apps">Android apps</Link>
              <Link to="/web">Web apps</Link>
              <Link to="/games">Games</Link>
            </p>
          </div>
          {sections && <IconRing apps={sections.ringApps} onPick={openApp} />}
        </div>
      </section>

      {status === 'loading' && <HomeSkeleton />}

      {status === 'error' && (
        <div className="container">
          <div className="empty-state" role="alert">
            <h2>Couldn't load the apps</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RefreshCw size={16} aria-hidden="true" /> Try again
            </button>
          </div>
        </div>
      )}

      {status === 'ready' && sections && (
        <>
          {sections.featured && (
            <div className="container">
              <FeaturedApp product={sections.featured} />
            </div>
          )}

          {sections.fresh.length > 0 && (
            <section className="section container" aria-labelledby="fresh-title">
              <div className="section-head">
                <h2 id="fresh-title" className="section-title">New on TobiyaStudio</h2>
                <Link to="/explore" className="section-link">See all apps</Link>
              </div>
              <div className="card-grid">
                {sections.fresh.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            </section>
          )}

          {sections.popular.length > 0 && (
            <section className="section container" aria-labelledby="popular-title">
              <div className="section-head">
                <h2 id="popular-title" className="section-title">Most downloaded</h2>
              </div>
              <ol className="chart-list">
                {sections.popular.map((p, i) => (
                  <li key={p.id}>
                    <button type="button" className="chart-row" onClick={() => openApp(p)}>
                      <span className="chart-rank">{i + 1}</span>
                      <img src={p.icon || FALLBACK_ICON} alt="" width="44" height="44" loading="lazy" />
                      <span className="chart-name">{p.name}<small>{p.shortDescription || p.category}</small></span>
                      <span className="chart-stat"><Download size={13} aria-hidden="true" /> {formatCount(p.downloadCount)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="section container" aria-labelledby="howto-title">
            <div className="howto">
              <h2 id="howto-title" className="section-title">Installing an Android app</h2>
              <ol className="howto-steps">
                <li>
                  <strong>Sign in with Google</strong>
                  <span>One tap, using an account already on your phone.</span>
                </li>
                <li>
                  <strong>Tap Get</strong>
                  <span>The APK file downloads to your phone.</span>
                </li>
                <li>
                  <strong>Open the file and install</strong>
                  <span>If Android asks, allow installs from your browser.</span>
                </li>
              </ol>
            </div>
          </section>

          {sections.categories.length > 0 && (
            <section className="section container" aria-labelledby="cats-title">
              <div className="section-head">
                <h2 id="cats-title" className="section-title">Browse by category</h2>
              </div>
              <div className="pill-row">
                {sections.categories.map(c => (
                  <Link key={c.id} to={`/explore?category=${encodeURIComponent(c.name)}`} className="pill">
                    {c.name} <span className="pill-count">{c.appCount}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {sections.collections.length > 0 && (
            <section className="section container" aria-labelledby="cols-title">
              <div className="section-head">
                <h2 id="cols-title" className="section-title">Collections</h2>
                <Link to="/collections" className="section-link">All collections</Link>
              </div>
              <ul className="collection-list">
                {sections.collections.map(c => (
                  <li key={c.id}>
                    <Link to={`/collections/${c.slug}`} className="collection-row">
                      <span className="collection-icons" aria-hidden="true">
                        {c.products.slice(0, 3).map(p => (
                          <img key={p.id} src={p.icon || FALLBACK_ICON} alt="" width="36" height="36" loading="lazy" />
                        ))}
                      </span>
                      <span className="collection-text">
                        <strong>{c.name}</strong>
                        <small>{c.description}</small>
                      </span>
                      <span className="collection-count">{c.products.length} {c.products.length === 1 ? 'app' : 'apps'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
