/* auth.js — who is using the control panel. The same accounts as the rest of the site:
 *   server mode: the site's database (Netlify Functions + Netlify Blobs); e-mail + password, or
 *                Google / GitHub through Netlify Identity; the session is an HttpOnly cookie.
 *   device mode: no server behind the page (the single HTML file, or a drag-and-drop deploy); the
 *                accounts are kept in this browser (core/device.js). The owner is the site's e-mail.
 *                It organises a device; it is not real protection — a browser's data belongs to
 *                whoever uses it. */
import { clearSession } from '../core/session.js';
import { account, api } from '../core/account.js';

export { AUTH_ERRORS } from '../core/account.js';

export async function serverStatus({ fresh = false } = {}) {
  const st = await account.load({ fresh });
  if (st.mode === 'server' || st.mode === 'device') return { mode: st.mode, user: st.user, providers: st.providers || {}, identity: st.identity || {}, features: st.features || {}, community: st.community || {} };
  return { mode: st.mode };
}
export function forget() { /* the account module refreshes itself; kept for older callers */ }

export async function passwordLogin(email, password) {
  const r = await api('/api/auth/password', { method: 'POST', body: { email, password } });
  account.setUser(r.user);
  return r.user;
}
export async function changePassword(current, next) {
  return api('/api/auth/password/change', { method: 'POST', body: { current, next } });
}

export async function logout(mode, { everywhere = false } = {}) {
  if (mode === 'server' || mode === 'device') await account.signOut({ everywhere });
  clearSession();
}

