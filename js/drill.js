/* 辨析训练：两幅常看混的图，看电脑造的作品猜是哪一幅，六题。每题当场说明该看哪儿。只在内存里，不碰对局、练习和记录。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, STAMPS, BRICKS } = G.tools;
  const { scenes, features: F, words, pieces } = G;
  const LEN = 6, TRIES = 8, WHOLE = { keen: 1, zones: Array(9).fill(1), things: () => 1 };
  let ctx = null, st = null;             // ctx：{ app, redraw, make, home }；st：{ ids, wall, list, k, picks }

  /* 出题：五种材料各一题，再随机补一题；两幅图各三题。只收下按整幅比确实更像答案的作品。 */
  function plan(ids, seed) {
    let s = seed >>> 0;
    const roll = () => { const r = G.rng.next(s); s = r.state; return Math.floor(r.value * 4294967296); }, wall = ids.map(i => scenes.ALL[i]);
    const tools = G.rng.shuffle([0, 1, 2, 3, 4, roll() % 4], roll()).list, sides = G.rng.shuffle([0, 0, 0, 1, 1, 1], roll()).list;
    const list = tools.map((want, k) => {
      const target = sides[k];
      for (let n = 0; n < TRIES; n++) {
        const tool = n < 4 ? want : (want + n) % 4, data = G.ai.craft({ tool, target, brain: G.ai.BRAIN }, wall, roll()), [a, b] = wall.map(x => F.compare(tool, data, x, WHOLE).score);
        if ((target ? b - a : a - b) > 0.01) return { tool, target, data };
      }
      return { tool: 1, target, data: G.drafts.of(wall[target], 1, wall)[0] };
    });
    return { wall, list };
  }
  /* 这件作品凭什么是它：离另一幅拉得最开的那一格。 */
  function clue(wall, { tool, target, data }) {
    const own = wall[target], other = wall[1 - target], a = F.compare(tool, data, own, WHOLE), b = F.compare(tool, data, other, WHOLE);
    if (tool === 4) {
      const only = a.shared.filter(i => !b.shared.includes(i)).map(i => STAMPS[i]);
      return only.length ? `看${only.join('、')}：${own.name}里有，${other.name}里没有。` : `三枚章里没有${b.missing.slice(0, 2).map(i => STAMPS[i]).join('、') || '别的东西'}，所以不是${other.name}。`;
    }
    const d = a.zones.map((v, z) => v - b.zones[z]), z = d.indexOf(Math.max(...d)), place = pieces.PLACES[z] + '格', part = words.like(tool, data, own, z);
    return tool === 0 ? `看${place}：${BRICKS[data[z]].name}更贴近${own.name}那里的颜色。` : `看${place}：对得上${own.name}${part ? `的${part}` : '那里的轮廓'}。`;
  }

  function begin(next, ids, seed) {
    ctx = next;
    st = Object.assign({ ids, k: 0, picks: [] }, plan(ids, seed));
  }
  const score = () => st.picks.filter((p, i) => p === st.list[i].target).length;
  function askHTML() {
    const q = st.list[st.k], done = st.picks.length > st.k, pick = st.picks[st.k];
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">辨析，第 ${st.k + 1} / ${LEN} 题</h1><span class="sum" aria-label="答对 ${score()} 题">✓ ${score()}</span></header>
      <div class="drillpiece">${pieces.html(q.tool, q.data)}</div>
      <p class="clue" aria-live="polite">${done ? `<b class="${pick === q.target ? 'hit' : 'miss'}">${pick === q.target ? '对了。' : `不是，是${st.wall[q.target].name}。`}</b>${clue(st.wall, q)}` : `电脑用${TOOLS[q.tool].name}造的，是哪一幅？`}</p>
      <div class="pair duo">${st.wall.map((s, i) => `<button class="card${done && i === q.target ? ' mine' : ''}" data-drill="pick" data-n="${i}"${done ? ' disabled' : ''} aria-label="${s.name}，${scenes.sight(s)}">${scenes.svg(s)}<span class="cap">${done && i === q.target ? '✓ ' : done && i === pick ? '✗ ' : ''}${s.name}</span></button>`).join('')}</div>
      <button class="btn main" data-drill="next"${done ? '' : ' aria-disabled="true"'}>${!done ? '点一幅作答' : st.k + 1 < LEN ? '下一题' : '看结果'}</button>`;
  }
  function endHTML() {
    const n = score(), wrong = st.list.filter((q, i) => st.picks[i] !== q.target);
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">辨析结果</h1><span class="gap"></span></header>
      <p class="lead">六题对了 ${n} 题${n === LEN ? '，这两幅难不倒你了' : ''}</p>
      <div class="pair">${st.wall.map(s => `<figure>${scenes.svg(s)}<figcaption>${s.name}</figcaption></figure>`).join('')}</div>
      ${wrong.length ? `<section class="result"><h2>认错的几件</h2><ul class="drillwrong">${wrong.map(q => `<li>${pieces.html(q.tool, q.data)}<span><strong>${st.wall[q.target].name}</strong>${clue(st.wall, q)}</span></li>`).join('')}</ul></section>` : ''}
      <div class="stack foot"><button class="btn main" data-drill="again">换六题再练</button><p class="note">自己造一遍，记得更牢：</p><div class="row">${st.wall.map((s, i) => `<button class="btn" data-drill="make" data-n="${i}">造${s.name}</button>`).join('')}</div></div>`;
  }
  function render() {
    const over = st.k >= LEN;
    ctx.app.className = over ? 'reveal drill' : 'drill ask';
    ctx.app.innerHTML = over ? endHTML() : askHTML();
  }
  function click(b) {
    const v = b.dataset.drill, n = +b.dataset.n;
    if (v === 'pick' && st.picks.length === st.k) { st.picks.push(n); render(); return ctx.app.querySelector('[data-drill="next"]').focus({ preventScroll: true }); }
    if (v === 'next' && st.picks.length > st.k) { st.k++; return ctx.redraw(); }
    if (v === 'again') return ctx.again(st.ids);
    if (v === 'make') return ctx.make(st.ids[n]);
  }
  G.drill = { LEN, plan, clue, begin, render, click };
})(globalThis);
