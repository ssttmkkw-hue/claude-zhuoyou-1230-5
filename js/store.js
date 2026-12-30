/* 本地存档。写不进去时只在内存里玩，并让界面提示一次。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const KEY = 'jiuge-zaojing:session';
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
  G.store = { KEY, save, load, isUsable: () => usable };
})(globalThis);
