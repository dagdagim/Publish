import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const FILTERS = [
  ['all', 'All'],
  ['apps', 'Android apps'],
  ['web', 'Web apps'],
  ['games', 'Games']
];

function matches(p, f) {
  const isWeb = p.isWebApp || p.platform === 'Web';
  if (f === 'apps') return !isWeb && !p.isGame;
  if (f === 'web') return isWeb;
  if (f === 'games') return p.isGame;
  return true;
}

export default function PublisherPage() {
  const { slug } = useParams();
  const publisherSlug = slug || 'tobiyastudio';
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [filter, setFilter] = useState('all');

  useDocumentTitle(data?.publisher?.name || (status === 'missing' ? 'Developer not found' : null));

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    fetch(`/api/publishers/${encodeURIComponent(publisherSlug)}`)
      .then(res => {
        if (res.status === 404) throw Object.assign(new Error(), { missing: true });
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(json => { if (alive) { setData(json); setStatus('ready'); } })
      .catch(err => { if (alive) setStatus(err.missing ? 'missing' : 'error'); });
    return () => { alive = false; };
  }, [publisherSlug]);

  if (status === 'loading') {
    return (
      <div className="container catalog" aria-busy="true">
        <div className="skeleton skeleton-line" style={{ width: '30%', height: 32 }} />
        <div className="card-grid">{[0, 1, 2].map(i => <div key={i} className="skeleton skeleton-card" />)}</div>
      </div>
    );
  }

  if (status !== 'ready' || !data?.publisher) {
    return (
      <div className="container empty-state not-found">
        <h1 className="catalog-title">{status === 'missing' ? 'Developer not found' : "This page didn't load"}</h1>
        <p className="catalog-lead">{status === 'missing' ? 'The link may be old.' : 'Check your connection and try again.'}</p>
        <Link to="/" className="btn btn-primary">Go to the home page</Link>
      </div>
    );
  }

  const { publisher, products = [] } = data;
  const available = FILTERS.filter(([f]) => f === 'all' || products.some(p => matches(p, f)));
  const shown = products.filter(p => matches(p, filter));

  return (
    <div className="container catalog">
      <header className="publisher-head">
        <img src={publisher.avatar} alt="" width="88" height="88" className="publisher-avatar" />
        <div>
          <h1 className="catalog-title">{publisher.name}</h1>
          {publisher.tagline && <p className="catalog-lead">{publisher.tagline}</p>}
          <p className="publisher-count">{products.length} {products.length === 1 ? 'app' : 'apps'} on TobiyaStudio</p>
        </div>
      </header>

      {available.length > 2 && (
        <div className="pill-row" role="group" aria-label="Show">
          {available.map(([f, label]) => (
            <button
              key={f}
              type="button"
              className={`pill${filter === f ? ' is-active' : ''}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {label} <span className="pill-count">{products.filter(p => matches(p, f)).length}</span>
            </button>
          ))}
        </div>
      )}

      {shown.length > 0 ? (
        <div className="card-grid">
          {shown.map(p => <ProductCard key={p.id} product={p} />)}
        </div>
      ) : (
        <div className="empty-state"><p>No apps here yet.</p></div>
      )}
    </div>
  );
}
