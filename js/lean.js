/* 极简挑战：挑一幅图，用尽量少的棍石或积木，造到和原景够像、两台电脑都认得出。
   编辑、比对都走对局的同一套代码；题目在 pars.js。成绩和没造完的那件单独存，不碰对局、练习和记录。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS } = G.tools;
  const { SEATS, coord } = G.rules;
  const { scenes } = G;
  const KEY = 'jiuge-zaojing:lean', KINDS = [3, 2], READERS = [1, 2], HISTORY = 60, DAYS = 30, WAIT = 150;
  const NAME_AT = 10, LEND_AT = 20, LEND_GAP = 10;   // 动了这么多步还没过，提示就多给一级：先报用了哪几件，再替人摆一件，之后每隔十步可以再摆一件
  const WORSE = 0.005;                    // 比最像的那次差出半个百分点，才摆出“回到”按钮
  const NAMES = { 0: '第一组', 1: '第二组', 3: '第三组', 4: '第四组', 5: '第五组' };
  const EASE = { 2: 4, 3: 0 };           // 棍子细，偏一点就掉好几分：过关线比搜出来的放宽四个百分点，标准件数不变
  let ctx = null, st = null;             // ctx：{ app, toast, blocked, redraw, give, card, wallAt, warn, hint, tour }；st：{ view, tool, group, id, draft, history, day, peak, tries, lent }，day 是从每日极简进来的那一天，peak 是这次最像的样子，tries 是动了几步，lent 是电脑替摆了几件
  let book = null;                       // { best: { '材料.图号': 件数 }, now: { tool, id, draft, history, day, peak, tries, lent } | null, days: [{ d: 日期, n: 那天最少用了几件 }] }

  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;
  const slot = (tool, id) => `${tool}.${id}`;
  const count = d => d.filter(Boolean).length;
  const par = (tool, id) => G.pars[tool][id][1].length, line = (tool, id) => G.pars[tool][id][0] - EASE[tool];
  const starsOf = (n, p) => (!n ? 0 : n <= p ? 3 : n === p + 1 ? 2 : 1);
  const best = (tool, id) => book.best[slot(tool, id)] || 0;
  const stars = (tool, id) => starsOf(best(tool, id), par(tool, id));
  const total = tool => scenes.ALL.reduce((t, _, id) => t + stars(tool, id), 0);
  const starText = n => '★'.repeat(n) + '☆'.repeat(3 - n);

  /* 每日极简：每天一幅图一种材料，人人相同。当天从题单里进去造的，也算当天的。 */
  const isDay = d => typeof d === 'string' && G.daily.valid(d);
  const fits = (d, tool, id) => { if (!isDay(d)) return false; const q = G.daily.lean(d); return q.tool === tool && q.id === id; };
  const dayOf = (tool, id, day) => [day, G.daily.today()].find(d => fits(d, tool, id)) || null;
  const dayBest = d => (book.days.find(e => e.d === d) || { n: 0 }).n;
  function noteDay(d, n) {
    const e = book.days.find(x => x.d === d);
    if (e) e.n = Math.min(e.n, n); else book.days = book.days.concat({ d, n }).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-DAYS);
  }
  /* 首页同题弹层里的一行：今天是哪题，拿了几颗星。 */
  function today(d = G.daily.today()) {
    if (!book || usable) book = load();
    const { tool, id } = G.daily.lean(d), n = dayBest(d);
    return { day: d, tool, id, used: n, par: par(tool, id), stars: starsOf(n, par(tool, id)), text: `${scenes.ALL[id].name}，用${TOOLS[tool].name}` };
  }

  function load() {
    const out = { best: {}, now: null, days: [] };
    try {
      const raw = JSON.parse(root.localStorage.getItem(KEY)) || {};
      KINDS.forEach(t => scenes.ALL.forEach((_, id) => { const n = (raw.best || {})[slot(t, id)]; if (isInt(n, 1, TOOLS[t].kinds.length + 1)) out.best[slot(t, id)] = n; }));
      const w = raw.now;
      if (w && KINDS.includes(w.tool) && isInt(w.id, 0, scenes.ALL.length) && TOOLS[w.tool].valid(w.draft) && Array.isArray(w.history) && w.history.length <= HISTORY && w.history.every(TOOLS[w.tool].valid)) out.now = { tool: w.tool, id: w.id, draft: w.draft, history: w.history, day: w.day && fits(w.day, w.tool, w.id) ? w.day : null, peak: TOOLS[w.tool].valid(w.peak) && count(w.peak) ? w.peak : null, tries: isInt(w.tries, 0, 1e6) ? w.tries : 0, lent: isInt(w.lent, 0, 1e3) ? w.lent : 0 };
      if (Array.isArray(raw.days)) out.days = raw.days.filter(e => e && isDay(e.d) && isInt(e.n, 1, TOOLS[G.daily.lean(e.d).tool].kinds.length + 1)).slice(-DAYS);
    } catch (e) { /* 读不了就从头记 */ }
    return out;
  }
  let usable = true;
  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(book)); usable = true; } catch (e) { usable = false; }   // 写不进去就只在这一次有效
  }

  /* 过关要两样都成：和原景像到过关线，两台粗看的电脑都认得出。 */
  function check(tool, id, d) {
    const { group, at } = scenes.spotOf(id), wall = scenes.wallOf(group, null);
    const like = count(d) ? G.ai.likeness(tool, d, wall[at]) : 0;
    const seen = READERS.map(by => (count(d) ? G.ai.rank(tool, d, wall, G.ai.eyeOf(by, 0))[0].at : null));
    return { like, seen, close: like * 100 >= line(tool, id), pass: like * 100 >= line(tool, id) && seen.every(x => x === at) };
  }
  /* 只舍不入，免得写着到了线却没过关。 */
  const percent = v => (Math.floor(v * 1000 + 1e-9) / 10).toFixed(1) + '%';
  const solution = (tool, id) => G.pars[tool][id][1].reduce((d, [i, x, y, r, s]) => { d[i] = Object.assign({ x, y, r }, s && { s: 1 }); return d; }, TOOLS[tool].empty());

  const likeOf = (tool, id, d) => (count(d) ? G.ai.likeness(tool, d, scenes.ALL[id]) : 0);
  /* 两件里更像的那件；一样像就留用得少的。 */
  function better(tool, id, a, b) {
    if (!a || !b) return a || b;
    const gap = likeOf(tool, id, b) - likeOf(tool, id, a);
    return gap > 1e-9 || (gap > -1e-9 && count(b) < count(a)) ? b : a;
  }
  /* 替人摆一件：把省法里还没摆对的零件放到位，挑放下后最像的那件；都到位了就收走一件多余的。棍子和石子各自通用。 */
  function lend(tool, id, d) {
    const want = solution(tool, id), kind = i => (tool === 2 ? (i < 4 ? 0 : 1) : i), same = (a, b) => a && b && a.x === b.x && a.y === b.y && a.r === b.r && !a.s === !b.s;
    const all = d.map((_, i) => i), left = new Set(all.filter(i => want[i])), loose = new Set(all);
    all.forEach(i => { const w = [...left].find(k => kind(k) === kind(i) && same(d[i], want[k])); if (w !== undefined) { left.delete(w); loose.delete(i); } });
    const put = (i, v) => d.map((x, k) => (k === i ? v : x)), out = [];
    left.forEach(w => loose.forEach(i => { if (kind(i) === kind(w)) out.push({ i, data: put(i, want[w]) }); }));
    if (!out.length) loose.forEach(i => { if (d[i]) out.push({ i, data: put(i, null) }); });
    return out.map(o => Object.assign(o, { like: likeOf(tool, id, o.data) })).sort((a, b) => b.like - a.like)[0] || null;
  }

  function begin(next) {
    ctx = next;
    clearTimeout(timer);
    if (!book || usable) book = load();
    const tool = st ? st.tool : book.now ? book.now.tool : KINDS[0], group = st ? st.group : book.now ? scenes.spotOf(book.now.id).group : 0;
    st = { view: 'list', tool, group, id: null, draft: null, history: [], day: null };
  }
  const spot = () => scenes.spotOf(st.id), scene = () => scenes.ALL[st.id];
  const title = () => `<span class="coord">${coord(spot().at)}</span>${scene().name}`;

  /* ---------- 画面 ---------- */
  function listHTML() {
    const { tool, group } = st, now = book.now;
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">极简挑战</h1><span class="sum" aria-label="${TOOLS[tool].name}共拿到 ${total(tool)} 颗星，满 ${scenes.ALL.length * 3} 颗">★ ${total(tool)}<small>/${scenes.ALL.length * 3}</small></span></header>
      <p class="note">用尽量少的零件，造到和原景够像、两台电脑都认得出。用得越少，星越多。</p>
      ${now ? `<button class="btn main" data-lean="resume">接着造${scenes.ALL[now.id].name}，用${TOOLS[now.tool].name}</button>` : ''}
      ${(q => `<button class="btn daily" data-lean="day"><span>今日一题</span><b>${q.text}</b><i class="stars${q.used ? '' : ' none'}" role="img" aria-label="${q.used ? `用了 ${q.used} 件，${q.stars} 颗星` : '还没过关'}">${starText(q.stars)}</i></button>`)(today())}
      <div class="row" role="group" aria-label="用哪种材料">${KINDS.map(t => `<button class="btn" data-lean="tool" data-n="${t}" aria-pressed="${t === tool}">${TOOLS[t].name}</button>`).join('')}</div>
      <div class="row five" role="group" aria-label="哪组图">${scenes.CODES.map(g => `<button class="btn" data-lean="group" data-n="${g}" aria-pressed="${g === group}">${NAMES[g]}</button>`).join('')}</div>
      <div class="wallgrid">${scenes.wallOf(group, null).map((s, i) => { const id = scenes.idAt(group, null, i), n = stars(tool, id), used = best(tool, id); return `<button class="card" data-lean="open" data-n="${id}" aria-label="${s.name}，${scenes.sight(s)}。标准 ${par(tool, id)} 件，${used ? `你最少用过 ${used} 件，${n} 颗星` : '还没过关'}">${scenes.svg(s)}<span class="cap">${s.name}</span><span class="stars${n ? '' : ' none'}">${starText(n)}</span></button>`; }).join('')}</div>`;
  }
  function buildHTML() {
    const p = par(st.tool, st.id);
    return `<header class="bar"><button class="btn" data-lean="list">返回</button><h1 tabindex="-1">${TOOLS[st.tool].name}，标准 ${p} 件</h1><button class="btn" data-lean="wall">图墙</button></header>
      <button class="target" data-lean="zoom" aria-label="要造的是 ${scene().name}，${scenes.sight(scene())}，铺到台面上对照">${scenes.svg(scene())}<span><small class="live"></small><strong>${title()}</strong><span class="like"><i><b></b><u style="left:${line(st.tool, st.id)}%"></u></i><em></em></span></span></button>
      <div class="editor"></div>
      <div class="finish hints"><button class="btn" data-lean="hint">提示</button><button class="btn" data-lean="peak" hidden></button><button class="btn main seal" data-lean="done"></button></div>`;
  }
  const rate = d => { const n = count(d); return `用了 ${n} 件 ${starText(starsOf(n, par(st.tool, st.id)))}`; };
  /* 像几成随拖随变；认没认出要比九幅图，停手片刻再算。 */
  let frame = 0, timer = 0;
  function preview(d) {
    cancelAnimationFrame(frame);
    const mine = st;
    frame = requestAnimationFrame(() => {
      const el = ctx.app.querySelector('.like');
      if (!el || st !== mine) return;
      const like = count(d) ? G.ai.likeness(st.tool, d, scene()) : 0, goal = line(st.tool, st.id);
      el.querySelector('b').style.width = like * 100 + '%';
      el.querySelector('em').textContent = `像 ${percent(like)}，要 ${goal}%`;
      el.classList.toggle('on', like * 100 >= goal);
    });
  }
  function changed() {
    const el = ctx.app.querySelector('.live'), b = ctx.app.querySelector('.seal'), d = st.draft;
    const say = (text, on) => { b.setAttribute('aria-disabled', String(!on)); b.textContent = text; };
    clearTimeout(timer);
    const back = ctx.app.querySelector('[data-lean="peak"]'), high = st.peak ? likeOf(st.tool, st.id, st.peak) : 0;
    back.hidden = high - likeOf(st.tool, st.id, d) < WORSE;
    back.textContent = `回到 ${percent(high)}`; back.setAttribute('aria-label', `回到这次最像的样子，像 ${percent(high)}`);
    if (!count(d)) { el.textContent = '拖一件上来，边拖边看像不像'; return say('至少放一件', false); }
    say(rate(d), false);
    timer = setTimeout(() => {
      if (!el.isConnected || st.draft !== d) return;
      const r = check(st.tool, st.id, d), at = spot().at, wall = scenes.wallOf(st.group, null);
      el.innerHTML = READERS.map((by, k) => { const hit = r.seen[k] === at; return `<span class="${hit ? 'hit' : 'miss'}">${SEATS[by]} ${hit ? '✓ 认出' : `✗ ${wall[r.seen[k]].name}`}</span>`; }).join('');
      if (r.pass) return say(`过关，${rate(d)}`, true);
      say(r.close ? '还要两台都认出' : `${count(d)} 件，还不够像`, false);
    }, WAIT);
  }
  /* ---------- 提示，分三级 ---------- */
  const nameOf = (tool, i, s) => G.tools.formOf(TOOLS[tool].kinds[i], { s }).name;
  const partsText = (tool, id) => { const n = new Map(); G.pars[tool][id][1].forEach(([i, , , , s]) => { const k = nameOf(tool, i, s); n.set(k, (n.get(k) || 0) + 1); }); return [...n].map(([k, c]) => (c > 1 ? `${k} ${c} 件` : k)).join('、'); };
  const lendAt = () => LEND_AT + st.lent * LEND_GAP;
  function hintHTML() {
    const { tool, draft: d } = st, s = scene(), n = count(d), like = likeOf(tool, st.id, d), high = st.peak ? likeOf(tool, st.id, st.peak) : 0, mark = z => `<i class="spotcell" style="left:${z % 3 * 100 / 3}%;top:${Math.floor(z / 3) * 100 / 3}%" aria-hidden="true"></i>`;
    const w = n ? G.words.worst(tool, d, s) : null, passed = n && check(tool, st.id, d).pass, big = G.words.covers(tool, d, s)[0];
    const first = !n ? `台面还空着。${big ? `先造最占地方的${big.name}。` : ''}` : passed ? '已经过关了，可以直接交，也可以试试再省一件。' : `框住的${G.pieces.PLACES[w.zone]}格丢分最多，${w.stray ? '有摆偏或多出来的东西' : `还缺${w.part || '东西'}`}。${G.words.advice(tool, d, s)}`;
    const more = left => `再动 ${left} 步还没过，`;
    return `<header class="bar"><h2>提示</h2><button class="btn" data-close>收起</button></header>
      ${n ? `<div class="pair"><figure><div class="spotted">${G.pieces.html(tool, d)}${passed ? '' : mark(w.zone)}</div><figcaption>现在像 ${percent(like)}</figcaption></figure><figure><div class="spotted">${scenes.svg(s)}${passed ? '' : mark(w.zone)}</div><figcaption>${s.name}，要 ${line(tool, st.id)}%</figcaption></figure></div>` : ''}
      <ol class="tiers"><li>${first}</li>
      <li${st.tries < NAME_AT ? ' class="locked"' : ''}>${st.tries < NAME_AT ? `${more(NAME_AT - st.tries)}就告诉你标准用了哪几件。` : `标准用的是${partsText(tool, st.id)}。换别的摆法也能过。`}</li>
      <li${st.tries < lendAt() ? ' class="locked"' : ''}>${st.tries < lendAt() ? `${more(lendAt() - st.tries)}可以让电脑替你摆${st.lent ? '下一件' : '一件'}。` : '照标准替你摆好一件，不合意能撤销。<button class="btn" data-hint="lend">替我摆一件</button>'}</li></ol>
      ${high - like >= WORSE ? `<button class="btn wide" data-hint="peak">回到这次最像的样子，像 ${percent(high)}</button>` : ''}`;
  }
  function openHint() { ctx.hint.innerHTML = hintHTML(); if (!ctx.hint.open) ctx.hint.showModal(); }
  function hintClick(b) {
    ctx.hint.close();
    if (b.dataset.hint === 'peak') return restore();
    if (b.dataset.hint !== 'lend') return;
    const o = lend(st.tool, st.id, st.draft); if (!o) return;
    const gone = !o.data[o.i], name = nameOf(st.tool, o.i, (o.data[o.i] || st.draft[o.i]).s);
    st.lent++; push(o.data);
    ctx.toast(gone ? `标准的几件都到位了，收走了多余的${name}` : `${name}摆好了，不合意就撤销`);
  }
  function restore() { if (st.peak) push(st.peak); }

  function overHTML() {
    const { tool, id, draft } = st, n = count(draft), p = par(tool, id), got = starsOf(n, p), r = check(tool, id, draft), old = st.was;
    const say = n < p ? `比电脑的省法还少 ${p - n} 件` : n === p ? '和电脑的省法一样少' : `电脑只用了 ${p} 件`;
    return `<header class="bar"><button class="btn" data-lean="list">返回</button><h1 tabindex="-1">过关</h1><button class="btn" data-act="home">首页</button></header>
      <p class="medal" role="img" aria-label="${got} 颗星">${starText(got)}</p>
      <p class="lead">${n} 件${TOOLS[tool].name}，${say}</p>
      <div class="toured"><div class="pair"><figure>${G.pieces.html(tool, draft)}<figcaption>你的作品，像 ${percent(r.like)}</figcaption></figure><figure>${scenes.svg(scene())}<figcaption>${scene().name}</figcaption></figure></div>${ctx.tour('lean')}</div>
      ${old && old <= n ? `<p class="note">你最少用过 ${old} 件，成绩不变。</p>` : ''}
      <details class="hintbox"><summary>看看电脑的省法，${p} 件</summary><div class="pair"><figure>${G.pieces.html(tool, solution(tool, id))}<figcaption>像 ${percent(check(tool, id, solution(tool, id)).like)}</figcaption></figure><p class="note">电脑不求好看，只试出哪几件摆在哪儿最像。</p></div></details>
      ${st.lent ? `<p class="note">这件里电脑替你摆过 ${st.lent} 次。</p>` : ''}
      ${st.day ? `<p class="note">${G.daily.name(st.day)}的极简题已过关，最少用过 ${dayBest(st.day)} 件。</p>` : ''}
      <div class="stack foot">${st.day ? '<button class="btn" data-lean="tellday">复制今日成绩</button>' : ''}<button class="btn main" data-lean="${got < 3 ? 'again' : 'next'}">${got < 3 ? '拿回来再省一件' : '下一幅'}</button><div class="row"><button class="btn" data-lean="tell">给朋友猜</button>${got < 3 ? '<button class="btn" data-lean="next">下一幅</button>' : '<button class="btn" data-lean="again">再改改</button>'}</div></div>`;
  }
  function render() {
    ctx.app.className = { list: 'lean list', build: 'build lean', over: 'reveal lean' }[st.view];
    ctx.app.innerHTML = { list: listHTML, build: buildHTML, over: overHTML }[st.view]();
    if (st.view !== 'build') return;
    G.editor.mount({
      el: ctx.app.querySelector('.editor'), tool: st.tool, toast: ctx.toast, blocked: ctx.blocked, preview, changed,
      draft: () => st.draft, canUndo: () => st.history.length > 0,
      edit: op => { const r = TOOLS[st.tool].edit(st.draft, op); if (r.error) return r.error; st.tries++; push(r.data); if ((st.tries === NAME_AT || st.tries === lendAt()) && !check(st.tool, st.id, st.draft).pass) ctx.toast('还没过？点“提示”，又多了一条'); return null; },
      undo: () => { if (st.history.length) keep(st.history[st.history.length - 1], st.history.slice(0, -1)); }
    });
  }

  function keep(draft, history) {
    Object.assign(st, { draft, history, peak: better(st.tool, st.id, st.peak, count(draft) ? draft : null) });
    const { tool, id, day, peak, tries, lent } = st;
    book.now = { tool, id, draft, history, day, peak, tries, lent }; save(); G.editor.patch();
  }
  const push = draft => keep(draft, st.history.concat([st.draft]).slice(-HISTORY));

  /* ---------- 点按 ---------- */
  const go = patch => { st = Object.assign({}, st, patch); ctx.redraw(); };
  function open(tool, id, w, day = null) {
    if (!usable) ctx.warn();
    go({ view: 'build', tool, id, group: scenes.spotOf(id).group, draft: w ? w.draft : TOOLS[tool].empty(), history: w ? w.history : [], peak: (w && w.peak) || (w && count(w.draft) ? w.draft : null), tries: (w && w.tries) || 0, lent: (w && w.lent) || 0, day: dayOf(tool, id, day) });
  }
  /* 从这幅往后，找第一幅还没拿满三颗星的；都满了就按顺序来。 */
  function following() {
    const n = scenes.ALL.length, order = Array.from({ length: n - 1 }, (_, k) => (st.id + k + 1) % n);
    const id = order.find(i => stars(st.tool, i) < 3);
    return id === undefined ? order[0] : id;
  }
  function click(b) {
    const v = b.dataset.lean, n = +b.dataset.n, { now } = book;
    const refocus = () => { render(); ctx.app.querySelector(`[data-lean="${v}"][data-n="${n}"]`).focus({ preventScroll: true }); };
    if (v === 'tool') { st.tool = n; return refocus(); }
    if (v === 'group') { st.group = n; return refocus(); }
    if (v === 'list') return go({ view: 'list' });
    if (v === 'resume') return open(now.tool, now.id, now, now.day);
    if (v === 'day') return openDay();
    if (v === 'open') return open(st.tool, n, now && now.id === n && now.tool === st.tool ? now : null, now && now.id === n ? now.day : null);
    if (v === 'wall' || v === 'zoom') return ctx.wallAt(v === 'zoom' ? spot().at : null);
    if (v === 'hint') return openHint();
    if (v === 'peak') return restore();
    if (v === 'next') return open(st.tool, following(), null);
    if (v === 'again') return open(st.tool, st.id, { draft: st.draft, history: [] }, st.day);
    if (v === 'done') {
      const miss = TOOLS[st.tool].missing(st.draft), r = check(st.tool, st.id, st.draft);
      if (miss) return ctx.toast(miss);
      if (!r.close) return ctx.toast(`现在像 ${percent(r.like)}，过关要 ${line(st.tool, st.id)}%`);
      if (!r.pass) return ctx.toast('还要让乙和丙都认出来');
      const was = best(st.tool, st.id), used = count(st.draft);
      if (!was || used < was) book.best[slot(st.tool, st.id)] = used;
      if (st.day) noteDay(st.day, used);
      book.now = null; save();
      return go({ view: 'over', was });
    }
    if (v === 'tellday') { const q = today(st.day); return ctx.give(b, `九格造景局 ${G.daily.name(st.day)}极简\n${q.text}，我用了 ${q.used} 件 ${starText(q.stars)}，标准 ${q.par} 件${st.lent ? `，请电脑摆过 ${st.lent} 次` : ''}\n${G.link.lean(st.day)}`); }
    if (v === 'tell') {
      const { group, at } = spot(), used = count(st.draft), r = check(st.tool, st.id, st.draft), wall = scenes.wallOf(group, null);
      ctx.card({
        o: { tool: st.tool, data: st.draft, wall, target: at, maker: '我', lean: { used, par: par(st.tool, st.id), stars: starsOf(used, par(st.tool, st.id)) }, lines: READERS.map((by, k) => ({ hit: r.seen[k] === at, text: `电脑${SEATS[by]}${r.seen[k] === at ? '认出来了' : `认成${wall[r.seen[k]].name}`}` })) },
        say: `我只用 ${used} 件${TOOLS[st.tool].name}造了一幅景，猜猜是哪幅？`,
        link: G.link.puzzle({ group, deck: null, tool: st.tool, data: st.draft, target: at, bot: false })
      });
    }
  }
  /* 打开某天的极简题。手上正造着的若就是这题，接着造；若是别的，动手之后才会换掉。 */
  function openDay(d = G.daily.today()) {
    const { tool, id } = G.daily.lean(d), { now } = book;
    open(tool, id, now && now.tool === tool && now.id === id ? now : null, d);
  }
  /* 过关页逐样对照用的那件。 */
  const shown = () => ({ tool: st.tool, data: st.draft, scene: scene() });
  /* 图墙要知道现在看的是哪组、哪幅是目标。 */
  const wall = () => scenes.wallOf(st.group, null), goal = () => (st.view === 'build' ? spot().at : -1), groupName = () => NAMES[st.group];
  G.lean = { KEY, KINDS, begin, render, click, hint: hintClick, lend, better, today, openDay, dayOf, wall, goal, groupName, shown, check, solution, starsOf };
})(globalThis);
