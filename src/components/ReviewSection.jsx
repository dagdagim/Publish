import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const STAR_WORDS = { 1: 'Poor', 2: 'Fair', 3: 'Okay', 4: 'Good', 5: 'Excellent' };

export function formatReviewDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Stars({ value, size = 14 }) {
  return (
    <span className="stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map(s => (
        <Star key={s} size={size} fill={s <= value ? 'currentColor' : 'none'} className={s <= value ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export default function ReviewSection({ product, initialReviews, onRatingUpdated }) {
  const { isAuthenticated, token, user, openAuthModal } = useAuth();
  const [reviews, setReviews] = useState(initialReviews || []);
  const [loading, setLoading] = useState(!initialReviews);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [posted, setPosted] = useState(false);

  useEffect(() => {
    if (initialReviews) {
      setReviews(initialReviews);
      setLoading(false);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    fetch(`/api/products/${encodeURIComponent(product.id)}/reviews`)
      .then(res => (res.ok ? res.json() : { reviews: [] }))
      .then(data => { if (alive) setReviews(data.reviews || []); })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [product.id, initialReviews]);

  const total = reviews.length;
  const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviews.forEach(r => {
    const s = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
    if (s) counts[s] += 1;
  });
  const average = total ? reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total : 0;
  const alreadyReviewed = Boolean(user && reviews.some(r => r.userId && r.userId === user.id));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!rating) { setError('Choose how many stars to give.'); return; }
    if (!comment.trim()) { setError('Write a few words about the app.'); return; }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rating, comment: comment.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        openAuthModal({ prompt: 'Your session ended. Sign in again to post your review.' });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Your review could not be posted. Try again.');
      setReviews(prev => [data.review, ...prev]);
      setComment('');
      setRating(0);
      setPosted(true);
      if (onRatingUpdated) onRatingUpdated(data.rating, data.reviewCount);
    } catch (err) {
      setError(err.message || 'Your review could not be posted. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const shown = hover || rating;

  return (
    <section className="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="pd-h2">Ratings and reviews</h2>

      {total > 0 ? (
        <div className="reviews-summary">
          <div className="reviews-score">
            <span className="reviews-average">{average.toFixed(1)}</span>
            <Stars value={Math.round(average)} size={16} />
            <span className="reviews-total">{total} {total === 1 ? 'review' : 'reviews'}</span>
          </div>
          <dl className="reviews-bars">
            {[5, 4, 3, 2, 1].map(s => (
              <div key={s} className="reviews-bar">
                <dt>{s} <span className="sr-only">stars</span></dt>
                <dd>
                  <span className="reviews-track"><span style={{ width: `${total ? (counts[s] / total) * 100 : 0}%` }} /></span>
                  <span className="reviews-count">{counts[s]}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : !loading && (
        <p className="reviews-empty">No reviews yet. If you've used {product.name}, tell others what you think.</p>
      )}

      {!isAuthenticated ? (
        <div className="reviews-signin">
          <p>Sign in with Google to rate {product.name}.</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => openAuthModal({ prompt: `Sign in with Google to review ${product.name}.` })}
          >
            Sign in to review
          </button>
        </div>
      ) : posted || alreadyReviewed ? (
        <p className="reviews-thanks" role="status">
          {posted ? 'Thanks, your review is posted.' : 'You have reviewed this app.'}
        </p>
      ) : (
        <form className="review-form" onSubmit={submit} noValidate>
          <fieldset className="review-stars">
            <legend>Your rating</legend>
            <div className="review-stars-row" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map(s => (
                <button
                  key={s}
                  type="button"
                  className={`review-star ${s <= shown ? 'is-on' : ''}`}
                  aria-label={`Rate ${s} ${s === 1 ? 'star' : 'stars'}`}
                  aria-pressed={rating === s}
                  onClick={() => setRating(s)}
                  onMouseEnter={() => setHover(s)}
                >
                  <Star size={26} fill={s <= shown ? 'currentColor' : 'none'} />
                </button>
              ))}
              <span className="review-star-word" aria-live="polite">{shown ? STAR_WORDS[shown] : ''}</span>
            </div>
          </fieldset>
          <label className="review-label" htmlFor="review-text">Your review</label>
          <textarea
            id="review-text"
            rows={3}
            maxLength={1500}
            className="input-control"
            placeholder="What worked well? What could be better?"
            value={comment}
            onChange={e => setComment(e.target.value)}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="review-actions">
            <span className="review-as">Posting as {user?.name || 'you'}</span>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Posting…' : 'Post review'}
            </button>
          </div>
        </form>
      )}

      {total > 0 && (
        <ul className="review-list">
          {reviews.map(r => (
            <li key={r.id} className="review-item">
              <div className="review-head">
                <span className="review-avatar" aria-hidden="true">
                  {(r.userAvatar || r.userName?.[0] || 'U').slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <p className="review-name">{r.userName}</p>
                  <p className="review-meta">
                    <Stars value={Math.round(Number(r.rating) || 0)} size={12} />
                    <span className="sr-only">{r.rating} out of 5 stars, </span>
                    <time dateTime={r.date}>{formatReviewDate(r.date)}</time>
                  </p>
                </div>
              </div>
              <p className="review-text">{r.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
