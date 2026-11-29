/* topics.js — صفحات المجالات: التقنية والبرمجة، الذكاء الاصطناعي، الأمن السيبراني.
 * كل صفحة تجمع تلقائيًا المشاريع والمقالات والمهارات والمصادر المرتبطة بالمجال. */
import { esc, icon, byOrder, byDateDesc, normalizeAr } from '../core/util.js';
import { store } from '../core/store.js';
import { pageHead, sectionHead, projectCard, postCard, libraryCard, badge } from '../core/components.js';
import { SKILL_LEVEL } from '../core/labels.js';
import { paragraphs } from '../core/md.js';

const RULES = {
  tech: { proj: ['web', 'education', 'ecommerce', 'school'], post: ['tech', 'programming', 'tutorial'], skill: ['dev', 'tools'], learn: ['dev', 'design'], icon: 'code', path: '/tech' },
  ai: { proj: ['ai'], post: ['ai'], skill: ['ai'], learn: ['ai'], icon: 'spark', path: '/ai' },
  cyber: { proj: [], post: ['cyber'], skill: [], learn: ['cyber'], icon: 'shield', path: '/cybersecurity', skillMatch: ['امن', 'سيبران', 'security'] }
};
const DEFAULT_TITLES = { tech: 'التقنية والبرمجة', ai: 'الذكاء الاصطناعي', cyber: 'الأمن السيبراني' };

function topic(key) {
  const t = { title: DEFAULT_TITLES[key], intro: '', points: [], path: [], tags: [], ...(store.page('topics')[key] || {}) };
  const r = RULES[key];
  const tags = (t.tags || []).map(normalizeAr);
  const tagHit = (arr) => (arr || []).some((x) => tags.includes(normalizeAr(x)));
  const projects = store.visible('projects', byOrder).filter((p) => r.proj.includes(p.category) || tagHit(p.tech));
  const posts = store.visible('posts').filter((p) => r.post.includes(p.category) || tagHit(p.tags)).sort(byDateDesc('publishedAt')).slice(0, 6);
  const library = store.visible('library', byOrder).filter((l) => tagHit(l.tags) || (key === 'ai' && l.type === 'ai'));
  const skills = store.visible('skills', byOrder).filter((s) => r.skill.includes(s.category) || (r.skillMatch || []).some((m) => normalizeAr(s.name).includes(m)));
  const learning = store.visible('learning', byOrder).filter((l) => r.learn.includes(l.category));
  const others = Object.keys(RULES).filter((k) => k !== key);
  return {
    title: t.title,
    description: t.intro,
    html: `${pageHead({ eyebrow: 'المجالات', title: t.title, desc: t.intro })}
    <section class="section-tight"><div class="container stack-lg">
      ${(t.points || []).length ? `<div class="topic-hero"><h2>${icon(r.icon)} ما أعمل عليه في هذا المجال</h2><ul>${t.points.map((p) => `<li>${icon('check')}<span>${esc(p)}</span></li>`).join('')}</ul></div>` : ''}
      ${(t.path || []).length ? `<section>${sectionHead({ eyebrow: 'المسار', title: 'مسار التعلم الذي أتبعه', desc: 'الخطوات بالترتيب كما أراها مناسبة للبدء في هذا المجال.' })}<ol class="path">${t.path.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></section>` : ''}
      ${projects.length ? `<section>${sectionHead({ eyebrow: 'مشاريع', title: 'مشاريع في هذا المجال', link: ['/projects', 'كل المشاريع'] })}<div class="grid grid-3">${projects.slice(0, 6).map(projectCard).join('')}</div></section>` : ''}
      ${skills.length ? `<section>${sectionHead({ eyebrow: 'مهارات', title: 'المهارات المرتبطة', link: ['/skills', 'كل المهارات'] })}<div class="skill-cloud">${skills.map((s) => `<span class="skill-pill">${esc(s.name)} ${SKILL_LEVEL[s.level] ? badge(SKILL_LEVEL[s.level].label, 'muted') : ''}</span>`).join('')}</div></section>` : ''}
      ${learning.length ? `<section>${sectionHead({ eyebrow: 'الآن', title: 'ما أتعلمه حاليًا', link: ['/learning', 'ماذا أتعلم الآن؟'] })}<ul class="value-list">${learning.map((l) => `<li>${icon('refresh')}<span><b>${esc(l.title)}</b> — <span class="muted">${esc(l.description)}</span></span></li>`).join('')}</ul></section>` : ''}
      ${posts.length ? `<section>${sectionHead({ eyebrow: 'كتابات', title: 'مقالات في هذا المجال', link: ['/articles', 'كل المقالات'] })}<div class="grid grid-3">${posts.map(postCard).join('')}</div></section>` : ''}
      ${library.length ? `<section>${sectionHead({ eyebrow: 'مصادر', title: 'مصادر أنصح بها', link: ['/library', 'المكتبة الرقمية'] })}<div class="lib-grid">${library.slice(0, 6).map(libraryCard).join('')}</div></section>` : ''}
      <section>${sectionHead({ title: 'مجالات أخرى' })}<div class="split">${others.map((k) => `<a class="vm-card" href="${RULES[k].path}">${icon(RULES[k].icon)}<h3>${esc((store.page('topics')[k] || {}).title || DEFAULT_TITLES[k])}</h3><p>${esc(((store.page('topics')[k] || {}).intro || '').slice(0, 120))}…</p></a>`).join('')}</div></section>
    </div></section>`
  };
}

export const views = {
  tech: () => topic('tech'),
  ai: () => topic('ai'),
  cyber: () => topic('cyber')
};
export { paragraphs };
