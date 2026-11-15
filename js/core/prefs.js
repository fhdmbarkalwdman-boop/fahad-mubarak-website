/* prefs.js — the visitor's own preferences. Stored in this browser only; never sent anywhere. */
import { safeLS } from './store.js';

const KEY = 'fm202:prefs';
const THEME_KEY = 'fahad_theme'; // same key as v2.0 so the chosen theme carries over
const DEF = { fontScale: 1, favorites: [], lastVisit: '', prevVisit: '', searches: [], contactDraft: null, sent: [] };

let state = (() => {
  try { return { ...DEF, ...JSON.parse(safeLS.get(KEY) || '{}') }; } catch { return { ...DEF }; }
})();

function save() { return safeLS.set(KEY, JSON.stringify(state)); }

export const prefs = {
  get(k) { return state[k]; },
  set(k, v) { state[k] = v; return save(); },

  theme() { const t = safeLS.get(THEME_KEY); return ['light', 'dark', 'auto'].includes(t) ? t : ''; },
  setTheme(t) { return safeLS.set(THEME_KEY, t); },

  favKey: (type, id) => `${type}:${id}`,
  isFav(type, id) { return state.favorites.includes(this.favKey(type, id)); },
  toggleFav(type, id) {
    const k = this.favKey(type, id);
    const has = state.favorites.includes(k);
    state.favorites = has ? state.favorites.filter((x) => x !== k) : [k, ...state.favorites].slice(0, 300);
    save();
    return !has;
  },

  addSearch(q) {
    q = String(q || '').trim();
    if (q.length < 2) return;
    state.searches = [q, ...state.searches.filter((x) => x !== q)].slice(0, 6);
    save();
  },

  /* "new since your last visit" — prevVisit is frozen for the whole session */
  touchVisit() {
    let started = false;
    try { started = sessionStorage.getItem('fm202:session-started') === '1'; } catch { /* ignore */ }
    if (!started) {
      state.prevVisit = state.lastVisit || '';
      state.lastVisit = new Date().toISOString();
      save();
      try { sessionStorage.setItem('fm202:session-started', '1'); } catch { /* ignore */ }
    }
    return state.prevVisit;
  },

  clearAll() {
    state = { ...DEF };
    safeLS.remove(KEY);
    safeLS.remove(THEME_KEY);
  }
};
