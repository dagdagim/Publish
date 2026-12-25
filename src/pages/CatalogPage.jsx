import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, Download, Star } from 'lucide-react';
import ProductCard, { formatCount } from '../components/ProductCard';
import { useAppActions } from '../hooks/useAppActions';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const KINDS = {
  all: {
    title: 'All apps',
    lead: 'Every Android app, web app and game on TobiyaStudio.',
    match: () => true
  },
  android: {
    title: 'Android apps',
    lead: 'Download the APK, open it on your phone, and allow the install when Android asks. You sign in once with Google.',
    match: (p) => !isWeb(p) && !isGame(p)
  },
  web: {
    title: 'Web apps',
    lead: 'These run in your browser. Nothing to install: tap Open.',
    match: (p) => isWeb(p) && !isGame(p)
  },
  games: {
    title: 'Games',
    lead: 'Games you can download or play in the browser.',
    match: (p) => isGame(p)
  }
};

function isWeb(p) {
  return Boolean(p.isWebApp) || p.platform === 'Web';
}
function isGame(p) {
  return Boolean(p.isGame) || String(p.category || '').toLowerCase() === 'games';
}
function sizeInMB(size) {
  const m = String(size || '').match(/([\d.]+)\s*(GB|MB|KB)/i);
  if (!m) return Infinity;
  const v = parseFloat(m[1]);
  return m[2].toUpperCase() === 'GB' ? v * 1024 : m[2].toUpperCase() === 'KB' ? v / 1024 : v;
}

const SORTS = [
  { id: 'popular', label: 'Most downloaded' },
  { id: 'newest', label: 'Newest' },
  { id: 'rating', label: 'Top rated' },
  { id: 'size', label: 'Smallest download' }
];

// Ranked list only makes sense once there are enough apps to rank
const CHART_MIN_APPS = 8;

export default function CatalogPage({ kind = 'all' }) {
  const config = KINDS[kind] || KINDS.all;
  useDocumentTitle(config.title);
  const { openApp } = useAppActions();

  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [params] = useSearchParams();
  const [category, setCategory] = useState(() => params.get('category') || 'All');
  const [sort, setSort] = useState('popular');
  const [query, setQuery] = useState('');

  const load = () => {
    setStatus('loading');
    fetch('/api/products?limit=200')
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(res.statusText))))
      .then(data => {
        setProducts(data.products || []);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  };

  useEffect(load, []);

  const inKind = useMemo(() => products.filter(config.match), [products, config]);

  // Only categories that actually have apps
  const categories = useMemo(() => {
    const counts = new Map();
    inKind.forEach(p => counts.set(p.category, (counts.get(p.category) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [inKind]);

  const hasRatings = inKind.some(p => Number(p.reviewCount) > 0);
  const hasSizes = inKind.some(p => Number.isFinite(sizeInMB(p.fileSize)));

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = inKind.filter(p => category === 'All' || p.category === category);
    if (q) {
      list = list.filter(p => [p.name, p.shortDescription, p.category, p.developerName]
        .some(v => String(v || '').toLowerCase().includes(q)));
    }
    const sorted = [...list];
    if (sort === 'popular') sorted.sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0));
    if (sort === 'newest') sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    if (sort === 'rating') sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviewCount || 0) - (a.reviewCount || 0));
    if (sort === 'size') sorted.sort((a, b) => sizeInMB(a.fileSize) - sizeInMB(b.fileSize));
    return sorted;
  }, [inKind, category, sort, query]);

  const chart = useMemo(
    () => (inKind.length >= CHART_MIN_APPS
      ? [...inKind].sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0)).slice(0, 5)
      : []),
    [inKind]
  );

  return (
    <div className="catalog">
      <header className="catalog-head container">
        <nav className="catalog-switch" aria-label="Catalog sections">
          <Link to="/explore" className={kind === 'all' ? 'is-active' : ''} aria-current={kind === 'all' ? 'page' : undefined}>All</Link>
          <Link to="/apps" className={kind === 'android' ? 'is-active' : ''} aria-current={kind === 'android' ? 'page' : undefined}>Android</Link>
          <Link to="/web" className={kind === 'web' ? 'is-active' : ''} aria-current={kind === 'web' ? 'page' : undefined}>Web apps</Link>
          <Link to="/games" className={kind === 'games' ? 'is-active' : ''} aria-current={kind === 'games' ? 'page' : undefined}>Games</Link>
        </nav>
        <h1 className="catalog-title">{config.title}</h1>
        <p className="catalog-lead">{config.lead}</p>
      </header>

      <div className="container">
        <div className="catalog-tools">
          <label className="catalog-search">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search {config.title.toLowerCase()}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${config.title.toLowerCase()}`}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </label>
          <label className="catalog-sort">
            <span>Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.filter(s => (s.id !== 'rating' || hasRatings) && (s.id !== 'size' || hasSizes)).map(s => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {categories.length > 1 && (
          <div className="pill-row" role="group" aria-label="Filter by category">
            <button type="button" className={`pill${category === 'All' ? ' is-active' : ''}`} aria-pressed={category === 'All'} onClick={() => setCategory('All')}>
              All <span className="pill-count">{inKind.length}</span>
            </button>
            {categories.map(([name, count]) => (
              <button key={name} type="button" className={`pill${category === name ? ' is-active' : ''}`} aria-pressed={category === name} onClick={() => setCategory(name)}>
                {name} <span className="pill-count">{count}</span>
              </button>
            ))}
          </div>
        )}

        {chart.length > 0 && category === 'All' && !query && (
          <section className="chart" aria-labelledby="chart-title">
            <h2 id="chart-title" className="section-title">Most downloaded</h2>
            <ol className="chart-list">
              {chart.map((p, i) => (
                <li key={p.id}>
                  <button type="button" className="chart-row" onClick={() => openApp(p)}>
                    <span className="chart-rank">{i + 1}</span>
                    <img src={p.icon} alt="" width="44" height="44" loading="lazy" />
                    <span className="chart-name">{p.name}<small>{p.category}</small></span>
                    <span className="chart-stat">
                      {Number(p.reviewCount) > 0 && <><Star size={13} fill="currentColor" aria-hidden="true" /> {Number(p.rating).toFixed(1)}</>}
                      {formatCount(p.downloadCount) && <><Download size={13} aria-hidden="true" /> {formatCount(p.downloadCount)}</>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}

        {status === 'loading' && (
          <div className="card-grid" aria-busy="true" aria-label="Loading apps">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="app-card is-skeleton skeleton" />)}
          </div>
        )}

        {status === 'error' && (
          <div className="empty-state" role="alert">
            <h2>Couldn't load the apps</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className="btn btn-primary" onClick={load}>Try again</button>
          </div>
        )}

        {status === 'ready' && visible.length > 0 && (
          <>
            <p className="catalog-count" aria-live="polite">
              {visible.length} {visible.length === 1 ? 'app' : 'apps'}{category !== 'All' ? ` in ${category}` : ''}
            </p>
            <div className="card-grid">
              {visible.map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </>
        )}

        {status === 'ready' && visible.length === 0 && (
          <div className="empty-state">
            <h2>{query ? `Nothing matches "${query}"` : 'No apps here yet'}</h2>
            <p>{query ? 'Try a shorter word, or look in all apps.' : 'New apps are added regularly. Have a look at the full catalog meanwhile.'}</p>
            {query
              ? <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>Clear search</button>
              : <Link to="/explore" className="btn btn-secondary">See all apps</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
