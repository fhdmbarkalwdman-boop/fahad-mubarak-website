/* تحدي أساسيات البرمجة — page logic (in its own file: the site's CSP allows only same-origin scripts) */
/* ===== Settings — change these only =====
   startAt / endAt: when the contest opens and closes (Riyadh time), e.g. '2026-12-01T18:00:00+03:00'.
   Leave '' for "open now" / "no end date". prize: leave '' unless there is a real prize. */
const CONFIG = {
  startAt: '',
  endAt: '',
  prize: ''
};
/* ======================================== */

(function () {
  const $ = (s) => document.querySelector(s);
  const now = Date.now();
  const start = CONFIG.startAt ? Date.parse(CONFIG.startAt) : NaN;
  const end = CONFIG.endAt ? Date.parse(CONFIG.endAt) : NaN;
  const fmt = (t) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(t));
  const DONE_KEY = 'contest-entry-sent';

  if (CONFIG.prize) { const p = $('#prize'); p.textContent = 'الجائزة: ' + CONFIG.prize; p.hidden = false; }
  const dates = [];
  if (!isNaN(start)) dates.push('تبدأ ' + fmt(start));
  if (!isNaN(end)) dates.push('تنتهي ' + fmt(end));
  if (dates.length) { $('#datesPill').textContent = dates.join(' · '); $('#datesPill').hidden = false; }

  const closed = (title, text, pill) => {
    $('#entry').hidden = true; $('#closed').hidden = false;
    $('#closedTitle').textContent = title; $('#closedText').textContent = text; $('#statePill').textContent = pill;
  };
  if (!isNaN(start) && now < start) { closed('المسابقة لم تبدأ بعد', 'تبدأ ' + fmt(start) + '. عُد في الموعد.', 'قادمة'); return; }
  if (!isNaN(end) && now > end) { closed('انتهت المسابقة', 'شكرًا لكل من شارك. تجد النتائج في موقعي.', 'منتهية'); return; }
  $('#statePill').textContent = 'نشطة الآن';

  let sent = null;
  try { sent = localStorage.getItem(DONE_KEY); } catch (e) { /* private mode */ }
  if (sent) { $('#entry').hidden = true; $('#intro').hidden = true; $('#ref').textContent = 'رقم مشاركتك: ' + sent; $('#done-card').hidden = false; return; }

  const form = $('#entry');
  let startedAt = 0;
  const count = () => {
    let n = 0;
    for (let i = 1; i <= 10; i++) if (form.querySelector(`input[name="q${i}"]:checked`)) n++;
    $('#done').textContent = n; $('#progress').style.width = (n * 10) + '%';
    return n;
  };
  form.addEventListener('change', (e) => { if (e.target.name && /^q\d+$/.test(e.target.name)) { e.target.closest('.q').classList.remove('missing'); count(); } });

  $('#start').addEventListener('click', () => {
    const name = $('#name').value.trim(), email = $('#email').value.trim();
    const err = $('#errWho');
    if (name.length < 2) { err.textContent = 'اكتب اسمك.'; $('#name').focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'اكتب بريدًا إلكترونيًا صحيحًا.'; $('#email').focus(); return; }
    if (!$('#consent').checked) { err.textContent = 'وافق على الشروط للمتابعة.'; return; }
    err.textContent = '';
    $('#intro').hidden = true; $('#step-who').hidden = true; $('#step-quiz').hidden = false;
    startedAt = Date.now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#errQuiz');
    const missing = [];
    for (let i = 1; i <= 10; i++) {
      const fs = form.querySelector(`input[name="q${i}"]`).closest('.q');
      const ok = !!form.querySelector(`input[name="q${i}"]:checked`);
      fs.classList.toggle('missing', !ok);
      if (!ok) missing.push(i);
    }
    if (missing.length) {
      err.textContent = 'أجب عن كل الأسئلة. الناقصة: ' + missing.join('، ');
      form.querySelector(`input[name="q${missing[0]}"]`).closest('.q').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!confirm('هل تريد إرسال إجاباتك؟ لا يمكن التعديل بعد الإرسال.')) return;
    err.textContent = '';
    $('#seconds').value = startedAt ? Math.round((Date.now() - startedAt) / 1000) : '';
    const ref = Math.random().toString(36).slice(2, 8).toUpperCase(); // shown to the participant and saved with the entry
    $('#refField').value = ref;
    const btn = $('#send'); btn.disabled = true; btn.textContent = 'جارٍ الإرسال…';
    try {
      const res = await fetch('/challenge/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      try { localStorage.setItem(DONE_KEY, ref); } catch (x) { /* ignore */ }
      $('#entry').hidden = true; $('#ref').textContent = 'رقم مشاركتك: ' + ref; $('#done-card').hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (x) {
      err.textContent = 'تعذر الإرسال. تأكد من اتصالك وحاول مرة أخرى.' + (location.protocol === 'file:' ? ' (الإرسال يعمل بعد رفع الصفحة على Netlify.)' : '');
      btn.disabled = false; btn.textContent = 'إرسال الإجابات';
    }
  });
})();
