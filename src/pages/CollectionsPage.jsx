import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const FALLBACK_ICON = '/assets/icons/kpi-tracker.svg';

function ListSkeleton() {
  return (
    <div className="card-grid" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map(i => <div key={i} className="skeleton skeleton-card" />)}
    </div>
  );
}

export default function CollectionsPage() {
  const { slug } = useParams();
  const [collections, setCollections] = useState([]);
  const [current, setCurrent] = useState(null);
  const [status, setStatus] = useState('loading');

  useDocumentTitle(slug ? (current ? current.name : status === 'missing' ? 'Collection not found' : 'Collection') : 'Collections');

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    fetch(slug ? `/api/collections/${encodeURIComponent(slug)}` : '/api/collections')
      .then(res => {
        if (res.status === 404) throw Object.assign(new Error(), { missing: true });
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(data => {
        if (!alive) return;
        if (slug) {
          setCurrent({ ...data.collection, products: data.products || [] });
        } else {
          setCollections((data.collections || []).filter(c => (c.products || []).length > 0));
          setCurrent(null);
        }
        setStatus('ready');
      })
      .catch(err => { if (alive) setStatus(err.missing ? 'missing' : 'error'); });
    return () => { alive = false; };
  }, [slug]);

  if (slug) {
    return (
      <div className="container catalog">
        <Link to="/collections" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> All collections</Link>
        {status === 'loading' && <ListSkeleton />}
        {status === 'missing' && (
          <div className="empty-state">
            <h1 className="catalog-title">Collection not found</h1>
            <p>It may have been renamed or removed.</p>
          </div>
        )}
        {status === 'error' && (
          <div className="empty-state">
            <p>This collection didn't load. Check your connection and try again.</p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
        {status === 'ready' && current && (
          <>
            <header className="catalog-head">
              <h1 className="catalog-title">{current.name}</h1>
              {current.description && <p className="catalog-lead">{current.description}</p>}
            </header>
            {current.products.length > 0 ? (
              <div className="card-grid">
                {current.products.map(p => <ProductCard key={p.id} product={p} />)}
              </div>
            ) : (
              <div className="empty-state">
                <p>No apps in this collection yet.</p>
                <Link to="/explore" className="btn btn-primary">Browse all apps</Link>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="container catalog">
      <header className="catalog-head">
        <h1 className="catalog-title">Collections</h1>
        <p className="catalog-lead">Apps grouped by what they help you do.</p>
      </header>

      {status === 'loading' && <ListSkeleton />}
      {status === 'error' && (
        <div className="empty-state">
          <p>Collections didn't load. Check your connection and try again.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
        </div>
      )}
      {status === 'ready' && collections.length === 0 && (
        <div className="empty-state">
          <p>No collections yet.</p>
          <Link to="/explore" className="btn btn-primary">Browse all apps</Link>
        </div>
      )}
      {status === 'ready' && collections.length > 0 && (
        <ul className="collection-list">
          {collections.map(c => (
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
      )}
    </div>
  );
}
