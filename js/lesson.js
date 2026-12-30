/* 教学：跟着做一轮。造一座桥、看两台电脑怎么认、再猜一件作品、数一遍分。
   作品合法性、电脑的判断和计分都走正式对局的同一套代码；进度只在内存里，不碰存档。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS } = G.tools;
  const { coord } = G.rules;
  const wall = G.scenes.groups[0];
  const CORD = 1, BRICK = 0;
  const MINE = 0, THEIRS = 1;            // 桥下落日，湖畔落日：正好是一对近似图
  const ARCH = [[12, 74], [24, 44], [76, 44], [88, 74]], DECK = [[8, 28], [36, 28], [64, 28], [92, 28]];
  const READERS = [1, 2], SKIP = -2;     // 丙的作品不在教学里，-1 表示没猜
  let ctx, st;                           // ctx：{ app, name, reason, title, toast, blocked, redraw, play }

  function begin(next) {
    ctx = next;
    st = { step: 'build', draft: TOOLS[CORD].empty(), history: [], fixing: false, pick: null, note: '', slips: 0 };
  }
  /* 教学里的两台电脑用旧的比对法，只认自己那三格，好让“少了哪头的线索”一眼看懂；数分那一页说明正式对局里会多看一眼。 */
  const readings = () => READERS.map(by => { const eye = G.ai.eyeOf(by, 0, 0); return { by, eye, tool: CORD, x: G.ai.explain(CORD, st.draft, wall, eye, MINE, by) }; });
  const theirs = () => G.drafts.of(wall[THEIRS], BRICK, wall)[0];
  /* 猜错时指出所选那幅最对不上的一格。 */
  function mismatch(at) {
    const [a, b] = [THEIRS, at].map(i => G.features.compare(BRICK, theirs(), wall[i]).zones), d = a.map((v, z) => v - b[z]);
    return d.indexOf(Math.max(...d));
  }
  /* 这一轮教学里发生过的三条猜测，交给裁判的计分函数。 */
  function tally() {
    const [b, c] = readings().map(r => r.x.top.at);
    return G.rules.scoreRound([MINE, THEIRS, SKIP], [[null, THEIRS, -1], [b, null, -1], [c, -1, null]]);
  }

  /* ---------- 画面 ---------- */
  const top = (n, h) => `<header class="bar"><button class="btn" data-act="home">退出</button><h1 tabindex="-1">${h}</h1><span class="note">教学 ${n} / 4</span></header>`;
  const ghost = () => {
    const i = st.draft[0].length < 4 ? 0 : st.draft[1].length < 4 && st.fixing ? 1 : -1;
    if (i < 0) return '';
    const pts = i ? DECK : ARCH, done = st.draft[i].length;
    return `<polyline class="trace" points="${pts.join(' ')}"/>` + pts.map(([x, y], k) => (k < done ? '' : `<circle class="spot${k === done ? ' next' : ''}" cx="${x}" cy="${y}" r="5"/><text class="num" x="${x}" y="${y + 1.9}">${k + 1}</text>`)).join('');
  };
  function tip() {
    const [a, b] = st.draft.map(c => c.length);
    if (a < 4) return `点第 ${a + 1} 个圈，描出桥拱。`;
    if (st.fixing && b < 4) return `点第 ${b + 1} 个圈，用绳二补桥面。`;
    return '画好了。圆点拖一拖还能改。';
  }
  function buildHTML() {
    return `${top(1, '造一幅景')}
      <div class="target">${G.scenes.svg(wall[MINE])}<span><small>你抽到的坐标，别人看不到</small><strong>${ctx.title(MINE)}</strong><small class="tip" aria-live="polite"></small></span></div>
      <div class="editor"></div>
      <button class="btn main seal" data-lesson="show"></button>`;
  }
  function patchBuild() {
    const miss = TOOLS[CORD].missing(st.draft), b = ctx.app.querySelector('.seal'), t = ctx.app.querySelector('.tip');
    b.setAttribute('aria-disabled', String(!!miss));
    b.textContent = miss || '给电脑认认看';
    if (t.textContent !== tip()) t.textContent = tip();
  }
  function readHTML() {
    const rs = readings(), missed = rs.filter(r => !r.x.hit), high = missed.some(r => r.by === 1);
    const advice = !missed.length ? '两台都认出来了。画的上边和下边都留了线索，才照顾得到两双眼睛。'
      : high ? `${ctx.name(1)}只看上边三格，那里还缺线索。用绳二把桥面补上去。` : `${ctx.name(2)}只看下边三格。让桥拱的两只脚落到下边去。`;
    return `${top(2, '电脑来认')}
      <div class="pair"><figure>${G.pieces.html(CORD, st.draft)}<figcaption>你的作品</figcaption></figure><figure>${G.scenes.svg(wall[MINE])}<figcaption>原景</figcaption></figure></div>
      <div class="result"><ul class="edges">${rs.map(r => `<li class="${r.x.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${r.x.hit ? '✓' : '✗'}</b><span>${ctx.name(r.by)}认成 ${wall[r.x.top.at].name}</span><em>${r.x.hit ? '认出来了' : '认错了'}</em><p class="why">${ctx.reason(r)}</p></li>`).join('')}</ul></div>
      <p>${advice}</p>
      <div class="stack foot">${missed.length ? '<button class="btn main" data-lesson="fix">回去补几笔</button><button class="btn" data-lesson="guess">先往下学</button>' : '<button class="btn main" data-lesson="guess">换我来猜</button>'}</div>`;
  }
  function guessHTML() {
    return `${top(3, '猜一幅景')}
      <p class="tip" aria-live="polite"></p>
      <div class="pair match"><div class="look">${G.pieces.html(BRICK, theirs())}</div><div class="look" id="chosen"></div></div>
      <div class="wallgrid picks" role="group" aria-label="九幅候选">${wall.map((s, i) => `<button class="card" data-lesson="pick" data-n="${i}" aria-label="${coord(i)} ${s.name}，${G.scenes.sight(s)}">${G.scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
      <button class="btn main" data-lesson="answer"></button>`;
  }
  function patchGuess() {
    const at = st.pick, q = s => ctx.app.querySelector(s);
    q('.tip').textContent = st.note || `${ctx.name(1)}用彩砖造了左边这幅，一块砖是一格的主色。造的是哪幅景？`;
    ctx.app.querySelectorAll('[data-n]').forEach(b => { b.classList.toggle('mine', +b.dataset.n === at); b.setAttribute('aria-pressed', String(+b.dataset.n === at)); });
    q('#chosen').innerHTML = at === null ? '<div class="void">点下面的图<br>放到这里比一比</div>' : G.scenes.svg(wall[at]);
    const b = q('[data-lesson="answer"]');
    b.setAttribute('aria-disabled', String(at === null));
    b.textContent = at === null ? '选一幅最像的' : `就猜 ${coord(at)}`;
  }
  function tallyHTML() {
    const r = tally(), rows = r.edges.filter(e => e.at >= 0);
    return `${top(4, '数一数分')}
      <p class="lead">猜中一次，猜的人和造的人各得 1 分。</p>
      <div class="result"><ul class="edges">${rows.map(e => `<li class="${e.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${e.hit ? '✓' : '✗'}</b><span>${ctx.name(e.by)}${e.hit ? '认出' : '没认出'}${ctx.name(e.of)}的${wall[[MINE, THEIRS][e.of]].name}</span><em>${e.hit ? `${ctx.name(e.by)}、${ctx.name(e.of)}各 +1` : '不得分'}</em></li>`).join('')}</ul><p><b>这几次你得 ${r.total[0]} 分。</b>${st.slips ? '正式对局里每件只能猜一次，猜错不得分。' : ''}</p></div>
      <ul class="help"><li>正式对局每轮还要猜第三个人的作品，一轮最多 4 分。</li><li>共五轮，每轮换一种材料：彩砖、长绳、棍石、积木、印章。</li><li>正式对局里，电脑拿不准时会退一步看整幅再定。</li><li>几个人可能抽到同一个坐标，不要用排除法。</li></ul>
      <div class="stack foot"><button class="btn main" data-lesson="play">开始第一局</button><button class="btn" data-act="home">回首页</button></div>`;
  }

  function render() {
    ctx.app.className = { build: 'build', read: 'reveal', guess: 'guess', tally: 'reveal' }[st.step] + ' lesson';
    ctx.app.innerHTML = { build: buildHTML, read: readHTML, guess: guessHTML, tally: tallyHTML }[st.step]();
    if (st.step === 'guess') patchGuess();
    if (st.step !== 'build') return;
    const keep = draft => { st.history = st.history.concat([st.draft]); st.draft = draft; };
    G.editor.mount({
      el: ctx.app.querySelector('.editor'), tool: CORD, toast: ctx.toast, blocked: ctx.blocked, ghost, cord: st.fixing && !st.draft[1].length ? 1 : 0,
      draft: () => st.draft,
      canUndo: () => st.history.length > 0,
      edit: op => { const r = TOOLS[CORD].edit(st.draft, op); if (r.error) return r.error; keep(r.data); G.editor.patch(); return null; },
      undo: () => { st.draft = st.history[st.history.length - 1]; st.history = st.history.slice(0, -1); G.editor.patch(); },
      changed: patchBuild
    });
  }

  /* ---------- 点按 ---------- */
  const go = step => { st.step = step; ctx.redraw(); };
  function click(b) {
    const v = b.dataset.lesson;
    if (v === 'show') { const miss = TOOLS[CORD].missing(st.draft); return miss ? ctx.toast(miss) : go('read'); }
    if (v === 'fix') { st.history = []; st.fixing = !readings()[0].x.hit; return go('build'); }
    if (v === 'guess') return go('guess');
    if (v === 'pick') { st.pick = +b.dataset.n; return patchGuess(); }
    if (v === 'answer') {
      if (st.pick === null) return ctx.toast('先在下面选一幅');
      if (st.pick === THEIRS) return go('tally');
      st.slips++;
      st.note = `不是${wall[st.pick].name}，${G.pieces.PLACES[mismatch(st.pick)]}那一格颜色差得最多。再比一比。`;
      return patchGuess();
    }
    if (v === 'play') ctx.play();
  }
  G.lesson = { begin, render, click };
})(globalThis);
