/* misc.js — الخدمات، التواصل، الإصدارات، الأسئلة الشائعة، حول الموقع، الخصوصية، الشروط، المفضلة،
 * البحث، خريطة الموقع، الصفحات المخصصة، صفحة 404. */
import { $, $$, esc, icon, fmtDate, byOrder, byDateDesc, debounce, isEmail, copyText, highlight, matches, fmtNum } from '../core/util.js';
import { store } from '../core/store.js';
import { prefs } from '../core/prefs.js';
import { pageHead, sectionHead, empty, badge, chips, socialLinks, pathFor, projectCard, postCard, workCard, libraryCard, media } from '../core/components.js';
import { renderMarkdown, paragraphs } from '../core/md.js';
import { busy, toast, confirmDialog, modal } from '../core/ui.js';
import { search, groupCounts, TYPES } from '../core/search.js';
import { router } from '../core/router.js';
import { visibleMenu } from '../core/layout.js';
import { STATIC_PAGES } from '../core/seo.js';
import { SINGLE } from '../core/env.js';
import { account, api } from '../core/account.js';
import { SERVICE_AVAIL } from '../core/labels.js';
import { cleanOrder, whatsappText, waNumber } from '../core/playlogic.js';

const LIMITS = { name: [2, 80], email: [5, 120], subject: [3, 150], message: [10, 3000] };

function validate(data) {
  const errors = {};
  if (data.name.length < LIMITS.name[0]) errors.name = 'اكتب اسمك (حرفان على الأقل).';
  else if (data.name.length > LIMITS.name[1]) errors.name = 'الاسم طويل جدًا.';
  if (!isEmail(data.email)) errors.email = 'اكتب بريدًا إلكترونيًا صحيحًا، مثل name@example.com';
  if (data.subject.length < LIMITS.subject[0]) errors.subject = 'اكتب عنوانًا مختصرًا للرسالة.';
  else if (data.subject.length > LIMITS.subject[1]) errors.subject = 'العنوان طويل جدًا.';
  if (data.message.length < LIMITS.message[0]) errors.message = 'الرسالة قصيرة جدًا (10 أحرف على الأقل).';
  else if (data.message.length > LIMITS.message[1]) errors.message = `الرسالة أطول من ${LIMITS.message[1]} حرف.`;
  return errors;
}

export const views = {
  services({ query }) {
    const list = store.visible('services', byOrder);
    const shop = { whatsapp: '', mode: 'both', ...(store.settings.shop || {}) };
    const wa = waNumber(shop.whatsapp);
    const priceHTML = (x) => {
      const after = Number(x.priceAfter), before = Number(x.priceBefore);
      if (x.priceAfter !== '' && x.priceAfter != null && after >= 0 && !isNaN(after)) {
        const off = before > after ? Math.round((1 - after / before) * 100) : 0;
        return `<div class="svc-price"><b>${fmtNum(after)} <small>ر.س</small></b>${off ? `<s>${fmtNum(before)} ر.س</s><span class="badge badge-danger">خصم ${fmtNum(off)}٪</span>` : ''}</div>`;
      }
      return x.price ? `<div class="svc-price"><b class="is-text">${esc(x.price)}</b></div>` : '';
    };
    const card = (x, i) => {
      const av = SERVICE_AVAIL[x.availability];
      const can = x.orderable !== false && x.availability !== 'unavailable' && (wa || shop.mode !== 'whatsapp');
      const inc = (x.includes || []).filter(Boolean);
      return `<article class="svc-card${x.availability === 'unavailable' ? ' is-off' : ''}" id="svc-${esc(x.id)}">
        ${x.image ? `<div class="svc-media">${media(x.image, { seed: x.id, label: x.title })}</div>` : `<div class="service-icon">${icon(x.icon || ['code', 'upload', 'book', 'spark'][i % 4])}</div>`}
        <div class="svc-body">
          <div class="svc-head"><h2>${esc(x.title)}</h2>${av ? badge(av.label, av.tone) : ''}</div>
          ${x.description ? `<p>${esc(x.description)}</p>` : ''}
          ${priceHTML(x)}
          ${x.duration ? `<p class="svc-line">${icon('clock')}<span><small>مدة التنفيذ</small>${esc(x.duration)}</span></p>` : ''}
          ${inc.length ? `<div class="svc-inc"><small>تشمل الخدمة</small><ul>${inc.map((t) => `<li>${icon('check')} ${esc(t)}</li>`).join('')}</ul></div>` : ''}
        </div>
        ${can ? `<div class="svc-foot"><button type="button" class="btn btn-primary" data-order="${esc(x.id)}">${icon('send')} اطلب الخدمة</button></div>` : ''}
      </article>`;
    };
    return {
      title: 'المتجر والخدمات', noindex: !list.length,
      description: STATIC_PAGES['/services'].desc,
      html: `${pageHead({ eyebrow: 'المتجر', title: 'المتجر والخدمات', desc: 'خدمات برمجية أنفّذها بنفسي. اختر الخدمة واطلبها عبر واتساب أو من نموذج الطلب هنا، ونتفق على التفاصيل والسعر حسب حجم مشروعك.' })}
      <section class="section-tight"><div class="container stack-lg">
        ${list.length ? `<div class="svc-grid">${list.map(card).join('')}</div>` : empty({ title: 'لا توجد خدمات مضافة حاليًا', ic: 'target' })}
        <div class="cta-banner"><div><h2>لديك طلب مختلف؟</h2><p>أخبرني بفكرتك وسأرد عليك بما أستطيع تقديمه بوضوح.</p></div><div class="actions">${wa && shop.mode !== 'internal' ? `<a class="btn btn-light btn-lg" href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer" data-native>${icon('message')} واتساب</a>` : ''}<a class="btn btn-light btn-lg" href="/contact">تواصل معي ${icon('arrow-left')}</a></div></div>
      </div></section>`,
      async mount(root) {
        const openOrder = async (id) => {
          const x = list.find((s) => s.id === id);
          if (!x) return;
          await account.load();
          const internal = account.mode === 'server' && shop.mode !== 'whatsapp';
          const viaWa = !!wa && shop.mode !== 'internal';
          if (!internal && !viaWa) { toast('الطلب غير متاح حاليًا. تواصل معي من صفحة التواصل.', 'error'); return; }
          const u = account.user;
          const f = (name, label, type, extra = '', req = false) => `<label class="field${type === 'textarea' ? ' full' : ''}"><span>${label}${req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</span>${type === 'textarea' ? `<textarea class="input" name="${name}" rows="5" maxlength="2000" ${extra}></textarea>` : `<input class="input" type="${type}" name="${name}" ${extra}>`}</label>`;
          modal({
            title: `طلب خدمة: ${x.title}`, size: 'md', className: 'order-modal',
            body: `<form class="order-form" data-order-form novalidate>
              <p class="muted small">${icon('info')} اكتب فكرتك باختصار، وسأتواصل معك لنتفق على التفاصيل والسعر. ${x.price ? `السعر: ${esc(x.price)}.` : ''}</p>
              <div class="form-grid">
                ${f('name', 'الاسم', 'text', `maxlength="80" autocomplete="name" value="${esc(u?.name || '')}"`, true)}
                ${f('phone', 'رقم الجوال', 'tel', 'maxlength="16" autocomplete="tel" dir="ltr" inputmode="tel" placeholder="05xxxxxxxx"')}
                ${internal ? f('email', 'البريد الإلكتروني', 'email', `maxlength="120" autocomplete="email" dir="ltr" value="${esc(u?.email || '')}"`) : ''}
                ${f('details', 'تفاصيل الطلب', 'textarea', 'placeholder="ما الذي تحتاجه؟ ومتى؟ وأي روابط أو أمثلة تساعدني على الفهم."', true)}
              </div>
              <label class="hp" aria-hidden="true">لا تملأ هذا الحقل<input name="website" tabindex="-1" autocomplete="off"></label>
              <p class="err" data-err role="alert"></p>
              <div class="order-ways">
                ${viaWa ? `<button type="button" class="btn btn-wa" data-way="wa">${icon('message')} إرسال عبر واتساب</button>` : ''}
                ${internal ? `<button type="button" class="btn btn-primary" data-way="site">${icon('send')} إرسال الطلب من الموقع</button>` : ''}
              </div>
              <p class="muted small">${viaWa ? 'واتساب: يُفتح التطبيق والرسالة جاهزة لترسلها بنفسك. ' : ''}${internal ? 'من الموقع: يصل الطلب إلى لوحة التحكم وتتابع حالته من «حسابي» إن كنت مسجلًا.' : ''}</p>
              ${!internal && account.mode !== 'server' ? '<p class="muted small">نموذج الطلب الداخلي يعمل في الموقع المنشور؛ في هذه النسخة يمكنك الطلب عبر واتساب.</p>' : ''}
            </form>`,
            onMount(dlg, m) {
              const close = () => m.close();
              const form = $('[data-order-form]', dlg);
              const err = $('[data-err]', form);
              const get = () => ({ serviceId: x.id, serviceTitle: x.title, name: form.name.value.trim(), phone: form.phone.value.trim(), email: form.email ? form.email.value.trim() : '', details: form.details.value.trim(), website: form.website.value });
              form.addEventListener('click', (e) => {
                const b = e.target.closest('[data-way]');
                if (!b) return;
                let o;
                const input = get();
                try { o = cleanOrder(input); } catch (ex) { err.textContent = ex.message; return; }
                err.textContent = '';
                if (b.dataset.way === 'wa') {
                  window.open(`https://wa.me/${wa}?text=${encodeURIComponent(whatsappText(o))}`, '_blank', 'noopener');
                  close();
                  return;
                }
                busy(b, async () => {
                  try {
                    const r = await api('/api/shop/orders', { method: 'POST', body: { ...o, website: input.website } });
                    close();
                    modal({ title: 'وصل طلبك', body: `<div class="order-done">${icon('check')}<p>شكرًا لك! وصل طلبك وسأتواصل معك قريبًا.</p><p class="muted">رقم الطلب: <b dir="ltr">${esc(r.ref)}</b></p>${account.user ? '<p class="muted small">تتابع حالة الطلب من صفحة «حسابي».</p>' : ''}</div>`, actions: [{ label: 'حسنًا', kind: 'btn-primary' }] });
                  } catch (ex) { err.textContent = ex.message; }
                });
              });
            }
          });
        };
        root.addEventListener('click', (e) => { const b = e.target.closest('[data-order]'); if (b) openOrder(b.dataset.order); });
        const pre = query.get('order');
        if (pre && list.some((s) => s.id === pre)) openOrder(pre);
      }
    };
  },

  contact({ query }) {
    const s = store.settings;
    // the single-file copy has no form service behind it: it always hands the message to the mail app
    const mode = s.contactMode === 'netlify' && !SINGLE ? 'netlify' : 'mailto';
    const canMail = !!s.email;
    const draft = prefs.get('contactDraft') || {};
    const preset = { name: draft.name || '', email: draft.email || '', subject: query.get('subject') ? `استفسار عن: ${query.get('subject')}` : (draft.subject || ''), message: draft.message || '' };
    const note = mode === 'netlify'
      ? 'تُرسل رسالتك مباشرة عبر خدمة النماذج في منصة الاستضافة.'
      : canMail ? 'عند الإرسال يُفتح تطبيق البريد في جهازك والرسالة جاهزة، ثم تضغط «إرسال» من هناك.' : 'يمكنك التواصل عبر الحسابات الموضحة.';
    const field = (name, label, type = 'text', extra = '') => `<label class="field${name === 'message' || name === 'subject' ? ' full' : ''}"><span>${label} <span class="req" aria-hidden="true">*</span><span class="counter" data-counter="${name}"></span></span>
      ${type === 'textarea' ? `<textarea class="input" name="${name}" rows="6" maxlength="${LIMITS[name][1]}" required aria-describedby="err-${name}" ${extra}>${esc(preset[name])}</textarea>` : `<input class="input" type="${type}" name="${name}" maxlength="${LIMITS[name][1]}" required value="${esc(preset[name])}" aria-describedby="err-${name}" ${extra}>`}
      <span class="err" id="err-${name}" data-err="${name}" role="alert"></span></label>`;
    return {
      title: 'تواصل معي',
      description: 'تواصل مع فهد مبارك عبر النموذج أو البريد أو حسابات التواصل الاجتماعي.',
      html: `${pageHead({ eyebrow: 'التواصل', title: 'تواصل معي', desc: 'لديك سؤال أو فكرة أو طلب؟ يسعدني أن أسمع منك.' })}
      <section class="section-tight"><div class="container contact-grid">
        <aside class="panel">
          <h2>${icon('message')} وسائل التواصل</h2>
          <ul class="contact-list">
            ${canMail ? `<li class="contact-item"><span class="ci">${icon('mail')}</span><div><small>البريد الإلكتروني</small><a href="mailto:${esc(s.email)}" dir="ltr">${esc(s.email)}</a></div><button type="button" class="icon-btn" data-copy-email aria-label="نسخ البريد">${icon('copy')}</button></li>` : ''}
          </ul>
          ${socialLinks(s.socials)}
          <p class="muted small" style="margin:16px 0 0">${icon('info')} أقرأ الرسائل بنفسي وأرد عليها في أقرب وقت ممكن.</p>
        </aside>
        <form class="panel" data-contact novalidate>
          <h2>${icon('send')} أرسل رسالة</h2>
          <p class="muted small">${esc(note)} يُحفظ ما تكتبه تلقائيًا في جهازك حتى لا يضيع إذا حدّثت الصفحة.</p>
          <div class="form-grid">
            ${field('name', 'الاسم', 'text', 'autocomplete="name"')}
            ${field('email', 'البريد الإلكتروني', 'email', 'autocomplete="email" dir="ltr" inputmode="email"')}
            ${field('subject', 'عنوان الرسالة')}
            ${field('message', 'نص الرسالة', 'textarea')}
          </div>
          <label class="hp" aria-hidden="true">لا تملأ هذا الحقل<input name="bot-field" tabindex="-1" autocomplete="off"></label>
          <div data-status aria-live="polite" style="margin-top:14px"></div>
          <div class="form-foot">
            <span class="muted small" data-saved></span>
            <div class="actions"><button type="button" class="btn btn-ghost" data-clear>${icon('trash')} مسح</button><button type="submit" class="btn btn-primary">${icon('send')} ${mode === 'netlify' ? 'إرسال الرسالة' : 'إرسال عبر البريد'}</button></div>
          </div>
        </form>
      </div></section>`,
      mount(root) {
        const form = $('[data-contact]', root);
        const status = $('[data-status]', root);
        const savedEl = $('[data-saved]', root);
        const get = () => ({ name: form.name.value.trim(), email: form.email.value.trim(), subject: form.subject.value.trim(), message: form.message.value.trim() });
        const counters = () => ['name', 'subject', 'message'].forEach((n) => { const el = $(`[data-counter="${n}"]`, form); const len = form[n].value.length; el.textContent = len ? `${fmtNum(len)}/${fmtNum(LIMITS[n][1])}` : ''; });
        const save = debounce(() => {
          const d = { name: form.name.value, email: form.email.value, subject: form.subject.value, message: form.message.value };
          const has = Object.values(d).some((v) => v.trim());
          prefs.set('contactDraft', has ? d : null);
          savedEl.textContent = has ? 'حُفظت المسودة في جهازك' : '';
        }, 400);
        // a refresh or a page change right after typing must not lose the last words
        const flushDraft = () => save.flush();
        window.addEventListener('pagehide', flushDraft);
        this.unmount = () => { window.removeEventListener('pagehide', flushDraft); flushDraft(); };
        const showErrors = (errors, focus = false) => {
          ['name', 'email', 'subject', 'message'].forEach((n) => {
            const el = form[n], msg = $(`[data-err="${n}"]`, form);
            if (errors[n]) { el.setAttribute('aria-invalid', 'true'); msg.textContent = errors[n]; } else { el.removeAttribute('aria-invalid'); msg.textContent = ''; }
          });
          if (focus) { const first = ['name', 'email', 'subject', 'message'].find((n) => errors[n]); if (first) form[first].focus(); }
        };
        const checkField = (n) => {
          const err = validate(get())[n];
          const msg = $(`[data-err="${n}"]`, form);
          if (err) { form[n].setAttribute('aria-invalid', 'true'); msg.textContent = err; }
          else { form[n].removeAttribute('aria-invalid'); msg.textContent = ''; }
        };
        form.addEventListener('input', (e) => {
          counters(); save();
          if (LIMITS[e.target.name] && e.target.getAttribute('aria-invalid') === 'true') checkField(e.target.name);
        });
        form.addEventListener('focusout', (e) => { if (LIMITS[e.target.name] && e.target.value.trim()) checkField(e.target.name); });
        counters();
        if (preset.name || preset.message) savedEl.textContent = draft.message ? 'استُعيدت مسودتك السابقة' : '';

        $('[data-copy-email]', root)?.addEventListener('click', async () => { const ok = await copyText(store.settings.email); toast(ok ? 'تم نسخ البريد الإلكتروني.' : 'تعذر النسخ.', ok ? 'success' : 'error'); });
        $('[data-clear]', form).addEventListener('click', async () => {
          if (Object.values(get()).some(Boolean) && !(await confirmDialog({ title: 'مسح النموذج', message: 'هل تريد مسح كل ما كتبته في النموذج؟', confirmLabel: 'مسح', danger: true }))) return;
          form.reset(); ['name', 'email', 'subject', 'message'].forEach((n) => { form[n].value = ''; });
          prefs.set('contactDraft', null); savedEl.textContent = ''; status.innerHTML = ''; showErrors({}); counters();
        });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const btn = form.querySelector('[type=submit]');
          busy(btn, async () => {
            if (form['bot-field'].value) return; // spam bot
            const data = get();
            const errors = validate(data);
            showErrors(errors, true);
            if (Object.keys(errors).length) { status.innerHTML = `<div class="form-status err">${icon('alert')}<span>تحقق من الحقول المظللة ثم أعد المحاولة.</span></div>`; return; }
            if (mode === 'netlify') {
              try {
                const body = new URLSearchParams({ 'form-name': 'contact', 'bot-field': '', ...data }).toString();
                const res = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                form.reset(); ['name', 'email', 'subject', 'message'].forEach((n) => { form[n].value = ''; });
                prefs.set('contactDraft', null); savedEl.textContent = ''; counters();
                status.innerHTML = `<div class="form-status ok">${icon('check')}<span>وصلت رسالتك بنجاح، شكرًا لتواصلك! سأرد عليك على البريد الذي كتبته.</span></div>`;
                toast('أُرسلت الرسالة بنجاح.');
              } catch (err) {
                status.innerHTML = `<div class="form-status err">${icon('alert')}<span>تعذر إرسال الرسالة الآن${navigator.onLine === false ? ' لأنك غير متصل بالإنترنت' : ''}. رسالتك محفوظة في النموذج.${canMail ? ' يمكنك إرسالها عبر البريد بدلًا من ذلك:' : ''}</span></div>${canMail ? `<div class="actions" style="margin-top:10px"><a class="btn btn-outline btn-sm" href="${mailto(data)}">${icon('mail')} إرسال عبر تطبيق البريد</a></div>` : ''}`;
              }
              return;
            }
            if (!canMail) { status.innerHTML = `<div class="form-status err">${icon('alert')}<span>لا يتوفر بريد لاستقبال الرسائل حاليًا. تواصل عبر الحسابات الموضحة.</span></div>`; return; }
            window.location.href = mailto(data);
            status.innerHTML = `<div class="form-status info">${icon('info')}<span>فُتح تطبيق البريد ورسالتك جاهزة فيه — اضغط «إرسال» من هناك لإكمال الإرسال. إن لم يُفتح التطبيق، انسخ الرسالة وأرسلها إلى <b dir="ltr">${esc(s.email)}</b>.</span></div>
              <div class="actions" style="margin-top:10px"><button type="button" class="btn btn-outline btn-sm" data-copy-msg>${icon('copy')} نسخ الرسالة</button><button type="button" class="btn btn-ghost btn-sm" data-done>${icon('check')} أرسلتها، امسح النموذج</button></div>`;
            $('[data-copy-msg]', status).addEventListener('click', async () => { const ok = await copyText(`${data.subject}\n\n${data.message}\n\n— ${data.name} (${data.email})`); toast(ok ? 'نُسخت الرسالة.' : 'تعذر النسخ.', ok ? 'success' : 'error'); });
            $('[data-done]', status).addEventListener('click', () => { form.reset(); ['name', 'email', 'subject', 'message'].forEach((n) => { form[n].value = ''; }); prefs.set('contactDraft', null); savedEl.textContent = ''; status.innerHTML = `<div class="form-status ok">${icon('check')}<span>شكرًا لتواصلك!</span></div>`; counters(); });
          });
        });
        function mailto(d) { return `mailto:${encodeURIComponent(store.settings.email)}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(`${d.message}\n\n— ${d.name}\n${d.email}`)}`; }
      }
    };
  },

  versions() {
    const list = store.visible('changelog').sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const cur = store.settings.version;
    return {
      title: 'إصدارات الموقع',
      description: 'سجل إصدارات موقع فهد مبارك وما تغيّر في كل إصدار.',
      html: `${pageHead({ eyebrow: 'سجل التحديثات', title: 'إصدارات الموقع', desc: 'كل ما تغيّر في الموقع عبر إصداراته، من الأحدث إلى الأقدم.', meta: `<span>${badge('الإصدار الحالي ' + cur, 'success')}</span>` })}
      <section class="section-tight"><div class="container"><div class="versions">${list.map((v) => `<article class="version${v.version === cur ? ' is-current' : ''}" id="${esc(v.id)}"><div class="version-tag"><b>${esc(v.version)}</b><span class="muted small">${esc(fmtDate(v.date))}</span>${v.version === cur ? badge('الحالي', 'success') : ''}</div><div><h2 style="font-size:1.15rem;margin-bottom:12px">${esc(v.title)}</h2><ul>${(v.items || []).map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul></div></article>`).join('') || empty({})}</div></div></section>`
    };
  },

  faq({ hash }) {
    const list = store.visible('faq', byOrder);
    return {
      title: 'الأسئلة الشائعة',
      description: 'إجابات عن الأسئلة المتكررة حول فهد مبارك وموقعه ومشاريعه.',
      html: `${pageHead({ eyebrow: 'مساعدة', title: 'الأسئلة الشائعة', desc: 'إجابات مختصرة عن أكثر ما يُسأل عنه. لم تجد سؤالك؟ تواصل معي.' })}
      <section class="section-tight"><div class="container narrow">
        ${list.length > 4 ? `<div class="toolbar"><label class="search-field">${icon('search')}<span class="sr-only">ابحث في الأسئلة</span><input type="search" class="input" data-q placeholder="ابحث في الأسئلة…" autocomplete="off"></label></div>` : ''}
        <div class="faq" data-list>${list.map((x) => `<details id="${esc(x.id)}"${hash === '#' + x.id ? ' open' : ''}><summary>${esc(x.question)}${icon('chevron-down')}</summary><div class="answer">${paragraphs(x.answer)}</div></details>`).join('')}</div>
        <p class="empty empty-sm" data-none hidden>لا توجد أسئلة مطابقة.</p>
        <div class="actions center" style="margin-top:28px"><a class="btn btn-primary" href="/contact">${icon('message')} اسألني مباشرة</a></div>
      </div></section>`,
      mount(root) {
        $('[data-q]', root)?.addEventListener('input', debounce((e) => {
          let n = 0;
          $$('details', root).forEach((d) => { const ok = matches(d.textContent, e.target.value); d.hidden = !ok; if (ok) n++; });
          $('[data-none]', root).hidden = n > 0;
        }, 120));
      }
    };
  },

  aboutSite() {
    const s = store.settings;
    const cur = store.visible('changelog').find((v) => v.version === s.version);
    return {
      title: 'حول الموقع',
      description: 'كيف بُني موقع فهد مبارك وما التقنيات المستخدمة فيه ومعلومات الإصدار.',
      html: `${pageHead({ eyebrow: 'الموقع', title: 'حول الموقع', desc: 'معلومات عن هذا الموقع وكيف بُني.' })}
      <section class="section-tight"><div class="container stack">
        <div class="panel prose">${paragraphs(store.data.pages.aboutSite)}</div>
        <div class="split">
          <section class="panel"><h2>${icon('info')} معلومات المشروع</h2><ul class="facts">
            <li><span>اسم الموقع</span><b>${esc(s.siteName)}</b></li>
            <li><span>صاحب الموقع</span><b>${esc(s.fullName)}</b></li>
            <li><span>الإصدار</span><b>${esc(s.version)}</b></li>
            ${s.versionDate ? `<li><span>تاريخ الإصدار</span><b>${esc(fmtDate(s.versionDate))}</b></li>` : ''}
            <li><span>اللغة والاتجاه</span><b>العربية · من اليمين إلى اليسار</b></li>
            <li><span>الاستضافة</span><b>Netlify</b></li>
          </ul><a class="card-link" href="/versions" style="margin-top:12px">سجل الإصدارات ${icon('arrow-left')}</a></section>
          <section class="panel"><h2>${icon('code')} التقنيات</h2><ul class="value-list">
            <li>${icon('check')}HTML5 وCSS3 وJavaScript الحديثة دون أطر عمل ضخمة</li>
            <li>${icon('check')}محتوى منظم بصيغة JSON يُحمَّل بسرعة، وصفحات جاهزة لمحركات البحث</li>
            <li>${icon('check')}دوال Netlify وقاعدة بياناتها المدمجة (Netlify Blobs) للحسابات والتعليقات، دون خدمات خارجية</li>
            <li>${icon('check')}تسجيل دخول آمن بحساب Google أو GitHub</li>
            <li>${icon('check')}وضع ليلي ونهاري وحجم خط قابل للتعديل</li>
          </ul></section>
        </div>
        <section class="panel"><h2>${icon('settings')} اختصارات وسهولة الوصول</h2><ul class="value-list">
          <li>${icon('search')}<span>اضغط <kbd>/</kbd> أو <kbd>Ctrl</kbd>+<kbd>K</kbd> للبحث في أي صفحة.</span></li>
          <li>${icon('close')}<span><kbd>Esc</kbd> يغلق النوافذ والقوائم المنبثقة.</span></li>
          <li>${icon('arrow-left')}<span>في عارض الصور: الأسهم للتنقل، والضغط على الصورة لتكبيرها.</span></li>
          <li>${icon('eye')}<span>الموقع يحترم إعداد «تقليل الحركة» في جهازك، ويدعم التنقل الكامل بلوحة المفاتيح وقارئات الشاشة.</span></li>
        </ul></section>
        ${cur ? `<section class="panel"><h2>${icon('star')} الجديد في الإصدار ${esc(cur.version)}</h2><ul class="value-list">${(cur.items || []).slice(0, 5).map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul></section>` : ''}
      </div></section>`
    };
  },

  privacy() { return legal('privacy', 'سياسة الخصوصية', 'كيف يتعامل هذا الموقع مع بياناتك.'); },
  terms() { return legal('terms', 'شروط الاستخدام', 'الشروط التي تنظم استخدام هذا الموقع.'); },

  favorites() {
    const favs = prefs.get('favorites') || [];
    const resolve = (k) => { const [col, ...rest] = k.split(':'); const id = rest.join(':'); const it = store.visible(col).find((x) => String(x.id) === id); return it ? { col, it } : null; };
    const items = favs.map(resolve).filter(Boolean);
    const by = (c) => items.filter((x) => x.col === c).map((x) => x.it);
    const groups = [['projects', 'المشاريع', projectCard], ['posts', 'المقالات', postCard], ['works', 'الأعمال', workCard], ['library', 'المكتبة', libraryCard]].filter(([c]) => by(c).length);
    return {
      title: 'المفضلة', noindex: true,
      description: 'العناصر التي حفظتها في المفضلة على هذا الجهاز.',
      html: `${pageHead({ eyebrow: 'محفوظاتك', title: 'المفضلة', desc: 'ما حفظته من مشاريع ومقالات وأعمال ومصادر. تُحفظ المفضلة في هذا المتصفح فقط.' })}
      <section class="section-tight"><div class="container stack-lg">
        ${groups.length ? groups.map(([c, l, fn]) => `<section>${sectionHead({ title: l })}<div class="${c === 'library' ? 'lib-grid' : 'grid grid-3'}">${by(c).map((x) => fn(x)).join('')}</div></section>`).join('')
          : empty({ title: 'لا توجد عناصر في المفضلة', text: 'اضغط على أيقونة الحفظ في أي مشروع أو مقال لتجده هنا لاحقًا.', ic: 'bookmark', action: '<a class="btn btn-primary" href="/projects">تصفح المشاريع</a>' })}
        <section class="panel"><h2>${icon('shield')} بياناتك على هذا الجهاز</h2><p class="muted">يحفظ الموقع في متصفحك فقط: المظهر، وحجم الخط، والمفضلة، ومسودة رسالة التواصل، وعمليات البحث الأخيرة. لا يُرسل شيء منها إلى أي خادم.</p><button type="button" class="btn btn-outline" data-wipe>${icon('trash')} مسح بياناتي من هذا الجهاز</button></section>
      </div></section>`,
      mount(root) {
        $('[data-wipe]', root).addEventListener('click', async () => {
          if (!(await confirmDialog({ title: 'مسح بياناتك المحلية', message: 'سيُمسح المظهر المختار وحجم الخط والمفضلة ومسودة الرسالة وسجل البحث من هذا المتصفح. لا يمكن التراجع.', confirmLabel: 'مسح البيانات', danger: true }))) return;
          prefs.clearAll();
          toast('مُسحت بياناتك المحلية.');
          router.refresh();
        });
      }
    };
  },

  search({ query }) {
    const q0 = query.get('q') || '';
    return {
      title: q0 ? `نتائج البحث عن «${q0}»` : 'البحث', noindex: true,
      description: 'ابحث في مشاريع ومقالات وإنجازات فهد مبارك.',
      html: `${pageHead({ eyebrow: 'البحث', title: 'البحث في الموقع', desc: 'ابحث في المشاريع والمقالات والإنجازات والأخبار والمكتبة والمهارات.' })}
      <section class="section-tight"><div class="container narrow">
        <form class="toolbar" data-form role="search"><label class="search-field">${icon('search')}<span class="sr-only">كلمة البحث</span><input type="search" class="input" name="q" value="${esc(q0)}" placeholder="اكتب كلمة البحث…" autocomplete="off" enterkeyhint="search"></label><button class="btn btn-primary" type="submit">بحث</button></form>
        <div data-groups style="margin-bottom:16px"></div>
        <div class="search-results" data-results aria-live="polite"></div>
      </div></section>`,
      mount(root) {
        let group = 'all';
        const input = $('input[name=q]', root);
        const draw = () => {
          const q = input.value.trim();
          router.setQuery({ q, item: '' });
          if (!q) { $('[data-groups]', root).innerHTML = ''; $('[data-results]', root).innerHTML = empty({ title: 'ابدأ بكتابة كلمة للبحث', ic: 'search' }); return; }
          const counts = groupCounts(q);
          $('[data-groups]', root).innerHTML = chips('g', [['all', 'الكل', counts.all], ...Object.entries(TYPES).filter(([g]) => counts[g]).map(([g, l]) => [g, l, counts[g]])], group);
          const res = search(q, { group, limit: 200 });
          $('[data-results]', root).innerHTML = res.length ? `<p class="result-count">${fmtNum(res.length)} نتيجة</p><ul>${res.map((r) => `<li><a class="search-hit" href="${esc(r.path)}"><span class="hit-type">${esc(TYPES[r.group])}</span><b>${highlight(r.title, q)}</b>${r.text ? `<small>${highlight(r.text, q)}</small>` : ''}</a></li>`).join('')}</ul>`
            : empty({ title: `لا توجد نتائج لـ «${q}»`, text: 'جرّب كلمات أقل أو أكثر عمومية، أو تصفح خريطة الموقع.', ic: 'search', action: '<a class="btn btn-outline" href="/sitemap">خريطة الموقع</a>' });
        };
        $('[data-form]', root).addEventListener('submit', (e) => { e.preventDefault(); prefs.addSearch(input.value); draw(); });
        input.addEventListener('input', debounce(draw, 200));
        root.addEventListener('click', (e) => { const c = e.target.closest('[data-chip="g"]'); if (c) { group = c.dataset.value; draw(); } });
        if (query.get('item')) toast('الرابط القديم لم يعد متاحًا، ابحث عن المحتوى هنا.', 'info');
        draw();
        if (!q0) input.focus({ preventScroll: true });
      }
    };
  },

  sitemap() {
    const menu = visibleMenu();
    const projects = store.visible('projects', byOrder);
    const posts = store.visible('posts').sort(byDateDesc('publishedAt'));
    const pages = store.visible('pages', byOrder);
    return {
      title: 'خريطة الموقع',
      description: 'جميع صفحات موقع فهد مبارك في مكان واحد.',
      html: `${pageHead({ eyebrow: 'التنقل', title: 'خريطة الموقع', desc: 'كل صفحات الموقع في مكان واحد.' })}
      <section class="section-tight"><div class="container"><div class="sitemap-grid">
        ${menu.map((m) => `<section class="panel"><h2>${esc(m.label)}</h2><ul>${(m.children || [m]).map((c) => `<li><a href="${esc(c.path)}">${esc(c.label)}</a></li>`).join('')}</ul></section>`).join('')}
        ${projects.length ? `<section class="panel"><h2>المشاريع</h2><ul>${projects.map((p) => `<li><a href="${pathFor('projects', p)}">${esc(p.title)}</a></li>`).join('')}</ul></section>` : ''}
        ${posts.length ? `<section class="panel"><h2>المقالات</h2><ul>${posts.map((p) => `<li><a href="${pathFor('posts', p)}">${esc(p.title)}</a></li>`).join('')}</ul></section>` : ''}
        <section class="panel"><h2>عن الموقع</h2><ul>${['/about-site', '/versions', '/faq', '/privacy', '/terms', '/favorites', '/search'].map((p) => `<li><a href="${p}">${esc(STATIC_PAGES[p].title)}</a></li>`).join('')}${pages.map((p) => `<li><a href="${pathFor('pages', p)}">${esc(p.title)}</a></li>`).join('')}</ul></section>
      </div></div></section>`
    };
  },

  customPage({ params }) {
    const p = store.visible('pages').find((x) => x.slug === params.slug);
    if (!p) return views.notFound();
    return {
      title: p.title, description: p.description || p.body,
      html: `${pageHead({ eyebrow: p.eyebrow || 'صفحة', title: p.title, desc: p.description })}<section class="section-tight"><div class="container narrow"><div class="panel prose">${renderMarkdown(p.body).html}</div></div></section>`
    };
  },

  notFound() {
    const suggestions = [['/', 'الرئيسية', 'home'], ['/projects', 'مشاريعي', 'layers'], ['/achievements', 'إنجازاتي', 'award'], ['/about', 'من أنا', 'user'], ['/contact', 'تواصل معي', 'mail'], ['/sitemap', 'خريطة الموقع', 'map']];
    return {
      title: 'الصفحة غير موجودة', noindex: true,
      description: 'الصفحة التي تبحث عنها غير موجودة.',
      html: `<section class="section"><div class="container narrow"><div class="empty empty-404">
        <strong aria-hidden="true">404</strong><h1>الصفحة غير موجودة</h1>
        <p>ربما تغيّر رابط الصفحة أو حُذفت. ابحث عمّا تريد أو اختر وجهة من الاقتراحات.</p>
        <form class="search-field" data-404 role="search" style="width:min(420px,100%);margin-top:14px">${icon('search')}<span class="sr-only">ابحث</span><input class="input" type="search" name="q" placeholder="ابحث في الموقع…"></form>
        <div class="chips center" style="margin-top:14px">${suggestions.map(([h, l, ic]) => `<a class="chip" href="${h}">${icon(ic)}${l}</a>`).join('')}</div>
      </div></div></section>`,
      mount(root) { $('[data-404]', root).addEventListener('submit', (e) => { e.preventDefault(); router.navigate('/search?q=' + encodeURIComponent(e.target.q.value)); }); }
    };
  }
};

function legal(key, title, desc) {
  const src = store.data.pages[key] || '';
  return {
    title, description: desc,
    html: `${pageHead({ eyebrow: 'معلومات قانونية', title, desc, meta: store.settings.versionDate ? `<span>${icon('clock')} آخر تحديث: ${esc(fmtDate(store.settings.versionDate))}</span>` : '' })}<section class="section-tight"><div class="container narrow"><div class="panel prose">${renderMarkdown(src).html}</div></div></section>`
  };
}
