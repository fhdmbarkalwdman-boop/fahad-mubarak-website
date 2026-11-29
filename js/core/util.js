/* util.js — small, dependency-free helpers shared by every module. */

import { assetURL } from './env.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const uid = (prefix = '') =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function debounce(fn, ms = 250) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  d.cancel = () => clearTimeout(t);
  return d;
}

export function throttleRAF(fn) {
  let queued = false;
  return (...a) => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; fn(...a); });
  };
}

/* ---------- dates ---------- */
const dateFmt = (() => {
  try { return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return null; }
})();
const monthFmt = (() => {
  try { return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long' }); }
  catch { return null; }
})();

const dtFmt = (() => {
  try { return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  catch { return null; }
})();
/** a moment (date and time), e.g. contest start and end */
export function fmtDateTime(v) {
  const d = v ? new Date(v) : null;
  if (!d || isNaN(d)) return '';
  return dtFmt ? dtFmt.format(d) : d.toISOString().slice(0, 16).replace('T', ' ');
}

export function parseDate(v) {
  if (!v) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v);
  return isNaN(d) ? null : d;
}
export function fmtDate(v, { month = false } = {}) {
  if (/^\d{4}$/.test(String(v || ''))) return String(v);
  const d = parseDate(v);
  if (!d) return '';
  const f = month ? monthFmt : dateFmt;
  return f ? f.format(d) : d.toISOString().slice(0, 10);
}
export function relTime(v) {
  const d = parseDate(v);
  if (!d) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'الآن';
  if (diff < 3600) return 'قبل ' + arCount(Math.round(diff / 60), ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة']);
  if (diff < 86400) return 'قبل ' + arCount(Math.round(diff / 3600), ['ساعة', 'ساعتين', 'ساعات', 'ساعة']);
  if (diff < 86400 * 30) return 'قبل ' + arCount(Math.round(diff / 86400), ['يوم', 'يومين', 'أيام', 'يومًا']);
  return fmtDate(v);
}
/* Arabic counted nouns: 1 → «دقيقة»، 2 → «دقيقتين»، 3–10 → «3 دقائق»، 11+ → «11 دقيقة» */
export function arCount(n, [one, two, few, many]) {
  if (n <= 1) return one;
  if (n === 2) return two;
  if (n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
export const todayISO = () => new Date().toISOString().slice(0, 10);
export const nowISO = () => new Date().toISOString();

export function readingMinutes(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}
/* "دقيقة واحدة" / "دقيقتان" / "3 دقائق" / "12 دقيقة" */
export function minutesLabel(n) {
  n = Math.max(1, Math.round(n));
  if (n === 1) return 'دقيقة واحدة';
  if (n === 2) return 'دقيقتان';
  return n <= 10 ? `${n} دقائق` : `${n} دقيقة`;
}
export const wordCount = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

export const fmtNum = (n) => Number(n || 0).toLocaleString('ar-SA-u-nu-latn');

/* Arabic counted nouns: [one, two, few(3-10), many(11+)] */
export function countLabel(n, forms) {
  const [one, two, few, many] = forms;
  if (n === 0) return `لا ${many}`;
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${fmtNum(n)} ${few}`;
  return `${fmtNum(n)} ${many}`;
}

/* ---------- URLs & safety ---------- */
export function safeUrl(u, { allowRelative = true } = {}) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  if (allowRelative && /^\/(?!\/)/.test(s)) return s.startsWith('/media/') ? assetURL(s) : s;
  return '';
}
export function isExternal(u) {
  return /^https?:\/\//i.test(u || '') && !String(u).startsWith(location.origin + '/');
}
export function safeImageRef(v) {
  const s = String(v || '').trim();
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(s)) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^\/(media|images|uploads)\//.test(s)) return assetURL(s); // embedded copy in the single-file build
  if (/^idb:[a-z0-9_-]+(\.[a-z0-9]{2,5})?$/i.test(s)) return s;
  return '';
}
const TRANSLIT = { 'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'ة': 'a', 'و': 'w', 'ؤ': 'w', 'ي': 'y', 'ى': 'a', 'ئ': 'y', 'ء': '', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
/* readable latin slug from Arabic or English text: "منصة أتعلم" -> "mnsa-atalm" */
export function slugify(s) {
  const t = String(s || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[\u0600-\u06FF\u0660-\u0669]/g, (c) => TRANSLIT[c] ?? '');
  return t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ').trim().replace(/[\s_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');
}
export const validSlug = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s || '');

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

/* Normalise Arabic text for search: strip diacritics/tatweel, unify alef/yaa/taa marbuta. */
export function normalizeAr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}
export function matches(haystack, query) {
  const q = normalizeAr(query).trim();
  if (!q) return true;
  const h = normalizeAr(haystack);
  return q.split(/\s+/).every((part) => h.includes(part));
}
export function highlight(text, query) {
  const safe = esc(text);
  const q = String(query || '').trim();
  if (!q) return safe;
  const parts = q.split(/\s+/).filter((p) => p.length > 1).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!parts.length) return safe;
  try { return safe.replace(new RegExp(`(${parts.join('|')})`, 'gi'), '<mark>$1</mark>'); }
  catch { return safe; }
}

export function excerpt(text, n = 160) {
  const plain = String(text || '').replace(/[#>*_`\[\]()!-]/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > n ? plain.slice(0, n).replace(/\s+\S*$/, '') + '…' : plain;
}

export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="#i-${esc(name)}"></use></svg>`;
}

export const byOrder = (a, b) => (Number(a.order ?? 999) - Number(b.order ?? 999)) || String(a.title || a.name || '').localeCompare(String(b.title || b.name || ''), 'ar');
export const byDateDesc = (field = 'date') => (a, b) =>
  String(b[field] || b.createdAt || '').localeCompare(String(a[field] || a.createdAt || ''));

export function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const downloadText = (name, text, mime = 'application/json') =>
  downloadBlob(name, new Blob([text], { type: mime + ';charset=utf-8' }));

export function bytes(n) {
  if (!n) return '0 ب';
  const u = ['ب', 'ك.ب', 'م.ب', 'ج.ب'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

export const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
