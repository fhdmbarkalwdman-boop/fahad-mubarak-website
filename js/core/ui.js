/* ui.js — toasts, dialogs (native <dialog>: real focus trap + Esc), confirm, lightbox, drawer,
 * scroll locking that never moves the page, and a guard against double submits. */
import { $, $$, esc, icon, reducedMotion } from './util.js';

/* ---------- scroll lock (no jump: html overflow + stable gutter, page position untouched) ---------- */
let locks = 0, lockedY = 0;
const pin = () => { if (locks > 0 && Math.abs(window.scrollY - lockedY) > 1) window.scrollTo(0, lockedY); };
export function lockScroll() {
  if (locks++ === 0) {
    lockedY = window.scrollY;
    document.documentElement.classList.add('is-locked');
    window.addEventListener('scroll', pin, { passive: true });
  }
}
export function unlockScroll() {
  locks = Math.max(0, locks - 1);
  if (locks === 0) {
    window.removeEventListener('scroll', pin);
    document.documentElement.classList.remove('is-locked');
    if (Math.abs(window.scrollY - lockedY) > 1) window.scrollTo(0, lockedY);
  }
}

/* ---------- toasts ---------- */
export function toast(message, type = 'success', { timeout } = {}) {
  // dialogs live in the browser's top layer: show the toast inside the top-most open one
  const dlgs = $$('dialog[open]');
  let stack = $('#toast-stack');
  if (dlgs.length) {
    const top = dlgs[dlgs.length - 1];
    stack = top.querySelector(':scope > .toast-stack') || top.appendChild(Object.assign(document.createElement('div'), { className: 'toast-stack' }));
    stack.setAttribute('aria-live', 'polite');
  }
  if (!stack) return;
  while (stack.children.length >= 3) stack.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const ic = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check';
  el.innerHTML = `${icon(ic)}<span class="toast-text"></span><button type="button" class="toast-close" aria-label="إغلاق التنبيه">${icon('close')}</button>`;
  el.querySelector('.toast-text').textContent = message;
  const remove = () => { el.classList.add('is-leaving'); setTimeout(() => el.remove(), 220); };
  el.querySelector('.toast-close').addEventListener('click', remove);
  stack.append(el);
  setTimeout(remove, timeout || (type === 'error' ? 7000 : 4200));
}

/* ---------- dialogs ---------- */
const openDialogs = [];

/**
 * modal({ title, body (html), size: 'sm'|'md'|'lg'|'full', actions: [{label, kind, value, close}],
 *         onMount(dialog), beforeClose(reason) -> bool|Promise<bool>, dismissible })
 * returns { el, close(value), result: Promise }
 */
export function modal({ title = '', body = '', size = 'md', actions = [], onMount, beforeClose, dismissible = true, className = '' } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = `dialog dialog-${size} ${className}`;
  dlg.setAttribute('aria-labelledby', 'dlg-title-' + openDialogs.length);
  dlg.innerHTML = `
    <div class="dialog-box" role="document">
      <header class="dialog-head">
        <h2 class="dialog-title" id="dlg-title-${openDialogs.length}">${esc(title)}</h2>
        <button type="button" class="icon-btn dialog-x" data-close="dismiss" aria-label="إغلاق">${icon('close')}</button>
      </header>
      <div class="dialog-body">${body}</div>
      ${actions.length ? `<footer class="dialog-foot">${actions.map((a, i) => `<button type="${a.submit ? 'submit' : 'button'}" class="btn ${a.kind || 'btn-outline'}" data-action="${i}">${a.icon ? icon(a.icon) : ''}${esc(a.label)}</button>`).join('')}</footer>` : ''}
    </div>`;
  document.body.append(dlg);
  const prevFocus = document.activeElement;
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;

  async function close(value, reason = 'action') {
    if (closed) return;
    if (beforeClose && reason !== 'force') {
      const ok = await beforeClose(reason, value);
      if (ok === false) return;
    }
    closed = true;
    const i = openDialogs.indexOf(api);
    if (i >= 0) openDialogs.splice(i, 1);
    dlg.classList.add('is-closing');
    const finish = () => {
      try { dlg.close(); } catch { /* already closed */ }
      dlg.remove();
      unlockScroll();
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
      resolve(value);
    };
    if (reducedMotion()) finish(); else setTimeout(finish, 160);
  }

  dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (dismissible) close(undefined, 'escape'); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg && dismissible) { close(undefined, 'backdrop'); return; }
    const x = e.target.closest('[data-close]');
    if (x && dlg.contains(x)) { close(undefined, x.dataset.close || 'dismiss'); return; }
    const b = e.target.closest('[data-action]');
    if (b && b.closest('.dialog-foot') && b.closest('dialog') === dlg) {
      const a = actions[Number(b.dataset.action)];
      if (!a) return;
      if (a.onClick) {
        Promise.resolve(a.onClick(api, b)).then((r) => { if (r !== false && a.close !== false) close(a.value ?? r, 'action'); });
      } else if (a.close !== false) close(a.value, 'action');
    }
  });

  const api = { el: dlg, close: (v, reason) => close(v, reason), result };
  openDialogs.push(api);
  lockScroll();
  try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
  if (onMount) onMount(dlg, api);
  // focus the first meaningful control (not the close button) without scrolling the page
  const first = dlg.querySelector('[autofocus], .dialog-body input:not([type=hidden]):not([disabled]), .dialog-body textarea, .dialog-body select, .dialog-foot .btn-primary, .dialog-body button, .dialog-body a');
  (first || dlg.querySelector('.dialog-x')).focus({ preventScroll: true });
  return api;
}

export const hasOpenDialog = () => openDialogs.length > 0;
export function closeAllDialogs() { openDialogs.slice().forEach((d) => d.close(undefined, 'force')); }

/** confirm({ title, message, confirmLabel, danger, typeToConfirm }) -> Promise<boolean> */
export function confirmDialog({ title = 'تأكيد', message = '', confirmLabel = 'تأكيد', cancelLabel = 'إلغاء', danger = false, typeToConfirm = '' } = {}) {
  const body = `<p class="confirm-text">${esc(message)}</p>${typeToConfirm ? `<label class="field"><span>للتأكيد اكتب: <b>${esc(typeToConfirm)}</b></span><input class="input" data-type-confirm autocomplete="off"></label>` : ''}`;
  const m = modal({
    title, body, size: 'sm', className: 'dialog-confirm',
    actions: [
      { label: cancelLabel, kind: 'btn-ghost', value: false },
      { label: confirmLabel, kind: danger ? 'btn-danger' : 'btn-primary', value: true }
    ],
    onMount(dlg) {
      const input = $('[data-type-confirm]', dlg);
      const ok = $$('.dialog-foot .btn', dlg)[1];
      if (input) {
        ok.disabled = true;
        input.addEventListener('input', () => { ok.disabled = input.value.trim() !== typeToConfirm; });
        input.focus({ preventScroll: true });
      } else if (!danger) ok.focus({ preventScroll: true });
    }
  });
  return m.result.then((v) => v === true);
}

export function alertDialog(title, html) {
  return modal({ title, body: html, size: 'sm', actions: [{ label: 'حسنًا', kind: 'btn-primary', value: true }] }).result;
}

/* ---------- lightbox ---------- */
export function lightbox(items, start = 0) {
  if (!items.length) return;
  let i = Math.max(0, Math.min(start, items.length - 1));
  let zoom = false;
  const m = modal({
    title: items[i].title || 'عرض الصورة', size: 'full', className: 'dialog-lightbox',
    body: `<div class="lb">
      <div class="lb-stage" data-stage><img alt="" data-lb-img></div>
      <div class="lb-bar">
        <button type="button" class="icon-btn" data-lb="prev" aria-label="الصورة السابقة">${icon('chevron-right')}</button>
        <div class="lb-info"><b data-lb-title></b><small data-lb-cap></small><span class="lb-count" data-lb-count></span></div>
        <button type="button" class="icon-btn" data-lb="zoom" aria-label="تكبير الصورة" aria-pressed="false">${icon('zoom')}</button>
        <a class="icon-btn" data-lb="open" target="_blank" rel="noopener" aria-label="فتح الصورة بحجمها الكامل">${icon('external')}</a>
        <button type="button" class="icon-btn" data-lb="next" aria-label="الصورة التالية">${icon('chevron-left')}</button>
      </div></div>`,
    onMount(dlg) {
      const img = $('[data-lb-img]', dlg), stage = $('[data-stage]', dlg);
      const setZoom = (on, x = 50, y = 50) => {
        zoom = on;
        stage.classList.toggle('is-zoomed', on);
        img.style.transformOrigin = `${x}% ${y}%`;
        $('[data-lb="zoom"]', dlg).setAttribute('aria-pressed', String(on));
      };
      const draw = async () => {
        const it = items[i];
        setZoom(false);
        img.alt = it.title || '';
        let src = it.src || '';
        if (/^idb:/.test(src)) { const { media } = await import('./media.js'); src = await media.url(src); }
        img.src = src;
        $('[data-lb="open"]', dlg).href = src;
        $('[data-lb-title]', dlg).textContent = it.title || '';
        $('[data-lb-cap]', dlg).textContent = it.caption || '';
        $('[data-lb-count]', dlg).textContent = items.length > 1 ? `${i + 1} / ${items.length}` : '';
        $('.dialog-title', dlg).textContent = it.title || 'عرض الصورة';
        $$('[data-lb="prev"],[data-lb="next"]', dlg).forEach((b) => { b.hidden = items.length < 2; });
      };
      const go = (d) => { i = (i + d + items.length) % items.length; draw(); };
      dlg.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lb]');
        if (b?.dataset.lb === 'prev') go(-1);
        else if (b?.dataset.lb === 'next') go(1);
        else if (b?.dataset.lb === 'zoom') setZoom(!zoom);
        else if (e.target === img) {
          const r = img.getBoundingClientRect();
          setZoom(!zoom, ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
        }
      });
      dlg.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(1); }   // RTL: left = next
        if (e.key === 'ArrowRight') { e.preventDefault(); go(-1); }
      });
      let sx = 0, sy = 0;
      stage.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; }, { passive: true });
      stage.addEventListener('pointerup', (e) => {
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!zoom && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      }, { passive: true });
      draw();
    }
  });
  return m;
}

/* ---------- drawer (mobile menu) ---------- */
export function setupDrawer() {
  const drawer = $('#drawer'), backdrop = $('#drawer-backdrop');
  const regions = ['#sidebar', '#site-header', '#view', '#site-footer', '#tabbar'];
  let prevFocus = null;
  const isOpen = () => drawer.classList.contains('is-open');
  function open() {
    if (isOpen()) return;
    prevFocus = document.activeElement;
    drawer.hidden = false;
    backdrop.hidden = false;
    requestAnimationFrame(() => { drawer.classList.add('is-open'); backdrop.classList.add('is-open'); });
    regions.forEach((s) => $(s)?.setAttribute('inert', ''));
    $$('[data-drawer-open]').forEach((b) => b.setAttribute('aria-expanded', 'true'));
    lockScroll();
    setTimeout(() => (drawer.querySelector('[aria-current="page"]') || drawer.querySelector('a,button'))?.focus({ preventScroll: true }), 60);
  }
  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    drawer.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    regions.forEach((s) => $(s)?.removeAttribute('inert'));
    $$('[data-drawer-open]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    unlockScroll();
    setTimeout(() => { if (!isOpen()) { drawer.hidden = true; backdrop.hidden = true; } }, 260);
    if (restoreFocus && prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-drawer-open]')) { e.preventDefault(); open(); }
    else if (e.target.closest('[data-drawer-close]') || e.target === backdrop) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
    if (e.key === 'Tab' && isOpen()) {
      const f = $$('a[href],button:not([disabled]),input,select', drawer).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus({ preventScroll: true }); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus({ preventScroll: true }); }
    }
  });
  window.matchMedia('(min-width: 1100px)').addEventListener?.('change', (m) => { if (m.matches) close({ restoreFocus: false }); });
  return { open, close, isOpen };
}

/* ---------- prevent double clicks / duplicate submits ---------- */
export async function busy(btn, fn) {
  if (btn && (btn.disabled || btn.getAttribute('aria-busy') === 'true')) return undefined;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.classList.add('is-busy'); }
  try { return await fn(); }
  finally { if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.classList.remove('is-busy'); } }
}

/* ---------- image fallback (CSP-safe replacement for inline onerror) ---------- */
export function setupImageFallback() {
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.failed) return;
    img.dataset.failed = '1';
    const box = img.closest('.media');
    if (box) box.classList.add('is-missing');
    else img.style.visibility = 'hidden';
  }, true);
}
