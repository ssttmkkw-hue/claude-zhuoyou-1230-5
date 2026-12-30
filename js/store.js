/* 本地存档。写不进去时只在内存里玩，并让界面提示一次。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const KEY = 'jiuge-zaojing:session', PREFS = 'jiuge-zaojing:prefs';
  let usable = true;

  function save(state) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
      usable = true;
    } catch (e) {
      usable = false;
    }
    return usable;
  }
  function load() {
    try {
      const raw = root.localStorage.getItem(KEY);
      return raw ? G.rules.restore(raw) : null;
    } catch (e) {
      usable = false;
      return null;
    }
  }
  /* 首页的选择单独存，丢了就用默认值，不影响对局。 */
  function savePrefs(p) {
    try { root.localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* 只在本次有效 */ }
  }
  function loadPrefs() {
    try { return JSON.parse(root.localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; }
  }
  G.store = { KEY, save, load, savePrefs, loadPrefs, isUsable: () => usable };
})(globalThis);
