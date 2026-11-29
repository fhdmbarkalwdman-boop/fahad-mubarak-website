/* publish.js — getting the working copy onto the live site, plus backups.
 *   publishNow()     one click: content + new uploads to the site's own storage (Netlify Blobs) — live at once
 *   buildPackage()   complete site folder as a ZIP (works with any Netlify deploy method)
 *   publishDirect()  one commit to the GitHub repo through /api/publish (needs a GitHub token; optional)
 *   exportSingleHtml() the single-file build: a new copy of this very page with the content inside
 *   backup / restore full JSON backups with every uploaded image embedded */
import { store, mediaKeys, normalize } from '../core/store.js';
import { media } from '../core/media.js';
import { generatedFiles } from '../core/publishkit.js';
import { downloadBlob, downloadText, nowISO } from '../core/util.js';
import { ZipWriter } from './zip.js';
import { embeddedAssets } from '../core/env.js';
import { headHTML, metaForPath } from '../core/seo.js';

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})(\d{4})$/, '$1-$2');

async function fetchBytes(path) {
  const res = await fetch('/' + path.replace(/^\/+/, ''), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`تعذر تحميل الملف ${path} (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
/* /media/uploads/<key> paths used by the published data */
function uploadPaths(data) {
  const out = new Set();
  JSON.stringify(data).replace(/\/media\/uploads\/([A-Za-z0-9_-]+\.[a-z0-9]{2,5})/g, (_, k) => { out.add(k); return _; });
  return out;
}

export async function buildPackage(onProgress = () => {}) {
  const data = store.exportPublishable();
  const zip = new ZipWriter();
  onProgress('تجهيز الصفحات…');
  const template = new TextDecoder().decode(await fetchBytes('index.html'));
  if (!template.includes('<!--SEO:START-->')) throw new Error('قالب الصفحات غير صالح.');
  const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes('data/files.json')));
  onProgress(`نسخ ملفات الموقع (${manifest.files.length})…`);
  const statics = await pool(manifest.files, 6, (p) => fetchBytes(p));
  manifest.files.forEach((p, i) => zip.add(p, statics[i]));

  onProgress('إضافة الصور والملفات المرفوعة…');
  const local = mediaKeys(store.work || store.published);
  for (const key of uploadPaths(data)) {
    let bytes = null;
    if (local.has(key)) { const rec = await media.get('idb:' + key); if (rec) bytes = new Uint8Array(await rec.blob.arrayBuffer()); }
    if (!bytes) bytes = await fetchBytes('media/uploads/' + key); // published earlier
    zip.add('media/uploads/' + key, bytes);
  }
  Object.entries(generatedFiles(data, template)).forEach(([p, c]) => zip.add(p, c));
  zip.add('data/site.json', JSON.stringify(data, null, 1));
  zip.add('data/files.json', JSON.stringify({ ...manifest, generated: nowISO() }, null, 1));
  onProgress('ضغط الحزمة…');
  const blob = zip.blob();
  downloadBlob(`fahad-mubarak-site-${data.settings.version || '2.03'}-${stamp()}.zip`, blob);
  store.markExported(data.meta.updatedAt);
  return { files: zip.files.length, size: blob.size };
}

/* ---------- single-file build: write a fresh copy of this page ----------
 * The page carries its own template (#fm-shell) with {{PLACEHOLDERS}}; styles, the app code and the
 * icon sprite are read back from the page, the content and uploads are the current working copy. */
const scriptJSON = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
export async function exportSingleHtml() {
  const pick = (id) => { const el = document.getElementById(id); if (!el) throw new Error('هذه الصفحة ليست نسخة «الملف الواحد».'); return el; };
  const shell = JSON.parse(pick('fm-shell').textContent);
  const data = store.exportPublishable();
  const local = mediaKeys(store.work || store.published);
  const current = embeddedAssets();
  const assets = {};
  let missing = 0;
  for (const key of uploadPaths(data)) {
    const path = '/media/uploads/' + key;
    let url = local.has(key) ? await media.toDataURL('idb:' + key) : '';
    if (!url) url = current[path] || '';
    if (url) assets[path] = url; else missing++;
  }
  const values = {
    SEO: headHTML(metaForPath('/', data) || { path: '/' }, data.settings),
    CSS: pick('fm-css').textContent,
    BOOT: pick('fm-boot').textContent,
    SPRITE: pick('fm-sprite').outerHTML,
    SHELL: scriptJSON(shell),
    DATA: scriptJSON(data),
    MEDIA: scriptJSON(assets),
    APP: pick('fm-app').textContent
  };
  const html = shell.replace(/\{\{([A-Z]+)\}\}/g, (m, k) => (k in values ? values[k] : m));
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(`fahad-mubarak-${data.settings.version || '2.03'}-${stamp()}.html`, blob);
  store.markExported(data.meta.updatedAt);
  return { size: blob.size, media: Object.keys(assets).length, missing };
}

export function downloadDataOnly() {
  const data = store.exportPublishable();
  downloadText('site.json', JSON.stringify(data, null, 1));
  return data;
}

/* ---------- one-click publish (Netlify Blobs through /api/content) ---------- */
async function cjson(path, { method = 'GET', body, raw, type } = {}) {
  const res = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-Requested-With': 'fm', Accept: 'application/json', ...(raw ? { 'Content-Type': type || 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}) },
    body: raw || (body ? JSON.stringify(body) : undefined)
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.message || `HTTP ${res.status}`); e.status = res.status; e.code = j.error; throw e; }
  return j;
}
/** an uploaded file (idb:<key>) → stored on the site → its public address */
export async function uploadToSite(ref) {
  const key = String(ref || '').replace(/^idb:/, '');
  const rec = await media.get(key);
  if (!rec) throw new Error('الملف غير موجود على هذا الجهاز؛ ارفعه من جديد.');
  const r = await cjson('/api/content/media?key=' + encodeURIComponent(key), { method: 'POST', raw: rec.blob, type: rec.type });
  return r.url;
}
/** for data kept on the server (contests, questions): local images become site addresses */
export async function serverImage(ref) {
  return /^idb:/.test(ref || '') ? uploadToSite(ref) : (ref || '');
}
export const contentStatus = () => cjson('/api/content/status');
export async function publishNow(onProgress = () => {}) {
  const data = store.exportPublishable();
  onProgress('التحقق من الملفات المرفوعة…');
  const { keys } = await cjson('/api/content/media');
  const have = new Set(keys);
  const need = [...uploadPaths(data)].filter((k) => !have.has(k));
  let n = 0, missing = 0;
  for (const key of need) {
    onProgress(`رفع الصور والملفات ${++n}/${need.length}…`);
    try { await uploadToSite('idb:' + key); }
    catch (e) { if (/غير موجود/.test(e.message)) missing++; else throw e; }
  }
  onProgress('نشر المحتوى…');
  const r = await cjson('/api/content/publish', { method: 'POST', body: { siteJson: JSON.stringify(data), expectRev: store.publishedRev } });
  data.meta = { ...data.meta, updatedAt: r.updatedAt, rev: r.rev };
  store.setPublished(data, r.rev);
  return { ...r, uploaded: need.length - missing, missing };
}
export async function restoreVersion(rev) {
  const r = await cjson('/api/content/restore', { method: 'POST', body: { rev } });
  return r;
}
export const stopPanelVersion = () => cjson('/api/content', { method: 'DELETE' });

/* ---------- direct publish (GitHub commit through the Netlify Function) ---------- */
const api = async (path, body) => {
  const res = await fetch('/api/publish/' + path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fm' },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `HTTP ${res.status}`);
  return json;
};
const b64 = async (blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
};
export const publishStatus = () => api('status');

export async function publishDirect(message, onProgress = () => {}) {
  const status = await api('status');
  const data = store.exportPublishable();
  const already = uploadPaths(store.published);
  const files = [];
  const keys = [...uploadPaths(data)].filter((k) => !already.has(k));
  let n = 0;
  for (const key of keys) {
    const rec = await media.get('idb:' + key);
    if (!rec) continue;
    onProgress(`رفع الملفات ${++n}/${keys.length}…`);
    const { sha } = await api('blob', { content: await b64(rec.blob) });
    files.push({ path: 'media/uploads/' + key, sha });
  }
  onProgress('حفظ التغييرات في المستودع…');
  const res = await api('commit', { message, files, siteJson: JSON.stringify(data, null, 1), expectHead: status.head });
  store.markExported(data.meta.updatedAt);
  return res;
}

/* ---------- backups ---------- */
export async function exportBackup({ withMedia = true } = {}) {
  const work = store.work || store.published;
  const embedded = {};
  if (withMedia) {
    for (const key of mediaKeys(work)) {
      const rec = await media.get('idb:' + key);
      if (rec) embedded[key] = { name: rec.name, type: rec.type, data: await media.toDataURL('idb:' + key) };
    }
  }
  const payload = { kind: 'fahad-mubarak-backup', version: '2.03', exportedAt: nowISO(), data: work, media: embedded };
  downloadText(`fahad-mubarak-backup-${stamp()}.json`, JSON.stringify(payload));
  return { media: Object.keys(embedded).length };
}

/* accepts: a 2.02 backup, a plain site.json, or an editor contribution */
export function parseImport(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('الملف ليس بصيغة JSON صالحة.'); }
  if (j && j.kind === 'fahad-mubarak-contribution') return { type: 'contribution', items: j.items || {}, media: j.media || {}, by: j.by || '', at: j.exportedAt };
  const data = j && j.kind === 'fahad-mubarak-backup' ? j.data : j;
  if (!data || typeof data !== 'object' || !data.settings || !data.collections) throw new Error('الملف لا يحتوي على بيانات موقع صالحة.');
  return { type: 'backup', data: normalize(data), media: (j && j.media) || {} };
}
export async function restoreMedia(map = {}) {
  let n = 0;
  for (const [key, m] of Object.entries(map)) {
    try { await media.fromDataURL(m.data, m.name, key); n++; } catch (e) { console.warn('[restore media]', key, e); }
  }
  return n;
}

/* editors send their changes to the owner as a file */
export function exportContribution(collections, by) {
  const work = store.ensureWork();
  const items = {};
  collections.forEach((c) => {
    const pub = new Map(store.published.collections[c].map((x) => [String(x.id), JSON.stringify(x)]));
    const mine = work.collections[c].filter((x) => !x.deletedAt && pub.get(String(x.id)) !== JSON.stringify(x));
    if (mine.length) items[c] = mine;
  });
  const count = Object.values(items).reduce((n, l) => n + l.length, 0);
  if (!count) return 0;
  return exportContributionMedia(items, by).then(() => count);
}
async function exportContributionMedia(items, by) {
  const embedded = {};
  for (const key of mediaKeys(items)) {
    const rec = await media.get('idb:' + key);
    if (rec) embedded[key] = { name: rec.name, type: rec.type, data: await media.toDataURL('idb:' + key) };
  }
  downloadText(`contribution-${stamp()}.json`, JSON.stringify({ kind: 'fahad-mubarak-contribution', by, exportedAt: nowISO(), items, media: embedded }));
}
