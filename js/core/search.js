/* search.js — one index over every content type, Arabic-aware matching and simple ranking. */
import { store } from './store.js';
import { normalizeAr, excerpt } from './util.js';
import { pathFor } from './components.js';
import { STATIC_PAGES } from './seo.js';
import { PROJECT_CAT, ACH_CAT, WORK_CAT, POST_CAT, NEWS_CAT, LIB_TYPE, CERT_TYPE, SKILL_CAT } from './labels.js';

export const TYPES = {
  pages: 'الصفحات', projects: 'المشاريع', posts: 'المقالات', achievements: 'الإنجازات', news: 'الأخبار',
  works: 'الأعمال', library: 'المكتبة', skills: 'المهارات', more: 'المزيد'
};

export function buildIndex(data = store.data) {
  const out = [];
  const pub = (c) => (data.collections[c] || []).filter((x) => x.status === 'published' && !x.deletedAt);
  const add = (group, col, it, title, text, extra = '') => out.push({
    group, col, id: it.id, title: title || '', text: excerpt(text, 180), path: it.__path || pathFor(col, it),
    hay: normalizeAr(`${title} ${text} ${extra}`), nt: normalizeAr(title)
  });
  Object.entries(STATIC_PAGES).forEach(([path, p]) => { if (p.title && !p.noindex) add('pages', 'static', { id: path, __path: path }, p.title, p.desc); });
  pub('pages').forEach((p) => add('pages', 'pages', p, p.title, p.description || p.body));
  pub('projects').forEach((p) => add('projects', 'projects', p, p.title, `${p.subtitle || ''} ${p.summary || ''}`, `${p.description || ''} ${(p.tech || []).join(' ')} ${PROJECT_CAT[p.category] || ''} ${(p.features || []).join(' ')}`));
  pub('posts').forEach((p) => add('posts', 'posts', p, p.title, p.excerpt || p.body, `${p.body || ''} ${(p.tags || []).join(' ')} ${POST_CAT[p.category] || ''}`));
  pub('achievements').forEach((a) => add('achievements', 'achievements', a, a.title, a.description, ACH_CAT[a.category] || ''));
  pub('news').forEach((n) => add('news', 'news', n, n.title, n.body, NEWS_CAT[n.category] || ''));
  pub('works').forEach((w) => add('works', 'works', w, w.title, w.description, WORK_CAT[w.category] || ''));
  pub('library').forEach((l) => add('library', 'library', l, l.title, l.description, `${(l.tags || []).join(' ')} ${LIB_TYPE[l.type] || ''}`));
  pub('skills').forEach((s) => add('skills', 'skills', s, s.name, SKILL_CAT[s.category] || '', s.note));
  pub('certificates').forEach((c) => add('more', 'certificates', c, c.title, `${c.issuer || ''} ${c.description || ''}`, CERT_TYPE[c.type] || ''));
  pub('initiatives').forEach((x) => add('more', 'initiatives', x, x.title, x.description));
  pub('services').forEach((x) => add('more', 'services', x, x.title, x.description));
  pub('faq').forEach((x) => add('more', 'faq', x, x.question, x.answer));
  pub('gallery').forEach((x) => add('more', 'gallery', x, x.title, x.caption || ''));
  pub('goals').forEach((x) => add('more', 'goals', x, x.title, x.description));
  pub('learning').forEach((x) => add('more', 'learning', x, x.title, x.description));
  pub('tools').forEach((x) => add('more', 'tools', x, x.title, x.description));
  return out;
}

let cache = null, cacheFor = null;
export function search(q, { group = 'all', limit = 60 } = {}) {
  if (cacheFor !== store.data) { cache = buildIndex(); cacheFor = store.data; }
  const parts = normalizeAr(q).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const res = [];
  for (const r of cache) {
    if (group !== 'all' && r.group !== group) continue;
    if (!parts.every((p) => r.hay.includes(p))) continue;
    let score = 1;
    if (parts.every((p) => r.nt.includes(p))) score += 10;
    if (r.nt.startsWith(parts[0])) score += 4;
    if (r.group === 'projects' || r.group === 'pages') score += 1;
    res.push({ ...r, score });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, limit);
}
export function groupCounts(q) {
  const all = search(q, { limit: 500 });
  const counts = { all: all.length };
  all.forEach((r) => { counts[r.group] = (counts[r.group] || 0) + 1; });
  return counts;
}
export function invalidateSearch() { cacheFor = null; }
