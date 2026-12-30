/* 造景限时：只记这一席在这一件上用掉的时间。遮屏、回首页、切到后台时不走；刷新后接着走。
   到点以后做什么由界面决定，裁判不看钟。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const KEY = 'jiuge-zaojing:clock', BEAT = 200, LAPSE = 2000;   // 一拍最多算两秒：设备睡过去的时间不算
  let now = null, timer = 0, last = 0;       // now：{ k, used } 毫秒

  const keep = () => { try { root.localStorage.setItem(KEY, JSON.stringify(now)); } catch (e) { /* 只在内存里走 */ } };
  function recall(k) {
    try { const c = JSON.parse(root.localStorage.getItem(KEY)); if (c && c.k === k && Number.isFinite(c.used) && c.used >= 0) return c; } catch (e) { /* 当作没走过 */ }
    return { k, used: 0 };
  }
  /* beat 每拍收到还剩几秒，向上取整，到点后一直是 0。 */
  function run(k, limit, beat) {
    stop();
    if (!now || now.k !== k) now = recall(k);
    last = performance.now();
    const tick = () => {
      const t = performance.now(), sec = Math.floor(now.used / 1000);
      now.used += Math.min(LAPSE, t - last); last = t;
      if (Math.floor(now.used / 1000) !== sec) keep();
      beat(Math.max(0, Math.ceil(limit - now.used / 1000)));
    };
    timer = setInterval(tick, BEAT);
    tick();
  }
  function stop() { if (!timer) return; clearInterval(timer); timer = 0; keep(); }
  const show = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  G.clock = { KEY, run, stop, show };
})(globalThis);
