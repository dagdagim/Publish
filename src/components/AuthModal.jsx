import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, AlertCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import GoogleSignInButton from './GoogleSignInButton';

/**
 * Sign-in dialog. Google is the only way to sign in or create an account:
 * the visitor picks one of the Google accounts on their device, Google confirms
 * the email, and the server verifies Google's signed token.
 */
export default function AuthModal() {
  const { isAuthModalOpen, authPrompt, closeAuthModal, loginWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!isAuthModalOpen) return undefined;
    setError(null);
    setBusy(false);
    const previouslyFocused = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeAuthModal(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
  }, [isAuthModalOpen, closeAuthModal]);

  if (!isAuthModalOpen) return null;

  const handleCredential = async (credential) => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle(credential);
    } catch (err) {
      setError(err.message || 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const unavailable = (
    <div className="auth-unavailable" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        <strong>Google sign-in didn't load.</strong>
        <span>Check your connection, then try again.</span>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>
        <RefreshCw size={14} aria-hidden="true" /> Try again
      </button>
    </div>
  );

  return (
    <div className="modal-backdrop auth-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeAuthModal(); }}>
      <div
        ref={panelRef}
        className="modal-panel auth-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        tabIndex={-1}
      >
        <button type="button" className="auth-close" onClick={closeAuthModal} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>

        <svg className="auth-mark" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#0E7A55" />
          <path d="M9 10.5h14M16 10.5V24" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <circle cx="23" cy="22" r="2.4" fill="#E9A23B" />
        </svg>

        <h2 id="auth-title" className="auth-title">
          {authPrompt ? 'Sign in to continue' : 'Sign in to TobiyaStudio'}
        </h2>
        <p className="auth-lead">
          {authPrompt || 'Use your Google account to download apps and write reviews. New here? The same button creates your account.'}
        </p>

        <div className="auth-google">
          <GoogleSignInButton onCredential={handleCredential} text="continue_with" fallback={unavailable} />
        </div>

        {busy && <p className="auth-status" role="status">Signing you in…</p>}
        {error && (
          <p className="auth-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" /> {error}
          </p>
        )}

        <p className="auth-fineprint">
          Google shares only your name, email address and profile photo with us. Read our{' '}
          <Link to="/privacy" onClick={closeAuthModal}>privacy policy</Link>.
        </p>
      </div>
    </div>
  );
}
