/* misc.js — الخدمات، التواصل، الإصدارات، الأسئلة الشائعة، حول الموقع، الخصوصية، الشروط، المفضلة،
 * البحث، خريطة الموقع، الصفحات المخصصة، صفحة 404. */
import { $, $$, esc, icon, fmtDate, byOrder, byDateDesc, debounce, isEmail, copyText, highlight, matches, fmtNum } from '../core/util.js';
import { store } from '../core/store.js';
import { prefs } from '../core/prefs.js';
import { pageHead, sectionHead, empty, badge, chips, socialLinks, pathFor, projectCard, postCard, workCard, libraryCard } from '../core/components.js';
import { renderMarkdown, paragraphs } from '../core/md.js';
import { busy, toast, confirmDialog } from '../core/ui.js';
import { search, groupCounts, TYPES } from '../core/search.js';
import { router } from '../core/router.js';
import { visibleMenu } from '../core/layout.js';
import { STATIC_PAGES } from '../core/seo.js';
import { SINGLE } from '../core/env.js';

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
  services() {
    const list = store.visible('services', byOrder);
    return {
      title: 'خدماتي',
      description: 'كيف يمكنني مساعدتك: مواقع تعريفية، نشر المواقع، محتوى تعليمي رقمي، وأدوات الذكاء الاصطناعي.',
      html: `${pageHead({ eyebrow: 'الخدمات', title: 'خدماتي', desc: 'مجالات يمكنني المساعدة فيها بناءً على ما أتقنه وأعمل عليه. لكل طلب تفاصيله؛ تواصل معي لنتفق على ما يناسب.' })}
      <section class="section-tight"><div class="container stack-lg">
        ${list.length ? `<div class="grid grid-2">${list.map((x, i) => `<article class="service-card"><div class="service-icon">${icon(x.icon || ['code', 'upload', 'book', 'spark'][i % 4])}</div><h2 style="font-size:1.2rem;margin-bottom:8px">${esc(x.title)}</h2><p>${esc(x.description)}</p><a class="card-link" href="/contact?subject=${encodeURIComponent(x.title)}">اطلب هذه الخدمة ${icon('arrow-left')}</a></article>`).join('')}</div>` : empty({ title: 'لا توجد خدمات مضافة حاليًا' })}
        <div class="cta-banner"><div><h2>لديك طلب مختلف؟</h2><p>أخبرني بفكرتك وسأرد عليك بما أستطيع تقديمه بوضوح.</p></div><a class="btn btn-light btn-lg" href="/contact">تواصل معي ${icon('arrow-left')}</a></div>
      </div></section>`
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
