// Admin session helpers. The admin token is a signed session issued by
// POST /api/admin/login and is sent on every admin request.
const ADMIN_SESSION_KEY = 'tobiyastudio_admin_session';

export function getAdminSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ADMIN_SESSION_KEY) || 'null');
    if (!saved || !saved.token || !saved.user) return null;
    if (saved.expiresAt && Number(saved.expiresAt) < Date.now()) return null;
    return saved;
  } catch {
    return null;
  }
}

export function saveAdminSession(session) {
  sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event('admin-session-changed'));
}

export function clearAdminSession() {
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
  window.dispatchEvent(new Event('admin-session-changed'));
}

export function isAdminSignedIn() {
  return Boolean(getAdminSession());
}

// fetch() that adds the admin token; signs the admin out if the server rejects it
export async function adminFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const session = getAdminSession();
  if (session) headers.set('Authorization', `Bearer ${session.token}`);
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    clearAdminSession();
  }
  return res;
}
