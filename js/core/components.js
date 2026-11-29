/* components.js — HTML builders shared by the public pages and the admin previews. */
import { esc, icon, fmtDate, safeUrl, safeImageRef, excerpt, readingMinutes, minutesLabel, isExternal } from './util.js';
import { PROJECT_STAGE, PROJECT_CAT, ACH_KIND, ACH_CAT, ACH_PROGRESS, WORK_CAT, POST_CAT, NEWS_CAT, LIB_TYPE, CERT_TYPE, SOCIAL } from './labels.js';
import { prefs } from './prefs.js';
import { shareURL } from './env.js';
import { store } from './store.js';

/* ---------- paths ---------- */
export function pathFor(col, it) {
  if (!it) return '/';
  switch (col) {
    case 'projects': return `/projects/${encodeURIComponent(it.slug || it.id)}`;
    case 'posts': return `/${it.kind === 'blog' ? 'blog' : 'articles'}/${encodeURIComponent(it.slug || it.id)}`;
    case 'news': return `/news/${encodeURIComponent(it.id)}`;
    case 'works': return `/works/${encodeURIComponent(it.id)}`;
    case 'pages': return `/p/${encodeURIComponent(it.slug)}`;
    case 'achievements': return `/achievements#${esc(it.id)}`;
    case 'certificates': return `/certificates#${esc(it.id)}`;
    case 'gallery': return `/gallery#${esc(it.id)}`;
    case 'initiatives': return `/initiatives#${esc(it.id)}`;
    case 'library': return `/library#${esc(it.id)}`;
    case 'skills': return '/skills';
    case 'services': return '/services';
    case 'faq': return `/faq#${esc(it.id)}`;
    case 'goals': return '/goals';
    case 'learning': return '/learning';
    case 'tools': return '/tools';
    case 'interests': return '/interests';
    case 'changelog': return `/versions#${esc(it.id)}`;
    default: return '/';
  }
}

/* ---------- small pieces ---------- */
export const badge = (text, tone = 'muted', ic = '') => `<span class="badge badge-${tone}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
export const stageBadge = (stage) => { const s = PROJECT_STAGE[stage]; return s ? badge(s.label, s.tone, s.icon) : ''; };
export const tag = (t) => `<span class="tag">${esc(t)}</span>`;

function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* generated cover art: deterministic, on-brand, no external images needed */
export function coverArt(seed = '', label = '', kind = '') {
  const h = hash(seed + kind);
  const v = h % 5;
  const glyph = Array.from(String(label || seed).replace(/^(منصة|مشروع|موقع)\s+/, '').trim())[0] || 'F';
  return `<div class="art art-v${v}" aria-hidden="true"><span class="art-orb art-orb-a"></span><span class="art-orb art-orb-b"></span><span class="art-grid"></span><span class="art-glyph">${esc(glyph)}</span>${kind ? `<span class="art-kind">${esc(kind)}</span>` : ''}</div>`;
}

/* <img> that understands idb: refs and lazy loading, wrapped in a ratio box */
export function media(ref, { alt = '', ratio = '16/10', cls = '', seed = '', label = '', kind = '', eager = false, fit = 'cover' } = {}) {
  const src = safeImageRef(ref);
  const style = `style="aspect-ratio:${esc(ratio)}"`;
  if (!src) return `<div class="media media-art ${cls}" ${style}>${coverArt(seed || label, label, kind)}</div>`;
  const img = /^idb:/.test(src)
    ? `<img data-ref="${esc(src)}" alt="${esc(alt)}" decoding="async"${eager ? '' : ' loading="lazy"'} class="fit-${fit}">`
    : `<img src="${esc(src)}" alt="${esc(alt)}" decoding="async"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} class="fit-${fit}">`;
  return `<div class="media ${cls}" ${style}>${img}<div class="media-fallback">${coverArt(seed || label, label, kind)}</div></div>`;
}

export function pageHead({ eyebrow = '', title = '', desc = '', crumbs = [], actions = '', meta = '' }) {
  const trail = [['/', 'الرئيسية'], ...crumbs];
  return `<header class="page-head"><div class="container">
    <nav class="breadcrumbs" aria-label="مسار التنقل"><ol>${trail.map(([href, label], i) => i === trail.length - 1 && !href
      ? `<li aria-current="page">${esc(label)}</li>`
      : `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join('')}${!crumbs.length || crumbs[crumbs.length - 1][0] ? `<li aria-current="page">${esc(title)}</li>` : ''}</ol></nav>
    ${eyebrow ? `<span class="eyebrow"><span></span>${esc(eyebrow)}</span>` : ''}
    <h1 class="page-title">${esc(title)}</h1>
    ${desc ? `<p class="page-desc">${esc(desc)}</p>` : ''}
    ${meta ? `<div class="page-meta">${meta}</div>` : ''}
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div></header>`;
}

export function sectionHead({ eyebrow = '', title = '', desc = '', link = null, id = '' }) {
  return `<div class="section-head"${id ? ` id="${esc(id)}"` : ''}><div>${eyebrow ? `<span class="eyebrow"><span></span>${esc(eyebrow)}</span>` : ''}<h2 class="section-title">${esc(title)}</h2>${desc ? `<p class="section-desc">${esc(desc)}</p>` : ''}</div>${link ? `<a class="section-link" href="${esc(link[0])}">${esc(link[1])} ${icon('arrow-left')}</a>` : ''}</div>`;
}

export function empty({ title = 'لا يوجد محتوى بعد', text = '', ic = 'inbox', action = '' } = {}) {
  return `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

export function favButton(type, id, { compact = false, label = 'المفضلة' } = {}) {
  const on = prefs.isFav(type, id);
  return `<button type="button" class="${compact ? 'icon-btn fav-btn' : 'btn btn-outline fav-btn'}${on ? ' is-on' : ''}" data-fav="${esc(type)}:${esc(id)}" aria-pressed="${on}" aria-label="${on ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}">${icon('bookmark')}${compact ? '' : `<span>${on ? 'في المفضلة' : esc(label)}</span>`}</button>`;
}

export function shareBar(title, path) {
  const url = encodeURIComponent(typeof location !== 'undefined' ? shareURL(path, store.published ? store.settings.siteUrl : '') : path);
  const t = encodeURIComponent(title);
  return `<div class="share" aria-label="مشاركة">
    <span class="share-label">${icon('share')} مشاركة</span>
    <button type="button" class="icon-btn" data-share-native data-title="${esc(title)}" data-path="${esc(path)}" aria-label="مشاركة عبر الجهاز">${icon('share')}</button>
    <button type="button" class="icon-btn" data-copy-link="${esc(path)}" aria-label="نسخ الرابط">${icon('link')}</button>
    <a class="icon-btn" href="https://x.com/intent/post?text=${t}&url=${url}" target="_blank" rel="noopener noreferrer" aria-label="مشاركة على X">${icon('x')}</a>
    <a class="icon-btn" href="https://wa.me/?text=${t}%20${url}" target="_blank" rel="noopener noreferrer" aria-label="مشاركة على واتساب">${icon('whatsapp')}</a>
    <a class="icon-btn" href="https://t.me/share/url?url=${url}&text=${t}" target="_blank" rel="noopener noreferrer" aria-label="مشاركة على تيليجرام">${icon('telegram')}</a>
  </div>`;
}

export function extLink(url, label, cls = 'btn btn-outline', ic = 'external') {
  const u = safeUrl(url);
  if (!u) return '';
  const ext = isExternal(u);
  return `<a class="${cls}" href="${esc(u)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon(ext ? ic : 'arrow-left')}<span>${esc(label)}</span></a>`;
}

export function socialLinks(socials = [], { size = '' } = {}) {
  const list = socials.filter((s) => s && (s.url || s.handle));
  if (!list.length) return '';
  return `<ul class="socials ${size}">${list.map((s) => {
    const p = SOCIAL[s.platform] || SOCIAL.website;
    const url = safeUrl(s.url || p.url(String(s.handle || '').replace(/^@/, '')));
    if (!url) return '';
    return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer me" aria-label="${esc(p.label)}: ${esc(s.handle || '')}">${icon(p.icon)}<span class="social-text"><b>${esc(p.label)}</b><small dir="ltr">${esc(s.handle || '')}</small></span></a></li>`;
  }).join('')}</ul>`;
}

/* ---------- cards ---------- */
export function projectCard(p, i = 0) {
  const cat = PROJECT_CAT[p.category] || '';
  return `<article class="card project-card">
    <a class="card-media" href="${pathFor('projects', p)}" tabindex="-1" aria-hidden="true">${media(p.cover || (p.images || [])[0], { seed: p.id, label: p.title, kind: cat })}</a>
    <div class="card-body">
      <div class="card-meta">${stageBadge(p.stage)}${cat ? `<span class="muted small">${esc(cat)}</span>` : ''}</div>
      <h3 class="card-title"><a href="${pathFor('projects', p)}">${esc(p.title)}</a></h3>
      ${p.subtitle ? `<p class="card-sub">${esc(p.subtitle)}</p>` : ''}
      <p class="card-text">${esc(excerpt(p.summary, 150))}</p>
      ${(p.tech || []).length ? `<div class="tags">${p.tech.slice(0, 4).map(tag).join('')}</div>` : ''}
      <div class="card-foot"><a class="card-link" href="${pathFor('projects', p)}">تفاصيل المشروع ${icon('arrow-left')}</a>${favButton('projects', p.id, { compact: true })}</div>
    </div>
  </article>`;
}

export function postCard(p) {
  const minutes = readingMinutes(p.body);
  return `<article class="card post-card">
    <a class="card-media" href="${pathFor('posts', p)}" tabindex="-1" aria-hidden="true">${media(p.cover, { seed: p.id, label: p.title, kind: POST_CAT[p.category] || '' })}</a>
    <div class="card-body">
      <div class="card-meta"><span class="badge badge-accent">${esc(POST_CAT[p.category] || (p.kind === 'blog' ? 'تدوينة' : 'مقال'))}</span><span class="muted small">${icon('calendar')} ${fmtDate(p.publishedAt || p.createdAt)}</span></div>
      <h3 class="card-title"><a href="${pathFor('posts', p)}">${esc(p.title)}</a></h3>
      <p class="card-text">${esc(p.excerpt || excerpt(p.body, 150))}</p>
      <div class="card-foot"><span class="muted small">${icon('clock')} ${minutesLabel(minutes)} قراءة${p.series ? ` · ${icon('layers')} ${esc(p.series)}` : ''}</span>${favButton('posts', p.id, { compact: true })}</div>
    </div>
  </article>`;
}

export function newsCard(n, { isNew = false } = {}) {
  return `<article class="news-card${n.pinned ? ' is-pinned' : ''}" id="${esc(n.id)}">
    <div class="news-date"><b>${esc(fmtDate(n.date || n.createdAt))}</b>${n.pinned ? badge('مثبّت', 'accent', 'pin') : ''}${isNew ? badge('جديد', 'success') : ''}</div>
    <div class="news-body">
      <span class="muted small">${esc(NEWS_CAT[n.category] || 'خبر')}</span>
      <h3><a href="${pathFor('news', n)}">${esc(n.title)}</a></h3>
      <p>${esc(excerpt(n.body, 200))}</p>
    </div>
  </article>`;
}

export function workCard(w) {
  return `<article class="card work-card" id="${esc(w.id)}">
    <button type="button" class="card-media work-open" data-work="${esc(w.id)}" aria-label="عرض تفاصيل ${esc(w.title)}">${media(w.image, { seed: w.id, label: w.title, kind: WORK_CAT[w.category] || '', ratio: '4/3' })}<span class="work-zoom">${icon('zoom')}</span></button>
    <div class="card-body">
      <span class="muted small">${esc(WORK_CAT[w.category] || '')}</span>
      <h3 class="card-title"><button type="button" class="link-btn" data-work="${esc(w.id)}">${esc(w.title)}</button></h3>
      ${w.description ? `<p class="card-text">${esc(excerpt(w.description, 110))}</p>` : ''}
    </div>
  </article>`;
}

export function achievementItem(a, { linkTitle = true } = {}) {
  const kind = ACH_KIND[a.kind] || ACH_KIND.experience;
  return `<article class="ach-item ach-${esc(a.kind)}" id="${esc(a.id)}" data-cat="${esc(a.category)}" data-kind="${esc(a.kind)}">
    <span class="ach-dot" aria-hidden="true">${icon(kind.icon)}</span>
    <div class="ach-card">
      <div class="ach-meta">${badge(kind.single, kind.tone)}<span class="muted small">${esc(ACH_CAT[a.category] || '')}</span>${a.progress ? `<span class="muted small">· ${esc(ACH_PROGRESS[a.progress] || '')}</span>` : ''}</div>
      <h3>${linkTitle && a.link ? `<a href="${esc(safeUrl(a.link))}">${esc(a.title)}</a>` : esc(a.title)}</h3>
      ${a.description ? `<p>${esc(a.description)}</p>` : ''}
      ${a.issuer ? `<p class="ach-issuer muted small">${icon('flag')} الجهة: ${esc(a.issuer)}</p>` : ''}
      ${(a.proofs || []).length ? `<div class="ach-proofs" aria-label="الشهادات والإثباتات">${a.proofs.slice(0, 6).map((ref, i) => `<button type="button" class="ach-proof" data-proof="${esc(a.id)}" data-i="${i}" aria-label="عرض الإثبات ${i + 1}">${media(ref, { seed: a.id + i, label: a.title, alt: 'إثبات: ' + a.title })}</button>`).join('')}</div>` : ''}
      <div class="ach-foot">
        ${a.date ? `<span class="muted small">${icon('calendar')} ${esc(fmtDate(a.date))}</span>` : ''}
        ${a.certificate ? `<button type="button" class="link-btn small" data-cert-view="${esc(a.id)}">${icon('award')} عرض الشهادة</button>` : ''}
        ${a.image ? `<button type="button" class="link-btn small" data-ach-img="${esc(a.id)}">${icon('image')} الصورة</button>` : ''}
        ${a.link ? `<a class="link-btn small" href="${esc(safeUrl(a.link))}"${isExternal(a.link) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon('link')} الرابط</a>` : ''}
      </div>
    </div>
  </article>`;
}

export function libraryCard(l) {
  const url = safeUrl(l.url);
  const file = l.file;
  return `<article class="lib-card" id="${esc(l.id)}">
    <div class="lib-top"><span class="lib-icon">${icon(l.type === 'file' || file ? 'download' : l.type === 'book' ? 'book' : l.type === 'ai' ? 'spark' : l.type === 'tool' ? 'wrench' : 'link')}</span><span class="muted small">${esc(LIB_TYPE[l.type] || '')}</span></div>
    <h3>${esc(l.title)}</h3>
    ${l.description ? `<p>${esc(l.description)}</p>` : ''}
    ${(l.tags || []).length ? `<div class="tags">${l.tags.slice(0, 4).map(tag).join('')}</div>` : ''}
    <div class="lib-actions">
      ${file ? (/^idb:/.test(file) ? `<a class="btn btn-primary btn-sm" data-ref="${esc(file)}" download="${esc(l.fileName || 'file')}">${icon('download')} تحميل</a>` : `<a class="btn btn-primary btn-sm" href="${esc(safeUrl(file))}" download="${esc(l.fileName || '')}" data-native>${icon('download')} تحميل</a>`) : ''}
      ${url ? `<a class="btn btn-outline btn-sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')} فتح الرابط</a>` : ''}
      ${favButton('library', l.id, { compact: true })}
    </div>
  </article>`;
}

export function certCard(c) {
  return `<article class="card cert-card" id="${esc(c.id)}">
    <button type="button" class="card-media" data-cert="${esc(c.id)}" aria-label="عرض ${esc(c.title)}">${media(c.image, { seed: c.id, label: c.title, kind: CERT_TYPE[c.type] || '', ratio: '4/3', fit: 'contain' })}</button>
    <div class="card-body">
      <span class="muted small">${esc(CERT_TYPE[c.type] || '')}</span>
      <h3 class="card-title">${esc(c.title)}</h3>
      <p class="card-text">${[c.issuer, c.date ? fmtDate(c.date) : ''].filter(Boolean).map(esc).join(' · ')}</p>
      ${c.description ? `<p class="card-text">${esc(excerpt(c.description, 120))}</p>` : ''}
      ${c.link ? extLink(c.link, 'رابط التحقق', 'link-btn small') : ''}
    </div>
  </article>`;
}

export function progressSteps(stages = []) {
  if (!stages.length) return '';
  return `<ol class="steps">${stages.map((s) => `<li class="step step-${esc(s.state || 'next')}"><span class="step-dot">${icon(s.state === 'done' ? 'check' : s.state === 'current' ? 'refresh' : 'clock')}</span><div><b>${esc(s.title)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ''}<small class="step-state">${s.state === 'done' ? 'مكتملة' : s.state === 'current' ? 'جارية الآن' : 'قادمة'}</small></div></li>`).join('')}</ol>`;
}

/* filter chips: options = [[value,label,count]] */
export function chips(name, options, active = 'all', { label = 'تصفية' } = {}) {
  return `<div class="chips" role="group" aria-label="${esc(label)}">${options.map(([v, l, n]) => `<button type="button" class="chip${v === active ? ' is-active' : ''}" data-chip="${esc(name)}" data-value="${esc(v)}" aria-pressed="${v === active}">${esc(l)}${n != null ? `<span class="chip-n">${n}</span>` : ''}</button>`).join('')}</div>`;
}
