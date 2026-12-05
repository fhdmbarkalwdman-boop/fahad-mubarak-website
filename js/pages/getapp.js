/* getapp.js — «حمّل التطبيق»: the site as a phone app.
 *   Huawei      → AppGallery (link set from the control panel once the store accepts the app)
 *   Android     → the same app as a direct download (APK served with the site)
 *   iPhone / PC → add the site to the home screen / install it from the browser */
import { $, $$, esc, icon, copyText } from '../core/util.js';
import { store } from '../core/store.js';
import { IN_APP } from '../core/env.js';
import { toast } from '../core/ui.js';

const DEFAULT_APK = '/downloads/fahad-mubarak.apk';
const DEFAULT_VERSION = '1.0.0';
const SHARE_URL = 'https://alshanar01.sa/app';
let stopOffer = () => {};

function platform() {
  const ua = navigator.userAgent || '';
  if (/HUAWEI|HONOR|HarmonyOS|HMSCore/i.test(ua)) return 'huawei';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}

const FEATURES = [
  ['bolt', 'يفتح بلمسة', 'أيقونة على شاشتك الرئيسية تفتح الموقع مباشرة بملء الشاشة، مع شاشة افتتاح بهوية الموقع.'],
  ['refresh', 'محتوى محدَّث دائمًا', 'كل ما أنشره في الموقع يظهر في التطبيق فورًا، بدون ما تحتاج تحدّث التطبيق.'],
  ['award', 'المسابقات وسؤال اليوم', 'شارك بحسابك في المسابقات وأجب عن سؤال اليوم من جوالك أينما كنت.'],
  ['shield', 'خفيف وآمن', 'حجمه أقل من 1 ميجابايت، بدون إعلانات، ولا يطلب أي صلاحية غير الإنترنت.'],
  ['moon', 'نهاري وليلي', 'ألوان التطبيق وأشرطة الجوال تتبع وضع الموقع النهاري أو الليلي تلقائيًا.'],
  ['user', 'حسابك معك', 'سجّل دخولك بالبريد أو GitHub، وتابع إشعاراتك وتعليقاتك ومقالاتك.']
];

function stepsHTML(steps) {
  return `<ol class="ga-steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`;
}

export const views = {
  app() {
    const a = store.settings.app || {};
    const gallery = String(a.appGallery || '').trim();
    const apk = String(a.apk || '').trim() || DEFAULT_APK;
    const version = String(a.version || '').trim() || DEFAULT_VERSION;
    const mine = platform();

    const galleryBtn = gallery
      ? `<a class="btn btn-lg btn-light ga-store" href="${esc(gallery)}" target="_blank" rel="noopener">${icon('download')}<span><small>حمّله من</small>AppGallery</span></a>`
      : `<span class="btn btn-lg btn-ghost-light ga-store is-soon" aria-disabled="true">${icon('clock')}<span><small>قريبًا على</small>AppGallery</span></span>`;
    const apkBtn = `<a class="btn btn-lg ${gallery ? 'btn-ghost-light' : 'btn-light'} ga-store" href="${esc(apk)}" download data-apk>${icon('download')}<span><small>تحميل مباشر</small>لأجهزة أندرويد</span></a>`;

    const cards = {
      huawei: `<article class="ga-card" data-plat="huawei">
          <header><span class="ga-ic">${icon('phone')}</span><div><h3>جوالات هواوي</h3><p>من متجر AppGallery</p></div></header>
          ${gallery
            ? `${stepsHTML(['اضغط «حمّله من AppGallery».', 'اضغط «تثبيت» في صفحة التطبيق.', 'افتح «فهد مبارك» من شاشتك الرئيسية.'])}
               <a class="btn btn-primary" href="${esc(gallery)}" target="_blank" rel="noopener">${icon('external')} فتح AppGallery</a>`
            : `<p class="ga-note">${icon('clock')}<span>التطبيق في مرحلة النشر على AppGallery. إلى ذلك الحين ثبّته مباشرة؛ هو نفس التطبيق تمامًا.</span></p>
               ${stepsHTML(['اضغط «تحميل التطبيق».', 'افتح الملف من الإشعارات أو من «الملفات ← التنزيلات».', 'إذا سألك الجوال، اسمح بالتثبيت ثم اضغط «تثبيت».'])}
               <a class="btn btn-primary" href="${esc(apk)}" download data-apk>${icon('download')} تحميل التطبيق</a>`}
        </article>`,
      android: `<article class="ga-card" data-plat="android">
          <header><span class="ga-ic">${icon('download')}</span><div><h3>أجهزة أندرويد</h3><p>تحميل مباشر (APK)</p></div></header>
          ${stepsHTML(['اضغط «تحميل التطبيق» لتنزيل الملف.', 'افتح الملف من الإشعارات أو مجلد التنزيلات.', 'إذا طلب الجوال، اسمح بالتثبيت من هذا المصدر ثم اضغط «تثبيت».'])}
          <p class="ga-hint">قد يظهر تنبيه لأن التطبيق من خارج المتجر، وهذا طبيعي في التحميل المباشر.</p>
          <a class="btn btn-primary" href="${esc(apk)}" download data-apk>${icon('download')} تحميل التطبيق</a>
        </article>`,
      ios: `<article class="ga-card" data-plat="ios" id="ga-iphone">
          <header><span class="ga-ic">${icon('phone')}</span><div><h3>آيفون وآيباد</h3><p>من متصفح Safari</p></div></header>
          ${stepsHTML(['افتح هذه الصفحة في Safari.', `اضغط زر المشاركة ${icon('share')} أسفل الشاشة.`, 'اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».'])}
          <p class="ga-hint">تظهر أيقونة «فهد مبارك» على شاشتك ويفتح الموقع بملء الشاشة مثل التطبيق.</p>
        </article>`,
      desktop: `<article class="ga-card" data-plat="desktop">
          <header><span class="ga-ic">${icon('monitor')}</span><div><h3>الكمبيوتر</h3><p>Chrome أو Edge</p></div></header>
          ${stepsHTML(['افتح الموقع في Chrome أو Edge.', 'اضغط أيقونة التثبيت في شريط العنوان، أو من القائمة اختر «تثبيت التطبيق».', 'يفتح الموقع في نافذة مستقلة ويظهر في قائمة البرامج.'])}
          <button type="button" class="btn btn-primary" data-pwa-install hidden>${icon('download')} ثبّت الآن</button>
        </article>`
    };
    const order = [mine, ...['huawei', 'android', 'ios', 'desktop'].filter((p) => p !== mine)];

    return {
      title: 'حمّل التطبيق',
      description: 'تطبيق فهد مبارك للجوال: مشاريعي ومقالاتي والمسابقات وسؤال اليوم في تطبيق خفيف يفتح بلمسة.',
      html: `<section class="ga-hero-wrap"><div class="container">
        <div class="ga-hero">
          <div class="ga-copy">
            <span class="ga-kicker">${icon('phone')} تطبيق الجوال</span>
            <h1>موقع فهد مبارك<br><span>في جيبك.</span></h1>
            <p>مشاريعي ومقالاتي والمسابقات وسؤال اليوم في تطبيق خفيف يفتح بلمسة من شاشتك الرئيسية.</p>
            ${IN_APP
              ? `<div class="ga-inapp">${icon('check')}<span>أنت تستخدم التطبيق الآن. شاركه مع أصحابك!</span><button type="button" class="btn btn-light" data-share-app>${icon('share')} مشاركة الرابط</button></div>`
              : `<div class="ga-ctas">${galleryBtn}${apkBtn}</div>`}
            <ul class="ga-meta"><li>${icon('check')} مجاني</li><li>${icon('check')} بدون إعلانات</li><li>${icon('check')} أندرويد 7 فأحدث</li><li>${icon('check')} الإصدار ${esc(version)}</li></ul>
          </div>
          <div class="ga-visual" aria-hidden="true">
            <div class="ga-phone ga-phone-back"><img src="/media/img/app/screen-2.webp" alt="" width="780" height="1688" loading="lazy" decoding="async"></div>
            <div class="ga-phone ga-phone-front"><img src="/media/img/app/screen-1.webp" alt="" width="780" height="1688" decoding="async"></div>
            <img class="ga-appicon" src="/media/img/app/icon-256.png" alt="" width="256" height="256">
          </div>
        </div>
      </div></section>

      <section class="section-tight"><div class="container">
        <div class="ga-head"><span class="eyebrow"><span></span>لماذا التطبيق؟</span><h2>كل الموقع، بتجربة تطبيق</h2></div>
        <div class="ga-features">${FEATURES.map(([ic, t, d]) => `<div class="ga-feature"><span class="ga-ic">${icon(ic)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>
      </div></section>

      <section class="section-tight" id="ga-install"><div class="container">
        <div class="ga-head"><span class="eyebrow"><span></span>التثبيت</span><h2>ثبّته على جهازك</h2><p>اخترنا لك طريقة جهازك أولًا.</p></div>
        <div class="ga-cards">${order.map((p, i) => cards[p].replace('class="ga-card"', `class="ga-card${i === 0 ? ' is-mine' : ''}"`)).join('')}</div>
      </div></section>

      <section class="section-tight"><div class="container ga-faq">
        <div class="ga-head"><span class="eyebrow"><span></span>أسئلة</span><h2>قبل ما تثبّت</h2></div>
        <details class="panel"><summary>هل التطبيق مجاني؟</summary><p>نعم، مجاني بالكامل وبدون إعلانات.</p></details>
        <details class="panel"><summary>هل أحتاج أحدّث التطبيق كل مرة يتغير الموقع؟</summary><p>لا. المحتوى يأتي من الموقع مباشرة، فكل جديد يظهر في التطبيق فورًا. تحديثات التطبيق نفسه نادرة وتصلك من المتجر.</p></details>
        <details class="panel"><summary>ماذا يعرف التطبيق عني؟</summary><p>لا شيء أكثر من الموقع نفسه، ولا يطلب أي صلاحية غير الإنترنت. تنطبق عليه <a href="/privacy">سياسة الخصوصية</a> نفسها.</p></details>
        <details class="panel"><summary>لماذا لا يظهر الدخول بحساب Google داخل التطبيق؟</summary><p>Google لا تسمح بتسجيل الدخول بحسابها داخل هذا النوع من التطبيقات، فاستخدم البريد وكلمة المرور أو GitHub. حسابك نفسه في الموقع والتطبيق.</p></details>
      </div></section>`,

      mount(root) {
        // the browser's own install prompt (Chrome / Edge), caught early by app.js
        const btn = $('[data-pwa-install]', root);
        const offer = () => { if (btn && window.__fmInstallPrompt) btn.hidden = false; };
        offer();
        document.addEventListener('fm:installable', offer);
        stopOffer = () => document.removeEventListener('fm:installable', offer);
        btn?.addEventListener('click', async () => {
          const ev = window.__fmInstallPrompt; if (!ev) return;
          window.__fmInstallPrompt = null; btn.hidden = true;
          ev.prompt();
          try { const r = await ev.userChoice; if (r?.outcome === 'accepted') toast('تم تثبيت التطبيق على جهازك.', 'success'); } catch { /* ignore */ }
        });
        $$('[data-apk]', root).forEach((a) => a.addEventListener('click', () => toast('بدأ تنزيل التطبيق. افتح الملف بعد اكتماله لتثبيته.', 'info')));
        $('[data-share-app]', root)?.addEventListener('click', async () => {
          if (navigator.share) { try { await navigator.share({ title: 'تطبيق فهد مبارك', url: SHARE_URL }); return; } catch { /* fall back to copying */ } }
          if (await copyText(SHARE_URL)) toast('نُسخ رابط صفحة التطبيق.', 'success');
        });
      },
      unmount() { stopOffer(); }
    };
  }
};
