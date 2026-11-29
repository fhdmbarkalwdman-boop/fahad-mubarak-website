/* portfolio.js — الإنجازات، المشاريع وصفحة كل مشروع، الأعمال، المبادرات، الشهادات، معرض الصور. */
import { $, $$, esc, icon, fmtDate, byOrder, matches, debounce, safeUrl, isExternal, fmtNum, parseDate } from '../core/util.js';
import { store } from '../core/store.js';
import { pageHead, sectionHead, empty, badge, chips, media, projectCard, workCard, achievementItem, certCard, stageBadge, progressSteps, favButton, shareBar, extLink, pathFor, tag } from '../core/components.js';
import { ACH_KIND, ACH_CAT, PROJECT_STAGE, PROJECT_CAT, WORK_CAT, CERT_TYPE, INIT_STATE } from '../core/labels.js';
import { paragraphs } from '../core/md.js';
import { lightbox, modal } from '../core/ui.js';
import { media as mediaStore } from '../core/media.js';
import { router } from '../core/router.js';
import { communityBlock, mountCommunity } from '../core/community.js';

/* keep filter state in the URL (shareable, survives refresh) without re-rendering the page */
const setQuery = (params) => router.setQuery(params);
function bindChips(root, onChange) {
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-chip]');
    if (!c || !root.contains(c)) return;
    $$(`[data-chip="${c.dataset.chip}"]`, root).forEach((b) => { const on = b === c; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
    onChange(c.dataset.chip, c.dataset.value);
  });
}

/* ================= achievements ================= */
function achievementsList(list, view) {
  if (!list.length) return empty({ title: 'لا توجد نتائج مطابقة', text: 'جرّب كلمة أخرى أو أزل التصفية.', ic: 'search' });
  if (view === 'category') {
    return `<div class="ach-cols">${Object.entries(ACH_CAT).map(([k, l]) => { const g = list.filter((a) => a.category === k); return g.length ? `<section><h2 class="section-title" style="font-size:1.2rem;margin-bottom:14px">${esc(l)} <span class="chip-n">${g.length}</span></h2><div class="timeline">${g.map((a) => achievementItem(a)).join('')}</div></section>` : ''; }).join('')}</div>`;
  }
  const dated = list.filter((a) => parseDate(a.date)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const undated = list.filter((a) => !parseDate(a.date));
  const years = [...new Set(dated.map((a) => a.date.slice(0, 4)))];
  return `<div class="timeline">${years.map((y) => `<h2 class="tl-year">${esc(y)}</h2>${dated.filter((a) => a.date.startsWith(y)).map((a) => achievementItem(a)).join('')}`).join('')}${undated.length ? `<h2 class="tl-year">${years.length ? 'محطات بدون تاريخ محدد' : 'المحطات'}</h2>${undated.map((a) => achievementItem(a)).join('')}` : ''}</div>`;
}

/* ================= views ================= */
export const views = {
  achievements({ query }) {
    const all = store.visible('achievements', byOrder);
    const state = { kind: query.get('kind') || 'all', cat: query.get('cat') || 'all', q: query.get('q') || '', view: query.get('view') || 'timeline' };
    const count = (k) => all.filter((a) => a.kind === k).length;
    const filter = () => all.filter((a) => (state.kind === 'all' || a.kind === state.kind) && (state.cat === 'all' || a.category === state.cat) && matches(`${a.title} ${a.description} ${ACH_CAT[a.category] || ''}`, state.q));
    return {
      title: 'إنجازاتي',
      description: 'إنجازات فهد مبارك ومشاركاته وتجاربه في التقنية والتعليم والروبوت، بعرض زمني مع البحث والتصفية.',
      html: `${pageHead({ eyebrow: 'إنجازاتي', title: 'إنجازاتي ومحطاتي', desc: 'أعرض هنا ما حققته فعلًا، وما شاركت فيه، وما جرّبته من مشاريع، وما أطمح إليه — كلٌّ في مكانه الصحيح.' })}
      <section class="section-tight"><div class="container">
        <div class="ach-summary" role="group" aria-label="تصفية حسب النوع">${Object.entries(ACH_KIND).map(([k, v]) => `<button type="button" data-kind="${k}" aria-pressed="${state.kind === k}"><b>${fmtNum(count(k))}</b><small>${esc(v.label)}</small></button>`).join('')}</div>
        <div class="toolbar">
          <label class="search-field">${icon('search')}<span class="sr-only">بحث في الإنجازات</span><input type="search" class="input" data-q placeholder="ابحث في الإنجازات…" value="${esc(state.q)}" autocomplete="off"></label>
          <select class="input" data-cat aria-label="التصنيف"><option value="all">كل التصنيفات</option>${Object.entries(ACH_CAT).map(([k, l]) => `<option value="${k}"${state.cat === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
          <div class="view-toggle" role="group" aria-label="طريقة العرض"><button type="button" data-view="timeline" aria-pressed="${state.view !== 'category'}" aria-label="عرض زمني" title="عرض زمني">${icon('list')}</button><button type="button" data-view="category" aria-pressed="${state.view === 'category'}" aria-label="حسب التصنيف" title="حسب التصنيف">${icon('grid')}</button></div>
          ${chips('kind', [['all', 'الكل', all.length], ...Object.entries(ACH_KIND).map(([k, v]) => [k, v.label, count(k)])], state.kind, { label: 'نوع الإنجاز' })}
        </div>
        <p class="result-count" data-count aria-live="polite"></p>
        <div data-list></div>
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root), countEl = $('[data-count]', root);
        const draw = () => {
          const items = filter();
          list.innerHTML = achievementsList(items, state.view);
          countEl.textContent = `${fmtNum(items.length)} من ${fmtNum(all.length)}`;
          $$('.ach-summary [data-kind]', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind)));
          $$('[data-chip="kind"]', root).forEach((b) => { const on = b.dataset.value === state.kind; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
          $$('[data-view]', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
          setQuery({ kind: state.kind, cat: state.cat, q: state.q, view: state.view === 'timeline' ? '' : state.view });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value; draw(); }, 150));
        $('[data-cat]', root).addEventListener('change', (e) => { state.cat = e.target.value; draw(); });
        root.addEventListener('click', (e) => {
          const k = e.target.closest('.ach-summary [data-kind]');
          if (k) { state.kind = state.kind === k.dataset.kind ? 'all' : k.dataset.kind; draw(); return; }
          const v = e.target.closest('[data-view]');
          if (v) { state.view = v.dataset.view; draw(); return; }
          const pr = e.target.closest('[data-proof]');
          if (pr) {
            const a = all.find((x) => x.id === pr.dataset.proof);
            if (a) lightbox(a.proofs.map((src, n) => ({ src, title: a.title, caption: `إثبات ${n + 1} من ${a.proofs.length}${a.issuer ? ' · ' + a.issuer : ''}` })), Number(pr.dataset.i) || 0);
            return;
          }
          const img = e.target.closest('[data-ach-img],[data-cert-view]');
          if (img) {
            const a = all.find((x) => x.id === (img.dataset.achImg || img.dataset.certView));
            if (a) lightbox([{ src: img.dataset.certView ? a.certificate : a.image, title: a.title, caption: a.description }]);
          }
        });
        bindChips(root, (_, v) => { state.kind = v; draw(); });
        draw();
      }
    };
  },

  projects({ query }) {
    const all = store.visible('projects', byOrder);
    const state = { stage: query.get('stage') || 'all', cat: query.get('cat') || 'all', q: query.get('q') || '' };
    const cats = Object.entries(PROJECT_CAT).filter(([k]) => all.some((p) => p.category === k));
    const filter = () => all.filter((p) => (state.stage === 'all' || p.stage === state.stage) && (state.cat === 'all' || p.category === state.cat) && matches(`${p.title} ${p.subtitle} ${p.summary} ${(p.tech || []).join(' ')}`, state.q));
    const timeline = all.slice().sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')) || byOrder(a, b));
    return {
      title: 'مشاريعي',
      description: 'مشاريع فهد مبارك الرقمية: منصة أتعلم، منصة وصول، رفيق – Rafiq AI، وغيرها، مع حالة كل مشروع.',
      html: `${pageHead({ eyebrow: 'المشاريع', title: 'مشاريعي', desc: 'مشاريع رقمية عملت أو أعمل عليها. لكل مشروع حالته الحقيقية: مكتمل، أو قيد التطوير، أو متوقف مؤقتًا، أو فكرة مستقبلية.' })}
      <section class="section-tight"><div class="container">
        <div class="toolbar">
          <label class="search-field">${icon('search')}<span class="sr-only">بحث في المشاريع</span><input type="search" class="input" data-q placeholder="ابحث باسم المشروع أو التقنية…" value="${esc(state.q)}" autocomplete="off"></label>
          <select class="input" data-cat aria-label="التصنيف"><option value="all">كل التصنيفات</option>${cats.map(([k, l]) => `<option value="${k}"${state.cat === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${chips('stage', [['all', 'كل الحالات', all.length], ...Object.entries(PROJECT_STAGE).map(([k, v]) => [k, v.label, all.filter((p) => p.stage === k).length]).filter((x) => x[2])], state.stage, { label: 'حالة المشروع' })}
        </div>
        <p class="result-count" data-count aria-live="polite"></p>
        <div data-list></div>
        ${timeline.length > 1 ? `<section class="section-tight" aria-labelledby="ptl"><h2 class="section-title" id="ptl" style="font-size:1.4rem;margin-bottom:16px">${icon('clock')} السجل الزمني للمشاريع</h2><div class="proj-timeline">${timeline.map((p) => `<div class="proj-row"><span class="muted small">${p.startDate ? esc(fmtDate(p.startDate, { month: true })) : 'تاريخ البدء غير محدد'}</span><b><a href="${pathFor('projects', p)}">${esc(p.title)}</a> <small class="muted">— ${esc(p.subtitle || PROJECT_CAT[p.category] || '')}</small></b>${stageBadge(p.stage)}</div>`).join('')}</div></section>` : ''}
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root), countEl = $('[data-count]', root);
        const draw = () => {
          const items = filter();
          list.innerHTML = items.length ? `<div class="grid grid-3">${items.map(projectCard).join('')}</div>` : empty({ title: 'لا توجد مشاريع مطابقة', ic: 'search' });
          countEl.textContent = `${fmtNum(items.length)} من ${fmtNum(all.length)} مشاريع`;
          setQuery({ stage: state.stage, cat: state.cat, q: state.q });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value; draw(); }, 150));
        $('[data-cat]', root).addEventListener('change', (e) => { state.cat = e.target.value; draw(); });
        bindChips(root, (_, v) => { state.stage = v; draw(); });
        draw();
      }
    };
  },

  project({ params }) {
    const all = store.visible('projects', byOrder);
    const p = all.find((x) => x.slug === params.slug || x.id === params.slug);
    if (!p) return notFoundView('المشروع غير موجود', 'ربما تغيّر رابط المشروع أو لم يُنشر بعد.', '/projects', 'كل المشاريع');
    const idx = all.indexOf(p);
    const prev = all[idx - 1], next = all[idx + 1];
    const imgs = (p.images || []).filter(Boolean);
    const relatedAch = store.visible('achievements', byOrder).filter((a) => a.link && (a.link === pathFor('projects', p) || a.link === '/projects/' + p.slug));
    const relatedWorks = store.visible('works', byOrder).filter((w) => w.project === p.id);
    const list = (title, ic, arr) => (arr || []).length ? `<section class="panel"><h2>${icon(ic)} ${esc(title)}</h2><ul class="feature-list">${arr.map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul></section>` : '';
    const stage = PROJECT_STAGE[p.stage] || PROJECT_STAGE['in-progress'];
    return {
      title: p.title,
      description: p.summary,
      html: `${pageHead({ eyebrow: PROJECT_CAT[p.category] || 'مشروع', title: p.title, desc: p.subtitle, crumbs: [['/projects', 'مشاريعي'], ['', p.title]], meta: `${stageBadge(p.stage)}${p.role ? `<span>${icon('user')} ${esc(p.role)}</span>` : ''}${p.startDate ? `<span>${icon('calendar')} ${esc(fmtDate(p.startDate, { month: true }))}</span>` : ''}` })}
      <section class="section-tight"><div class="container stack-lg">
        <div class="project-hero">
          <div class="project-cover">${media(p.cover || imgs[0], { seed: p.id, label: p.title, kind: PROJECT_CAT[p.category] || '', eager: true })}</div>
          <aside class="panel">
            <h2>${icon('info')} نبذة عن المشروع</h2>
            <p>${esc(p.summary)}</p>
            <ul class="facts">
              <li><span>الحالة</span><b>${esc(stage.label)}</b></li>
              <li><span>التصنيف</span><b>${esc(PROJECT_CAT[p.category] || '—')}</b></li>
              ${p.role ? `<li><span>دوري</span><b>${esc(p.role)}</b></li>` : ''}
              ${(p.team || []).filter(Boolean).length ? `<li class="proj-team"><span>فريق المشروع</span><b>${p.team.filter(Boolean).map((t) => { const [n, r] = String(t).split(/\s+[—–-]\s+/); return `<span class="team-row">${esc(n)}${r ? `<small>${esc(r)}</small>` : ''}</span>`; }).join('')}</b></li>` : ''}
              ${p.startDate ? `<li><span>البداية</span><b>${esc(fmtDate(p.startDate, { month: true }))}</b></li>` : ''}
              ${p.endDate ? `<li><span>الاكتمال</span><b>${esc(fmtDate(p.endDate, { month: true }))}</b></li>` : ''}
            </ul>
            <div class="actions" style="margin-top:16px">
              ${p.demoUrl ? extLink(p.demoUrl, 'تجربة المشروع', 'btn btn-primary') : ''}
              ${p.repoUrl ? extLink(p.repoUrl, 'الشيفرة المصدرية', 'btn btn-outline', 'github') : ''}
              ${favButton('projects', p.id)}
            </div>
            ${!p.demoUrl ? `<p class="muted small" style="margin:12px 0 0">${icon('info')} ${p.stage === 'idea' ? 'المشروع فكرة مستقبلية ولا يتوفر رابط تجربة بعد.' : 'لا يتوفر رابط تجربة عام لهذا المشروع حاليًا.'}</p>` : ''}
          </aside>
        </div>
        ${p.description ? `<section class="panel"><h2>${icon('file')} عن المشروع</h2><div class="prose">${paragraphs(p.description)}</div></section>` : ''}
        <div class="split">${list('أهداف المشروع', 'target', p.goals)}${list('مميزات المشروع', 'star', p.features)}</div>
        ${list('الخصائص والوظائف', 'layers', p.functions)}
        ${(p.tech || []).length ? `<section class="panel"><h2>${icon('code')} التقنيات المستخدمة</h2><div class="tags">${p.tech.map(tag).join('')}</div></section>` : ''}
        ${imgs.length ? `<section class="panel"><h2>${icon('image')} صور ولقطات المشروع</h2><div class="shots">${imgs.map((im, i) => `<button type="button" data-shot="${i}" aria-label="عرض اللقطة ${i + 1}">${media(im, { seed: p.id + i, label: p.title, ratio: '16/10' })}</button>`).join('')}</div></section>` : ''}
        ${(p.stages || []).length ? `<section class="panel"><h2>${icon('flag')} مراحل التطوير</h2>${progressSteps(p.stages)}</section>` : ''}
        ${relatedAch.length || relatedWorks.length ? `<section class="panel"><h2>${icon('link')} مرتبط بهذا المشروع</h2><ul class="value-list">${relatedAch.map((a) => `<li>${icon('award')}<a href="/achievements#${esc(a.id)}">${esc(a.title)}</a></li>`).join('')}${relatedWorks.map((w) => `<li>${icon('grid')}<a href="${pathFor('works', w)}">${esc(w.title)}</a></li>`).join('')}</ul></section>` : ''}
        ${shareBar(p.title, pathFor('projects', p))}
        ${p.comments !== false ? communityBlock('projects', p) : ''}
        <nav class="project-nav" aria-label="مشاريع أخرى">${prev ? `<a href="${pathFor('projects', prev)}"><small>${icon('arrow-right')} المشروع السابق</small><b>${esc(prev.title)}</b></a>` : '<span></span>'}${next ? `<a class="next" href="${pathFor('projects', next)}"><small>المشروع التالي ${icon('arrow-left')}</small><b>${esc(next.title)}</b></a>` : ''}</nav>
      </div></section>`,
      mount(root) {
        mountCommunity(root);
        root.addEventListener('click', (e) => {
          const s = e.target.closest('[data-shot]');
          if (s) lightbox(imgs.map((src, i) => ({ src, title: `${p.title} — لقطة ${i + 1}` })), Number(s.dataset.shot));
        });
      }
    };
  },

  works({ params, query }) {
    const all = store.visible('works', byOrder);
    const state = { cat: query.get('cat') || 'all', q: '' };
    const cats = Object.entries(WORK_CAT).filter(([k]) => all.some((w) => w.category === k));
    const openWork = (id, { push = false } = {}) => {
      const w = all.find((x) => x.id === id);
      if (!w) return;
      const project = w.project ? store.get('projects', w.project) : null;
      if (push) router.pushURL('/works/' + encodeURIComponent(w.id));
      const m = modal({
        title: w.title, size: 'lg',
        body: `<div class="work-detail">
          <button type="button" class="card-media" data-zoom aria-label="تكبير الصورة">${media(w.image, { seed: w.id, label: w.title, kind: WORK_CAT[w.category] || '', ratio: '16/10', fit: 'contain' })}</button>
          <div class="card-meta">${badge(WORK_CAT[w.category] || 'عمل', 'accent')}${w.date ? `<span class="muted small">${icon('calendar')} ${esc(fmtDate(w.date))}</span>` : ''}</div>
          ${w.description ? `<div class="prose">${paragraphs(w.description)}</div>` : ''}
          <div class="actions">${w.link ? extLink(w.link, 'فتح العمل', 'btn btn-primary') : ''}${project ? `<a class="btn btn-outline" href="${pathFor('projects', project)}" data-close="nav">${icon('layers')} صفحة المشروع</a>` : ''}${favButton('works', w.id)}</div>
        </div>`,
        onMount(dlg) {
          if (dlg.querySelector('[data-ref]')) mediaStore.hydrate(dlg);
          dlg.querySelector('[data-zoom]')?.addEventListener('click', () => { if (w.image) lightbox([{ src: w.image, title: w.title, caption: w.description }]); });
        }
      });
      m.result.then(() => { const u = router.loc(); if (u.pathname.startsWith('/works/')) router.replaceURL('/works' + u.search); });
    };
    return {
      title: params.id ? (all.find((w) => w.id === params.id)?.title || 'أعمالي') : 'أعمالي',
      description: 'معرض أعمال فهد مبارك: مواقع وواجهات وتصاميم ومشاريع تعليمية وأعمال روبوت.',
      html: `${pageHead({ eyebrow: 'المعرض', title: 'أعمالي', desc: 'نماذج من أعمالي: مواقع وواجهات وتصاميم وعروض ومشاريع تعليمية وأعمال برمجة وروبوت.' })}
      <section class="section-tight"><div class="container">
        <div class="toolbar">
          <label class="search-field">${icon('search')}<span class="sr-only">بحث في الأعمال</span><input type="search" class="input" data-q placeholder="ابحث في الأعمال…" autocomplete="off"></label>
          ${chips('cat', [['all', 'الكل', all.length], ...cats.map(([k, l]) => [k, l, all.filter((w) => w.category === k).length])], state.cat, { label: 'التصنيف' })}
        </div>
        <div data-list></div>
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root);
        const draw = () => {
          const items = all.filter((w) => (state.cat === 'all' || w.category === state.cat) && matches(`${w.title} ${w.description}`, state.q));
          list.innerHTML = items.length ? `<div class="grid grid-3">${items.map(workCard).join('')}</div>` : empty({ title: all.length ? 'لا توجد أعمال مطابقة' : 'لم تُضف أعمال بعد', ic: 'grid' });
          setQuery({ cat: state.cat });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        $('[data-q]', root).addEventListener('input', debounce((e) => { state.q = e.target.value; draw(); }, 150));
        bindChips(root, (_, v) => { state.cat = v; draw(); });
        root.addEventListener('click', (e) => { const b = e.target.closest('[data-work]'); if (b) openWork(b.dataset.work, { push: true }); });
        draw();
        if (params.id) setTimeout(() => openWork(params.id), 50);
      }
    };
  },

  initiatives() {
    const all = store.visible('initiatives', byOrder);
    return {
      title: 'مبادراتي', noindex: !all.length,
      description: 'مبادرات ومشاركات فهد مبارك الطلابية والتعليمية.',
      html: `${pageHead({ eyebrow: 'المبادرات', title: 'مبادراتي', desc: 'مبادرات شاركت فيها أو أعمل عليها لخدمة الآخرين ونشر المعرفة التقنية.' })}
      <section class="section-tight"><div class="container">
        ${all.length ? `<div class="grid grid-3">${all.map((x) => { const st = INIT_STATE[x.state] || INIT_STATE.participation; return `<article class="service-card" id="${esc(x.id)}"><div class="card-meta" style="margin-bottom:12px">${badge(st.label, st.tone)}${x.role ? `<span class="muted small">${icon('user')} ${esc(x.role)}</span>` : ''}</div><h2 style="font-size:1.15rem;margin-bottom:8px">${esc(x.title)}</h2><p>${esc(x.description)}</p>${x.date ? `<p class="muted small">${icon('calendar')} ${esc(fmtDate(x.date))}</p>` : ''}${x.link ? extLink(x.link, 'التفاصيل', 'link-btn') : ''}</article>`; }).join('')}</div>` : empty({ title: 'لم تُضف مبادرات بعد' })}
      </div></section>`
    };
  },

  certificates({ query }) {
    const all = store.visible('certificates', byOrder);
    const awards = store.visible('achievements', byOrder).filter((a) => a.award);
    const state = { type: query.get('type') || 'all' };
    const types = Object.entries(CERT_TYPE).filter(([k]) => all.some((c) => c.type === k));
    return {
      title: 'شهاداتي ودوراتي',
      description: 'الشهادات والدورات التدريبية والجوائز وشهادات التقدير.',
      html: `${pageHead({ eyebrow: 'الشهادات', title: 'شهاداتي ودوراتي', desc: 'الشهادات والدورات والجوائز وشهادات التقدير والمشاركات الرسمية الموثّقة.' })}
      <section class="section-tight"><div class="container stack-lg">
        ${awards.length ? `<section>${sectionHead({ title: 'الجوائز', desc: 'جوائز موثّقة في صفحة الإنجازات.' })}<div class="timeline">${awards.map((a) => achievementItem(a)).join('')}</div></section>` : ''}
        <section>
          ${sectionHead({ title: 'الشهادات والدورات' })}
          ${all.length ? `${types.length > 1 ? chips('type', [['all', 'الكل', all.length], ...types.map(([k, l]) => [k, l, all.filter((c) => c.type === k).length])], state.type) : ''}<div data-list style="margin-top:18px"></div>`
            : empty({ title: 'ستُضاف الشهادات قريبًا', text: 'هذا القسم مخصص للشهادات والدورات الحقيقية فقط، وسأضيفها هنا عند توفرها.', ic: 'award' })}
        </section>
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root);
        if (!list) return;
        const draw = () => {
          const items = all.filter((c) => state.type === 'all' || c.type === state.type);
          list.innerHTML = `<div class="grid grid-3">${items.map(certCard).join('')}</div>`;
          setQuery({ type: state.type });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        bindChips(root, (_, v) => { state.type = v; draw(); });
        root.addEventListener('click', (e) => {
          const b = e.target.closest('[data-cert]');
          if (b) { const c = all.find((x) => x.id === b.dataset.cert); if (c?.image) lightbox([{ src: c.image, title: c.title, caption: c.issuer }]); }
          const v = e.target.closest('[data-cert-view]');
          if (v) { const a = awards.find((x) => x.id === v.dataset.certView); if (a) lightbox([{ src: a.certificate, title: a.title }]); }
        });
        draw();
      }
    };
  },

  gallery({ query }) {
    const all = store.visible('gallery', byOrder).filter((g) => g.image);
    const albums = [...new Set(all.map((g) => g.album).filter(Boolean))];
    const state = { album: query.get('album') || 'all' };
    return {
      title: 'معرض الصور', noindex: !all.length,
      description: 'صور توثيقية من المشاريع والمشاركات والأنشطة.',
      html: `${pageHead({ eyebrow: 'المعرض', title: 'معرض الصور', desc: 'صور توثيقية من المشاريع والمشاركات والأنشطة. اضغط على أي صورة لتكبيرها.' })}
      <section class="section-tight"><div class="container">
        ${all.length ? `${albums.length ? `<div class="toolbar">${chips('album', [['all', 'كل الصور', all.length], ...albums.map((a) => [a, a, all.filter((g) => g.album === a).length])], state.album, { label: 'الألبوم' })}</div>` : ''}<div data-list></div>`
          : empty({ title: 'لا توجد صور بعد', text: 'سأضيف هنا صورًا توثيقية من مشاريعي ومشاركاتي قريبًا.', ic: 'image', action: '<a class="btn btn-outline" href="/works">تصفح أعمالي</a>' })}
      </div></section>`,
      mount(root) {
        const list = $('[data-list]', root);
        if (!list) return;
        let items = [];
        const draw = () => {
          items = all.filter((g) => state.album === 'all' || g.album === state.album);
          list.innerHTML = `<div class="masonry">${items.map((g, i) => `<figure class="g-item" id="${esc(g.id)}"><button type="button" data-g="${i}" aria-label="تكبير: ${esc(g.title)}" style="display:block;width:100%">${media(g.image, { seed: g.id, label: g.title, ratio: g.ratio || 'auto' })}</button><figcaption><b>${esc(g.title)}</b>${g.caption ? `<small>${esc(g.caption)}</small>` : ''}${g.date ? `<small>${esc(fmtDate(g.date))}</small>` : ''}</figcaption></figure>`).join('')}</div>`;
          setQuery({ album: state.album });
          if (list.querySelector('[data-ref]')) mediaStore.hydrate(list);
        };
        bindChips(root, (_, v) => { state.album = v; draw(); });
        root.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) lightbox(items.map((g) => ({ src: g.image, title: g.title, caption: g.caption })), Number(b.dataset.g)); });
        draw();
      }
    };
  }
};

export function notFoundView(title, text, back = '/', backLabel = 'الرئيسية') {
  return {
    title, noindex: true,
    html: `<section class="section"><div class="container narrow">${empty({ title, text, ic: 'search', action: `<div class="actions center"><a class="btn btn-primary" href="${esc(back)}">${esc(backLabel)}</a><button type="button" class="btn btn-outline" data-search-open>${icon('search')} ابحث في الموقع</button></div>` })}</div></section>`.replace('<h3>', '<h1 class="empty-title">').replace('</h3>', '</h1>')
  };
}
