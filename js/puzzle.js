/* 朋友发来的谜面：一件作品、九幅候选，猜一次就揭晓。只在内存里，不碰对局、练习和记录。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS } = G.tools;
  const { coord, SEATS } = G.rules;
  const LEVEL = 1, READERS = [1, 2];     // 揭晓时让两台电脑细看一遍，给个参照
  let ctx = null, st = null;             // ctx：{ app, title, reason, toast, redraw, make, give, tour }；st：{ o, wall, pick, over }

  function begin(next, o) {
    ctx = next;
    st = { o, wall: G.scenes.wallOf(o.group, o.deck), pick: null, over: false };
  }
  const maker = () => (st.o.bot ? '电脑' : '朋友'), tool = () => TOOLS[st.o.tool].name;
  const work = () => G.pieces.html(st.o.tool, st.o.data);
  const sight = i => G.scenes.sight(st.wall[i]);

  function guessHTML() {
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">猜一幅景</h1><button class="btn" data-act="help">规则</button></header>
      <p class="ask">${maker()}用${tool()}造了一幅景，是下面九幅里的哪一幅？只能猜一次。</p>
      <div class="pair match"><button class="look" data-look="1" aria-label="${G.pieces.label(st.o.tool, st.o.data)}。放大对比">${work()}</button><button class="look" id="chosen" data-look=""></button></div>
      <p class="lookhint" aria-hidden="true">点上面的图，放大来回比</p>
      <div class="wallgrid picks" role="group" aria-label="九幅候选">${st.wall.map((s, i) => `<button class="card" data-puzzle="pick" data-n="${i}" aria-label="${coord(i)} ${s.name}，${sight(i)}">${G.scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
      <button class="btn main" data-puzzle="answer"></button>`;
  }
  function patch() {
    const at = st.pick, q = s => ctx.app.querySelector(s);
    ctx.app.querySelectorAll('[data-n]').forEach(b => { b.classList.toggle('mine', +b.dataset.n === at); b.setAttribute('aria-pressed', String(+b.dataset.n === at)); });
    q('#chosen').innerHTML = at === null ? '<div class="void">点下面的图<br>放到这里比一比</div>' : G.scenes.svg(st.wall[at]);
    q('#chosen').setAttribute('aria-label', at === null ? '还没选图，逐幅放大对比' : `你选了 ${coord(at)} ${st.wall[at].name}，放大对比`);
    const b = q('[data-puzzle="answer"]');
    b.setAttribute('aria-disabled', String(at === null));
    b.textContent = at === null ? '选一幅最像的' : `就猜 ${coord(at)}`;
  }
  function overHTML() {
    const { o, wall, pick } = st, hit = pick === o.target;
    const rows = READERS.map(by => { const eye = G.ai.eyeOf(by, LEVEL), x = G.ai.explain(o.tool, o.data, wall, eye, o.target, by); return { by, x, why: ctx.reason({ tool: o.tool, eye, x }) }; });
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">${hit ? '猜中了' : '没猜中'}</h1><span class="gap"></span></header>
      <p class="lead">${maker()}造的是 ${ctx.title(o.target)}</p>
      <div class="toured"><div class="pair${hit ? '' : ' trio'}"><figure>${work()}<figcaption>${maker()}的${tool()}</figcaption></figure><figure>${G.scenes.svg(wall[o.target])}<figcaption>原景</figcaption></figure>${hit ? '' : `<figure>${G.scenes.svg(wall[pick])}<figcaption>你猜的</figcaption></figure>`}</div>${ctx.tour('puzzle')}</div>
      <div class="result"><h2>换电脑来认</h2><ul class="edges">${rows.map(r => `<li class="${r.x.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${r.x.hit ? '✓' : '✗'}</b><span>${SEATS[r.by]}认成 ${wall[r.x.top.at].name}</span><em>${r.x.hit ? '认出来了' : '认错了'}</em><p class="why">${r.why}</p></li>`).join('')}</ul></div>
      <div class="stack foot"><button class="btn main" data-puzzle="make">我也用${tool()}造这幅</button><div class="row"><button class="btn" data-puzzle="tell">复制结果</button><button class="btn" data-act="home">看看这个游戏</button></div></div>`;
  }
  function render() {
    ctx.app.className = st.over ? 'reveal puzzle' : 'guess puzzle';
    ctx.app.innerHTML = st.over ? overHTML() : guessHTML();
    if (!st.over) patch();
  }
  /* 放大对比与正式猜图共用一套弹层，这里只交出要比的东西。 */
  const big = () => ({ w: { tool: st.o.tool, data: st.o.data }, at: st.pick, choose: at => { st.pick = at; patch(); } });

  /* 答案页逐样对照用的那件。 */
  const shown = () => ({ tool: st.o.tool, data: st.o.data, scene: st.wall[st.o.target] });

  function click(b) {
    const v = b.dataset.puzzle, { o } = st;
    if (v === 'pick') { st.pick = +b.dataset.n; return patch(); }
    if (v === 'answer') {
      if (st.pick === null) return ctx.toast('先在下面选一幅');
      st.over = true;
      return ctx.redraw();
    }
    if (v === 'make') { const p = o.group === G.scenes.MIXED ? G.scenes.spotOf(o.deck[o.target]) : { group: o.group, at: o.target }; return ctx.make(o.tool, p); }
    if (v === 'tell') ctx.give(b, `${o.bot ? '电脑' : '你'}用${tool()}造的那幅，${st.pick === o.target ? '我一次就猜中了' : `我猜成了${st.wall[st.pick].name}`}。\n${G.link.puzzle(o)}`);
  }
  G.puzzle = { begin, render, click, big, shown, wall: () => st.wall };
})(globalThis);
