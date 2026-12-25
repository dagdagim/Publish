import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { startApkDownload } from '../utils/download';

/**
 * What tapping an app does, the same everywhere:
 * - openApp: go to the app's page (visitors sign in with Google first, then go there).
 * - getApp: Android apps download straight away (after sign-in if needed);
 *   web apps open in a new tab.
 */
export function useAppActions() {
  const navigate = useNavigate();
  const { isAuthenticated, token, openAuthModal, logout } = useAuth();

  const openApp = useCallback((product) => {
    if (!product) return;
    const go = () => navigate(`/product/${product.slug}`);
    if (isAuthenticated) {
      go();
      return;
    }
    openAuthModal({
      prompt: `Sign in with Google to see ${product.name}.`,
      onAuthSuccess: go
    });
  }, [isAuthenticated, navigate, openAuthModal]);

  const download = useCallback(async (product, authToken) => {
    const result = await startApkDownload(product, authToken);
    if (result === 'expired') {
      if (logout) await logout();
      openAuthModal({
        prompt: `Your session ended. Sign in again to download ${product.name}.`,
        onAuthSuccess: (_user, newToken) => startApkDownload(product, newToken)
      });
    }
    return result;
  }, [logout, openAuthModal]);

  const getApp = useCallback((product) => {
    if (!product) return;
    if (product.isWebApp || product.platform === 'Web') {
      if (product.webUrl) {
        window.open(product.webUrl, '_blank', 'noopener,noreferrer');
      } else {
        openApp(product);
      }
      return;
    }
    if (isAuthenticated && token) {
      download(product, token);
      return;
    }
    openAuthModal({
      prompt: `Sign in with Google to download ${product.name}.`,
      onAuthSuccess: (_user, newToken) => download(product, newToken)
    });
  }, [isAuthenticated, token, download, openApp, openAuthModal]);

  return { openApp, getApp };
}
