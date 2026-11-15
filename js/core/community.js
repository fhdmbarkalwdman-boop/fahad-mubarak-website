/* community.js — the discussion under an article, a news item or a project: comments, replies
 * and likes. Anyone can read; writing anything needs a signed-in account (Google or GitHub). */
import { $, $$, esc, icon, relTime, fmtDate, fmtNum, arCount } from './util.js';
import { account, api, ROLE_LABEL } from './account.js';
import { avatarHTML } from './layout.js';
import { modal, toast, busy, confirmDialog } from './ui.js';
import { store, safeSS } from './store.js';
import { askToSignIn } from './authui.js';
import { router } from './router.js';

const MAX = 2000;

export function communityBlock(type, item) {
  return `<section class="community" id="comments" data-community data-type="${esc(type)}" data-id="${esc(item.id)}" aria-labelledby="comments-h">
    <header class="community-head">
      <h2 id="comments-h">${icon('message')} النقاش <span class="community-n" data-count></span></h2>
      <div class="community-like" data-like-slot></div>
    </header>
    <div data-community-body><div class="community-loading" aria-busy="true"><span class="skel"></span><span class="skel"></span></div></div>
  </section>`;
}

/* ---------- sign-in: the site's own box, in a pop-up ---------- */
export { askToSignIn };
export function signInButtons(_next, { compact = false } = {}) {
  return `<div class="auth-btns${compact ? ' is-compact' : ''}"><button type="button" class="btn btn-primary${compact ? '' : ' btn-lg'}" data-ask-signin="in">${icon('lock')} تسجيل الدخول</button><button type="button" class="btn btn-outline${compact ? '' : ' btn-lg'}" data-ask-signin="new">${icon('user')} حساب جديد</button></div>`;
}

/* ---------- rendering ---------- */
const linkify = (escaped) => escaped.replace(/https?:\/\/[^\s<]+[^\s<.,:;"')\]،]/g, (u) => `<a href="${u}" target="_blank" rel="nofollow ugc noopener">${u.replace(/^https?:\/\//, '').slice(0, 60)}</a>`);
const bodyHTML = (t) => linkify(esc(t)).replace(/\n/g, '<br>');
function commentHTML(c, replies = [], canReply) {
  const staff = ['owner', 'editor'].includes(c.author.role);
  return `<li class="cmt${staff ? ' is-staff' : ''}${c.status === 'pending' ? ' is-pending' : ''}" id="c-${esc(c.id)}" data-cid="${esc(c.id)}">
    <div class="cmt-avatar">${avatarHTML(c.author)}</div>
    <div class="cmt-main">
      <div class="cmt-head"><b>${esc(c.author.name || 'عضو')}</b>${staff ? `<span class="cmt-role">${icon('star')}${esc(ROLE_LABEL[c.author.role])}</span>` : ''}<time datetime="${esc(c.at)}" title="${esc(fmtDate(c.at))}">${esc(relTime(c.at))}</time>${c.status === 'pending' ? `<span class="cmt-pending">${icon('clock')} بانتظار المراجعة — يظهر لك فقط</span>` : ''}</div>
      <div class="cmt-body">${bodyHTML(c.body)}</div>
      <div class="cmt-tools">${canReply && !c.parent && c.status === 'approved' ? `<button type="button" class="link-btn" data-reply>${icon('message')} رد</button>` : ''}${c.mine || account.isStaff ? `<button type="button" class="link-btn danger" data-del>${icon('trash')} حذف</button>` : ''}</div>
      ${replies.length ? `<ol class="cmt-replies">${replies.map((r) => commentHTML(r, [], false)).join('')}</ol>` : ''}
      <div data-reply-slot></div>
    </div>
  </li>`;
}
function composer({ placeholder = 'شاركنا رأيك أو سؤالك…', submit = 'نشر التعليق', reply = false } = {}) {
  const u = account.user;
  return `<form class="composer${reply ? ' is-reply' : ''}" data-composer novalidate>
    ${reply ? '' : `<div class="composer-who">${avatarHTML(u)}<span><b>${esc(u.name)}</b><small>تعلّق باسمك</small></span></div>`}
    <label class="sr-only" for="cmt-${reply ? 'r' : 'm'}">التعليق</label>
    <textarea class="input" id="cmt-${reply ? 'r' : 'm'}" name="body" rows="${reply ? 2 : 3}" maxlength="${MAX}" placeholder="${esc(placeholder)}" required></textarea>
    <div class="composer-foot"><small class="muted" data-left></small>${reply ? '<button type="button" class="btn btn-ghost btn-sm" data-cancel>إلغاء</button>' : ''}<button class="btn btn-primary btn-sm" type="submit">${icon('send')} ${submit}</button></div>
  </form>`;
}

/* ---------- behaviour ---------- */
export async function mountCommunity(root) {
  const box = $('[data-community]', root);
  if (!box) return;
  const type = box.dataset.type, id = box.dataset.id;
  const body = $('[data-community-body]', box), likeSlot = $('[data-like-slot]', box), countEl = $('[data-count]', box);
  const here = router.loc().pathname;
  const draftKey = `fm:cmt:${type}:${id}`;

  await account.load();
  if (!box.isConnected) return;
  if (account.mode === 'offline') { box.hidden = true; return; }

  let data = null;
  const load = async () => {
    try { data = await api(`/api/comments?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`); }
    catch (e) { body.innerHTML = `<div class="form-status err">${icon('alert')}<span>${esc(e.message)}</span></div>`; return false; }
    return true;
  };
  const paintLike = () => {
    if (!data.settings.likes) { likeSlot.innerHTML = ''; return; }
    const l = data.likes;
    likeSlot.innerHTML = `<button type="button" class="like-btn${l.mine ? ' is-on' : ''}" data-like aria-pressed="${l.mine}" aria-label="${l.mine ? 'إلغاء الإعجاب' : 'أعجبني'}">${icon('heart')}<span>${l.mine ? 'أعجبك' : 'أعجبني'}</span><b>${fmtNum(l.count)}</b></button>`;
  };
  const paint = () => {
    // a repaint (sign-in, settings) keeps what the visitor is typing and where the cursor is
    const prev = $('[data-composer]', body);
    const typed = prev?.body?.value || '', hadFocus = !!prev && prev.contains(document.activeElement);
    const all = data.comments;
    const top = all.filter((c) => !c.parent);
    const repliesOf = (cid) => all.filter((c) => c.parent === cid);
    const approved = all.filter((c) => c.status === 'approved').length;
    countEl.textContent = approved ? `(${fmtNum(approved)})` : '';
    const signed = !!account.user;
    const open = data.settings.comments;
    const pendingNote = signed && !account.isStaff && data.settings.moderation !== 'auto'
      ? `<p class="muted small composer-note">${icon('shield')} ${data.settings.moderation === 'manual' ? 'تظهر التعليقات للجميع بعد مراجعتها.' : 'يُراجَع أول تعليق لك قبل ظهوره، ثم تظهر تعليقاتك مباشرة.'}</p>` : '';
    const deviceNote = account.device ? `<p class="muted small community-device">${icon('info')} هذه نسخة من الموقع تعمل دون خادم: الحسابات والتعليقات فيها محفوظة على هذا الجهاز.</p>` : '';
    body.innerHTML = `${deviceNote}
      ${!open ? `<div class="community-gate is-quiet">${icon('lock')}<div><b>التعليقات مغلقة حاليًا</b></div></div>`
        : signed ? `${composer()}${pendingNote}`
          : `<div class="community-gate">${icon('message')}<div><b>سجّل الدخول لتشارك في النقاش</b><p class="muted">التعليق والرد والإعجاب متاحة للأعضاء المسجلين. ${(account.providers.google || account.providers.github) && store.settings.auth?.social !== false ? 'سجّل بالبريد أو بحساب Google أو GitHub في ثوانٍ.' : 'أنشئ حسابًا بالبريد وكلمة المرور في ثوانٍ.'}</p></div>${signInButtons(here + '#comments', { compact: true })}</div>`}
      ${top.length ? `<ol class="cmt-list">${top.map((c) => commentHTML(c, repliesOf(c.id), signed && open)).join('')}</ol>`
        : `<p class="community-empty muted">${icon('message')} لا توجد تعليقات بعد${open ? '. كن أول من يعلّق!' : '.'}</p>`}`;
    const main = $('[data-composer]', body);
    if (main) {
      const d = typed || safeSS.get(draftKey);
      if (d) main.body.value = d;
      wireComposer(main);
      if (hadFocus) main.body.focus({ preventScroll: true });
    }
    paintLike();
    // a link to a specific comment (#c-…) from a notification
    const h = decodeURIComponent(router.loc().hash || '');
    if (h.startsWith('#c-')) { const el = document.getElementById(h.slice(1)); if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); } }
  };
  const left = (form) => { const n = form.body.value.length; $('[data-left]', form).textContent = n > MAX - 300 ? `${fmtNum(MAX - n)} حرفًا متبقيًا` : ''; };
  function wireComposer(form, parent = '') {
    form.body.addEventListener('input', () => { left(form); if (!parent) safeSS.set(draftKey, form.body.value); });
    form.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); form.requestSubmit(); } });
    $('[data-cancel]', form)?.addEventListener('click', () => form.remove());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = form.body.value.trim();
      if (text.length < 2) { toast('اكتب تعليقًا أولًا.', 'error'); form.body.focus(); return; }
      busy(form.querySelector('[type=submit]'), async () => {
        try {
          const r = await api('/api/comments', { method: 'POST', body: { type, id, body: text, parent } });
          if (!parent) safeSS.remove(draftKey);
          data.comments.push(r.comment);
          paint();
          toast(r.pending ? 'وصل تعليقك، وسيظهر للجميع بعد المراجعة.' : 'نُشر تعليقك.', 'success');
          document.getElementById('c-' + r.comment.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (ex) {
          if (ex.status === 401) { await askToSignIn('انتهت جلستك. سجّل الدخول مرة أخرى لنشر تعليقك (نصك محفوظ).', { next: here + '#comments' }); return; }
          toast(ex.message, 'error');
        }
      });
    });
    left(form);
  }

  box.addEventListener('click', async (e) => {
    const ask = e.target.closest('[data-ask-signin]');
    if (ask) { askToSignIn('سجّل الدخول أو أنشئ حسابًا لتشارك في النقاش.', { tab: ask.dataset.askSignin, next: here + '#comments' }); return; }
    if (e.target.closest('[data-like]')) {
      if (!account.user) { askToSignIn('سجّل الدخول أو أنشئ حسابًا لتُعجب بهذا المحتوى وتشارك في النقاش.', { next: here + '#comments' }); return; }
      const b = e.target.closest('[data-like]');
      b.disabled = true;
      try { data.likes = await api('/api/likes', { method: 'POST', body: { type, id } }); paintLike(); }
      catch (ex) { toast(ex.message, 'error'); b.disabled = false; }
      return;
    }
    const li = e.target.closest('[data-cid]');
    if (!li) return;
    const cid = li.dataset.cid;
    if (e.target.closest('[data-reply]')) {
      const slot = $('[data-reply-slot]', li);
      if (slot.firstChild) { slot.querySelector('textarea')?.focus(); return; }
      slot.innerHTML = composer({ placeholder: 'اكتب ردك…', submit: 'رد', reply: true });
      const f = $('[data-composer]', slot);
      wireComposer(f, cid);
      f.body.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('[data-del]')) {
      if (!(await confirmDialog({ title: 'حذف التعليق', message: 'سيُحذف التعليق وردوده نهائيًا.', confirmLabel: 'حذف', danger: true }))) return;
      try {
        await api(`/api/comments/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${encodeURIComponent(cid)}`, { method: 'DELETE' });
        data.comments = data.comments.filter((c) => c.id !== cid && c.parent !== cid);
        paint(); toast('حُذف التعليق.');
      } catch (ex) { toast(ex.message, 'error'); }
    }
  });

  if (await load()) paint();
  // sign-in/out elsewhere on the page → redraw with the right composer
  const off = account.on(async () => { if (!box.isConnected) { off(); return; } if (await load()) paint(); });
}

export const commentsCount = (n) => (n ? arCount(n, ['تعليق واحد', 'تعليقان', 'تعليقات', 'تعليقًا']) : '');
