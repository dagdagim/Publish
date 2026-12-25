// Starts an APK download for a signed-in user.
// It checks with the server first, because a plain link would save an error
// response (for example an expired session) as a broken ".apk" file.
export function packageUrl(product, token) {
  return `/api/products/${encodeURIComponent(product.id)}/download-package?token=${encodeURIComponent(token)}`;
}

export function showToast(message, tone = 'info') {
  window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, tone } }));
}

/**
 * @returns {Promise<'started'|'expired'|'unavailable'|'offline'>}
 */
export async function startApkDownload(product, token) {
  const url = packageUrl(product, token);
  try {
    const res = await fetch(`${url}&check=1`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) return 'expired';
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showToast(data.error || `${product.name} can't be downloaded right now. Please try again later.`, 'error');
      return 'unavailable';
    }
    showToast(`Downloading ${product.name}… When it finishes, open the file to install.`, 'success');
    window.location.assign(url);
    return 'started';
  } catch {
    showToast('No connection. Check your internet and try again.', 'error');
    return 'offline';
  }
}
