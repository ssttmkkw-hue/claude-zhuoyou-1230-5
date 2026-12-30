/* 揭晓的音效：每件作品一小串拨音，认出来的人越多音越多，最后一个和音。
   现场合成，没有音频文件。默认不开；浏览器不支持或不让出声时什么也不发生。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];   // 五声音阶
  const STEP = 0.11, GAP = 0.5, END = 1.7;       // 与揭晓动画同拍：每件隔半秒，一点七秒时报分
  let on = false, ctx = null, live = [];

  /* 手机浏览器只允许在点按里打开声音，所以开着时每次点按都顺手唤醒一下。 */
  function arm() {
    if (!on) return;
    try {
      ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
  }
  function pluck(hz, at, loud, long) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = 'triangle'; o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + long + 0.05);
    live.push(o); o.onended = () => { live = live.filter(x => x !== o); };
  }
  /* 要弹的音：[频率, 第几秒, 响度, 多长]。reads 是每件作品被几席认出；quick 时没有动画，只留最后的和音。 */
  function score(reads, quick) {
    const notes = [], sum = reads.reduce((a, b) => a + b, 0);
    if (!quick) reads.forEach((n, i) => { for (let k = 0; k <= n; k++) notes.push([SCALE[i + k * 2], i * GAP + k * STEP, 0.16, n ? 0.4 : 0.18]); });
    const chord = sum === reads.length * 2 ? [0, 2, 4, 5] : sum ? [0, 2, 4] : [0];
    return notes.concat(chord.map((k, i) => [SCALE[k], (quick ? 0 : END) + i * 0.03, 0.12, 0.9]));
  }
  function stop() { live.forEach(o => { try { o.stop(); } catch (e) { /* 已经停了 */ } }); live = []; }
  function reveal(reads, quick) {
    if (!on || !ctx) return;
    stop();
    score(reads, quick).forEach(n => pluck(...n));
  }
  function enable(v) { on = !!v; if (!on) stop(); }
  G.sound = { enable, arm, reveal, stop, score };
})(globalThis);
