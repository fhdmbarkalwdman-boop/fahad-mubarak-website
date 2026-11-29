/* profile.js — من أنا، السيرة الذاتية، المهارات، الاهتمامات، الأهداف، ماذا أتعلم الآن، الأدوات. */
import { esc, icon, fmtDate, byOrder, safeUrl, isExternal, fmtNum } from '../core/util.js';
import { store } from '../core/store.js';
import { pageHead, sectionHead, empty, badge, pathFor, stageBadge, socialLinks } from '../core/components.js';
import { SKILL_CAT, SKILL_LEVEL, GOAL_HORIZON, TOOL_CAT, LEARN_CAT, ACH_KIND, PROJECT_CAT } from '../core/labels.js';
import { paragraphs } from '../core/md.js';
import { avatar } from './home.js';

const dots = (level) => { const st = SKILL_LEVEL[level]?.step || 1; return `<span class="dots" aria-hidden="true">${[1, 2, 3, 4].map((n) => `<i class="${n <= st ? 'on' : ''}"></i>`).join('')}</span>`; };

export const views = {
  about() {
    const s = store.settings, a = store.page('about');
    const interests = store.visible('interests', byOrder);
    const learning = store.visible('learning', byOrder);
    const block = (id, ic, title, text) => text ? `<section class="panel" id="${id}"><h2>${icon(ic)} ${esc(title)}</h2>${paragraphs(text)}</section>` : '';
    const toc = [['intro', 'نبذة'], ['start', 'البداية'], ['interests', 'الاهتمامات'], ['vision', 'الرؤية والرسالة'], ['values', 'القيم'], ['goals', 'الأهداف'], ['learning', 'التعلم والتطوير'], ['future', 'التوجهات المستقبلية']];
    return {
      title: 'من أنا',
      description: 'تعرّف على فهد مبارك الدوسري: اهتماماته وبدايته مع التقنية ورؤيته وقيمه وأهدافه.',
      html: `${pageHead({ eyebrow: 'من أنا', title: `أهلًا، أنا ${s.siteName}`, desc: s.tagline, actions: `<a class="btn btn-primary" href="/cv">${icon('file')} سيرتي الذاتية</a><a class="btn btn-outline" href="/contact">تواصل معي</a>` })}
      <section class="section-tight"><div class="container">
        <nav class="toc-inline" aria-label="محتويات الصفحة">${toc.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>
        <div class="about-grid" id="intro" style="margin-bottom:36px">
          <div class="about-art"><span class="about-art-caption">FAHAD MUBARAK AL-DOSARI</span>${avatar(s, 'avatar avatar-lg')}<p class="about-quote">«${esc(a.mission || '')}»</p><div class="about-art-bottom"><span>${esc(s.fullName)}</span><span>${esc(s.tagline)}</span></div></div>
          <div class="prose">${paragraphs(a.intro || s.bioShort)}${socialLinks(s.socials, { size: 'socials-sm' })}</div>
        </div>
        <div class="stack">
          ${block('start', 'flag', 'بداية اهتمامي بالتقنية', a.start)}
          <section class="panel" id="interests"><h2>${icon('spark')} اهتماماتي</h2>
            <div class="split">
              <div><h3>الاهتمامات التقنية</h3>${paragraphs(a.techInterests)}</div>
              <div><h3>الاهتمامات التعليمية</h3>${paragraphs(a.eduInterests)}</div>
            </div>
            ${interests.length ? `<ul class="pill-list" style="margin-top:14px">${interests.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ul>` : ''}
          </section>
          <div class="split" id="vision">
            <div class="vm-card">${icon('compass')}<h3>رؤيتي</h3><p>${esc(a.vision || '')}</p></div>
            <div class="vm-card">${icon('send')}<h3>رسالتي</h3><p>${esc(a.mission || '')}</p></div>
          </div>
          ${(a.values || []).length ? `<section class="panel" id="values"><h2>${icon('shield')} القيم والمبادئ</h2><ul class="value-list">${a.values.map((v) => `<li>${icon('check')}${esc(v)}</li>`).join('')}</ul></section>` : ''}
          ${block('goals', 'target', 'أهدافي الشخصية', a.goals)}
          <section class="panel" id="learning"><h2>${icon('book')} مجالات التعلم والتطوير</h2>
            ${(a.learningAreas || []).length ? `<ul class="pill-list">${a.learningAreas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            ${learning.length ? `<h3 style="margin-top:18px">المهارات التي أعمل على تطويرها الآن</h3><ul class="value-list">${learning.map((l) => `<li>${icon('refresh')}<span><b>${esc(l.title)}</b> — <span class="muted">${esc(l.description)}</span></span></li>`).join('')}</ul>` : ''}
            <p style="margin-top:14px"><a class="card-link" href="/learning">ماذا أتعلم الآن؟ ${icon('arrow-left')}</a></p>
          </section>
          ${block('future', 'compass', 'التوجهات المستقبلية', a.future)}
        </div>
      </div></section>`
    };
  },

  cv() {
    const s = store.settings, cv = store.page('cv'), a = store.page('about');
    const skills = store.visible('skills', byOrder);
    const projects = store.visible('projects', byOrder);
    const ach = store.visible('achievements', byOrder).filter((x) => x.kind === 'achieved' || x.kind === 'participation');
    const certs = store.visible('certificates', byOrder);
    const groups = Object.entries(SKILL_CAT).map(([k, l]) => [l, skills.filter((x) => x.category === k)]).filter(([, l]) => l.length);
    return {
      title: 'سيرتي الذاتية',
      description: 'السيرة الذاتية لفهد مبارك: المهارات والمشاريع والإنجازات والمشاركات.',
      html: `${pageHead({ eyebrow: 'السيرة الذاتية', title: s.fullName, desc: cv.headline || s.tagline, actions: `<button type="button" class="btn btn-primary" data-print>${icon('print')} طباعة / حفظ PDF</button>` })}
      <section class="section-tight"><div class="container cv">
        <aside class="cv-side stack">
          <div class="panel cv-card">${avatar(s, 'avatar avatar-lg')}<h2 style="justify-content:center;border:0;margin:12px 0 0">${esc(s.fullName)}</h2><p class="muted small" style="margin:0">${esc(cv.headline || s.tagline)}</p></div>
          <div class="panel"><h2>${icon('mail')} التواصل</h2><ul class="cv-contact">${s.email ? `<li>${icon('mail')}<a href="mailto:${esc(s.email)}" dir="ltr">${esc(s.email)}</a></li>` : ''}${(s.socials || []).map((x) => `<li>${icon(x.platform === 'website' ? 'globe' : x.platform)}<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener" dir="ltr">${esc(x.handle || x.url)}</a></li>`).join('')}</ul></div>
          ${cv.languages ? `<div class="panel"><h2>${icon('globe')} اللغات</h2><p style="margin:0">${esc(cv.languages)}</p></div>` : ''}
          ${groups.map(([l, list]) => `<div class="panel"><h2>${icon('code')} ${esc(l)}</h2><ul class="skill-list">${list.map((x) => `<li class="skill"><b>${esc(x.name)}</b>${dots(x.level)}</li>`).join('')}</ul></div>`).join('')}
        </aside>
        <div class="stack">
          <section class="panel"><h2>${icon('user')} نبذة</h2>${paragraphs(a.intro || s.bioShort)}</section>
          ${cv.education ? `<section class="panel"><h2>${icon('book')} التعليم</h2>${paragraphs(cv.education)}</section>` : ''}
          <section class="panel"><h2>${icon('layers')} المشاريع</h2>${projects.map((p) => `<div class="cv-item"><b><a href="${pathFor('projects', p)}">${esc(p.title)}</a></b><small>${esc(PROJECT_CAT[p.category] || '')} · ${esc(p.role || '')}</small><div style="margin-top:4px">${stageBadge(p.stage)}</div><p class="muted small" style="margin:6px 0 0">${esc(p.summary)}</p></div>`).join('')}</section>
          <section class="panel"><h2>${icon('award')} الإنجازات والمشاركات</h2>${ach.map((x) => `<div class="cv-item"><b>${esc(x.title)}</b><small>${esc(ACH_KIND[x.kind]?.single || '')}${x.date ? ' · ' + esc(fmtDate(x.date)) : ''}</small></div>`).join('')}</section>
          ${certs.length ? `<section class="panel"><h2>${icon('award')} الشهادات والدورات</h2>${certs.map((c) => `<div class="cv-item"><b>${esc(c.title)}</b><small>${esc([c.issuer, c.date ? fmtDate(c.date) : ''].filter(Boolean).join(' · '))}</small></div>`).join('')}</section>` : ''}
          ${cv.note ? `<p class="muted small no-print">${icon('info')} ${esc(cv.note)}</p>` : ''}
        </div>
      </div></section>`,
      mount(root) { root.querySelector('[data-print]')?.addEventListener('click', () => window.print()); }
    };
  },

  skills() {
    const list = store.visible('skills', byOrder);
    const icons = { dev: 'code', tools: 'wrench', ai: 'spark', interest: 'heart' };
    return {
      title: 'خبراتي ومهاراتي',
      description: 'مهارات فهد مبارك في البرمجة والأدوات التقنية والذكاء الاصطناعي ومجالات اهتمامه.',
      html: `${pageHead({ eyebrow: 'الخبرات', title: 'خبراتي ومهاراتي', desc: 'المهارات التي أعمل بها وأطوّرها. المستويات تعبّر عن مرحلتي الحالية بصدق، وتتحدث مع تقدّمي.' })}
      <section class="section-tight"><div class="container">
        <div class="level-legend" aria-label="دليل المستويات">${Object.values(SKILL_LEVEL).map((l) => `<span>${dots(Object.keys(SKILL_LEVEL).find((k) => SKILL_LEVEL[k] === l))}${esc(l.label)}</span>`).join('')}</div>
        ${list.length ? `<div class="skill-groups">${Object.entries(SKILL_CAT).map(([k, l]) => { const g = list.filter((x) => x.category === k); return g.length ? `<section class="panel skill-group"><h2>${icon(icons[k])} ${esc(l)} <span class="chip-n">${g.length}</span></h2><ul class="skill-list">${g.map((x) => `<li class="skill"><b>${esc(x.name)}</b>${SKILL_LEVEL[x.level] ? `<span class="skill-level">${esc(SKILL_LEVEL[x.level].label)} ${dots(x.level)}</span>` : ''}</li>`).join('')}</ul></section>` : ''; }).join('')}</div>` : empty({ title: 'لم تُضف مهارات بعد' })}
        <div class="actions" style="margin-top:28px"><a class="btn btn-outline" href="/learning">${icon('book')} ماذا أتعلم الآن؟</a><a class="btn btn-outline" href="/tools">${icon('wrench')} أدواتي المفضلة</a></div>
      </div></section>`
    };
  },

  interests() {
    const list = store.visible('interests', byOrder);
    const a = store.page('about');
    return {
      title: 'اهتماماتي',
      description: 'مجالات اهتمام فهد مبارك: تطوير المواقع، الذكاء الاصطناعي، الأمن السيبراني، الروبوتات وغيرها.',
      html: `${pageHead({ eyebrow: 'الاهتمامات', title: 'اهتماماتي', desc: 'المجالات التي تشدّني وأقضي فيها وقتي تعلّمًا وتجربة.' })}
      <section class="section-tight"><div class="container stack-lg">
        ${list.length ? `<div class="interest-grid">${list.map((x) => `<div class="interest"><span class="ic">${icon(x.icon || 'spark')}</span><div><h3>${esc(x.title)}</h3><p>${esc(x.description)}</p></div></div>`).join('')}</div>` : empty({})}
        <div class="split">${a.techInterests ? `<div class="panel"><h2>${icon('code')} تقنيًا</h2>${paragraphs(a.techInterests)}</div>` : ''}${a.eduInterests ? `<div class="panel"><h2>${icon('book')} تعليميًا</h2>${paragraphs(a.eduInterests)}</div>` : ''}</div>
        <div class="trio"><a class="vm-card" href="/tech">${icon('code')}<h3>التقنية والبرمجة</h3><p>مشاريعي ومصادري في البرمجة.</p></a><a class="vm-card" href="/ai">${icon('spark')}<h3>الذكاء الاصطناعي</h3><p>رفيق ومصادر الذكاء الاصطناعي.</p></a><a class="vm-card" href="/cybersecurity">${icon('shield')}<h3>الأمن السيبراني</h3><p>ما أتعلمه في حماية المواقع.</p></a></div>
      </div></section>`
    };
  },

  goals() {
    const list = store.visible('goals', byOrder);
    const a = store.page('about');
    const groups = Object.entries(GOAL_HORIZON).map(([k, l]) => [l, list.filter((g) => (g.horizon || 'near') === k)]).filter(([, g]) => g.length);
    const goalAch = store.visible('achievements', byOrder).filter((x) => x.kind === 'goal');
    return {
      title: 'أهدافي المستقبلية',
      description: 'الأهداف التي يعمل عليها فهد مبارك في التقنية والمشاريع والتعلم.',
      html: `${pageHead({ eyebrow: 'إلى الأمام', title: 'أهدافي المستقبلية', desc: 'هذه أهداف أعمل عليها وليست إنجازات بعد؛ سأحدّث حالتها كلما تقدّمت.' })}
      <section class="section-tight"><div class="container stack">
        ${a.vision ? `<div class="split"><div class="vm-card">${icon('compass')}<h3>الرؤية</h3><p>${esc(a.vision)}</p></div><div class="vm-card">${icon('target')}<h3>الاتجاه</h3><p>${esc(a.future || a.goals || '')}</p></div></div>` : ''}
        ${groups.length ? groups.map(([l, g]) => `<section class="panel"><h2>${icon('flag')} ${esc(l)}</h2><ul class="value-list">${g.map((x) => `<li>${icon('target')}<span><b>${esc(x.title)}</b><br><small class="muted">${esc(x.description)}</small></span></li>`).join('')}</ul></section>`).join('') : empty({ title: 'لم تُضف أهداف بعد' })}
        ${goalAch.length ? `<p class="muted">${icon('info')} تجد هذه الأهداف أيضًا ضمن <a class="link-btn" href="/achievements?kind=goal">الأهداف المستقبلية في صفحة الإنجازات</a>.</p>` : ''}
      </div></section>`
    };
  },

  learning() {
    const list = store.visible('learning', byOrder);
    const updated = list.map((x) => x.updatedAt || x.createdAt).sort().pop();
    return {
      title: 'ماذا أتعلم الآن؟',
      description: 'ما يتعلمه فهد مبارك هذه الفترة في البرمجة والذكاء الاصطناعي والأمن السيبراني.',
      html: `${pageHead({ eyebrow: 'الآن', title: 'ماذا أتعلم الآن؟', desc: 'صفحة أحدّثها باستمرار بما أتعلمه هذه الفترة.', meta: updated ? `<span>${icon('clock')} آخر تحديث: ${esc(fmtDate(updated))}</span>` : '' })}
      <section class="section-tight"><div class="container">
        ${list.length ? `<div class="grid grid-2">${list.map((x) => `<article class="panel"><div class="card-meta" style="margin-bottom:8px">${badge(LEARN_CAT[x.category] || 'تعلم', 'accent')}${badge('أتعلمه الآن', 'info', 'refresh')}</div><h2 style="font-size:1.15rem">${esc(x.title)}</h2><p class="muted" style="margin:0">${esc(x.description)}</p>${safeUrl(x.link) ? `<p style="margin:10px 0 0"><a class="link-btn" href="${esc(safeUrl(x.link))}" target="_blank" rel="noopener">${icon('external')} المصدر</a></p>` : ''}</article>`).join('')}</div>` : empty({ title: 'لا توجد عناصر حاليًا' })}
        <div class="actions" style="margin-top:24px"><a class="btn btn-outline" href="/library">${icon('book')} مصادر التعلم في مكتبتي</a></div>
      </div></section>`
    };
  },

  tools() {
    const list = store.visible('tools', byOrder);
    const groups = [...new Set(list.map((t) => t.category || 'dev'))];
    return {
      title: 'أدواتي المفضلة',
      description: 'الأدوات التي يستخدمها فهد مبارك في البرمجة والنشر والتعلم.',
      html: `${pageHead({ eyebrow: 'الأدوات', title: 'أدواتي المفضلة', desc: 'الأدوات التي أعتمد عليها في البرمجة والنشر والتعلم.' })}
      <section class="section-tight"><div class="container stack">
        ${list.length ? groups.map((g) => `<section><h2 class="section-title" style="font-size:1.25rem;margin-bottom:14px">${esc(TOOL_CAT[g] || g)}</h2><div class="interest-grid">${list.filter((t) => (t.category || 'dev') === g).map((t) => { const u = safeUrl(t.link); return `<${u ? `a href="${esc(u)}"${isExternal(u) ? ' target="_blank" rel="noopener noreferrer"' : ''}` : 'div'} class="interest"><span class="ic">${icon(g === 'ai' ? 'spark' : g === 'hardware' ? 'cpu' : 'wrench')}</span><div><h3>${esc(t.title)} ${u ? icon('external') : ''}</h3><p>${esc(t.description)}</p></div></${u ? 'a' : 'div'}>`; }).join('')}</div></section>`).join('') : empty({})}
      </div></section>`
    };
  }
};
