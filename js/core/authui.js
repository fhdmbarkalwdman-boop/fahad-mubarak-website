/* authui.js — the site's own sign-in box: «تسجيل الدخول» / «حساب جديد» with e-mail + password,
 * plus Google and GitHub when the published site has them switched on (Netlify Identity, served by
 * this same site). Used by /login, the sign-in pop-up (comments, likes, writing), the account and
 * writing pages and the control panel. */
import { $, $$, esc, icon } from './util.js';
import { IN_APP } from './env.js';
import { account, api } from './account.js';
import { modal, toast, busy } from './ui.js';
import { router } from './router.js';
import { store } from './store.js';

const eye = () => `<button type="button" class="pw-eye" data-eye aria-label="إظهار كلمة المرور" aria-pressed="false">${icon('eye')}</button>`;
/** a field with a leading icon; password fields get the show/hide eye and a Caps Lock hint */
export const authField = ({ name, label, type = 'text', auto = '', ic = 'user', extra = '', dir = 'ltr', value = '' }) => {
  const isPw = type === 'password';
  return `<label class="field afield"><span>${label}</span><span class="afield-box${isPw ? ' pw-wrap' : ''}">
    <span class="afield-ic" aria-hidden="true">${icon(ic)}</span>
    <input class="input" type="${type}" name="${name}"${auto ? ` autocomplete="${auto}"` : ''}${type === 'email' ? ' inputmode="email"' : ''} dir="${dir}"${value ? ` value="${esc(value)}"` : ''} required ${extra}>${isPw ? eye() : ''}
  </span>${isPw ? '<small class="caps-hint" data-caps hidden>' + icon('alert') + ' زر الأحرف الكبيرة (Caps Lock) مفعّل</small>' : ''}</label>`;
};
const pw = (name, label, auto) => authField({ name, label, type: 'password', auto, ic: 'lock' });
const mail = () => authField({ name: 'email', label: 'البريد الإلكتروني', type: 'email', auto: 'email', ic: 'mail' });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STRENGTH = ['ضعيفة', 'مقبولة', 'جيدة', 'قوية'];
/** 0–3: length, letters + digits, mixed case or symbols */
export function pwScore(v) {
  if (!v || v.length < 8 || !/\d/.test(v) || !/[^\d\s]/.test(v)) return 0;
  let s = 1;
  if (v.length >= 12) s++;
  if ((/[a-z]/.test(v) && /[A-Z]/.test(v)) || /[^\w\s]/.test(v)) s++;
  return Math.min(3, s);
}
export const meterHTML = () => `<div class="auth-meter" data-meter aria-hidden="true"><i></i><i></i><i></i></div><small class="auth-meter-label muted" data-meter-label>8 أحرف على الأقل، حروف وأرقام معًا.</small>`;
/** Caps Lock hint + strength meter, for any form using authField */
export function wirePasswordHelpers(root) {
  root.addEventListener('keyup', (e) => {
    if (!(e.target instanceof HTMLInputElement) || e.target.type === 'email' || !e.getModifierState) return;
    const hint = e.target.closest('.field')?.querySelector('[data-caps]');
    if (hint) hint.hidden = !e.getModifierState('CapsLock');
  });
  root.addEventListener('input', (e) => {
    const f = e.target.closest('form');
    const meter = f?.querySelector('[data-meter]');
    if (!meter || e.target.name !== (meter.dataset.for || 'password')) return;
    const v = e.target.value, sc = pwScore(v);
    meter.dataset.level = v ? String(sc) : '';
    f.querySelector('[data-meter-label]').textContent = v ? `القوة: ${STRENGTH[sc]}${sc === 0 ? ' — 8 أحرف على الأقل، حروف وأرقام' : ''}` : '8 أحرف على الأقل، حروف وأرقام معًا.';
  });
}

/** the Google / GitHub buttons (only those switched on); wired by mountSocial() */
export function socialButtons(p = account.providers || {}, { size = '' } = {}) {
  if (IN_APP) p = { ...p, google: false }; // Google refuses sign-in inside an app's web view
  if ((!p.google && !p.github) || store.settings.auth?.social === false) return '';
  return `<div class="auth-btns${p.google && p.github ? ' is-pair' : ''}">
      ${p.google ? `<button type="button" class="btn ${size} auth-btn auth-google" data-signin="google" aria-label="المتابعة باستخدام Google"><span class="auth-g" aria-hidden="true">G</span><span aria-hidden="true"><span class="auth-pre">المتابعة باستخدام </span>Google</span></button>` : ''}
      ${p.github ? `<button type="button" class="btn ${size} auth-btn auth-github" data-signin="github" aria-label="المتابعة باستخدام GitHub">${icon('github')}<span aria-hidden="true"><span class="auth-pre">المتابعة باستخدام </span>GitHub</span></button>` : ''}
    </div>`;
}
/** clicking Google / GitHub: off to Netlify Identity on this site, then back to `next` */
export function mountSocial(root, next) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-signin]');
    if (!b || b.disabled) return;
    const target = typeof next === 'function' ? next() : next || router.loc().pathname + router.loc().search;
    if (!account.signIn(b.dataset.signin, target)) { toast('تسجيل الدخول بهذه الطريقة غير متاح الآن.', 'error'); return; }
    root.querySelectorAll('[data-signin]').forEach((x) => { x.disabled = true; });
    b.classList.add('is-loading');
    b.setAttribute('aria-busy', 'true');
  });
}

export function authFormHTML({ tab = 'in', id = 'auth' } = {}) {
  const p = account.providers || {};
  const social = (p.google || p.github) && store.settings.auth?.social !== false;
  return `<div class="authbox" data-authbox data-tab="${tab}">
    <div class="auth-tabs" role="tablist" aria-label="طريقة الدخول">
      <span class="auth-tabs-pill" aria-hidden="true"></span>
      <button type="button" role="tab" id="${id}-t-in" aria-controls="${id}-in" aria-selected="${tab === 'in'}" class="${tab === 'in' ? 'is-active' : ''}" data-atab="in">تسجيل الدخول</button>
      <button type="button" role="tab" id="${id}-t-new" aria-controls="${id}-new" aria-selected="${tab === 'new'}" class="${tab === 'new' ? 'is-active' : ''}" data-atab="new">حساب جديد</button>
    </div>
    ${social ? `${socialButtons(p)}<div class="auth-or"><span>أو بالبريد الإلكتروني</span></div>` : ''}
    <form class="stack auth-form" id="${id}-in" role="tabpanel" aria-labelledby="${id}-t-in" data-aform="in" novalidate${tab === 'in' ? '' : ' hidden'}>
      ${mail()}
      ${pw('password', 'كلمة المرور', 'current-password')}
      <span class="err" data-err role="alert"></span>
      <button class="btn btn-primary btn-lg btn-shine" type="submit">${icon('lock')} دخول</button>
      <button type="button" class="link-btn small auth-forgot" data-forgot>نسيت كلمة المرور؟</button>
    </form>
    <form class="stack auth-form" id="${id}-new" role="tabpanel" aria-labelledby="${id}-t-new" data-aform="new" novalidate${tab === 'new' ? '' : ' hidden'}>
      ${authField({ name: 'name', label: 'الاسم', auto: 'name', ic: 'user', dir: 'auto', extra: 'maxlength="60" placeholder="الاسم الذي يظهر مع تعليقاتك"' })}
      ${mail()}
      ${pw('password', 'كلمة المرور', 'new-password')}
      ${meterHTML()}
      <label class="check"><input type="checkbox" name="agree" required> <span>أوافق على <a href="/terms" target="_blank" rel="noopener">شروط الاستخدام</a> و<a href="/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a></span></label>
      <span class="err" data-err role="alert"></span>
      <button class="btn btn-primary btn-lg btn-shine" type="submit">${icon('spark')} إنشاء الحساب</button>
    </form>
    ${account.device ? `<p class="muted small auth-note">${icon('info')}<span>هذه نسخة من الموقع تعمل دون خادم: حسابك محفوظ على هذا الجهاز والمتصفح. الدخول عبر Google وGitHub متاح في الموقع المنشور.</span></p>` : ''}
  </div>`;
}

/** wire a box rendered by authFormHTML; onDone(user) after a successful sign-in or sign-up */
export function mountAuthForm(root, { next = '', onDone } = {}) {
  const box = $('[data-authbox]', root);
  if (!box) return;
  // Google / GitHub come back to the page that asked
  mountSocial(box, next || undefined);
  wirePasswordHelpers(box);
  const show = (tab) => {
    box.dataset.tab = tab;
    $$('[data-atab]', box).forEach((b) => { const on = b.dataset.atab === tab; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', String(on)); });
    $$('[data-aform]', box).forEach((f) => { f.hidden = f.dataset.aform !== tab; });
    const f = $(`[data-aform="${tab}"]`, box);
    (f.querySelector('input[name="name"]') || f.elements.email).focus({ preventScroll: true });
  };
  box.addEventListener('click', (e) => {
    const t = e.target.closest('[data-atab]');
    if (t) { show(t.dataset.atab); return; }
    const ey = e.target.closest('[data-eye]');
    if (ey) {
      const input = ey.parentElement.querySelector('input');
      const vis = input.type === 'password';
      input.type = vis ? 'text' : 'password';
      ey.setAttribute('aria-pressed', String(vis));
      ey.setAttribute('aria-label', vis ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
      return;
    }
    if (e.target.closest('[data-forgot]')) {
      toast(account.device
        ? 'كلمة المرور محفوظة على هذا الجهاز فقط ولا يمكن استرجاعها. يمكنك إنشاء حساب جديد.'
        : 'تواصل مع صاحب الموقع من صفحة «تواصل معي» لمساعدتك في استعادة حسابك.', 'info');
    }
  });
  const done = (u, msg) => { toast(msg, 'success'); onDone?.(u); };
  const fin = $('[data-aform="in"]', box), fnew = $('[data-aform="new"]', box);
  fin.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('[data-err]', fin), email = fin.email.value.trim(), password = fin.password.value;
    if (!EMAIL_RE.test(email)) { err.textContent = 'اكتب بريدًا إلكترونيًا صحيحًا.'; fin.email.focus(); return; }
    if (!password) { err.textContent = 'اكتب كلمة المرور.'; fin.password.focus(); return; }
    busy(fin.querySelector('[type=submit]'), async () => {
      try {
        err.textContent = '';
        const r = await api('/api/auth/password', { method: 'POST', body: { email, password } });
        account.setUser(r.user);
        done(r.user, `أهلًا ${r.user.name}، تم تسجيل دخولك.`);
      } catch (ex) { err.textContent = ex.message; fin.password.select(); }
    });
  });
  fnew.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('[data-err]', fnew);
    const name = fnew.elements.name.value.trim(), email = fnew.elements.email.value.trim(), password = fnew.elements.password.value;
    const problem = name.length < 2 ? 'اكتب اسمك (حرفان على الأقل).'
      : !EMAIL_RE.test(email) ? 'اكتب بريدًا إلكترونيًا صحيحًا.'
        : password.length < 8 ? 'كلمة المرور 8 أحرف على الأقل.'
          : !/\d/.test(password) || !/[^\d\s]/.test(password) ? 'استخدم حروفًا وأرقامًا معًا في كلمة المرور.'
            : !fnew.agree.checked ? 'وافق على الشروط وسياسة الخصوصية للمتابعة.' : '';
    if (problem) { err.textContent = problem; return; }
    busy(fnew.querySelector('[type=submit]'), async () => {
      try {
        err.textContent = '';
        const r = await api('/api/auth/register', { method: 'POST', body: { name, email, password } });
        account.setUser(r.user);
        done(r.user, `مرحبًا ${r.user.name}! أُنشئ حسابك.`);
      } catch (ex) {
        err.textContent = ex.message;
        if (ex.status === 409) { fin.email.value = email; }
      }
    });
  });
}

/** the sign-in box in a pop-up; resolves with the user, or undefined if closed */
export function askToSignIn(reason, { tab = 'in', next = '' } = {}) {
  let user;
  const m = modal({
    title: 'سجّل الدخول للمتابعة', size: 'sm', className: 'dialog-signin',
    body: `<p class="signin-reason">${esc(reason)}</p>${authFormHTML({ tab, id: 'dlg-auth' })}`,
    onMount(dlg, api_) { mountAuthForm(dlg, { next: next || router.loc().pathname + router.loc().search, onDone: (u) => { user = u; api_.close(u); } }); }
  });
  return m.result.then(() => user);
}
