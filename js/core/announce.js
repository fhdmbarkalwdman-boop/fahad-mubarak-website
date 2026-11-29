/* announce.js — what a visitor sees when entering the site:
 *   1) «ما الجديد»: the release message, shown once per visitor while its window is open
 *      (settings.release: from … until, editable in the control panel);
 *   2) سؤال اليوم: when a question is open and this account has not answered it — once per session.
 * Neither shows on the control panel, sign-in or writing pages, and nothing shows when there is
 * nothing to show (no release window, no open question). */
import { $, esc, icon } from './util.js';
import { store, safeLS, safeSS } from './store.js';
import { modal, hasOpenDialog } from './ui.js';
import { account, api } from './account.js';
import { here } from './env.js';

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** is the release message (and the «جديد» badges) on today? */
export function releaseActive(r = store.settings.release) {
  if (!r || r.enabled === false || !r.title) return false;
  const t = localDay();
  return (!r.from || t >= r.from) && (!r.until || t <= r.until);
}
export const newPill = (m) => (m?.isNew && releaseActive() ? '<span class="new-pill">جديد</span>' : '');

const SEEN = (id) => 'fm:release-seen:' + id;
const SKIP = /^\/(admin|login|write|daily|account)(\/|$)/;

export function releaseModal(r = store.settings.release) {
  const items = (r.items || []).filter(Boolean);
  return modal({
    title: 'ما الجديد في الموقع', size: 'md', className: 'release-dialog',
    body: `<div class="release">
      <div class="release-art" aria-hidden="true"><span class="release-orb"></span>${icon('spark')}</div>
      <span class="release-kicker">${icon('bolt')} تحديث جديد${r.id ? ` · v${esc(r.id)}` : ''}</span>
      <h3 class="release-title">${esc(r.title)}</h3>
      ${r.text ? `<p class="release-text">${esc(r.text)}</p>` : ''}
      ${items.length ? `<ul class="release-list">${items.map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>` : ''}
    </div>`,
    actions: [{ label: 'سجل الإصدارات', kind: 'btn-ghost', value: 'versions' }, { label: 'ابدأ الاستكشاف', kind: 'btn-primary', value: 'ok' }]
  });
}

async function dailyPopup() {
  if (safeSS.get('fm:daily-popup')) return;
  await account.load();
  if (!account.live) return;
  let current = null;
  try { ({ current } = await api('/api/play/daily')); } catch { return; }
  if (!current || current.answered) return;
  if (safeSS.get('fm:daily-seen:' + current.id) || hasOpenDialog() || SKIP.test(here().pathname)) return;
  safeSS.set('fm:daily-popup', '1');
  const { dailyCardHTML, mountDaily } = await import('../pages/play.js');
  const m = modal({
    title: 'سؤال اليوم', size: 'md', className: 'daily-dialog',
    body: `<div data-daily-pop>${dailyCardHTML(current, { compact: true })}</div><p class="muted small daily-pop-foot">${icon('info')} إجابة واحدة لكل حساب. بعد إغلاق السؤال تظهر الإجابة الصحيحة ويُسحب فائز عشوائيًا من أصحاب الإجابات الصحيحة. <a href="/daily" data-close="dismiss">صفحة سؤال اليوم</a></p>`,
    onMount(dlg) {
      const box = $('[data-daily-pop]', dlg);
      mountDaily(box, current, async () => {
        try { const { current: q } = await api('/api/play/daily'); if (q) box.innerHTML = dailyCardHTML(q, { compact: true }); } catch { /* keep */ }
      });
    }
  });
  await m.result;
}

/** called once after the first page is drawn */
export async function entryPopups(router) {
  try {
    if (SKIP.test(here().pathname) || store.settings.maintenance?.enabled) return;
    await new Promise((ok) => setTimeout(ok, 700)); // let the page settle first
    if (hasOpenDialog() || SKIP.test(here().pathname)) return;
    const r = store.settings.release;
    if (releaseActive(r) && !safeLS.get(SEEN(r.id || r.title))) {
      safeLS.set(SEEN(r.id || r.title), new Date().toISOString());
      const v = await releaseModal(r).result;
      if (v === 'versions') { router.navigate('/versions'); return; }
    }
    await dailyPopup();
  } catch (e) { console.warn('[announce]', e); }
}
