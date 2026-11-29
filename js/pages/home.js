/* home.js — the home page. Section order/visibility/titles come from data.home.sections. */
import { $, esc, icon, fmtDate, byOrder, byDateDesc, safeImageRef, fmtNum } from '../core/util.js';
import { store } from '../core/store.js';
import { prefs } from '../core/prefs.js';
import { sectionHead, projectCard, postCard, newsCard, socialLinks, badge, pathFor, stageBadge, progressSteps } from '../core/components.js';
import { ACH_KIND, SKILL_LEVEL } from '../core/labels.js';
import { releaseActive } from '../core/announce.js';
import { account, api } from '../core/account.js';

export function avatar(s, cls = 'avatar') {
  const ref = safeImageRef(s.avatar);
  if (!ref) return `<span class="${cls} avatar-empty" aria-hidden="true"><svg viewBox="0 0 1140 1140"><use href="#i-logo"></use></svg></span>`;
  return /^idb:/.test(ref)
    ? `<span class="${cls}"><img data-ref="${esc(ref)}" alt="صورة ${esc(s.fullName)}"></span>`
    : `<span class="${cls}"><img src="${esc(ref)}" alt="صورة ${esc(s.fullName)}" fetchpriority="high"></span>`;
}

function hero(s) {
  const projects = store.visible('projects', byOrder);
  const current = projects.find((p) => p.stage === 'in-progress' && p.featured) || projects.find((p) => p.stage === 'in-progress');
  const top = store.visible('achievements', byOrder).find((a) => a.kind === 'achieved' && a.featured);
  const nums = [
    [projects.length, 'مشروع', '/projects'],
    [store.visible('achievements').filter((a) => a.kind !== 'goal').length, 'إنجاز ومشاركة', '/achievements'],
    [store.visible('skills').length, 'مهارة', '/skills']
  ];
  const interests = store.visible('interests', byOrder);
  return `<section class="hero" aria-labelledby="hero-title"><div class="container">
    <div class="bento">
      <div class="tile tile-intro">
        <span class="kicker"><span class="live-dot" aria-hidden="true"></span>${esc(s.heroOverline)}</span>
        <h1 class="hero-title" id="hero-title">مرحبًا، أنا <span class="hl">${esc(s.siteName)}</span><small>${esc(s.heroTitle)}</small></h1>
        <p class="hero-desc">${esc(s.heroText)}</p>
        <div class="hero-actions">
          <a href="/projects" class="btn btn-dark btn-lg">استكشف أعمالي ${icon('arrow-left')}</a>
          <a href="/contact" class="btn btn-outline btn-lg">${icon('mail')} تواصل معي</a>
        </div>
        ${s.heroNote ? `<p class="hero-note">${icon('spark')} ${esc(s.heroNote)}</p>` : ''}
      </div>
      <aside class="tile tile-me" aria-label="بطاقة تعريفية">
        <div class="me-glow" aria-hidden="true"></div>
        ${avatar(s, 'avatar avatar-xl')}
        <div class="me-copy"><b>${esc(s.fullName)}</b><small>${esc(s.tagline)}</small></div>
        ${s.socials?.length ? socialLinks(s.socials, { size: 'socials-sm' }) : ''}
      </aside>
      ${current ? `<a class="tile tile-now" href="${pathFor('projects', current)}">
        <span class="tile-label">${icon('refresh')} أعمل حاليًا على</span>
        <b>${esc(current.title)}</b><small>${esc(current.subtitle || current.summary || '')}</small>
        <span class="tile-go" aria-hidden="true">${icon('arrow-left')}</span></a>` : ''}
      ${top ? `<a class="tile tile-award" href="/achievements#${esc(top.id)}">
        <span class="tile-label">${icon('award')} إنجاز</span><b>${esc(top.title)}</b></a>` : ''}
      <div class="tile tile-stats">${nums.map(([n, l, h]) => `<a href="${h}"><b>${fmtNum(n)}</b><small>${l}</small></a>`).join('')}</div>
    </div>
    ${interests.length ? `<div class="marquee" aria-label="مجالات الاهتمام"><div class="marquee-track">${[...interests, ...interests].map((x, i) => `<span${i >= interests.length ? ' aria-hidden="true"' : ''}>${icon(x.icon || 'spark')}${esc(x.title)}</span>`).join('')}</div></div>` : ''}
  </div></section>`;
}

/* «ما الجديد»: the front of the home page while the release window is open */
function releaseBand(sec, s) {
  const r = s.release || {};
  if (!releaseActive(r)) return '';
  const jarvis = store.get('projects', 'jarvis');
  const tiles = [
    ['/contests', 'award', 'المسابقات', 'داخلية بنتائج فورية وفائزين، وخارجية برابط مشاركة'],
    ['/daily', 'message', 'سؤال اليوم', 'أجب بحسابك وادخل السحب على الفائز'],
    store.visible('services').length ? ['/services', 'target', 'المتجر والخدمات', 'اطلب خدمتك عبر واتساب أو من الموقع'] : null,
    jarvis && jarvis.status === 'published' ? [pathFor('projects', jarvis), 'spark', jarvis.title, 'مشروع جديد في قسم المشاريع'] : null
  ].filter(Boolean);
  return `<section class="release-band" aria-labelledby="release-band-title"><div class="container">
    <div class="release-card">
      <div class="release-copy">
        <span class="release-kicker">${icon('bolt')} جديد${r.id ? ` · الإصدار ${esc(r.id)}` : ''}</span>
        <h2 id="release-band-title">${esc(sec.title && sec.title !== 'ما الجديد' ? sec.title : r.title)}</h2>
        ${r.text ? `<p>${esc(r.text)}</p>` : ''}
        <div class="actions"><button type="button" class="btn btn-light" data-release-open>${icon('spark')} ما الجديد؟</button><a class="btn btn-ghost-light" href="/versions">سجل الإصدارات</a></div>
      </div>
      <div class="release-tiles">${tiles.map(([h, ic, t, d]) => `<a class="release-tile" href="${esc(h)}"><span class="release-tile-ic">${icon(ic)}</span><b>${esc(t)}</b><small>${esc(d)}</small></a>`).join('')}</div>
    </div>
  </div></section>`;
}

const SECTIONS = {
  release: () => '', // drawn above the hero (releaseBand)
  /* live: the open question of the day and the running contests (hidden when there are none) */
  play: (sec) => `<section class="section-tight home-play" data-home-play hidden data-title="${esc(sec.title || 'شارك وتفاعل')}"></section>`,
  about(sec, s) {
    const interests = store.visible('interests', byOrder).slice(0, 6);
    return `<section class="section"><div class="container about-grid">
      <div class="about-art"><span class="about-art-caption">A LITTLE ABOUT ME</span>${avatar(s, 'avatar avatar-lg')}<p class="about-quote">«${esc(store.page('about').mission || s.heroNote || '')}»</p><div class="about-art-bottom"><span>${esc(s.fullName)}</span><span dir="ltr">v${esc(s.version)}</span></div></div>
      <div><span class="eyebrow"><span></span>${esc(sec.title || 'من أنا')}</span>
        <h2 class="section-title">شغف بالتقنية، <span class="hl">واهتمام بالتفاصيل.</span></h2>
        <p class="section-desc" style="max-width:none">${esc(s.bioShort)}</p>
        ${interests.length ? `<ul class="pill-list" style="margin:18px 0 22px">${interests.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ul>` : ''}
        <div class="actions"><a href="/about" class="btn btn-primary">المزيد عني ${icon('arrow-left')}</a><a href="/cv" class="btn btn-outline">${icon('file')} سيرتي الذاتية</a></div>
      </div></div></section>`;
  },
  interests(sec) {
    const list = store.visible('interests', byOrder);
    if (!list.length) return '';
    return `<section class="section section-soft"><div class="container">${sectionHead({ eyebrow: 'المجالات', title: sec.title || 'اهتماماتي', desc: 'المجالات التي أتعلمها وأعمل فيها.', link: ['/interests', 'كل الاهتمامات'] })}
      <div class="interest-grid">${list.slice(0, 8).map((x) => `<div class="interest"><span class="ic">${icon(x.icon || 'spark')}</span><div><h3>${esc(x.title)}</h3><p>${esc(x.description)}</p></div></div>`).join('')}</div></div></section>`;
  },
  stats(sec) {
    const items = [
      ['/projects', 'layers', store.visible('projects').length, 'مشروع'],
      ['/achievements', 'award', store.visible('achievements').filter((a) => a.kind !== 'goal').length, 'إنجاز ومشاركة'],
      ['/skills', 'code', store.visible('skills').length, 'مهارة'],
      ['/works', 'grid', store.visible('works').length, 'عمل'],
      ['/articles', 'edit', store.visible('posts').length, 'مقال وتدوينة'],
      ['/library', 'book', store.visible('library').length, 'مصدر في المكتبة']
    ].filter((x) => x[2] > 0);
    if (!items.length) return '';
    return `<section class="section-tight"><div class="container"><h2 class="sr-only">${esc(sec.title || 'أرقام سريعة')}</h2><div class="stats">${items.map(([href, ic, n, l]) => `<a class="stat" href="${href}"><span class="stat-icon">${icon(ic)}</span><span><b>${fmtNum(n)}</b><small>${l}</small></span></a>`).join('')}</div></div></section>`;
  },
  achievements(sec) {
    const all = store.visible('achievements', byOrder);
    const list = [...all.filter((a) => a.featured), ...all.filter((a) => !a.featured && a.kind === 'achieved')].filter((a) => a.kind !== 'goal').slice(0, 4);
    if (!list.length) return '';
    return `<section class="section"><div class="container">${sectionHead({ eyebrow: 'محطات', title: sec.title || 'أبرز الإنجازات', link: ['/achievements', 'كل الإنجازات'] })}
      <div class="grid grid-2">${list.map((a) => { const k = ACH_KIND[a.kind] || ACH_KIND.experience; return `<a class="interest" href="/achievements#${esc(a.id)}"><span class="ic">${icon(k.icon)}</span><div><div class="card-meta" style="margin-bottom:4px">${badge(k.single, k.tone)}${a.date ? `<span class="muted small">${esc(fmtDate(a.date))}</span>` : ''}</div><h3>${esc(a.title)}</h3><p>${esc(a.description)}</p></div></a>`; }).join('')}</div></div></section>`;
  },
  current(sec) {
    const list = store.visible('projects', byOrder).filter((p) => p.stage === 'in-progress').slice(0, 3);
    if (!list.length) return '';
    return `<section class="section section-soft"><div class="container">${sectionHead({ eyebrow: 'قيد العمل', title: sec.title || 'أعمل عليه حاليًا', desc: 'مشاريع ما زالت قيد التطوير، أشارك تقدّمها أولًا بأول.' })}
      <div class="grid grid-3">${list.map((p) => `<article class="panel"><div class="card-meta" style="margin-bottom:10px">${stageBadge(p.stage)}</div><h3><a href="${pathFor('projects', p)}">${esc(p.title)}</a></h3><p class="muted small">${esc(p.subtitle || '')}</p>${(p.stages || []).length ? progressSteps(p.stages.filter((x) => x.state !== 'done').slice(0, 2)) : `<p class="muted" style="margin:0">${esc(p.summary)}</p>`}<a class="card-link" href="${pathFor('projects', p)}">متابعة المشروع ${icon('arrow-left')}</a></article>`).join('')}</div></div></section>`;
  },
  projects(sec) {
    const all = store.visible('projects', byOrder);
    const list = [...all.filter((p) => p.featured), ...all.filter((p) => !p.featured)].slice(0, 4);
    if (!list.length) return '';
    return `<section class="section"><div class="container">${sectionHead({ eyebrow: 'المشاريع', title: sec.title || 'أحدث المشاريع', link: ['/projects', 'كل المشاريع'] })}<div class="grid grid-feature">${list.map(projectCard).join('')}</div></div></section>`;
  },
  skills(sec) {
    const list = store.visible('skills', byOrder).filter((x) => x.category !== 'interest').sort((a, b) => (SKILL_LEVEL[b.level]?.step || 0) - (SKILL_LEVEL[a.level]?.step || 0)).slice(0, 14);
    if (!list.length) return '';
    return `<section class="section section-soft"><div class="container">${sectionHead({ eyebrow: 'الخبرات', title: sec.title || 'أبرز المهارات', link: ['/skills', 'كل المهارات'] })}
      <div class="skill-cloud">${list.map((x) => `<span class="skill-pill">${esc(x.name)}${SKILL_LEVEL[x.level] ? `<span class="dots" aria-label="${esc(SKILL_LEVEL[x.level].label)}">${[1, 2, 3, 4].map((n) => `<i class="${n <= SKILL_LEVEL[x.level].step ? 'on' : ''}"></i>`).join('')}</span>` : ''}</span>`).join('')}</div></div></section>`;
  },
  posts(sec) {
    const list = store.visible('posts').sort(byDateDesc('publishedAt')).slice(0, 3);
    if (!list.length) return '';
    return `<section class="section"><div class="container">${sectionHead({ eyebrow: 'المحتوى', title: sec.title || 'آخر المقالات', link: ['/articles', 'كل المقالات'] })}<div class="grid grid-3">${list.map(postCard).join('')}</div></div></section>`;
  },
  news(sec) {
    const prev = prefs.get('prevVisit');
    const list = store.visible('news').sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDateDesc('date')(a, b)).slice(0, 3);
    if (!list.length) return '';
    return `<section class="section section-soft"><div class="container">${sectionHead({ eyebrow: 'جديدي', title: sec.title || 'آخر الأخبار والتحديثات', link: ['/news', 'كل الأخبار'] })}<div class="news-list">${list.map((n) => newsCard(n, { isNew: !!prev && (n.date || n.createdAt) > prev.slice(0, 10) })).join('')}</div></div></section>`;
  },
  ambitions(sec, s) {
    const goals = store.visible('goals', byOrder).slice(0, 4);
    const about = store.page('about');
    if (!goals.length && !about.vision) return '';
    return `<section class="section"><div class="container">${sectionHead({ eyebrow: 'إلى الأمام', title: sec.title || 'طموحاتي', link: ['/goals', 'أهدافي المستقبلية'] })}
      <div class="split">
        ${about.vision ? `<div class="vm-card">${icon('compass')}<h3>رؤيتي</h3><p>${esc(about.vision)}</p>${about.future ? `<p style="margin-top:10px">${esc(about.future)}</p>` : ''}</div>` : ''}
        <ul class="value-list">${goals.map((g) => `<li>${icon('flag')}<span><b>${esc(g.title)}</b><br><small class="muted">${esc(g.description)}</small></span></li>`).join('')}</ul>
      </div></div></section>`;
  },
  updates(sec) {
    const v = store.visible('changelog').sort(byDateDesc('date'))[0];
    if (!v) return '';
    return `<section class="section section-soft"><div class="container">${sectionHead({ eyebrow: 'الموقع', title: sec.title || 'آخر تحديثات الموقع', link: ['/versions', 'سجل الإصدارات'] })}
      <div class="version is-current"><div class="version-tag"><b>${esc(v.version)}</b><span class="muted small">${esc(fmtDate(v.date))}</span>${badge('الإصدار الحالي', 'success')}</div><div><h3 style="margin-bottom:10px">${esc(v.title)}</h3><ul>${(v.items || []).slice(0, 4).map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>${(v.items || []).length > 4 ? `<a class="card-link" href="/versions#${esc(v.id)}" style="margin-top:12px">و${fmtNum(v.items.length - 4)} تحديثات أخرى ${icon('arrow-left')}</a>` : ''}</div></div></div></section>`;
  },
  social(sec, s) {
    if (!(s.socials || []).length && !s.email) return '';
    return `<section class="section-tight"><div class="container">${sectionHead({ eyebrow: 'تابعني', title: sec.title || 'تابعني', desc: 'أشارك جديدي على هذه الحسابات.' })}${socialLinks([...(s.socials || []), ...(s.email ? [{ platform: 'website', handle: s.email, url: 'mailto:' + s.email }] : [])])}</div></section>`;
  },
  cta(sec) {
    return `<section class="section"><div class="container"><div class="cta-banner"><div><span class="eyebrow"><span></span>${esc(sec.title || 'لنتواصل')}</span><h2>لديك فكرة تستحق<br>أن ترى النور؟</h2><p>سواء كان لديك مشروع أو استفسار أو مجرد فكرة تود مشاركتها، يسعدني تواصلك.</p></div><div class="actions"><a href="/contact" class="btn btn-light btn-lg">تواصل معي ${icon('arrow-left')}</a><a href="/services" class="btn btn-ghost-light btn-lg">خدماتي</a></div></div></div></section>`;
  }
};

async function fillPlay(root) {
  const box = $('[data-home-play]', root);
  if (!box) return;
  await account.load();
  if (!account.live) return;
  const [daily, contests] = await Promise.all([
    api('/api/play/daily').then((r) => r.current).catch(() => null),
    api('/api/play/contests').then((r) => r.contests.filter((c) => c.state !== 'ended').slice(0, 3)).catch(() => [])
  ]);
  if (!box.isConnected || (!daily && !contests.length)) return;
  const CS = { active: ['نشطة', 'success'], upcoming: ['قادمة', 'info'] };
  box.innerHTML = `<div class="container">${sectionHead({ eyebrow: 'التفاعل', title: box.dataset.title, desc: 'شارك بحسابك؛ النتائج والفائزون يُعلنون هنا.' })}
    <div class="home-play-grid">
      ${daily ? `<a class="play-tile play-daily" href="/daily"><span class="play-tile-kicker">${icon('message')} سؤال اليوم</span><b>${esc(daily.text)}</b><span class="play-tile-go">${daily.answered ? `${icon('check')} أجبت عن هذا السؤال` : `أجب الآن ${icon('arrow-left')}`}</span></a>` : ''}
      ${contests.map((c) => `<a class="play-tile" href="/contests/${encodeURIComponent(c.id)}"><span class="play-tile-kicker">${icon('award')} ${c.kind === 'external' ? 'مسابقة خارجية' : 'مسابقة'} ${badge(...CS[c.state])}</span><b>${esc(c.title)}</b><span class="play-tile-go">${c.state === 'active' ? 'شارك الآن' : 'التفاصيل'} ${icon('arrow-left')}</span></a>`).join('')}
    </div></div>`;
  box.hidden = false;
}

export const views = {
  home() {
    const s = store.settings;
    const secs = store.data.home.sections.filter((x) => x.visible !== false);
    const rel = secs.find((x) => x.id === 'release');
    const body = secs.map((sec) => {
      try { return SECTIONS[sec.id] ? SECTIONS[sec.id](sec, s) : ''; } catch (e) { console.error('[home]', sec.id, e); return ''; }
    }).join('');
    let top = '';
    try { top = rel ? releaseBand(rel, s) : ''; } catch (e) { console.error('[home] release', e); }
    return {
      title: '', description: s.seoDescription || s.heroText, html: top + hero(s) + body,
      mount(root) {
        root.addEventListener('click', (e) => {
          if (e.target.closest('[data-release-open]')) import('../core/announce.js').then(({ releaseModal }) => releaseModal().result.then((v) => { if (v === 'versions') import('../core/router.js').then(({ router }) => router.navigate('/versions')); }));
        });
        fillPlay(root).catch(() => {});
      }
    };
  }
};
