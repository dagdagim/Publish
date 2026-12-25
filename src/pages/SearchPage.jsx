import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const KINDS = [
  ['all', 'Everything'],
  ['android', 'Android apps'],
  ['web', 'Web apps'],
  ['games', 'Games']
];

function matchesKind(p, kind) {
  const isWeb = p.isWebApp || p.platform === 'Web';
  if (kind === 'android') return !isWeb;
  if (kind === 'web') return isWeb;
  if (kind === 'games') return p.isGame || /game/i.test(p.category || '');
  return true;
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const kind = params.get('type') || 'all';
  const [draft, setDraft] = useState(q);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('idle');

  useDocumentTitle(q ? `Results for “${q}”` : 'Search');
  useEffect(() => { setDraft(q); }, [q]);

  useEffect(() => {
    if (!q) { setResults([]); setStatus('idle'); return undefined; }
    let alive = true;
    setStatus('loading');
    fetch(`/api/products?search=${encodeURIComponent(q)}&limit=200`)
      .then(res => { if (!res.ok) throw new Error(); return res.json(); })
      .then(data => { if (alive) { setResults(data.products || []); setStatus('ready'); } })
      .catch(() => { if (alive) setStatus('error'); });
    return () => { alive = false; };
  }, [q]);

  const update = (next) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => { if (v && v !== 'all') p.set(k, v); else p.delete(k); });
    setParams(p);
  };

  const shown = results.filter(p => matchesKind(p, kind));
  const counts = Object.fromEntries(KINDS.map(([k]) => [k, results.filter(p => matchesKind(p, k)).length]));

  return (
    <div className="container catalog">
      <header className="catalog-head">
        <h1 className="catalog-title">{q ? <>Results for “{q}”</> : 'Search'}</h1>
        <form
          className="catalog-search search-page-form"
          role="search"
          onSubmit={(e) => { e.preventDefault(); update({ q: draft.trim() }); }}
        >
          <Search size={18} aria-hidden="true" />
          <label htmlFor="search-page-input" className="sr-only">Search apps</label>
          <input
            id="search-page-input"
            type="search"
            value={draft}
            placeholder="App name, category or what it does"
            onChange={e => setDraft(e.target.value)}
            autoFocus={!q}
          />
          {draft && (
            <button type="button" className="catalog-search-clear" aria-label="Clear search" onClick={() => { setDraft(''); update({ q: '' }); }}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
          <button type="submit" className="btn btn-primary">Search</button>
        </form>
      </header>

      {q && status === 'ready' && results.length > 0 && (
        <div className="pill-row" role="group" aria-label="Show">
          {KINDS.filter(([k]) => k === 'all' || counts[k] > 0).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`pill${kind === k ? ' is-active' : ''}`}
              aria-pressed={kind === k}
              onClick={() => update({ type: k })}
            >
              {label} <span className="pill-count">{counts[k]}</span>
            </button>
          ))}
        </div>
      )}

      {status === 'idle' && (
        <p className="catalog-lead">Search every Android app and web app on TobiyaStudio, or <Link to="/explore" className="text-link">browse them all</Link>.</p>
      )}

      {status === 'loading' && (
        <div className="card-grid" aria-busy="true" aria-label="Searching">
          {[0, 1, 2].map(i => <div key={i} className="skeleton skeleton-card" />)}
        </div>
      )}

      {status === 'error' && (
        <div className="empty-state">
          <p>Search didn't work. Check your connection and try again.</p>
          <button type="button" className="btn btn-primary" onClick={() => update({ q })}>Try again</button>
        </div>
      )}

      {status === 'ready' && shown.length > 0 && (
        <>
          <p className="catalog-count" role="status">{shown.length} {shown.length === 1 ? 'app' : 'apps'}</p>
          <div className="card-grid">
            {shown.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        </>
      )}

      {status === 'ready' && shown.length === 0 && (
        <div className="empty-state">
          <h2 className="section-title">Nothing matches “{q}”</h2>
          <p>Check the spelling, try a shorter word, or browse all apps.</p>
          <Link to="/explore" className="btn btn-primary">Browse all apps</Link>
        </div>
      )}
    </div>
  );
}
