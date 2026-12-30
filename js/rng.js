/* 可复现随机数。状态是一个 32 位整数，可直接存档。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});

  function next(state) {
    const s = (state + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return { state: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
  }

  /* 返回新数组与推进后的随机状态，不改动入参。 */
  function shuffle(list, state) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const r = next(state);
      state = r.state;
      const j = Math.floor(r.value * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return { list: out, state };
  }

  G.rng = { next, shuffle };
})(globalThis);
