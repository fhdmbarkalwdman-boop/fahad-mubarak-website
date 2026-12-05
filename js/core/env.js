/* env.js — where the site is running.
 *   normal : served by Netlify with clean URLs (/projects/rafiq-ai).
 *   single : one self-contained HTML file opened straight from disk (file://) or any static host.
 *            Routes then live in the URL fragment (#/projects/rafiq-ai), and the content and the
 *            uploaded images are embedded in the page itself (<script type="application/json">). */
export const SINGLE = typeof window !== 'undefined' && window.__FM_SINGLE__ === true;
/** opened inside the «فهد مبارك» Android app (its web view adds "FahadMubarakApp" to the user agent) */
export const IN_APP = typeof navigator !== 'undefined' && /FahadMubarakApp\//.test(navigator.userAgent || '');

const APP_BASE = 'http://app.local';

function readJSON(id) {
  try { const el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; } catch { return null; }
}
let assets = null;
/** { "/media/uploads/<key>": "data:…" } embedded in the single file */
export function embeddedAssets() {
  if (!SINGLE) return {};
  if (!assets) assets = readJSON('fm-media') || {};
  return assets;
}
export const embeddedData = () => (SINGLE ? readJSON('fm-data') : null);
/** a published asset path, resolved to its embedded copy in single mode */
export const assetURL = (path) => (SINGLE && embeddedAssets()[path]) || path;

/** parse an in-app address ("/search?q=x#top") into a URL object */
export function parseApp(s) {
  let str = String(s || '/');
  if (!str.startsWith('/')) str = '/' + str;
  return new URL(str, APP_BASE);
}
/** the current in-app location (URL object: pathname, search, searchParams, hash) */
export function here() {
  if (!SINGLE) return new URL(location.href);
  const frag = location.hash.slice(1);
  return parseApp(frag.startsWith('/') ? frag : '/');
}
/** what to pass to history.pushState / replaceState for an in-app address */
export const historyURL = (appPath) => (SINGLE ? '#' + appPath : appPath);
/** a link that works outside this page (sharing, copying) */
export function shareURL(path, siteUrl = '') {
  if (!SINGLE) return location.origin + path;
  const base = String(siteUrl || '').replace(/\/$/, '');
  return /^https?:\/\//i.test(base) ? base + path : location.href.split('#')[0] + '#' + path;
}

/* single mode: internal links are written as "/about" everywhere; point them at "#/about" so they
 * also work when opened in a new tab, and swap uploaded files for their embedded copies. */
function fixLink(a) {
  const h = a.getAttribute('href');
  if (!h || h[0] !== '/' || h[1] === '/') return;
  if (h.startsWith('/media/')) { const d = embeddedAssets()[h]; if (d) a.setAttribute('href', d); return; }
  a.setAttribute('href', '#' + h);
}
function fixTree(node) {
  if (node.nodeType !== 1) return;
  if (node.tagName === 'A') fixLink(node);
  node.querySelectorAll('a[href^="/"]').forEach(fixLink);
}
export function watchLinks() {
  if (!SINGLE) return;
  fixTree(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') { if (m.target.tagName === 'A') fixLink(m.target); }
      else m.addedNodes.forEach(fixTree);
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
}
