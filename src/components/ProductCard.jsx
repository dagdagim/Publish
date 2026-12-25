import React, { useState, useEffect } from 'react';
import { Star, Download, ExternalLink, Heart } from 'lucide-react';
import { useAppActions } from '../hooks/useAppActions';

const WISHLIST_KEY = 'tobiyastudio_wishlist';

export function formatCount(num) {
  if (!num) return null;
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

export function reviewLabel(count) {
  return `${count} ${count === 1 ? 'review' : 'reviews'}`;
}

/**
 * App card. Tapping anywhere on the card opens the app's page (visitors sign in first).
 * "Get" downloads the APK straight away; "Open" opens a web app in a new tab.
 */
export default function ProductCard({ product }) {
  const { openApp, getApp } = useAppActions();
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    const check = () => {
      try {
        const list = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
        setIsSaved(Boolean(product) && list.some(item => item.id === product.id));
      } catch {
        setIsSaved(false);
      }
    };
    check();
    window.addEventListener('wishlist-updated', check);
    return () => window.removeEventListener('wishlist-updated', check);
  }, [product?.id]);

  if (!product) return null;

  const toggleSaved = (e) => {
    e.stopPropagation();
    try {
      let list = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
      list = isSaved ? list.filter(item => item.id !== product.id) : [...list, product];
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(list));
      setIsSaved(!isSaved);
      window.dispatchEvent(new Event('wishlist-updated'));
    } catch (err) {
      console.error(err);
    }
  };

  const isWeb = product.isWebApp || product.platform === 'Web';
  const downloads = formatCount(product.downloadCount);
  const hasRating = Number(product.reviewCount) > 0 && Number(product.rating) > 0;

  return (
    <article
      className="app-card"
      id={`product-card-${product.slug}`}
      onClick={() => openApp(product)}
    >
      <div className="app-card-head">
        <img
          className="app-card-icon"
          src={product.icon}
          alt=""
          loading="lazy"
          decoding="async"
          width="56"
          height="56"
          onError={(e) => { e.currentTarget.src = '/assets/icons/kpi-tracker.svg'; }}
        />
        <div className="app-card-titles">
          <h3 className="app-card-name">
            <a
              href={`/product/${product.slug}`}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); openApp(product); }}
            >
              {product.name}
            </a>
          </h3>
          <p className="app-card-kind">
            {product.category}
            <span className="app-card-platform">{isWeb ? 'Web app' : 'Android'}</span>
          </p>
        </div>
        <button
          type="button"
          className={`app-card-save${isSaved ? ' is-saved' : ''}`}
          onClick={toggleSaved}
          aria-label={isSaved ? `Remove ${product.name} from saved` : `Save ${product.name}`}
          aria-pressed={isSaved}
        >
          <Heart size={16} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      </div>

      {product.shortDescription && <p className="app-card-desc">{product.shortDescription}</p>}

      <div className="app-card-foot">
        <div className="app-card-stats">
          {hasRating && (
            <span className="app-card-rating" aria-label={`Rated ${Number(product.rating).toFixed(1)} from ${reviewLabel(product.reviewCount)}`}>
              <Star size={14} fill="currentColor" aria-hidden="true" />
              {Number(product.rating).toFixed(1)}
            </span>
          )}
          {downloads && (
            <span className="app-card-downloads" aria-label={`${downloads} downloads`}>
              <Download size={13} aria-hidden="true" /> {downloads}
            </span>
          )}
          {!hasRating && !downloads && <span className="app-card-new">New</span>}
        </div>

        <button
          type="button"
          className="app-card-get"
          onClick={(e) => { e.stopPropagation(); getApp(product); }}
          aria-label={isWeb ? `Open ${product.name}` : `Download ${product.name}${product.fileSize ? `, ${product.fileSize}` : ''}`}
        >
          {isWeb ? (<>Open <ExternalLink size={14} aria-hidden="true" /></>) : (<>Get{product.fileSize && <span className="app-card-size">{product.fileSize}</span>}</>)}
        </button>
      </div>
    </article>
  );
}
