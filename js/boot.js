/* boot.js — runs before first paint (classic script): theme, text size, and a safety valve so a
 * visitor is never left on the loader if the app fails to start. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  try {
    var t = localStorage.getItem('fahad_theme');
    if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.setAttribute('data-theme', t);
    var p = JSON.parse(localStorage.getItem('fm202:prefs') || '{}');
    if (p && p.fontScale) root.style.setProperty('--fs-scale', String(Math.min(1.35, Math.max(0.85, Number(p.fontScale) || 1))));
  } catch (e) { /* storage may be blocked */ }
  setTimeout(function () {
    if (!root.classList.contains('is-ready') && !root.classList.contains('is-maintenance')) root.classList.add('boot-slow');
  }, 7000);
})();
