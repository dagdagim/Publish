import React, { useEffect, useRef, useState } from 'react';

const GSI_SRC = 'https://accounts.google.com/gsi/client?hl=en';

let configPromise = null;
let scriptPromise = null;
let initializedClientId = null;
// GSI keeps one global callback; route it to whichever button is mounted now.
let activeCredentialHandler = null;

function loadGoogleClientId() {
  if (!configPromise) {
    configPromise = fetch('/api/auth/config')
      .then(res => (res.ok ? res.json() : {}))
      .then(data => data.googleClientId || import.meta.env.VITE_GOOGLE_CLIENT_ID || null)
      .catch(() => import.meta.env.VITE_GOOGLE_CLIENT_ID || null)
      .then(id => {
        if (!id) configPromise = null; // allow a retry on the next open
        return id;
      });
  }
  return configPromise;
}

function loadGsiScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error('Could not load Google sign-in.'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/**
 * Official Google sign-in button (Google Identity Services).
 * On phones it opens Google's account chooser listing the accounts on the device;
 * the user picks one and approves sharing name, email and photo. Google returns a
 * signed ID token (onCredential) that the server verifies, so no email code is needed.
 *
 * status: 'loading' | 'ready' | 'unavailable'. When Google sign-in is not configured
 * or cannot load, renders `fallback` instead.
 */
export default function GoogleSignInButton({ onCredential, text = 'continue_with', fallback = null, showOneTap = true }) {
  const containerRef = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    activeCredentialHandler = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const clientId = await loadGoogleClientId();
        if (!clientId) throw new Error('Google sign-in is not configured.');
        await loadGsiScript();
        if (cancelled || !containerRef.current) return;

        const gsi = window.google.accounts.id;
        if (initializedClientId !== clientId) {
          gsi.initialize({
            client_id: clientId,
            callback: (response) => {
              if (response?.credential && activeCredentialHandler) {
                activeCredentialHandler(response.credential);
              }
            },
            auto_select: false,
            cancel_on_tap_outside: true,
            itp_support: true,
            use_fedcm_for_prompt: true,
            use_fedcm_for_button: true,
            context: 'signin',
            ux_mode: 'popup'
          });
          initializedClientId = clientId;
        }

        const width = Math.max(200, Math.min(400, Math.floor(containerRef.current.offsetWidth || 320)));
        containerRef.current.innerHTML = '';
        gsi.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text,
          logo_alignment: 'center',
          locale: 'en',
          width
        });
        setStatus('ready');

        if (showOneTap) {
          // Shows the "Continue as …" account sheet with the device's Google accounts.
          try { gsi.prompt(); } catch { /* One Tap is optional */ }
        }
      } catch (err) {
        if (!cancelled) setStatus('unavailable');
      }
    })();

    return () => {
      cancelled = true;
      try { window.google?.accounts?.id?.cancel(); } catch { /* ignore */ }
    };
  }, [text, showOneTap]);

  if (status === 'unavailable') return fallback;

  return (
    <div style={{ position: 'relative', minHeight: '44px', marginBottom: '16px' }}>
      <div
        ref={containerRef}
        style={{ display: 'flex', justifyContent: 'center', width: '100%', minHeight: '44px' }}
      />
      {status === 'loading' && (
        <div
          className="skeleton"
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, borderRadius: '999px' }}
        />
      )}
    </div>
  );
}
