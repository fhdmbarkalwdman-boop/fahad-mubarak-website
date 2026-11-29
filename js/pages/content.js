/* content.js — المقالات، المدونة، صفحة القراءة، الأخبار، المكتبة الرقمية. */
import { $, $$, esc, icon, fmtDate, byOrder, byDateDesc, matches, debounce, readingMinutes, minutesLabel, wordCount, fmtNum, clamp, safeUrl, copyText, excerpt } from '../core/util.js';
import { store } from '../core/store.js';
import { prefs } from '../core/prefs.js';
import { pageHead, empty, badge, chips, media, postCard, newsCard, libraryCard, favButton, shareBar, extLink, pathFor, tag } from '../core/components.js';
import { POST_CAT, NEWS_CAT, LIB_TYPE, POST_LEVEL } from '../core/labels.js';
import { shareURL, SINGLE } from '../core/env.js';
import { renderMarkdown, paragraphs } from '../core/md.js';
import { media as mediaStore } from '../core/media.js';
import { applyFontScale } from '../core/layout.js';
import { toast } from '../core/ui.js';
import { notFoundView } from './portfolio.js';
import { router } from '../core/router.js';
import { communityBlock, mountCommunity } from '../core/community.js';

const setQuery = (params) => router.setQuery(params);

const postsOf = (kind) => store.visible('posts').filter((p) => (kind === 'blog' ? p.kind === 'blog' : p.kind !== 'blog')).sort(byDateDesc('publishedAt'));

function listing(kind, { query }) {
  const isBlog = kind === 'blog';
  const all = postsOf(kind);
  const state = { cat: query.get('cat') || 'all', tag: query.get('tag') || '', q: query.get('q') || '', sort: query.get('sort') || 'new' };
  const cats = Object.entries(POST_CAT).filter(([k]) => all.some((p) => p.category === k));
  const tags = [...new Set(all.flatMap((p) => p.tags || []))].slice(0, 20);
  const featured = all.find((p) => p.featured);
  const series = seriesList(all);
  const title = isBlog ? 'مدونتي' : 'مقالاتي';
  const desc = isBlog ? 'تجارب شخصية وأفكار وملاحظات قصيرة من رحلتي مع التقنية.' : 'مقالات تقنية وتعليمية في البرمجة والذكاء الاصطناعي والأمن السيبراني، وشروحات أكتبها بنفسي.';
  return {
    title, description: desc, noindex: !all.length,
    html: `${pageHead({ eyebrow: isBlog ? 'المدونة' : 'المقالات', title, desc, actions: `${isBlog ? '' : `<a class="btn btn-primary btn-sm" href="/write">${icon('edit')} اكتب مقالًا</a>`}<a class="btn btn-outline btn-sm" href="${isBlog ? '/articles' : '/blog'}">${icon(isBlog ? 'edit' : 'message')} ${isBlog ? 'المقالات' : 'المدونة'}</a>${all.length && !SINGLE && store.settings.articles?.rss !== false ? `<a class="btn btn-ghost btn-sm" href="/feed.xml" data-native target="_blank" rel="noopener" title="تابع الجديد في قارئ الأخبار (RSS)">${icon('bolt')} RSS</a>` : ''}` })}
    <section class="section-tight"><div class="container">
      ${featured && !state.q && !state.tag && state.cat === 'all' ? featuredPost(featured) : ''}
      ${series.length ? `<div class="series-strip" aria-label="السلاسل">${series.map(([name, parts]) => `<a class="series-pill" href="${pathFor('posts', parts[0])}">${icon('layers')}<span><b>${esc(name)}</b><small>${fmtNum(parts.length)} أجزاء</small></span></a>`).join('')}</div>` : ''}
      ${all.length ? `<div class="toolbar">
        <label class="search-field">${icon('search')}<span class="sr-only">بحث</span><input type="search" class="input" data-q placeholder="ابحث في ${title}…" value="${esc(state.q)}" autocomplete="off"></label>
        <select class="input" data-sort aria-label="الترتيب"><option value="new">الأحدث أولًا</option><option value="old"${state.sort === 'old' ? ' selected' : ''}>الأقدم أولًا</option><option value="read"${state.sort === 'read' ? ' selected' : ''}>الأقصر قراءة</option></select>
        ${cats.length > 1 ? chips('cat', [['all', 'الكل', all.length], ...cats.map(([k, l]) => [k, l, all.filter((p) => p.category === k).length])], state.cat, { label: 'التصنيف' }) : ''}
        ${tags.length ? `<div class="tags" aria-label="الوسوم">${tags.map((t) => `<button type="button" class="chip${state.tag === t ? ' is-active' : ''}" data-tag="${esc(t)}" aria-pressed="${state.tag === t}">#${esc(t)}</button>`).join('')}</div>` : ''}
      </div><p class="result-count" data-count aria-live="polite"></p><div data-list></div>`
        : empty({ title: isBlog ? 'لا توجد تدوينات منشورة بعد' : 'لا توجد مقالات منشورة بعد', text: 'أعمل على كتابة محتوى جديد، وسيظهر هنا عند نشره. ولديك فكرة؟ يمكنك أن تكتب مقالًا وتشاركه.', ic: 'edit', action: `<a class="btn btn-primary" href="/write">${icon('edit')} اكتب مقالًا</a><a class="btn btn-outline" href="/news">تابع آخر الأخبار</a>` })}
    </div></section>`,
    mount(root) {
      const list = $('[data-list]', root);
      if (!list) return;
      const draw = () => {
        let items = all.filter((p) => (state.cat === 'all' || p.category === state.cat) && (!state.tag || (p.tags || []).includes(state.tag)) && matches(`${p.title} ${p.excerpt} ${p.body} ${(p.tags || []).join(' ')}`, state.q));
        if (state.sort === 'old') items = items.slice().reverse();
        if (state.sort === 'read') items = items.slice().sort((a, b) => wordCount(a.body) - wordCount(b.body));
        list.innerHTML = items.length ? `<div class="grid grid-3">${items.map(postCard).join('')}</div>` : empty({ title: 'لا توجد نتائج مطابقة', ic: 'search' });
        $('[data-count]', root).textContent = `${fmtNum(items.length)} من ${fmtNum(all.length)}`;
        $$('[data-tag]', root).forEach((b) => { const on = b.dataset.tag === state.tag; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
        setQuery({ cat: state.cat, tag: state.tag, q: state.q, sort: state.sort === 'new' ? '' : state.sort });
        if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
      };
      $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value; draw(); }, 150));
      $('[data-sort]', root).addEventListener('change', (e) => { state.sort = e.target.value; draw(); });
      root.addEventListener('click', (e) => {
        const c = e.target.closest('[data-chip="cat"]');
        if (c) { state.cat = c.dataset.value; $$('[data-chip="cat"]', root).forEach((b) => { const on = b === c; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); }); draw(); }
        const t = e.target.closest('[data-tag]');
        if (t) { state.tag = state.tag === t.dataset.tag ? '' : t.dataset.tag; draw(); }
      });
      draw();
    }
  };
}

/* a series: the posts sharing the same «series» name, oldest first */
function seriesList(all) {
  const m = new Map();
  all.forEach((p) => { const k = String(p.series || '').trim(); if (k) m.set(k, [...(m.get(k) || []), p]); });
  return [...m.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => [k, v.slice().sort((a, b) => String(a.publishedAt || '').localeCompare(String(b.publishedAt || '')))]);
}
const levelBadge = (lv) => (POST_LEVEL[lv] ? `<span class="level-badge is-${esc(lv)}" title="مستوى القارئ"><i></i><i></i><i></i>${esc(POST_LEVEL[lv])}</span>` : '');
function featuredPost(p) {
  return `<article class="featured-post">
    <a class="featured-media" href="${pathFor('posts', p)}" tabindex="-1" aria-hidden="true">${media(p.cover, { seed: p.id, label: p.title, kind: POST_CAT[p.category] || '', eager: true })}</a>
    <div class="featured-body">
      <span class="featured-flag">${icon('star')} مقال مميز</span>
      <h2><a href="${pathFor('posts', p)}">${esc(p.title)}</a></h2>
      <p>${esc(p.excerpt || excerpt(p.body, 220))}</p>
      <div class="featured-meta"><span>${icon('calendar')} ${esc(fmtDate(p.publishedAt || p.createdAt))}</span><span>${icon('clock')} ${minutesLabel(readingMinutes(p.body))} قراءة</span>${levelBadge(p.level)}</div>
      <a class="btn btn-primary" href="${pathFor('posts', p)}">اقرأ المقال ${icon('arrow-left')}</a>
    </div>
  </article>`;
}
/* «العنوان | الرابط» per line → [{ title, url }] (only safe https links) */
function parseSources(list) {
  return (Array.isArray(list) ? list : String(list || '').split('\n')).map((line) => {
    const raw = String(line || '').trim();
    if (!raw) return null;
    const [a, b] = raw.split(/\s+\|\s+|\s*\|\s*(?=https?:)/);
    const url = [b, a].find((x) => /^https?:\/\//i.test(String(x || '').trim()));
    const title = (url === a ? b : a) || url || raw;
    return { title: String(title).trim(), url: url && safeUrl(url.trim(), { allowRelative: false }) ? url.trim() : '' };
  }).filter(Boolean);
}
function authorBox(p) {
  const s = store.settings;
  const own = !p.author || [s.siteName, s.fullName].includes(p.author);
  if (own) {
    return `<aside class="author-box" aria-label="عن الكاتب">
      <span class="author-avatar">${s.avatar ? `<img src="${esc(s.avatar)}" alt="" loading="lazy">` : '<svg viewBox="0 0 1140 1140" aria-hidden="true"><use href="#i-logo"></use></svg>'}</span>
      <div><small>كتبه</small><b>${esc(s.fullName || s.siteName)}</b><p>${esc(excerpt(s.bioShort || '', 190))}</p>
      <div class="author-links"><a class="link-btn" href="/about">${icon('user')} من أنا</a><a class="link-btn" href="/contact">${icon('mail')} راسلني</a></div></div>
    </aside>`;
  }
  return `<aside class="author-box is-guest" aria-label="عن الكاتب">
    <span class="author-avatar">${esc((p.author || '؟').trim().charAt(0))}</span>
    <div><small>كاتب ضيف من مجتمع الموقع</small><b>${esc(p.author)}</b><p>نُشر هذا المقال بعد مراجعته. لديك فكرة تستحق المشاركة؟ اكتب مقالك وأرسله للمراجعة.</p>
    <div class="author-links"><a class="link-btn" href="/write">${icon('edit')} اكتب مقالًا</a></div></div>
  </aside>`;
}

export const views = {
  articles: (ctx) => listing('article', ctx),
  blog: (ctx) => listing('blog', ctx),

  post({ params, path }) {
    const kind = path.startsWith('/blog') ? 'blog' : 'article';
    const all = postsOf(kind);
    const p = store.visible('posts').find((x) => x.slug === params.slug || x.id === params.slug);
    if (!p) return notFoundView('المقال غير موجود', 'ربما تغيّر رابط المقال أو لم يُنشر بعد.', kind === 'blog' ? '/blog' : '/articles', kind === 'blog' ? 'المدونة' : 'كل المقالات');
    const real = p.kind === 'blog' ? 'blog' : 'article';
    if (real !== kind) return { redirect: pathFor('posts', p) };
    const { html, headings } = renderMarkdown(p.body);
    const idx = all.indexOf(p);
    const newer = all[idx - 1], older = all[idx + 1];
    const score = (o) => (o.tags || []).filter((t) => (p.tags || []).includes(t)).length * 2 + (o.category === p.category ? 1 : 0);
    const related = store.visible('posts').filter((o) => o.id !== p.id).map((o) => [o, score(o)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([o]) => o);
    const minutes = readingMinutes(p.body);
    const sources = parseSources(p.sources);
    const series = String(p.series || '').trim() ? seriesList(store.visible('posts')).find(([k]) => k === String(p.series).trim()) : null;
    const part = series ? series[1].indexOf(p) : -1;
    const listHref = real === 'blog' ? '/blog' : '/articles';
    const opt = { progress: true, listen: true, authorBox: true, related: true, codeCopy: true, ...(store.settings.articles || {}) };
    return {
      title: p.seoTitle || p.title,
      description: p.seoDescription || p.excerpt || p.body,
      html: `${opt.progress ? '<div class="read-progress" aria-hidden="true"><span data-progress></span></div>' : ''}
      ${pageHead({ eyebrow: POST_CAT[p.category] || (real === 'blog' ? 'تدوينة' : 'مقال'), title: p.title, desc: p.excerpt, crumbs: [[listHref, real === 'blog' ? 'مدونتي' : 'مقالاتي'], ['', p.title]],
        meta: `<span>${icon('user')} ${esc(p.author || store.settings.siteName)}</span><span>${icon('calendar')} ${esc(fmtDate(p.publishedAt || p.createdAt))}</span><span>${icon('clock')} ${minutesLabel(minutes)} قراءة</span>${p.updatedAt && p.publishedAt && p.updatedAt.slice(0, 10) > p.publishedAt.slice(0, 10) ? `<span>${icon('refresh')} حُدّث ${esc(fmtDate(p.updatedAt))}</span>` : ''}${levelBadge(p.level)}` })}
      <section class="section-tight"><div class="container article-layout">
        <article class="article-body" data-article>
          ${series ? `<details class="series-box"${part < 3 ? ' open' : ''}><summary>${icon('layers')}<span><small>سلسلة</small><b>${esc(series[0])}</b></span><em>الجزء ${fmtNum(part + 1)} من ${fmtNum(series[1].length)}</em></summary>
            <ol>${series[1].map((x, i) => `<li class="${x === p ? 'is-current' : ''}">${x === p ? `<span aria-current="page"><i>${fmtNum(i + 1)}</i>${esc(x.title)}</span>` : `<a href="${pathFor('posts', x)}"><i>${fmtNum(i + 1)}</i>${esc(x.title)}</a>`}</li>`).join('')}</ol></details>` : ''}
          ${p.cover ? `<div class="article-cover">${media(p.cover, { seed: p.id, label: p.title, eager: true })}</div>` : ''}
          <div class="prose" data-prose>${html || paragraphs(p.excerpt)}</div>
          ${sources.length ? `<section class="sources" aria-labelledby="src-h"><h2 id="src-h">${icon('book')} المصادر والمراجع</h2><ol>${sources.map((x) => `<li>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)} ${icon('external')}</a>` : esc(x.title)}</li>`).join('')}</ol></section>` : ''}
          ${series && series[1][part + 1] ? `<a class="series-next" href="${pathFor('posts', series[1][part + 1])}"><small>الجزء التالي من «${esc(series[0])}»</small><b>${esc(series[1][part + 1].title)}</b>${icon('arrow-left')}</a>` : ''}
          <footer class="article-foot">
            ${(p.tags || []).length ? `<div class="tags">${p.tags.map((t) => `<a class="tag" href="${listHref}?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}</div>` : ''}
            ${shareBar(p.title, pathFor('posts', p))}
            ${opt.authorBox ? authorBox(p) : ''}
            ${p.comments !== false ? communityBlock('posts', p) : `<p class="muted small comments-off">${icon('message')} التعليقات مغلقة على هذا المقال.</p>`}
            <nav class="project-nav" aria-label="مقالات أخرى">${older ? `<a href="${pathFor('posts', older)}"><small>${icon('arrow-right')} الأقدم</small><b>${esc(older.title)}</b></a>` : '<span></span>'}${newer ? `<a class="next" href="${pathFor('posts', newer)}"><small>الأحدث ${icon('arrow-left')}</small><b>${esc(newer.title)}</b></a>` : ''}</nav>
            ${opt.related && related.length ? `<section><h2 class="section-title" style="font-size:1.3rem;margin-bottom:14px">مقالات ذات صلة</h2><div class="grid grid-3">${related.map(postCard).join('')}</div></section>` : ''}
          </footer>
        </article>
        <aside class="article-aside">
          ${headings.length > 1 ? `<nav class="toc" aria-label="فهرس المقال"><details open data-toc><summary><h2>${icon('list')} في هذا المقال <small>${fmtNum(headings.length)}</small></h2>${icon('chevron-down')}</summary><ol>${headings.map((h) => `<li><a class="lvl-${h.level}" href="#${h.id}">${esc(h.text)}</a></li>`).join('')}</ol></details></nav>` : ''}
          <div class="panel reading-panel"><h2>أدوات القراءة</h2><div class="reading-tools">
            <button type="button" class="btn btn-outline btn-sm" data-fs="-1" aria-label="تصغير الخط">أ−</button>
            <button type="button" class="btn btn-outline btn-sm" data-fs="1" aria-label="تكبير الخط">أ+</button>
            <button type="button" class="btn btn-outline btn-sm" data-listen hidden aria-pressed="false">${icon('message')} <span>استمع</span></button>
            ${favButton('posts', p.id)}
          </div>${opt.progress ? `<p class="muted small reading-left" data-left>${minutesLabel(minutes)} قراءة</p>` : ''}</div>
        </aside>
      </div></section>`,
      mount(root) {
        mountCommunity(root);
        const prose = $('[data-prose]', root), article = $('[data-article]', root);
        if (matchMedia('(max-width:980px)').matches) $('[data-toc]', root)?.removeAttribute('open');
        // copy buttons on code, and a link on each heading
        if (opt.codeCopy) $$('pre', prose).forEach((pre) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'code-copy'; b.innerHTML = `${icon('copy')}<span>نسخ</span>`;
          b.addEventListener('click', async () => { const ok = await copyText(pre.querySelector('code')?.innerText || pre.innerText); b.querySelector('span').textContent = ok ? 'نُسخ' : 'تعذر'; setTimeout(() => { b.querySelector('span').textContent = 'نسخ'; }, 1600); });
          pre.classList.add('has-copy'); pre.append(b);
        });
        $$('h2[id], h3[id]', prose).forEach((h) => {
          const a = document.createElement('button');
          a.type = 'button'; a.className = 'h-anchor'; a.setAttribute('aria-label', 'نسخ رابط هذا القسم'); a.innerHTML = icon('link');
          a.addEventListener('click', async () => { const ok = await copyText(shareURL(pathFor('posts', p), store.settings.siteUrl) + '#' + h.id); toast(ok ? 'نُسخ رابط القسم.' : 'تعذر النسخ.', ok ? 'success' : 'error'); });
          h.append(a);
        });
        root.addEventListener('click', (e) => {
          const f = e.target.closest('[data-fs]');
          if (!f) return;
          const v = clamp((prefs.get('fontScale') || 1) + Number(f.dataset.fs) * 0.1, 0.85, 1.35);
          prefs.set('fontScale', Math.round(v * 100) / 100);
          applyFontScale(v);
          toast(`حجم الخط: ${Math.round(v * 100)}٪`, 'info');
        });
        // reading progress + time left
        const bar = $('[data-progress]', root), left = $('[data-left]', root);
        let ticking = false;
        const onScroll = () => {
          if (ticking || !bar) return; ticking = true;
          requestAnimationFrame(() => {
            ticking = false;
            const r = article.getBoundingClientRect();
            const total = Math.max(1, r.height - innerHeight * 0.6);
            const ratio = clamp(-r.top / total, 0, 1);
            bar.style.transform = `scaleX(${ratio})`;
            const m = Math.ceil(minutes * (1 - ratio));
            left.textContent = ratio >= 0.98 ? 'أنهيت القراءة ✓' : ratio > 0.02 ? `بقي ${minutesLabel(Math.max(1, m))}` : `${minutesLabel(minutes)} قراءة`;
          });
        };
        addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        // listen (the browser's own speech, Arabic voice when there is one)
        const listen = $('[data-listen]', root), synth = window.speechSynthesis;
        let speaking = false;
        const stopSpeech = () => { try { synth?.cancel(); } catch { /* ignore */ } speaking = false; if (listen) { listen.setAttribute('aria-pressed', 'false'); listen.querySelector('span').textContent = 'استمع'; } };
        if (opt.listen && listen && synth && 'SpeechSynthesisUtterance' in window) {
          listen.hidden = false;
          listen.addEventListener('click', () => {
            if (speaking) { stopSpeech(); return; }
            const text = `${p.title}. ${prose.innerText}`.replace(/\s+/g, ' ').slice(0, 30000);
            const parts = text.match(/[^.!؟?\n]{1,220}[.!؟?]?/g) || [text];
            const voice = synth.getVoices().find((v) => /^ar/i.test(v.lang));
            synth.cancel();
            parts.forEach((t, i) => {
              const u = new SpeechSynthesisUtterance(t);
              u.lang = voice?.lang || 'ar-SA'; if (voice) u.voice = voice; u.rate = 1;
              if (i === parts.length - 1) u.onend = stopSpeech;
              synth.speak(u);
            });
            speaking = true; listen.setAttribute('aria-pressed', 'true'); listen.querySelector('span').textContent = 'إيقاف';
            if (!voice) toast('قد لا يتوفر صوت عربي على هذا الجهاز؛ سيُقرأ بأقرب صوت متاح.', 'info');
          });
        }
        const links = $$('.toc a', root);
        let io = null;
        if (links.length && 'IntersectionObserver' in window) {
          const map = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
          io = new IntersectionObserver((entries) => {
            entries.forEach((en) => { if (en.isIntersecting) { links.forEach((l) => l.classList.remove('is-active')); map.get(en.target.id)?.classList.add('is-active'); } });
          }, { rootMargin: '-20% 0px -70% 0px' });
          $$('[data-prose] h2[id], [data-prose] h3[id], [data-prose] h4[id]', root).forEach((h) => io.observe(h));
        }
        this.unmount = () => { io?.disconnect(); removeEventListener('scroll', onScroll); if (speaking) stopSpeech(); };
      }
    };
  },

  news({ query }) {
    const all = store.visible('news').sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDateDesc('date')(a, b));
    const state = { cat: query.get('cat') || 'all' };
    const prev = prefs.get('prevVisit');
    const cats = Object.entries(NEWS_CAT).filter(([k]) => all.some((n) => n.category === k));
    const isNew = (n) => !!prev && String(n.date || n.createdAt).slice(0, 10) > prev.slice(0, 10);
    const fresh = all.filter(isNew).length;
    return {
      title: 'أخباري',
      description: 'آخر أخبار فهد مبارك وتحديثات مشاريعه وموقعه.',
      html: `${pageHead({ eyebrow: 'الأخبار', title: 'أخباري', desc: 'آخر التحديثات والمشاريع الجديدة والمشاركات والإعلانات وأخبار الموقع.', meta: fresh ? `<span>${badge(`${fresh} جديد منذ زيارتك السابقة`, 'success')}</span>` : '' })}
      <section class="section-tight"><div class="container">
        ${all.length ? `${cats.length > 1 ? `<div class="toolbar">${chips('cat', [['all', 'الكل', all.length], ...cats.map(([k, l]) => [k, l, all.filter((n) => n.category === k).length])], state.cat, { label: 'نوع الخبر' })}</div>` : ''}<div data-list></div>` : empty({ title: 'لا توجد أخبار بعد' })}
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root);
        if (!list) return;
        const draw = () => {
          const items = all.filter((n) => state.cat === 'all' || n.category === state.cat);
          list.innerHTML = `<div class="news-list">${items.map((n) => newsCard(n, { isNew: isNew(n) })).join('')}</div>`;
          setQuery({ cat: state.cat });
        };
        root.addEventListener('click', (e) => {
          const c = e.target.closest('[data-chip="cat"]');
          if (!c) return;
          state.cat = c.dataset.value;
          $$('[data-chip="cat"]', root).forEach((b) => { const on = b === c; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
          draw();
        });
        draw();
      }
    };
  },

  newsItem({ params }) {
    const all = store.visible('news').sort(byDateDesc('date'));
    const n = all.find((x) => x.id === params.id);
    if (!n) return notFoundView('الخبر غير موجود', 'ربما حُذف هذا الخبر أو تغيّر رابطه.', '/news', 'كل الأخبار');
    const others = all.filter((x) => x.id !== n.id).slice(0, 3);
    return {
      title: n.title,
      description: n.body,
      html: `${pageHead({ eyebrow: NEWS_CAT[n.category] || 'خبر', title: n.title, crumbs: [['/news', 'أخباري'], ['', n.title]], meta: `<span>${icon('calendar')} ${esc(fmtDate(n.date || n.createdAt))}</span>` })}
      <section class="section-tight"><div class="container narrow stack">
        ${n.image ? `<div class="article-cover">${media(n.image, { seed: n.id, label: n.title, eager: true })}</div>` : ''}
        <div class="prose">${renderMarkdown(n.body).html}</div>
        ${n.link ? `<div class="actions">${extLink(n.link, n.linkLabel || 'التفاصيل', 'btn btn-primary')}</div>` : ''}
        ${shareBar(n.title, pathFor('news', n))}
        ${n.comments !== false ? communityBlock('news', n) : ''}
        ${others.length ? `<section><h2 class="section-title" style="font-size:1.25rem;margin:12px 0">أخبار أخرى</h2><div class="news-list">${others.map((o) => newsCard(o)).join('')}</div></section>` : ''}
      </div></section>`,
      mount(root) { mountCommunity(root); }
    };
  },

  library({ query }) {
    const all = store.visible('library', byOrder);
    const state = { type: query.get('type') || 'all', q: query.get('q') || '' };
    const types = Object.entries(LIB_TYPE).filter(([k]) => all.some((l) => l.type === k));
    return {
      title: 'مكتبتي الرقمية',
      description: 'مصادر مختارة لتعلم البرمجة والذكاء الاصطناعي والأمن السيبراني، وأدوات وروابط مفيدة.',
      html: `${pageHead({ eyebrow: 'المكتبة', title: 'مكتبتي الرقمية', desc: 'مصادر أتعلم منها وأنصح بها: مواقع ودورات وأدوات وكتب وملفات مفيدة، معظمها مجاني.' })}
      <section class="section-tight"><div class="container">
        ${all.length ? `<div class="toolbar">
          <label class="search-field">${icon('search')}<span class="sr-only">بحث في المكتبة</span><input type="search" class="input" data-q placeholder="ابحث عن مصدر أو موضوع…" value="${esc(state.q)}" autocomplete="off"></label>
          ${chips('type', [['all', 'الكل', all.length], ...types.map(([k, l]) => [k, l, all.filter((x) => x.type === k).length])], state.type, { label: 'نوع المصدر' })}
        </div><p class="result-count" data-count aria-live="polite"></p><div data-list></div>` : empty({ title: 'المكتبة فارغة حاليًا' })}
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root);
        if (!list) return;
        const draw = () => {
          const items = all.filter((l) => (state.type === 'all' || l.type === state.type) && matches(`${l.title} ${l.description} ${(l.tags || []).join(' ')} ${LIB_TYPE[l.type] || ''}`, state.q));
          list.innerHTML = items.length ? `<div class="lib-grid">${items.map(libraryCard).join('')}</div>` : empty({ title: 'لا توجد مصادر مطابقة', ic: 'search' });
          $('[data-count]', root).textContent = `${fmtNum(items.length)} من ${fmtNum(all.length)} مصادر`;
          setQuery({ type: state.type, q: state.q });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value; draw(); }, 150));
        root.addEventListener('click', (e) => {
          const c = e.target.closest('[data-chip="type"]');
          if (!c) return;
          state.type = c.dataset.value;
          $$('[data-chip="type"]', root).forEach((b) => { const on = b === c; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
          draw();
        });
        draw();
      }
    };
  }
};
