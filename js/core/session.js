/* session.js — who is using the admin on this device (owner / editor).
 * This is a convenience lock for a shared device, NOT security: anything in a browser can be read
 * by whoever controls that browser. Real protection of published content comes from the fact that
 * only the person with access to the Netlify account can deploy. */
import { safeLS, safeSS } from './store.js';

const KEY = 'fm202:session';

export function getSession() {
  const raw = safeSS.get(KEY) || safeLS.get(KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || !s.role || (s.exp && Date.parse(s.exp) < Date.now())) { clearSession(); return null; }
    return s;
  } catch { return null; }
}
export function setSession(s, remember = false) {
  clearSession();
  const ttl = remember ? 7 * 864e5 : 12 * 36e5;
  const value = JSON.stringify({ ...s, exp: new Date(Date.now() + ttl).toISOString() });
  return (remember ? safeLS : safeSS).set(KEY, value);
}
export function clearSession() { safeSS.remove(KEY); safeLS.remove(KEY); }
export const isOwner = () => getSession()?.role === 'owner';
export const isStaff = () => ['owner', 'editor'].includes(getSession()?.role);
