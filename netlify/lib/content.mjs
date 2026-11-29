// The site's published content can live in two places:
//   - data/site.json in the deploy (from GitHub), and
//   - the "content" Blobs store (published from the control panel with one click, no GitHub token).
// Whichever is newer (meta.updatedAt) is what visitors see. Used by functions; the browser applies
// the same rule in store.js.
import { db } from './db.mjs';

export const stamp = (d) => String(d?.meta?.updatedAt || '');
export const newer = (a, b) => (!a ? b : !b ? a : stamp(b) > stamp(a) ? b : a);

/** { rev, publishedAt, by, data } or null */
export async function blobContent() {
  try { return await (await db('content')).get('site'); } catch { return null; }
}

let cache = { at: 0, data: null };
/** the content visitors see now (60 s cache per function instance) */
export async function siteData(origin) {
  if (cache.data && Date.now() - cache.at < 60_000) return cache.data;
  let file = null;
  try {
    const r = await fetch(origin + '/data/site.json', { headers: { Accept: 'application/json' } });
    if (r.ok) file = await r.json();
  } catch { /* unreachable */ }
  const pub = await blobContent();
  const data = newer(file, pub?.data || null);
  if (data) cache = { at: Date.now(), data };
  return data || cache.data;
}
