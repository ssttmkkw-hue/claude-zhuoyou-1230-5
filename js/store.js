/* 本地存档。写不进去时只在内存里玩，并让界面提示一次。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const KEY = 'jiuge-zaojing:session', PREFS = 'jiuge-zaojing:prefs';
  let usable = true;

  /* 对局、练习、每日同题各存一份，互不覆盖。 */
  const slotOf = state => (state.day ? 'day' : state.mode === 'solo' ? 'solo' : 'play'), KEYS = { play: KEY, solo: KEY + ':solo', day: KEY + ':day' };
  function save(state) {
    try {
      root.localStorage.setItem(KEYS[slotOf(state)], JSON.stringify(state));
      usable = true;
    } catch (e) {
      usable = false;
    }
    return usable;
  }
  function load() {
    const out = { play: null, solo: null, day: null };
    try {
      for (const k of ['solo', 'day', 'play']) {
        const raw = root.localStorage.getItem(KEYS[k]), s = raw && G.rules.restore(raw);
        if (s) out[slotOf(s)] = out[slotOf(s)] || s;   // 第 5 轮以前练习也存在对局那一格
      }
    } catch (e) {
      usable = false;
    }
    return out;
  }
  /* 首页的选择单独存，丢了就用默认值，不影响对局。 */
  function savePrefs(p) {
    try { root.localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* 只在本次有效 */ }
  }
  function loadPrefs() {
    try { return JSON.parse(root.localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; }
  }
  G.store = { KEYS, slotOf, save, load, savePrefs, loadPrefs, isUsable: () => usable };
})(globalThis);
