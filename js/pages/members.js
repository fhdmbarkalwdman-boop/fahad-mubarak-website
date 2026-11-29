/* members.js — صفحة تسجيل الدخول، حسابي، اكتب مقالًا.
 * Visitors sign in or create an account inside the site (e-mail + password), or with Google /
 * GitHub on the published site. Writing anything (comments, likes, articles) needs an account. */
import { $, $$, esc, icon, fmtDate, relTime, fmtNum, debounce } from '../core/util.js';
import { store, safeLS } from '../core/store.js';
import { pageHead, badge, empty } from '../core/components.js';
import { account, api, ROLE_LABEL, PROVIDER_LABEL, AUTH_ERRORS } from '../core/account.js';
import { authFormHTML, mountAuthForm } from '../core/authui.js';
import { avatarHTML } from '../core/layout.js';
import { renderMarkdown } from '../core/md.js';
import { toast, busy, confirmDialog } from '../core/ui.js';
import { router } from '../core/router.js';

const safeNext = (n) => (typeof n === 'string' && /^\/(?![/\\])[^\s<>"']*$/.test(n) && !n.startsWith('/login') ? n : '/account');
const loadingCard = () => '<div class="member-loading" aria-busy="true"><span class="skel"></span><span class="skel"></span><span class="skel"></span></div>';
const PERKS = [
  ['message', 'شارك في النقاش', 'علّق على المقالات والمشاريع والأخبار وردّ على الآخرين.'],
  ['heart', 'أعجبني', 'سجّل إعجابك بما يستحق، وساعد الآخرين على اكتشافه.'],
  ['edit', 'اكتب مقالًا', 'أرسل مقالك ليُنشر في الموقع باسمك بعد المراجعة.'],
  ['bolt', 'إشعارات', 'اعرف متى يُرد على تعليقك أو يُقبل مقالك.']
];
/* what the community has to read: real counts from the site's content */
function loginStats() {
  const n = (c) => store.visible(c).length;
  const items = [['posts', 'مقالة'], ['projects', 'مشروع'], ['news', 'خبر'], ['library', 'مرجع']].map(([c, l]) => [n(c), l]).filter(([v]) => v > 0).slice(0, 3);
  return items.length ? `<div class="login-stats">${items.map(([v, l]) => `<div><b>${fmtNum(v)}</b><small>${l}</small></div>`).join('')}</div>` : '';
}
/* not signed in: the sign-in box right here, then the page carries on */
function gate(box, title, text) {
  box.innerHTML = `<div class="member-gate panel">${icon('lock')}<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>${authFormHTML({ id: 'gate-auth' })}</div>`;
  mountAuthForm(box, { onDone: () => router.refresh() });
}
const offline = () => `<div class="member-gate panel">${icon('alert')}<h2>لا يوجد اتصال</h2><p class="muted">تحقق من اتصالك بالإنترنت ثم حدّث الصفحة.</p></div>`;

export const views = {
  /* ================= تسجيل الدخول ================= */
  login({ query }) {
    const next = safeNext(query.get('next'));
    const err = query.get('auth_error');
    const s = store.settings;
    return {
      title: 'تسجيل الدخول',
      description: 'سجّل الدخول أو أنشئ حسابًا للتعليق والإعجاب وكتابة المقالات.',
      noindex: true,
      html: `<section class="login-page"><div class="container login-grid">
        <div class="login-art">
          <span class="login-aurora" aria-hidden="true"></span><span class="login-pattern" aria-hidden="true"></span>
          <div class="login-art-top">
            <span class="brand-mark big" aria-hidden="true"><svg viewBox="0 0 1140 1140"><use href="#i-logo"></use></svg></span>
            <span class="login-badge">${icon('shield')} عضوية مجانية وآمنة</span>
          </div>
          <div class="login-art-inner">
            <p class="login-kicker">مجتمع ${esc(s.siteName)}</p>
            <h2>اقرأ، شارك، و<span class="gold-text">اكتب معنا</span></h2>
            <ul class="perks">${PERKS.map(([ic, t, d]) => `<li><span class="perk-ic">${icon(ic)}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ul>
            ${loginStats()}
          </div>
        </div>
        <div class="login-card">
          <div class="login-card-head">
            <span class="login-eyebrow"><span></span>عضوية المجتمع</span>
            <h1>مرحبًا بك</h1>
            <p class="muted">${esc(s.auth?.welcome || 'سجّل الدخول، أو أنشئ حسابًا جديدًا في ثوانٍ.')}</p>
          </div>
          ${err ? `<div class="form-status err">${icon('alert')}<span>${esc(AUTH_ERRORS[err] || 'تعذر تسجيل الدخول. حاول مرة أخرى.')}</span></div>` : ''}
          <div data-login-body>${loadingCard()}</div>
          <p class="muted small login-legal">${icon('shield')}<span>نحفظ اسمك وبريدك فقط، وكلمة المرور مشفّرة ولا يراها أحد. اقرأ <a href="/terms">شروط الاستخدام</a> و<a href="/privacy">سياسة الخصوصية</a>.</span></p>
        </div>
      </div></section>`,
      async mount(root) {
        const box = $('[data-login-body]', root);
        await account.load();
        if (!box.isConnected) return;
        if (account.user) { router.navigate(next, { replace: true }); return; }
        if (account.mode === 'offline') { box.innerHTML = `<div class="form-status info">${icon('info')}<span>لا يوجد اتصال بالإنترنت الآن.</span></div>`; return; }
        box.innerHTML = `${authFormHTML({ tab: query.get('tab') === 'new' ? 'new' : 'in', id: 'login' })}${account.community.signup === false ? `<p class="muted small">${icon('info')} إنشاء الحسابات الجديدة متوقف مؤقتًا؛ يمكن للأعضاء الحاليين الدخول.</p>` : ''}`;
        mountAuthForm(box, { next, onDone: (u) => router.navigate(['owner', 'editor'].includes(u.role) && next === '/account' ? '/admin' : next, { replace: true }) });
        box.querySelector('[data-aform]:not([hidden]) input')?.focus({ preventScroll: true });
      }
    };
  },

  /* ================= حسابي ================= */
  account() {
    return {
      title: 'حسابي',
      noindex: true,
      html: `${pageHead({ eyebrow: 'حسابك', title: 'حسابي', crumbs: [] })}
        <section class="section-tight"><div class="container" data-account-body>${loadingCard()}</div></section>`,
      async mount(root) {
        const box = $('[data-account-body]', root);
        await account.load({ fresh: true });
        if (!box.isConnected) return;
        if (account.mode === 'offline') { box.innerHTML = offline(); return; }
        if (!account.user) { gate(box, 'سجّل الدخول لعرض حسابك', 'سجّل الدخول أو أنشئ حسابًا لتصل إلى إشعاراتك وتعليقاتك ومقالاتك.'); return; }
        let data;
        try { data = await api('/api/account'); } catch (e) { box.innerHTML = `<div class="form-status err">${icon('alert')}<span>${esc(e.message)}</span></div>`; return; }
        const u = data.user;
        const unread = data.notifications.filter((n) => !n.read).length;
        const SUB = { pending: ['بانتظار المراجعة', 'warning'], approved: ['مقبول', 'success'], rejected: ['غير مقبول', 'danger'] };
        const CST = { pending: ['بانتظار المراجعة', 'warning'], approved: ['منشور', 'success'], hidden: ['مخفي', 'muted'] };
        box.innerHTML = `<div class="account-grid">
          <aside class="panel account-card">
            <span class="account-cover" aria-hidden="true"></span>
            ${avatarHTML(u, 'avatar-xl')}
            <h2 data-name>${esc(u.name)}</h2>
            <p class="muted small" dir="ltr">${esc(u.email || (u.githubLogin ? '@' + u.githubLogin : ''))}</p>
            <div class="account-badges">${badge(ROLE_LABEL[u.role] || 'عضو', u.role === 'member' ? 'muted' : 'primary', u.role === 'member' ? 'user' : 'star')}${(u.providers || []).map((p) => badge(PROVIDER_LABEL[p] || p, 'info')).join('')}</div>
            <div class="account-stats">
              <div><b>${fmtNum(data.submissions.length)}</b><small>مقالات</small></div>
              <div><b>${fmtNum(data.comments.length)}</b><small>تعليقات</small></div>
              <div><b>${fmtNum(data.submissions.filter((x) => x.status === 'approved').length)}</b><small>منشورة</small></div>
            </div>
            <p class="muted small">${icon('calendar')} عضو منذ ${esc(fmtDate(u.createdAt))}</p>
            <div class="account-actions">
              <a class="btn btn-primary" href="/write">${icon('edit')} اكتب مقالًا</a>
              ${['owner', 'editor'].includes(u.role) ? `<a class="btn btn-outline" href="/admin">${icon('settings')} لوحة التحكم</a>` : ''}
              <button type="button" class="btn btn-ghost" data-out>${icon('logout')} تسجيل الخروج</button>
            </div>
          </aside>
          <div class="account-main">
            <section class="panel" id="notifications"><div class="panel-head"><h2>${icon('bolt')} الإشعارات ${unread ? `<span class="count-pill">${fmtNum(unread)}</span>` : ''}</h2>${unread ? '<button type="button" class="link-btn" data-read>تحديد الكل كمقروء</button>' : ''}</div>
              ${data.notifications.length ? `<ul class="notif-list">${data.notifications.map((n) => `<li class="${n.read ? '' : 'is-unread'}">${icon(n.kind === 'reply' ? 'message' : n.kind === 'submission' ? 'edit' : n.kind === 'win' ? 'award' : n.kind === 'order' ? 'target' : 'check')}<span>${n.link ? `<a href="${esc(n.link)}">${esc(n.text)}</a>` : esc(n.text)}<small>${esc(relTime(n.at))}</small></span></li>`).join('')}</ul>` : `<p class="muted">لا توجد إشعارات بعد. ستصلك هنا الردود على تعليقاتك ونتائج مراجعة مقالاتك.</p>`}
            </section>
            <section class="panel"><div class="panel-head"><h2>${icon('edit')} مقالاتي</h2><a class="link-btn" href="/write">${icon('plus')} مقال جديد</a></div>
              ${data.submissions.length ? `<ul class="mine-list">${data.submissions.map((s) => `<li><span><b>${esc(s.title)}</b><small>أُرسل ${esc(relTime(s.at))}${s.note ? ` · ملاحظة: ${esc(s.note)}` : ''}</small></span>${badge(...(SUB[s.status] || SUB.pending))}${s.status === 'approved' && s.postSlug ? `<a class="link-btn" href="/articles/${esc(s.postSlug)}">عرض</a>` : ''}</li>`).join('')}</ul>` : `<p class="muted">لم ترسل مقالات بعد. لديك فكرة تستحق المشاركة؟ <a href="/write">اكتبها الآن</a>.</p>`}
            </section>
            <section class="panel" id="orders" data-my-orders hidden><div class="panel-head"><h2>${icon('target')} طلباتي</h2><a class="link-btn" href="/services">${icon('plus')} طلب خدمة</a></div><div data-orders-list></div></section>
            <section class="panel"><h2>${icon('message')} تعليقاتي</h2>
              ${data.comments.length ? `<ul class="mine-list">${data.comments.map((c) => `<li><span><a href="${esc(c.path || '#')}#c-${esc(c.cid)}"><b>${esc(c.title || 'تعليق')}</b></a><small>${esc(c.excerpt)} · ${esc(relTime(c.at))}</small></span>${badge(...(CST[c.status] || CST.pending))}</li>`).join('')}</ul>` : '<p class="muted">لم تعلّق بعد.</p>'}
            </section>
            <section class="panel"><h2>${icon('settings')} إعدادات الحساب</h2>
              <form data-name-form class="form-inline" novalidate><label class="field"><span>الاسم الظاهر مع تعليقاتك</span><input class="input" name="name" maxlength="60" value="${esc(u.name)}" required></label><button class="btn btn-outline" type="submit">${icon('save')} حفظ</button></form>
              ${u.hasPassword ? `<form data-pw-form class="form-inline" novalidate autocomplete="on">
                <input type="email" name="username" value="${esc(u.email)}" autocomplete="username" hidden>
                <label class="field"><span>كلمة المرور الحالية</span><input class="input" type="password" name="current" dir="ltr" autocomplete="current-password" required></label>
                <label class="field"><span>كلمة مرور جديدة</span><input class="input" type="password" name="next" dir="ltr" autocomplete="new-password" minlength="8" required></label>
                <button class="btn btn-outline" type="submit">${icon('key')} تغيير كلمة المرور</button></form>` : ''}
              <div class="danger-zone">
                <button type="button" class="btn btn-ghost btn-sm" data-out-all>${icon('logout')} تسجيل الخروج من كل الأجهزة</button>
                ${u.role === 'owner' ? '' : `<button type="button" class="btn btn-ghost btn-sm danger" data-delete>${icon('trash')} حذف حسابي</button>`}
              </div>
            </section>
          </div>
        </div>`;
        root.addEventListener('click', async (e) => {
          if (e.target.closest('[data-out]')) { busy(e.target.closest('button'), async () => { await account.signOut(); toast('سُجّل خروجك.'); router.navigate('/', { replace: true }); }); return; }
          if (e.target.closest('[data-out-all]')) {
            if (!(await confirmDialog({ title: 'تسجيل الخروج من كل الأجهزة', message: 'سيُسجَّل خروجك من كل الأجهزة والمتصفحات، بما فيها هذا الجهاز.', confirmLabel: 'تسجيل الخروج' }))) return;
            await account.signOut({ everywhere: true }); toast('سُجّل الخروج من كل الأجهزة.'); router.navigate('/', { replace: true }); return;
          }
          if (e.target.closest('[data-read]')) { try { await api('/api/account/read', { method: 'POST' }); $$('.notif-list .is-unread', root).forEach((li) => li.classList.remove('is-unread')); e.target.closest('[data-read]').remove(); $('.count-pill', root)?.remove(); account.load({ fresh: true }); } catch (ex) { toast(ex.message, 'error'); } return; }
          if (e.target.closest('[data-delete]')) {
            if (!(await confirmDialog({ title: 'حذف حسابي', message: 'سيُحذف حسابك نهائيًا، وتبقى تعليقاتك باسم «عضو سابق». لا يمكن التراجع.', confirmLabel: 'حذف حسابي', danger: true, typeToConfirm: 'حذف' }))) return;
            try { await api('/api/account', { method: 'DELETE' }); await account.load({ fresh: true }); toast('حُذف حسابك. نتمنى رؤيتك مجددًا.'); router.navigate('/', { replace: true }); } catch (ex) { toast(ex.message, 'error'); }
          }
        });
        const pf = $('[data-pw-form]', root);
        pf?.addEventListener('submit', (e) => {
          e.preventDefault();
          const next = pf.next.value;
          if (next.length < 8 || !/\d/.test(next) || !/[^\d\s]/.test(next)) { toast('كلمة المرور الجديدة 8 أحرف على الأقل، حروف وأرقام معًا.', 'error'); return; }
          busy(pf.querySelector('[type=submit]'), async () => {
            try { await api('/api/auth/password/change', { method: 'POST', body: { current: pf.current.value, next } }); pf.reset(); toast('تغيّرت كلمة المرور، وسُجّل الخروج من الأجهزة الأخرى.'); }
            catch (ex) { toast(ex.message, 'error'); }
          });
        });
        const nf = $('[data-name-form]', root);
        nf.addEventListener('submit', (e) => {
          e.preventDefault();
          const name = nf.name.value.trim();
          if (name.length < 2) { toast('الاسم قصير جدًا.', 'error'); return; }
          busy(nf.querySelector('[type=submit]'), async () => {
            try { const r = await api('/api/account', { method: 'POST', body: { name } }); account.setUser(r.user); $('[data-name]', root).textContent = r.user.name; toast('حُفظ الاسم.'); } catch (ex) { toast(ex.message, 'error'); }
          });
        });
        // «طلباتي»: orders sent from the store's form while signed in (shown when there are any)
        api('/api/shop/orders').then(({ orders }) => {
          const sec = $('[data-my-orders]', root);
          if (!sec || !orders.length) return;
          const OS = { new: ['جديد', 'accent'], contacted: ['تم التواصل', 'info'], in_progress: ['قيد التنفيذ', 'warning'], done: ['مكتمل', 'success'], cancelled: ['ملغي', 'muted'] };
          $('[data-orders-list]', sec).innerHTML = `<ul class="mine-list">${orders.map((o) => `<li><span><b>${esc(o.serviceTitle || 'طلب خدمة')}</b><small dir="auto">رقم الطلب <span dir="ltr">#${esc(o.ref)}</span> · ${esc(relTime(o.at))}${o.updatedAt ? ` · آخر تحديث ${esc(relTime(o.updatedAt))}` : ''}</small></span>${badge(...(OS[o.status] || OS.new))}</li>`).join('')}</ul>`;
          sec.hidden = false;
        }).catch(() => {});
        // seen: mark as read after a moment on the page
        if (unread) setTimeout(() => { if (root.isConnected) api('/api/account/read', { method: 'POST' }).then(() => account.load({ fresh: true })).catch(() => {}); }, 4000);
      }
    };
  },

  /* ================= اكتب مقالًا ================= */
  write() {
    const KEY = 'fm:write-draft';
    return {
      title: 'اكتب مقالًا',
      noindex: true,
      html: `${pageHead({ eyebrow: 'شارك معرفتك', title: 'اكتب مقالًا', desc: 'أرسل مقالك في التقنية أو البرمجة أو الذكاء الاصطناعي أو الأمن السيبراني. يُراجع قبل نشره، ويظهر باسمك.', crumbs: [] })}
        <section class="section-tight"><div class="container" data-write-body>${loadingCard()}</div></section>`,
      async mount(root) {
        const box = $('[data-write-body]', root);
        await account.load();
        if (!box.isConnected) return;
        if (account.mode === 'offline') { box.innerHTML = offline(); return; }
        if (!account.user) { gate(box, 'سجّل الدخول لتكتب مقالًا', 'كتابة المقالات متاحة للأعضاء المسجلين. سجّل الدخول أو أنشئ حسابًا في ثوانٍ.'); return; }
        if (account.community.submissions === false && !account.isStaff) { box.innerHTML = `<div class="member-gate panel">${icon('pause')}<h2>استقبال المقالات متوقف مؤقتًا</h2><p class="muted">عد لاحقًا، أو شارك برأيك في التعليقات.</p></div>`; return; }
        let draft = {};
        try { draft = JSON.parse(safeLS.get(KEY) || '{}') || {}; } catch { draft = {}; }
        box.innerHTML = `<div class="write-grid">
          <form class="panel write-form stack" data-write novalidate>
            <div class="form-status info" data-restored hidden>${icon('refresh')}<span>استعدنا مسودتك المحفوظة على هذا الجهاز.</span></div>
            <label class="field"><span>العنوان <i class="req">*</i></span><input class="input input-lg" name="title" maxlength="140" value="${esc(draft.title || '')}" required placeholder="عنوان واضح يصف المقال"><span class="err" data-err="title"></span></label>
            <label class="field"><span>ملخص قصير</span><textarea class="input" name="summary" rows="2" maxlength="300" placeholder="جملة أو جملتان تظهران تحت العنوان">${esc(draft.summary || '')}</textarea></label>
            <label class="field"><span>الوسوم</span><input class="input" name="tags" maxlength="200" value="${esc(draft.tags || '')}" placeholder="مثل: برمجة، ذكاء اصطناعي"><small class="hint">افصل بينها بفاصلة. حتى 6 وسوم.</small></label>
            <div class="field"><div class="write-tabs" role="tablist"><button type="button" role="tab" class="is-active" aria-selected="true" data-wtab="edit">${icon('edit')} الكتابة</button><button type="button" role="tab" aria-selected="false" data-wtab="preview">${icon('eye')} المعاينة</button></div>
              <div data-wpane="edit"><label class="sr-only" for="w-body">نص المقال</label><textarea class="input write-body" id="w-body" name="body" rows="16" maxlength="40000" placeholder="اكتب مقالك هنا… يمكنك استخدام Markdown: ## عنوان فرعي، **غامق**، - قائمة، [رابط](https://…)">${esc(draft.body || '')}</textarea></div>
              <div data-wpane="preview" hidden><div class="prose write-preview" data-preview></div></div>
              <div class="write-meta"><small class="muted" data-wc></small><small class="muted" data-saved></small></div>
              <span class="err" data-err="body"></span>
            </div>
            <label class="check"><input type="checkbox" name="agree" required> أؤكد أن المقال من كتابتي، ولا يحتوي محتوى مسيئًا أو منسوخًا.</label>
            <span class="err" data-err="agree"></span>
            <div class="actions"><button class="btn btn-primary btn-lg" type="submit">${icon('send')} إرسال للمراجعة</button><button type="button" class="btn btn-ghost" data-clear>${icon('trash')} مسح المسودة</button></div>
          </form>
          <aside class="panel write-aside">
            <h2>${icon('info')} قبل أن ترسل</h2>
            <ul class="value-list">
              <li>${icon('check')}<span>يُنشر المقال باسمك <b>${esc(account.user.name)}</b> بعد مراجعته.</span></li>
              <li>${icon('check')}<span>اكتب محتوى أصليًا ومفيدًا؛ 200 حرف على الأقل.</span></li>
              <li>${icon('check')}<span>قد يُعدَّل التنسيق أو العنوان قليلًا قبل النشر.</span></li>
              <li>${icon('check')}<span>تصلك نتيجة المراجعة في <a href="/account#notifications">إشعاراتك</a>.</span></li>
              <li>${icon('check')}<span>مسودتك تُحفظ تلقائيًا على هذا الجهاز.</span></li>
            </ul>
          </aside>
        </div>`;
        const f = $('[data-write]', box);
        if (draft.title || draft.body) $('[data-restored]', f).hidden = false;
        const read = () => ({ title: f.title.value, summary: f.summary.value, tags: f.tags.value, body: f.body.value });
        const counts = () => {
          const words = f.body.value.trim().split(/\s+/).filter(Boolean).length;
          $('[data-wc]', f).textContent = `${fmtNum(words)} كلمة · ${fmtNum(f.body.value.length)} حرفًا`;
        };
        const save = debounce(() => { const v = read(); if (v.title || v.body || v.summary) { safeLS.set(KEY, JSON.stringify(v)); $('[data-saved]', f).textContent = 'حُفظت المسودة على جهازك'; } }, 500);
        const flush = () => save.flush?.();
        window.addEventListener('pagehide', flush);
        this.unmount = () => { window.removeEventListener('pagehide', flush); flush(); };
        f.addEventListener('input', () => { counts(); save(); });
        counts();
        f.addEventListener('click', async (e) => {
          const t = e.target.closest('[data-wtab]');
          if (t) {
            const prev = t.dataset.wtab === 'preview';
            $$('[data-wtab]', f).forEach((b) => { b.classList.toggle('is-active', b === t); b.setAttribute('aria-selected', String(b === t)); });
            $('[data-wpane="edit"]', f).hidden = prev; $('[data-wpane="preview"]', f).hidden = !prev;
            if (prev) $('[data-preview]', f).innerHTML = renderMarkdown(f.body.value).html || '<p class="muted">لا يوجد نص بعد.</p>';
            return;
          }
          if (e.target.closest('[data-clear]')) {
            if (!(await confirmDialog({ title: 'مسح المسودة', message: 'سيُحذف العنوان والنص من هذا النموذج.', confirmLabel: 'مسح', danger: true }))) return;
            f.reset(); f.title.value = ''; f.summary.value = ''; f.tags.value = ''; f.body.value = ''; safeLS.remove(KEY); counts(); $('[data-saved]', f).textContent = '';
          }
        });
        f.addEventListener('submit', (e) => {
          e.preventDefault();
          const v = read();
          const errs = {};
          if (v.title.trim().length < 5) errs.title = 'اكتب عنوانًا أوضح (5 أحرف على الأقل).';
          if (v.body.trim().length < 200) errs.body = `المقال قصير؛ اكتب 200 حرف على الأقل (الآن ${fmtNum(v.body.trim().length)}).`;
          if (!f.agree.checked) errs.agree = 'أكّد أن المقال من كتابتك.';
          $$('[data-err]', f).forEach((el) => { el.textContent = errs[el.dataset.err] || ''; });
          const first = Object.keys(errs)[0];
          if (first) { (f[first === 'agree' ? 'agree' : first]).focus(); return; }
          busy(f.querySelector('[type=submit]'), async () => {
            try {
              await api('/api/submissions', { method: 'POST', body: { title: v.title, summary: v.summary, tags: v.tags, body: v.body } });
              safeLS.remove(KEY);
              box.innerHTML = `<div class="member-gate panel is-success">${icon('check')}<h2>وصل مقالك، شكرًا لك!</h2><p class="muted">سيُراجَع «${esc(v.title.trim())}» وتصلك النتيجة في إشعاراتك. عند قبوله يظهر في الموقع باسمك.</p><div class="actions center"><a class="btn btn-primary" href="/account">${icon('user')} حسابي</a><a class="btn btn-outline" href="/">${icon('home')} الرئيسية</a></div></div>`;
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } catch (ex) {
              if (ex.status === 401) { toast('انتهت جلستك؛ سجّل الدخول مرة أخرى (مسودتك محفوظة).', 'error'); router.navigate('/login?next=/write'); return; }
              toast(ex.message, 'error');
            }
          });
        });
      }
    };
  }
};
