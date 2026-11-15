/* media.js — images and files uploaded in the admin live in IndexedDB (localStorage is too small
 * for them). Content references them as "idb:<id>". The publish package turns each one into a real
 * file under /media/uploads/, and backups embed them as data URLs, so nothing is lost. */
import { uid, $$ } from './util.js';

const DB_NAME = 'fm202';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('المتصفح لا يدعم IndexedDB.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error || new Error('تعذر فتح قاعدة التخزين المحلية.')); };
      req.onblocked = () => reject(new Error('قاعدة التخزين مشغولة في تبويب آخر.'));
    });
  }
  return dbPromise;
}

async function run(storeName, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const st = tx.objectStore(storeName);
    let result;
    const req = fn(st);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('خطأ في التخزين المحلي.'));
    tx.onabort = () => reject(tx.error || new Error('أُلغيت عملية التخزين (قد تكون المساحة ممتلئة).'));
  });
}

const urlCache = new Map();

const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'application/pdf': 'pdf', 'application/zip': 'zip', 'text/plain': 'txt' };
export const extFor = (type, name = '') => EXT[type] || (String(name).split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';

async function compress(file, { max = 1600, quality = 0.82 } = {}) {
  if (file.type === 'image/gif' || file.type === 'image/avif') return file; // keep animation / modern format as-is
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bitmap = await new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('تعذر قراءة الصورة.'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bitmap.width, h = bitmap.height;
  const scale = Math.min(1, max / Math.max(w, h));
  const cw = Math.round(w * scale), ch = Math.round(h * scale);
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, cw, ch);
  if (bitmap.close) bitmap.close();
  const toBlob = (type, q) => new Promise((res) => canvas.toBlob(res, type, q));
  let blob = await toBlob('image/webp', quality);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality);
  // keep the original if re-encoding made it bigger and no resize happened
  if (blob && scale === 1 && blob.size >= file.size) return file;
  return blob || file;
}

export const media = {
  available: 'indexedDB' in window,

  async addImage(file, opts) {
    if (!file) throw new Error('لم يتم اختيار ملف.');
    if (!IMG_TYPES.includes(file.type)) throw new Error('اختر صورة بصيغة JPG أو PNG أو WEBP أو GIF.');
    if (file.size > 20 * 1024 * 1024) throw new Error('حجم الصورة أكبر من 20 ميغابايت.');
    const blob = await compress(file, opts);
    if (blob.size > 6 * 1024 * 1024) throw new Error('الصورة كبيرة جدًا حتى بعد الضغط. جرّب صورة أصغر.');
    return this.put(blob, file.name);
  },

  async addFile(file) {
    if (!file) throw new Error('لم يتم اختيار ملف.');
    if (file.size > 10 * 1024 * 1024) throw new Error('حجم الملف أكبر من 10 ميغابايت.');
    if (IMG_TYPES.includes(file.type)) return this.addImage(file);
    return this.put(file, file.name);
  },

  /* the key carries the extension ("m3k2x9.webp"), so a published file name is known without lookups */
  async put(blob, name = '', key = '') {
    const id = key && /^[A-Za-z0-9_-]+\.[a-z0-9]{2,5}$/.test(key) ? key : `${uid('m')}.${extFor(blob.type, name)}`;
    await run('media', 'readwrite', (st) => st.put({ id, blob, type: blob.type || 'application/octet-stream', name: String(name).slice(0, 120), size: blob.size, createdAt: new Date().toISOString() }));
    return 'idb:' + id;
  },

  async get(ref) {
    const id = String(ref || '').replace(/^idb:/, '');
    if (!id) return null;
    try { return await run('media', 'readonly', (st) => st.get(id)); } catch { return null; }
  },

  async list() {
    try { return (await run('media', 'readonly', (st) => st.getAll())) || []; } catch { return []; }
  },

  async remove(ref) {
    const id = String(ref || '').replace(/^idb:/, '');
    if (urlCache.has(id)) { URL.revokeObjectURL(urlCache.get(id)); urlCache.delete(id); }
    return run('media', 'readwrite', (st) => st.delete(id));
  },

  async url(ref) {
    const id = String(ref || '').replace(/^idb:/, '');
    if (urlCache.has(id)) return urlCache.get(id);
    const rec = await this.get(id);
    if (!rec) return '';
    const u = URL.createObjectURL(rec.blob);
    urlCache.set(id, u);
    return u;
  },

  /* resolve idb: references after a render */
  async hydrate(root = document) {
    const imgs = $$('img[data-ref^="idb:"]', root);
    const links = $$('a[data-ref^="idb:"]', root);
    for (const el of imgs) {
      const u = await this.url(el.dataset.ref);
      if (u) el.src = u; else el.closest('.media')?.classList.add('is-missing');
    }
    for (const a of links) {
      const u = await this.url(a.dataset.ref);
      if (u) a.href = u;
    }
  },

  async toDataURL(ref) {
    const rec = await this.get(ref);
    if (!rec) return '';
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(rec.blob);
    });
  },

  async fromDataURL(dataUrl, name = '', key = '') {
    const res = await fetch(dataUrl);
    return this.put(await res.blob(), name, key);
  },

  /* ---------- automatic snapshots of the working copy ---------- */
  snapshots: {
    MAX: 15,
    async add(data, label = 'نسخة تلقائية') {
      try {
        const id = 's' + Date.now();
        await run('snapshots', 'readwrite', (st) => st.put({ id, label, createdAt: new Date().toISOString(), data: JSON.stringify(data) }));
        const all = (await run('snapshots', 'readonly', (st) => st.getAllKeys())) || [];
        const extra = all.sort().slice(0, Math.max(0, all.length - this.MAX));
        if (extra.length) await run('snapshots', 'readwrite', (st) => { extra.forEach((k) => st.delete(k)); });
        return id;
      } catch (e) { console.warn('[snapshot]', e); return null; }
    },
    async list() {
      try {
        const all = (await run('snapshots', 'readonly', (st) => st.getAll())) || [];
        return all.map(({ id, label, createdAt, data }) => ({ id, label, createdAt, size: data.length })).sort((a, b) => b.id.localeCompare(a.id));
      } catch { return []; }
    },
    async get(id) {
      const rec = await run('snapshots', 'readonly', (st) => st.get(id));
      return rec ? JSON.parse(rec.data) : null;
    },
    async remove(id) { return run('snapshots', 'readwrite', (st) => st.delete(id)); }
  }
};
