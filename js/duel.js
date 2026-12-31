/* 同题对决：两三个人传着一部手机，同一轮里用同一种材料造同一幅图，请两台粗看的电脑当评委。
   目标是公开的，所以没有猜图；造的时候不报像几成，揭晓才见分晓。局面单独存，不碰对局、练习和记录。
   不同材料的“像几成”不能放在一起比，所以一轮里大家材料相同，三轮换三种。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS } = G.tools;
  const { SEATS, LIMITS, coord } = G.rules;
  const { scenes } = G;
  const KEY = 'jiuge-zaojing:duel', LEN = 3, KINDS = [1, 2, 3], JUDGES = [1, 2], HISTORY = 60;
  const JUDGE_NAMES = { 1: '看上边的', 2: '看下边的' };      // 玩家也叫甲乙丙，评委就不用席名了
  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;

  /* ---------- 局面，不碰页面 ---------- */
  function newGame({ id, n, group, deck, limit, seed }) {
    let st = seed >>> 0;
    const roll = () => { const r = G.rng.next(st); st = r.state; return Math.floor(r.value * 4294967296); };
    const pick = list => G.rng.shuffle(list, roll()).list.slice(0, LEN);
    const tools = pick(KINDS), goals = pick(Array.from({ length: 9 }, (_, i) => i));
    return { id, n, group, deck, limit, tools, goals, round: 0, seat: 0, phase: 'build', works: [[]], draft: TOOLS[tools[0]].empty(), history: [] };
  }
  const wallOf = g => scenes.wallOf(g.group, g.deck);
  function edit(g, op) {
    const r = TOOLS[g.tools[g.round]].edit(g.draft, op);
    return r.error ? r : { state: Object.assign({}, g, { draft: r.data, history: g.history.concat([g.draft]).slice(-HISTORY) }) };
  }
  const undo = g => (g.history.length ? Object.assign({}, g, { draft: g.history[g.history.length - 1], history: g.history.slice(0, -1) }) : g);
  /* 封存一件；这一轮都造完就揭晓。没造好就原样退回。 */
  function seal(g) {
    const t = TOOLS[g.tools[g.round]];
    if (g.phase !== 'build' || !t.sealed(g.draft)) return g;
    const works = g.works.map((w, i) => (i === g.round ? w.concat([g.draft]) : w)), all = g.seat + 1 === g.n;
    return Object.assign({}, g, { works, draft: t.empty(), history: [], seat: all ? 0 : g.seat + 1, phase: all ? 'reveal' : 'build' });
  }
  function next(g) {
    if (g.phase !== 'reveal') return g;
    if (g.round + 1 === LEN) return Object.assign({}, g, { phase: 'end' });
    return Object.assign({}, g, { round: g.round + 1, seat: 0, phase: 'build', works: g.works.concat([[]]), draft: TOOLS[g.tools[g.round + 1]].empty() });
  }
  /* 每台电脑认出得 1 分，全场最像得 1 分。像几成按显示的一位小数比，显示相同就算并列，都得分。 */
  function score(g, round) {
    const tool = g.tools[round], at = g.goals[round], wall = wallOf(g);
    const rows = g.works[round].map(d => ({ like: Math.floor(G.ai.likeness(tool, d, wall[at]) * 1000 + 1e-9), seen: JUDGES.map(by => G.ai.rank(tool, d, wall, G.ai.eyeOf(by, 0))[0].at) }));
    const top = Math.max(...rows.map(r => r.like));
    return rows.map(r => { const hits = r.seen.filter(x => x === at).length, best = r.like === top; return Object.assign(r, { hits, best, points: hits + (best ? 1 : 0) }); });
  }
  const totals = g => {
    const sum = Array(g.n).fill(0), full = g.works.filter(w => w.length === g.n).length;
    for (let r = 0; r < full; r++) score(g, r).forEach((x, i) => { sum[i] += x.points; });
    return sum;
  };
  /* 存档只收走得到的局面；坏的当作没有。 */
  function valid(g) {
    if (!g || !isInt(g.id, 0, Infinity) || ![2, 3].includes(g.n) || !LIMITS.includes(g.limit)) return false;
    if (g.group === scenes.MIXED ? !(Array.isArray(g.deck) && g.deck.length === 9 && new Set(g.deck).size === 9 && g.deck.every(i => isInt(i, 0, scenes.ALL.length))) : !(scenes.CODES.includes(g.group) && g.deck === null)) return false;
    const three = (a, ok) => Array.isArray(a) && a.length === LEN && new Set(a).size === LEN && a.every(ok);
    if (!three(g.tools, t => KINDS.includes(t)) || !three(g.goals, i => isInt(i, 0, 9))) return false;
    if (!isInt(g.round, 0, LEN) || !isInt(g.seat, 0, g.n) || !['build', 'reveal', 'end'].includes(g.phase) || (g.phase !== 'build' && g.seat) || (g.phase === 'end' && g.round !== LEN - 1)) return false;
    if (!Array.isArray(g.works) || g.works.length !== g.round + 1 || !g.works.every((w, r) => Array.isArray(w) && w.length === (r < g.round || g.phase !== 'build' ? g.n : g.seat) && w.every(TOOLS[g.tools[r]].sealed))) return false;
    const t = TOOLS[g.tools[g.round]];
    return t.valid(g.draft) && Array.isArray(g.history) && g.history.length <= HISTORY && g.history.every(t.valid);
  }

  /* ---------- 画面 ---------- */
  let ctx = null, g = null, view = 'menu', usable = true;     // view：menu | cover | play
  const percent = v => (v / 10).toFixed(1) + '%';
  const tool = () => TOOLS[g.tools[g.round]], goal = () => (view === 'play' && g.phase === 'build' ? g.goals[g.round] : -1);
  const title = at => `<span class="coord">${coord(at)}</span>${wallOf(g)[at].name}`;
  const tally = () => { const t = totals(g); return t.map((v, i) => `${SEATS[i]} ${v}`).join('　'); };
  function load() {
    try { const x = JSON.parse(root.localStorage.getItem(KEY)); return valid(x) ? x : null; } catch (e) { return null; }
  }
  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(g)); usable = true; } catch (e) { if (usable) ctx.warn(); usable = false; }
  }
  function begin(next) {
    ctx = next;
    if (usable) g = load();
    view = 'menu';
  }
  const going = () => g && g.phase !== 'end';

  function menuHTML() {
    const o = ctx.options();
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">同题对决</h1><span class="gap"></span></header>
      <p class="lead">同一幅图，看谁造得最像。</p>
      <ol class="help"><li>打三轮，长绳、棍石、积木各一轮。同一轮里大家造同一幅、用同一种材料，轮流拿手机造，别偷看。</li><li>都造完才揭晓。两台电脑当评委，一台只看上边，一台只看下边，每有一台认出得 1 分。</li><li>和原景最像的那件再得 1 分，并列都得。三轮满分 9 分。</li></ol>
      <p class="note">用${o.name}图，造景${o.limit ? `限时 ${o.limit / 60} 分钟` : '不限时'}。在首页的开局选项里改。</p>
      <div class="stack foot">${going() ? `<button class="btn main" data-duel="resume">继续，第 ${g.round + 1} 轮${g.phase === 'build' ? `，轮到${SEATS[g.seat]}` : '，已揭晓'}</button>` : ''}
      <div class="row"><button class="btn${going() ? '' : ' main'}" data-duel="start" data-n="2">两个人</button><button class="btn${going() ? '' : ' main'}" data-duel="start" data-n="3">三个人</button></div></div>`;
  }
  function coverHTML() {
    const who = SEATS[g.seat];
    return `<header class="bar"><button class="btn" data-act="home">首页</button><span class="note">第 ${g.round + 1} / ${LEN} 轮，第 ${g.seat + 1} / ${g.n} 件<small class="tally">${tally()}</small></span></header>
      <div class="mid"><p class="seal-mark" aria-hidden="true">${who}</p><h1 tabindex="-1">请交给${who}</h1>
      <p class="lead">用${tool().name}造“${wallOf(g)[g.goals[g.round]].name}”</p>
      <p class="note">${g.seat ? '前面的作品已经收好，揭晓时一起看。' : '大家造的是同一幅，造的时候别让别人看到。'}${g.limit ? `打开后限时 ${g.limit / 60} 分钟。` : ''}</p></div>
      <button class="btn main" data-duel="uncover">我是${who}，打开</button>`;
  }
  function buildHTML() {
    const at = g.goals[g.round], s = wallOf(g)[at];
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">${SEATS[g.seat]}，第 ${g.round + 1} / ${LEN} 轮${g.limit ? '<small class="clock" role="timer"></small>' : `<small class="tally">${tally()}</small>`}</h1><button class="btn" data-duel="wall">图墙</button></header>
      <button class="target" data-duel="zoom" aria-label="大家都造 ${coord(at)} ${s.name}，${scenes.sight(s)}，${tool().key === 'stamp' ? '放大查看' : '铺到台面上对照'}">${scenes.svg(s)}<span><small>大家都造这幅，${tool().key === 'stamp' ? '点开放大' : '点图对照'}</small><strong>${title(at)}</strong><small><b>${tool().name}</b>　<span class="say">${tool().tip}</span></small></span></button>
      <div class="editor"></div>
      <button class="btn main seal" data-duel="seal"></button>`;
  }
  function roundHTML(r) {
    const rows = score(g, r), at = g.goals[r], wall = wallOf(g), t = g.tools[r];
    return `<section class="result"><h2>${title(at)}，${TOOLS[t].name}</h2><div class="toured"><div class="pair duelpics${g.n === 2 ? ' trio' : ''}">
      <figure>${scenes.svg(wall[at])}<figcaption>原景</figcaption></figure>${rows.map((x, i) => `<figure>${G.pieces.html(t, g.works[r][i])}<figcaption>${SEATS[i]}　像 ${percent(x.like)}</figcaption></figure>`).join('')}</div>
      <div class="tour by"><p>逐样对照，先看谁的</p><div class="row" role="group" aria-label="逐样对照谁的作品">${rows.map((_, i) => `<button class="btn" data-tour="duel,${r},${i}" aria-pressed="false">${SEATS[i]}</button>`).join('')}</div></div></div>
      <ul class="edges">${rows.map((x, i) => `<li><b>${SEATS[i]}</b><span>${JUDGES.map((by, k) => { const hit = x.seen[k] === at; return `<span class="${hit ? 'hit' : 'miss'}">${JUDGE_NAMES[by]}${hit ? '认出' : `认成${wall[x.seen[k]].name}`} <b>${hit ? '+1' : '✗'}</b></span>`; }).join('')}${x.best ? `<span class="hit">${rows.filter(y => y.best).length > 1 ? '并列最像' : '全场最像'} <b>+1</b></span>` : ''}</span><em>${x.points} 分</em></li>`).join('')}</ul></section>`;
  }
  function revealHTML() {
    const pts = score(g, g.round).map(x => x.points), top = Math.max(...pts), who = SEATS.filter((_, i) => pts[i] === top);
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">第 ${g.round + 1} 轮揭晓</h1><button class="btn" data-duel="wall">图墙</button></header>
      <p class="cheer">${!top ? '这一轮谁也没得分' : who.length === g.n ? `打平，各得 ${top} 分` : `${who.join('、')}拿下这一轮，${top} 分`}</p>
      ${roundHTML(g.round)}
      <p class="note">累计　${tally()}</p>
      <button class="btn main" data-duel="next">${g.round + 1 < LEN ? `下一轮，换${TOOLS[g.tools[g.round + 1]].name}` : '看总分'}</button>`;
  }
  function endHTML() {
    const t = totals(g), top = Math.max(...t), order = t.map((v, i) => i).sort((a, b) => t[b] - t[a] || a - b), win = order.filter(i => t[i] === top);
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">对决总分</h1><button class="btn" data-duel="wall">图墙</button></header>
      <p class="lead">${win.length > 1 ? `${win.map(i => SEATS[i]).join('、')}并列第一` : `${SEATS[win[0]]}赢了`}</p>
      <ol class="rank">${order.map(i => `<li class="${t[i] === top ? 'first' : ''}"><strong>${SEATS[i]}</strong><span>第 ${t.filter(v => v > t[i]).length + 1} 名</span><b>${t[i]} / ${LEN * 3}</b></li>`).join('')}</ol>
      <div class="stack"><button class="btn main" data-duel="start" data-n="${g.n}">再来一局，换三幅图</button></div>
      ${g.works.map((_, r) => roundHTML(r)).join('')}`;
  }
  function render() {
    const { app } = ctx, build = view === 'play' && g.phase === 'build';
    app.className = view === 'menu' ? 'duel menu' : view === 'cover' ? 'cover duel' : build ? 'build duel' : 'reveal duel';
    app.innerHTML = view === 'menu' ? menuHTML() : view === 'cover' ? coverHTML() : build ? buildHTML() : g.phase === 'end' ? endHTML() : revealHTML();
    if (!build) return;
    G.editor.mount({
      el: app.querySelector('.editor'), tool: g.tools[g.round], toast: ctx.toast, blocked: ctx.blocked,
      draft: () => g.draft, canUndo: () => g.history.length > 0,
      hint: text => { app.querySelector('.target .say').textContent = text; },
      edit: op => { const r = edit(g, op); if (r.error) return r.error; keep(r.state); return null; },
      undo: () => keep(undo(g)),
      changed: () => { const miss = tool().missing(g.draft), b = app.querySelector('.seal'); b.setAttribute('aria-disabled', String(!!miss)); b.textContent = miss || '完成这件'; }
    });
    if (g.limit) ctx.time(`duel${g.id}.${g.round}.${g.seat}`, g.limit, () => !!tool().missing(g.draft), done);
  }
  function keep(state) { g = state; save(); G.editor.patch(); }
  const go = v => { view = v; ctx.redraw(); };
  /* 刚揭晓的分数公开；轮到下一位才遮屏。 */
  const enter = () => go(g.phase === 'build' ? 'cover' : 'play');
  function done() { const was = g; g = seal(g); if (g !== was) { save(); enter(); } }
  function start(n) {
    const run = () => { g = newGame(Object.assign({ id: Date.now(), n }, ctx.fresh())); save(); enter(); };
    if (!going()) return run();
    ctx.ask({ head: '放弃进行中的对决？', body: `<p>打到第 ${g.round + 1} 轮。已造好的作品和分数会清掉。</p>`, no: '留着', yes: '开新局', onYes: run });
  }
  function click(b) {
    const v = b.dataset.duel;
    if (v === 'start') return start(+b.dataset.n);
    if (v === 'resume') return enter();
    if (v === 'uncover') return go('play');
    if (v === 'wall' || v === 'zoom') return ctx.wallAt(v === 'zoom' ? goal() : null);
    if (v === 'next') { g = next(g); save(); return enter(); }
    if (v === 'seal') {
      const miss = tool().missing(g.draft);
      if (miss) return ctx.toast(miss);
      const { round, seat } = g;
      ctx.ask({ head: '完成这件作品？', body: `${G.pieces.html(g.tools[round], g.draft)}<p>封存后不能再改。</p>`, no: '再改改', yes: '封存', onYes: () => { if (g.round === round && g.seat === seat) done(); } });
    }
  }
  /* 逐样对照要的那件。原景排在第一张，作品从第二张起。 */
  const shown = (r, i) => ({ tool: g.tools[r], data: g.works[r][i], scene: wallOf(g)[g.goals[r]], at: [i + 1, 0], who: SEATS[i] });
  /* 切到后台：正造着的先遮起来。返回是否需要重画。 */
  function conceal() { if (goal() < 0) return false; view = 'cover'; return true; }
  G.duel = { KEY, LEN, newGame, edit, undo, seal, next, score, totals, valid, begin, render, click, conceal, goal, shown, wall: () => wallOf(g), group: () => g.group };
})(globalThis);
