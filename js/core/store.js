/* store.js — the data layer.
 *
 * Two copies of the content exist:
 *   published : /data/site.json, shipped with the site, what every visitor sees.
 *   work      : the owner's local working copy (localStorage). The admin edits it; it is only
 *               visible to visitors after it is exported and deployed (admin › النشر).
 *
 * The adapter boundary is load()/saveWork()/exportPublishable(): swapping them for API calls is
 * all it takes to move to a real database later. Nothing here talks to a server other than the
 * same-origin static file. */
import { clone, nowISO, uid } from './util.js';
import { SINGLE, embeddedData } from './env.js';

const K = {
  work: 'fm202:work',
  workMeta: 'fm202:work-meta',
  pubCache: 'fm202:pub-cache',
  preview: 'fm202:preview'
};

export const COLLECTIONS = [
  'achievements', 'projects', 'skills', 'works', 'posts', 'news', 'gallery', 'certificates', 'library',
  'initiatives', 'services', 'faq', 'interests', 'goals', 'learning', 'tools', 'pages', 'changelog', 'messages'
];
/* never leave the owner's browser */
export const LOCAL_ONLY = ['messages'];

const HOME_SECTIONS = ['release', 'play', 'about', 'interests', 'stats', 'achievements', 'current', 'projects', 'skills', 'posts', 'news', 'ambitions', 'updates', 'social', 'cta'];

const DEFAULT_SETTINGS = {
  siteName: 'فهد مبارك', fullName: 'فهد مبارك الدوسري', nameEn: 'Fahad Mubarak', tagline: '',
  heroOverline: 'أهلًا بك في مساحتي الرقمية', heroTitle: 'أفكار تصنع أثرًا رقميًا.', heroText: '', heroNote: '',
  bioShort: '', avatar: '', email: '', socials: [], contactMode: 'mailto', primary: '#0c8577',
  defaultTheme: 'auto', radius: 'normal', hideEmpty: true, siteUrl: '', seoDescription: '', ogImage: '',
  footerText: '', maintenance: { enabled: false, title: 'الموقع قيد الصيانة', message: '' },
  version: '2.03', versionDate: ''
};

/* ---------- safe storage ---------- */
export const safeLS = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) {
    try { localStorage.setItem(key, value); return { ok: true }; }
    catch (e) {
      const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      return { ok: false, quota, error: quota ? 'مساحة التخزين في المتصفح ممتلئة.' : 'تعذر الحفظ في المتصفح (قد يكون التخزين معطّلًا في وضع التصفح الخاص).' };
    }
  },
  remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
};
export const safeSS = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, v) { try { sessionStorage.setItem(key, v); return true; } catch { return false; } },
  remove(key) { try { sessionStorage.removeItem(key); } catch { /* ignore */ } }
};

/* ---------- normalisation (keeps old/partial files working) ---------- */
export function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {
    meta: { schema: 3, version: '2.03', updatedAt: nowISO(), ...(src.meta || {}) },
    settings: { ...DEFAULT_SETTINGS, ...(src.settings || {}) },
    menu: Array.isArray(src.menu) && src.menu.length ? src.menu : [
      { id: 'home', label: 'الرئيسية', path: '/', visible: true },
      { id: 'contact', label: 'تواصل معي', path: '/contact', visible: true }
    ],
    home: { sections: [] },
    pages: src.pages && typeof src.pages === 'object' ? src.pages : {},
    collections: {}
  };
  out.settings.maintenance = { ...DEFAULT_SETTINGS.maintenance, ...(out.settings.maintenance || {}) };
  if (!Array.isArray(out.settings.socials)) out.settings.socials = [];
  const secs = Array.isArray(src.home?.sections) ? src.home.sections.filter((s) => s && HOME_SECTIONS.includes(s.id)) : [];
  HOME_SECTIONS.forEach((id) => { if (!secs.some((s) => s.id === id)) secs.push({ id, visible: true }); });
  out.home.sections = secs;
  const cols = src.collections || {};
  COLLECTIONS.forEach((name) => {
    const list = Array.isArray(cols[name]) ? cols[name] : [];
    out.collections[name] = list.filter((x) => x && typeof x === 'object').map((x) => ({
      ...x,
      id: String(x.id || uid(name.slice(0, 2) + '-')),
      status: x.status || 'published'
    }));
  });
  return out;
}

function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}

/* images uploaded in the admin are stored as "idb:<key>"; once published they live at
 * /media/uploads/<key>. Mapping is deterministic, so a deployed copy compares equal to the working copy. */
export const IDB_REF = /^idb:([A-Za-z0-9_-]+\.[a-z0-9]{2,5})$/;
export function mapMedia(v) {
  if (typeof v === 'string') {
    const m = IDB_REF.exec(v);
    if (m) return '/media/uploads/' + m[1];
    return v.includes('idb:') ? v.replace(/\]\(idb:([A-Za-z0-9_-]+\.[a-z0-9]{2,5})\)/g, '](/media/uploads/$1)') : v;
  }
  if (Array.isArray(v)) return v.map(mapMedia);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = mapMedia(v[k]); return o; }
  return v;
}
/* every idb key referenced anywhere in the data */
export function mediaKeys(v, out = new Set()) {
  if (typeof v === 'string') {
    const m = IDB_REF.exec(v); if (m) out.add(m[1]);
    for (const x of v.matchAll(/\]\(idb:([A-Za-z0-9_-]+\.[a-z0-9]{2,5})\)/g)) out.add(x[1]);
  } else if (Array.isArray(v)) v.forEach((x) => mediaKeys(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => mediaKeys(x, out));
  return out;
}

/* What may leave the browser: published, non-trashed items; no local-only collections; media mapped. */
export function publishable(data) {
  const d = mapMedia(clone(data));
  LOCAL_ONLY.forEach((c) => { d.collections[c] = []; });
  Object.keys(d.collections).forEach((c) => {
    d.collections[c] = d.collections[c].filter((x) => !x.deletedAt && x.status === 'published');
  });
  return d;
}
const contentSig = (data) => {
  const d = publishable(data);
  delete d.meta;
  return stable(d);
};

/* ---------- the store ---------- */
const listeners = new Set();

/* the content published from the control panel, or null (no functions on this deploy, nothing
 * published that way, offline). Never blocks the page for long. */
async function fetchPublished() {
  if (SINGLE) return null;
  const nofn = Number(safeSS.get('fm:nofn') || 0); // a deploy without functions (known from a 404 in the last 10 minutes)
  if (nofn && Date.now() - nofn < 600_000) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch('/api/content', { signal: ctrl.signal, credentials: 'same-origin', cache: 'no-cache', headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    if (res.status === 404 && !isJson) safeSS.set('fm:nofn', String(Date.now()));
    if (!res.ok || !isJson) return null;
    const j = await res.json();
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

export const store = {
  publishedRev: '',
  published: null,
  work: null,
  workMeta: { basedOn: '', savedAt: '', lastExportAt: '' },
  preview: false,
  loadError: '',
  fromCache: false,

  async load() {
    let data = null;
    if (SINGLE) {
      // the single-file build carries its content inside the page
      data = embeddedData();
      if (!data) this.loadError = 'تعذر قراءة المحتوى المضمّن في الملف.';
      this.published = normalize(data || {});
      this.hasContent = !!data;
      this.loadWork();
      return this;
    }
    // what the control panel published (Netlify Blobs) — fetched alongside the deploy's file;
    // the newer of the two is what visitors see
    const fromPanel = fetchPublished();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      // matches the <link rel=preload> in the page head; Netlify revalidates it on every visit
      const res = await fetch('/data/site.json', { signal: ctrl.signal, credentials: 'same-origin' });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      data = await res.json();
    } catch (e) {
      this.loadError = e && e.name === 'AbortError' ? 'انتهت مهلة تحميل المحتوى' : String(e && e.message || e);
    }
    const pub = await fromPanel;
    this.publishedRev = pub?.rev || '';
    if (pub?.data && (!data || String(pub.data.meta?.updatedAt || '') > String(data.meta?.updatedAt || ''))) { data = pub.data; this.loadError = ''; }
    if (data) safeLS.set(K.pubCache, JSON.stringify(data));
    else {
      const cached = safeLS.get(K.pubCache);
      if (cached) { try { data = JSON.parse(cached); this.fromCache = true; } catch { data = null; } }
    }
    this.published = normalize(data || {});
    this.hasContent = !!data;
    this.loadWork();
    return this;
  },

  loadWork() {
    const raw = safeLS.get(K.work);
    if (raw) {
      try { this.work = normalize(JSON.parse(raw)); }
      catch {
        // never throw away an unreadable copy: park it so it can be recovered manually
        safeLS.set(K.work + ':unreadable-' + Date.now(), raw);
        this.work = null;
      }
    }
    try { this.workMeta = { ...this.workMeta, ...JSON.parse(safeLS.get(K.workMeta) || '{}') }; } catch { /* keep defaults */ }
  },

  get data() { return this.preview && this.work ? this.work : this.published; },
  get settings() { return this.data.settings; },

  col(name, data = this.data) { return data.collections[name] || []; },

  /* public listing: published, not trashed, ordered */
  visible(name, sort) {
    const list = this.col(name).filter((x) => x.status === 'published' && !x.deletedAt);
    return sort ? list.slice().sort(sort) : list;
  },
  get(name, id) { return this.col(name).find((x) => String(x.id) === String(id) || (x.slug && x.slug === id)) || null; },
  page(key) { return this.data.pages?.[key] || {}; },

  /* ---------- working copy ---------- */
  ensureWork() {
    if (!this.work) {
      this.work = clone(this.published);
      this.workMeta.basedOn = this.published.meta.updatedAt;
      this.persist('init');
    }
    return this.work;
  },
  isDirty() { return !!this.work && contentSig(this.work) !== contentSig(this.published); },
  /* published file changed (another device deployed) since this working copy was created */
  isStale() { return !!this.work && !!this.workMeta.basedOn && this.workMeta.basedOn !== this.published.meta.updatedAt; },

  persist(reason = 'save') {
    if (!this.work) return { ok: true };
    this.work.meta.updatedAt = nowISO();
    const res = safeLS.set(K.work, JSON.stringify(this.work));
    if (res.ok) {
      this.workMeta.savedAt = this.work.meta.updatedAt;
      safeLS.set(K.workMeta, JSON.stringify(this.workMeta));
      this.emit({ type: 'work', reason });
    }
    return res;
  },
  saveMeta() { safeLS.set(K.workMeta, JSON.stringify(this.workMeta)); },

  /* adopt the deployed version and drop local edits (after confirmation in the UI) */
  adoptPublished() {
    this.work = clone(this.published);
    this.workMeta.basedOn = this.published.meta.updatedAt;
    return this.persist('adopt');
  },
  keepWorkAsBase() { this.workMeta.basedOn = this.published.meta.updatedAt; this.saveMeta(); },

  replaceWork(data, reason = 'import') {
    this.work = normalize(data);
    return this.persist(reason);
  },

  upsert(name, item, by = '') {
    const w = this.ensureWork();
    const list = w.collections[name] || (w.collections[name] = []);
    const now = nowISO();
    const idx = list.findIndex((x) => String(x.id) === String(item.id));
    if (idx >= 0) list[idx] = { ...list[idx], ...item, updatedAt: now, updatedBy: by || list[idx].updatedBy || '' };
    else list.push({ createdAt: now, ...item, id: item.id || uid(name.slice(0, 2) + '-'), updatedAt: now, createdBy: by });
    return this.persist('upsert');
  },
  trash(name, id) {
    const it = this.ensureWork().collections[name]?.find((x) => String(x.id) === String(id));
    if (!it) return { ok: false, error: 'العنصر غير موجود.' };
    it.deletedAt = nowISO();
    return this.persist('trash');
  },
  restore(name, id) {
    const it = this.ensureWork().collections[name]?.find((x) => String(x.id) === String(id));
    if (!it) return { ok: false, error: 'العنصر غير موجود.' };
    delete it.deletedAt;
    return this.persist('restore');
  },
  purge(name, id) {
    const w = this.ensureWork();
    w.collections[name] = (w.collections[name] || []).filter((x) => String(x.id) !== String(id));
    return this.persist('purge');
  },
  reorder(name, ids) {
    const list = this.ensureWork().collections[name] || [];
    ids.forEach((id, i) => { const it = list.find((x) => String(x.id) === String(id)); if (it) it.order = i; });
    return this.persist('reorder');
  },
  setSettings(patch) { Object.assign(this.ensureWork().settings, patch); return this.persist('settings'); },
  setMenu(menu) { this.ensureWork().menu = menu; return this.persist('menu'); },
  setHome(sections) { this.ensureWork().home.sections = sections; return this.persist('home'); },
  setPage(key, value) { this.ensureWork().pages[key] = value; return this.persist('page'); },

  /* ---------- preview (owner sees the working copy on the public pages) ---------- */
  setPreview(on) {
    this.preview = !!on && !!this.work;
    if (this.preview) safeSS.set(K.preview, '1'); else safeSS.remove(K.preview);
    this.emit({ type: 'preview', on: this.preview });
  },
  wantsPreview() { return safeSS.get(K.preview) === '1'; },

  /* ---------- export ---------- */
  exportPublishable() {
    const d = publishable(this.work || this.published);
    d.meta = { ...d.meta, schema: 3, version: d.settings.version || '2.03', updatedAt: nowISO(), generator: 'fahad-mubarak-2.03' };
    return d;
  },
  /** after a one-click publish: what was sent is now what visitors see */
  setPublished(data, rev = '') {
    this.published = normalize(data);
    this.publishedRev = rev;
    safeLS.set(K.pubCache, JSON.stringify(data));
    this.markExported(data.meta?.updatedAt || nowISO());
  },
  markExported(updatedAt) {
    this.workMeta.lastExportAt = updatedAt;
    this.workMeta.basedOn = updatedAt; // once deployed, the published file will carry this stamp
    this.saveMeta();
  },

  /* change summary between working copy and published */
  diff() {
    if (!this.work) return [];
    const out = [];
    const a = this.published.collections, b = publishable(this.work).collections;
    COLLECTIONS.filter((c) => !LOCAL_ONLY.includes(c)).forEach((c) => {
      const pa = new Map((a[c] || []).map((x) => [String(x.id), stable(x)]));
      const pb = new Map((b[c] || []).map((x) => [String(x.id), stable(x)]));
      let added = 0, changed = 0, removed = 0;
      pb.forEach((sig, id) => { if (!pa.has(id)) added++; else if (pa.get(id) !== sig) changed++; });
      pa.forEach((_, id) => { if (!pb.has(id)) removed++; });
      if (added || changed || removed) out.push({ collection: c, added, changed, removed });
    });
    const p = this.published, w = this.work;
    if (stable(p.settings) !== stable(w.settings)) out.push({ collection: 'settings', changed: 1 });
    if (stable(p.menu) !== stable(w.menu)) out.push({ collection: 'menu', changed: 1 });
    if (stable(p.home) !== stable(w.home)) out.push({ collection: 'home', changed: 1 });
    if (stable(p.pages) !== stable(w.pages)) out.push({ collection: 'pagesText', changed: 1 });
    return out;
  },

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(ev) { listeners.forEach((fn) => { try { fn(ev); } catch (e) { console.error(e); } }); }
};

/* another tab saved the working copy: pick it up so this tab never writes stale data over it */
window.addEventListener('storage', (e) => {
  if (e.key === K.work && e.newValue) {
    try { store.work = normalize(JSON.parse(e.newValue)); store.emit({ type: 'work', reason: 'other-tab' }); }
    catch { /* ignore */ }
  }
});
