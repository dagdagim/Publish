import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const WISHLIST_KEY = 'tobiyastudio_wishlist';

function readSaved() {
  try { return JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]'); } catch { return []; }
}

export default function WishlistPage() {
  const [saved, setSaved] = useState(readSaved);
  useDocumentTitle('Saved apps');

  useEffect(() => {
    const sync = () => setSaved(readSaved());
    window.addEventListener('wishlist-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('wishlist-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const clearAll = () => {
    if (!window.confirm('Remove all saved apps?')) return;
    localStorage.removeItem(WISHLIST_KEY);
    window.dispatchEvent(new Event('wishlist-updated'));
  };

  return (
    <div className="container catalog">
      <header className="catalog-head catalog-head-row">
        <div>
          <h1 className="catalog-title">Saved apps</h1>
          <p className="catalog-lead">
            {saved.length
              ? `${saved.length} ${saved.length === 1 ? 'app' : 'apps'}, saved on this device.`
              : 'Tap the heart on any app to keep it here. Saved apps stay on this device.'}
          </p>
        </div>
        {saved.length > 0 && (
          <button type="button" className="btn btn-outline" onClick={clearAll}>Remove all</button>
        )}
      </header>

      {saved.length > 0 ? (
        <div className="card-grid">
          {saved.map(app => <ProductCard key={app.id} product={app} />)}
        </div>
      ) : (
        <div className="empty-state">
          <Link to="/explore" className="btn btn-primary">Browse apps</Link>
        </div>
      )}
    </div>
  );
}
