/* 流程层：首页、教学入口、传机、造景、猜图、揭晓、总榜。局面只经 rules.apply 改动，私密画面只读 rules.view。 */
(function () {
  'use strict';
  const { rules, tools, scenes, store, pieces, editor, ai, lesson } = globalThis.JG;
  const { ROUNDS, SEATS, coord } = rules;
  const { TOOLS } = tools;
  const GROUP_NAMES = ['第一组', '第二组', '混编'], FIXED = scenes.groups.length, MIXED = scenes.MIXED;
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const BOT_PAUSE = 500;     // 先让“电脑在动手”画出来，再开始计算
  const PHASE_GUARD = 400;   // 换画面后短暂不收点击，防止连点穿透到新按钮

  let game = store.load();
  let screen = 'home';       // home | lesson | play
  let covered = true;        // 多人同机时私密画面前的遮屏
  const prefs = store.loadPrefs();
  const pref = (key, n, fallback) => (Number.isInteger(prefs[key]) && prefs[key] >= 0 && prefs[key] < n ? prefs[key] : fallback);
  let level = pref('level', ai.LEVELS.length, game ? game.level : 0);
  let choice = pref('choice', GROUP_NAMES.length, game ? game.group : 0);   // 下一局用哪组图
  let browsing = 0;          // 在首页翻看的是哪组图
  let botTimer;
  let of = null;             // 正在猜哪一席的作品
  let guardUntil = 0;
  let warned = false;

  /* ---------- 小工具 ---------- */
  let toastTimer;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 2200);
  }
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  /* 对局中只认这一局的图墙，首页上是正在翻看的那组。 */
  const wall = () => (screen === 'play' && game ? scenes.wallOf(game.group, game.deck) : scenes.groups[screen === 'lesson' ? 0 : browsing]);
  const remember = () => store.savePrefs({ level, choice, learned: prefs.learned });
  const title = i => `<span class="coord">${coord(i)}</span>${wall()[i].name}`;
  const sight = i => '画面有' + wall()[i].things.split(' ').join('、');   // 只念看得见的东西
  const scored = () => game.mode !== 'solo';
  const passing = () => game.mode === 'duo' || game.mode === 'trio';   // 需要传机
  const name = i => (i === 0 && (screen === 'lesson' || game.mode === 'versus') ? '你' : SEATS[i]);
  const eyeOf = seat => ai.eyeOf(seat, game.level);
  const isPrivate = () => screen === 'play' && !!game && passing() && !rules.botTurn(game) && (game.phase === 'build' || game.phase === 'guess');
  const mine = () => rules.view(game, game.seat);
  const work = w => pieces.html(w.tool, w.data);

  function persist() {
    if (!store.save(game) && !warned) {
      warned = true;
      toast('存储不可用，本局无法续玩');
    }
  }
  function show(name) {
    screen = name;
    toastEl.classList.remove('on');
    guardUntil = performance.now() + PHASE_GUARD;
    render();
    scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) h.focus({ preventScroll: true });
  }
  function start(seed, mode, group, deck) {
    game = rules.newGame({ seed, mode, level, group, deck, id: Math.max(Date.now(), game ? game.id + 1 : 0) });
    persist();
    enter();
  }
  function enter() {
    covered = true; of = null; show('play');
    clearTimeout(botTimer);
    if (rules.botTurn(game)) botTimer = setTimeout(runBots, BOT_PAUSE, game.id);
  }
  /* 让电脑一直走到轮到真人或揭晓。电脑只拿到自己的席位副本和公开图墙。 */
  function runBots(id) {
    if (screen !== 'play' || game.id !== id) return;
    while (rules.botTurn(game)) {
      const move = ai.move(rules.view(game, game.seat), wall(), rules.lotOf(game, game.round, game.seat));
      const r = rules.apply(game, Object.assign({ id: game.id, seat: game.seat, seq: game.seq }, move));
      if (!r.ok) throw new Error('电脑的动作被裁判拒绝：' + r.error);
      game = r.state;
    }
    persist();
    enter();
  }
  /* 发起动作时记下的 seq 一起交给裁判，连点和旧按钮只会生效一次。 */
  function act(action, seq) {
    const was = game;
    const r = rules.apply(game, Object.assign({ id: game.id, seat: game.seat, seq: seq === undefined ? game.seq : seq }, action));
    if (!r.ok) return r.error;
    game = r.state;
    persist();
    if (was.phase !== game.phase || was.seat !== game.seat || was.round !== game.round) enter();
    return null;
  }

  /* ---------- 对话框 ---------- */
  function makeDialog(id, label) {
    const d = document.createElement('dialog');
    d.id = id;
    d.setAttribute('aria-label', label);
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    /* 关掉就清空，私密内容不留在页面里。 */
    d.addEventListener('close', () => { if (!d.open) d.innerHTML = ''; });
    return d;
  }
  const askEl = makeDialog('ask', '请确认');
  const wallEl = makeDialog('wall', '图墙');
  const whyEl = makeDialog('why', '电脑的比对过程');
  whyEl.addEventListener('click', e => { if (e.target.closest('[data-close]')) whyEl.close(); });

  /* 猜图时的大图：同一位置来回翻看作品与候选图，看中了再选。 */
  const bigEl = makeDialog('big', '放大对比');
  let big = null;            // { at, piece }
  function drawBig() {
    const v = mine(), w = v.works[of], { at, piece } = big;
    bigEl.innerHTML = `<header class="bar"><h2 aria-live="polite">${piece ? '封存的作品' : title(at)}</h2><button class="btn" data-big="close">收起</button></header>
      <button class="flip" data-big="flip" aria-label="${piece ? pieces.label(w.tool, w.data) : `${coord(at)} ${wall()[at].name}，${sight(at)}`}。点一下翻到${piece ? '候选图' : '作品'}">${piece ? work(w) : scenes.svg(wall()[at])}</button>
      <div class="row" role="group" aria-label="看哪一张"><button class="btn" data-big="piece" aria-pressed="${piece}">作品</button><button class="btn" data-big="scene" aria-pressed="${!piece}">${coord(at)} ${wall()[at].name}</button></div>
      <div class="row three"><button class="btn" data-big="prev">上一幅</button><button class="btn" data-big="pick">${v.picks[of] === at ? `已选 ${coord(at)}` : `选 ${coord(at)}`}</button><button class="btn" data-big="next">下一幅</button></div>`;
  }
  function openBig(piece) {
    const at = mine().picks[of];
    big = { at: at === null ? 0 : at, piece };
    drawBig();
    bigEl.showModal();
  }
  bigEl.addEventListener('click', e => {
    const b = e.target.closest('[data-big]');
    if (!b) return;
    const v = b.dataset.big;
    if (v === 'close') return bigEl.close();
    if (v === 'pick') { act({ type: 'pick', of, at: big.at }); bigEl.close(); return patchGuess(); }
    if (v === 'prev' || v === 'next') big = { at: (big.at + (v === 'next' ? 1 : 8)) % 9, piece: false };
    else big.piece = v === 'flip' ? !big.piece : v === 'piece';
    drawBig();
    bigEl.querySelector(`[data-big="${v}"]`).focus();
  });

  function ask({ head, body = '', yes, no, onYes }) {
    askEl.innerHTML = `<h2>${head}</h2>${body}<div class="row${no ? '' : ' one'}">${no ? `<button class="btn" data-no autofocus>${no}</button>` : ''}<button class="btn main" data-yes>${yes}</button></div>`;
    if (no) askEl.querySelector('[data-no]').onclick = () => askEl.close();
    askEl.querySelector('[data-yes]').onclick = () => { askEl.close(); if (onYes) onYes(); };
    askEl.showModal();
  }
  function openWall(zoom) {
    if (screen !== 'play') browsing = choice === MIXED ? browsing : choice;
    drawWall(zoom);
    if (!wallEl.open) wallEl.showModal();
  }
  function drawWall(zoom) {
    const goal = screen === 'play' && game.phase === 'build' && !rules.botTurn(game) && !(passing() && covered) ? mine().target : -1;
    const tabs = screen === 'play' ? '' : `<div class="row" role="group" aria-label="翻看哪组图">${GROUP_NAMES.slice(0, FIXED).map((n, i) => `<button class="btn" data-group="${i}" aria-pressed="${i === browsing}">${n}</button>`).join('')}</div>`;
    const head = h => `<header class="bar"><h2>${h}</h2><button class="btn" data-wall="close">收起</button></header>`;
    if (zoom === null) {
      wallEl.innerHTML = head(screen === 'play' ? `图墙，${GROUP_NAMES[game.group]}` : '图墙') + tabs + `<div class="wallgrid">${wall().map((s, i) =>
        `<button class="card${i === goal ? ' mine' : ''}" data-wall="${i}" aria-label="${coord(i)} ${s.name}，${sight(i)}${i === goal ? '，你的目标' : ''}，放大查看">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
        <p class="note">点任意一幅放大。${goal >= 0 ? '深色底的是你这次要造的景。' : ''}</p>`;
    } else {
      wallEl.innerHTML = head(title(zoom)) + `<div class="zoom" role="img" aria-label="${sight(zoom)}">${scenes.svg(wall()[zoom])}</div>
        ${goal < 0 ? '' : `<p class="note">${zoom === goal ? '这是你这次要造的景。' : '对照看看，它和你的目标差在哪里。'}</p>`}
        <div class="row three"><button class="btn" data-wall="${(zoom + 8) % 9}">上一幅</button><button class="btn" data-wall="all">全部</button><button class="btn" data-wall="${(zoom + 1) % 9}">下一幅</button></div>`;
    }
  }
  wallEl.addEventListener('click', e => {
    const g = e.target.closest('[data-group]');
    if (g) { browsing = +g.dataset.group; drawWall(null); return wallEl.querySelector(`[data-group="${browsing}"]`).focus(); }
    const b = e.target.closest('[data-wall]');
    if (!b) return;
    const v = b.dataset.wall;
    if (v === 'close') return wallEl.close();
    const zoomed = !!wallEl.querySelector('.zoom');
    const text = b.textContent;
    drawWall(v === 'all' ? null : +v);
    /* 重绘后把焦点放回对应按钮，键盘可以连续翻看。 */
    const again = zoomed && v !== 'all' && [...wallEl.querySelectorAll('.row button')].find(x => x.textContent === text);
    (again || wallEl.querySelector('.row button:nth-child(2), .card')).focus();
  });

  /* ---------- 画面 ---------- */
  function render() {
    editor.unmount();
    if (screen === 'lesson') return lesson.render();
    if (screen === 'home' || !game) { app.className = 'home'; app.innerHTML = homeHTML(); return; }
    if (isPrivate() && covered) { app.className = 'cover'; app.innerHTML = coverHTML(); return; }
    if (rules.botTurn(game)) { app.className = 'cover'; app.innerHTML = botHTML(); return; }
    app.className = game.phase;
    if (game.phase === 'build') {
      app.innerHTML = buildHTML();
      editor.mount({
        el: app.querySelector('.editor'), tool: mine().tool, toast,
        draft: () => game.draft,
        canUndo: () => game.history.length > 0,
        edit: op => { const e = act({ type: 'edit', edit: op }); if (!e) editor.patch(); return e; },
        undo: () => { if (!act({ type: 'undo' })) editor.patch(); },
        blocked: () => performance.now() < guardUntil,
        changed: patchSeal
      });
    } else if (game.phase === 'guess') { app.innerHTML = guessHTML(); patchGuess(); }
    else if (game.phase === 'reveal') app.innerHTML = scored() ? revealHTML() : compareHTML();
    else app.innerHTML = scored() ? rankHTML() : endHTML();
  }
  const top = h => `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">${h}</h1><button class="btn" data-act="wall">图墙</button></header>`;

  function progress() {
    const round = `第 ${game.round + 1} ${scored() ? '轮' : '件'}`;
    if (!scored()) return round;
    return round + { build: `，轮到${name(game.seat)}造景`, guess: `，轮到${name(game.seat)}猜图`, reveal: '，已揭晓' }[game.phase];
  }
  function homeHTML() {
    const going = game && game.phase !== 'end';
    /* 首页的样张跟着所选的图组换。 */
    const demo = choice === 1 ? [[34, 56, 48, 36, 78, 36, 92, 56], [42, 56, 42, 79, 84, 79, 84, 56]] : [[12, 74, 24, 44, 76, 44, 88, 74], [40, 74, 42, 58, 58, 58, 60, 74]];
    const cords = demo.map((p, i) => ({ t: 'line', c: ['#2f4a86', '#b4502f'][i], w: 3, p }));
    const fresh = !game && !prefs.learned, lead = going || fresh;
    return `<h1 tabindex="-1">九格造景局</h1>
      <p class="lead">用手边的材料造一幅景，让别人从九幅图里认出来。</p>
      <div class="pair hero"><figure>${scenes.svg(scenes.groups[choice === 1 ? 1 : 0][0])}<figcaption>原景</figcaption></figure><figure><div class="work free">${globalThis.JG.shape.draw(cords, 'plain')}</div><figcaption>两条绳</figcaption></figure></div>
      <div class="stack">
        ${going ? `<button class="btn main" data-act="resume">继续，${progress()}</button>` : ''}
        ${fresh ? '<button class="btn main" data-act="lesson">第一次玩，跟着做一轮</button>' : ''}
        <button class="btn${lead ? '' : ' main'}" data-act="versus">一个人，对两台电脑</button>
        <div class="row"><button class="btn" data-act="duo">两人加电脑</button><button class="btn" data-act="trio">三人同机</button></div>
        <div class="row ${fresh ? 'three' : 'four'}">${fresh ? '' : '<button class="btn" data-act="lesson">教学</button>'}<button class="btn" data-act="solo">练习</button><button class="btn" data-act="wall">图墙</button><button class="btn" data-act="help">规则</button></div>
        <div class="level" role="group" aria-label="下一局的图墙" data-kind="choice"><span>用哪组图</span>${GROUP_NAMES.map((n, i) => `<button class="btn" data-choice="${i}" aria-pressed="${i === choice}">${n}</button>`).join('')}</div>
        <div class="level" role="group" aria-label="电脑眼力"><span>电脑眼力</span>${ai.LEVELS.map((n, i) => `<button class="btn" data-level="${i}" aria-pressed="${i === level}">${n}</button>`).join('')}</div>
        ${game && !going ? '<button class="btn" data-act="resume">回看上一局</button>' : ''}
      </div>
      <p class="note levelnote">${levelNote()}</p>`;
  }
  const levelNote = () => (level ? '乙主要看画的上边，丙主要看下边，中间也会扫一眼，很少认错。' : '乙只看画的上边三格，丙只看下边三格。造景时两头都照顾到，才容易被认出来。') + (choice === MIXED ? '混编从两组里挑九幅，每局都不同，总有一对题材相近。' : '') + '图组和眼力从下一局生效。';

  function botHTML() {
    const names = SEATS.filter((_, i) => rules.isBot(game, i)).join('、');
    return `<header class="bar"><button class="btn" data-act="home">首页</button><span class="note">第 ${game.round + 1} / ${ROUNDS} 轮</span></header>
      <div class="mid"><h1 tabindex="-1">${names}在${game.phase === 'build' ? '造景' : '猜图'}</h1><p class="note">电脑只看得到自己的坐标和公开的图墙。</p></div>`;
  }

  function coverHTML() {
    const who = SEATS[game.seat], build = game.phase === 'build';
    return `<header class="bar"><button class="btn" data-act="home">首页</button><span class="note">第 ${game.round + 1} / ${ROUNDS} 轮</span></header>
      <div class="mid"><p class="seal-mark" aria-hidden="true">${who}</p>
      <h1 tabindex="-1">请交给${who}</h1>
      <p class="lead">${build ? `用${TOOLS[mine().tool].name}造一幅景` : '猜另外两件作品造的是哪幅景'}</p>
      <p class="note">${build ? '下一屏有你的秘密坐标，' : '你的猜测要保密到揭晓，'}别让其他人看到。</p></div>
      <button class="btn main" data-act="uncover">我是${who}，打开</button>`;
  }

  function buildHTML() {
    const v = mine(), t = v.target;
    return `${top(scored() ? `${name(v.seat)}，第 ${v.round + 1} 轮` : `第 ${v.round + 1} / ${ROUNDS} 件`)}
      <button class="target" data-act="zoom" aria-label="你的目标 ${coord(t)} ${wall()[t].name}，${sight(t)}，放大查看">${scenes.svg(wall()[t])}<span><small>你抽到的坐标，点开放大</small><strong>${title(t)}</strong><small><b>${TOOLS[v.tool].name}</b>　${TOOLS[v.tool].tip}</small></span></button>
      <div class="editor"></div>
      <button class="btn main seal" data-act="seal"></button>`;
  }
  function patchSeal() {
    const miss = TOOLS[mine().tool].missing(game.draft);
    const b = app.querySelector('.seal');
    b.setAttribute('aria-disabled', String(!!miss));
    b.textContent = miss || '完成这件';
  }

  /* 猜图：上方作品与所选原景并排，下方整墙。 */
  function guessHTML() {
    const v = mine(), others = v.works.filter(w => w.seat !== v.seat);
    if (of === null) of = (others.find(w => v.picks[w.seat] === null) || others[0]).seat;
    return `${top(`${name(v.seat)}来猜`)}
      <div class="row tabs" role="group" aria-label="要猜的作品">${others.map((w, k) => `<button class="btn" data-of="${w.seat}">作品${'一二'[k]}　<span></span></button>`).join('')}</div>
      <div class="pair match"><button class="look" id="piece" data-look="1"></button><button class="look" id="chosen" data-look=""></button></div>
      <p class="lookhint" aria-hidden="true">点上面的图，放大来回比</p>
      <div class="wallgrid picks" role="group" aria-label="九幅候选">${wall().map((s, i) => `<button class="card" data-at="${i}" aria-label="${coord(i)} ${s.name}，${sight(i)}">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
      <button class="btn main" data-act="confirm"></button>`;
  }
  function patchGuess() {
    const v = mine(), at = v.picks[of], w = v.works[of];
    app.querySelectorAll('[data-of]').forEach(b => {
      const p = v.picks[+b.dataset.of];
      b.setAttribute('aria-pressed', String(+b.dataset.of === of));
      b.querySelector('span').textContent = p === null ? '未猜' : coord(p);
    });
    app.querySelectorAll('[data-at]').forEach(b => { b.classList.toggle('mine', +b.dataset.at === at); b.setAttribute('aria-pressed', String(+b.dataset.at === at)); });
    const [piece, chosen] = ['#piece', '#chosen'].map(q => app.querySelector(q));
    piece.innerHTML = work(w);
    piece.setAttribute('aria-label', pieces.label(w.tool, w.data) + '。放大对比');
    chosen.innerHTML = at === null ? '<div class="void">点下面的图<br>放到这里比一比</div>' : scenes.svg(wall()[at]);
    chosen.setAttribute('aria-label', at === null ? '还没选图，逐幅放大对比' : `你选了 ${coord(at)} ${wall()[at].name}，放大对比`);
    const left = v.picks.some((p, i) => p === null && i !== v.seat);
    const b = app.querySelector('[data-act="confirm"]');
    b.setAttribute('aria-disabled', String(at === null));
    b.textContent = at === null ? '选一幅最像的' : left ? `猜 ${coord(at)}，看下一件` : '交出两个猜测';
  }

  /* 揭晓：每件作品下列出谁猜了什么，每一分都有出处。 */
  function verdicts(round, seat) {
    return rules.resultOf(game, round).edges.filter(e => e.of === seat).map(e =>
      `<li class="${e.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${e.hit ? '✓' : '✗'}</b><span>${name(e.by)}猜 ${coord(e.at)} ${wall()[e.at].name}</span><em>${e.hit ? `${name(e.by)}、${name(seat)}各 +1` : '不得分'}</em>${rules.isBot(game, e.by) ? whyHTML(round, seat, e.by) : ''}</li>`).join('');
  }

  /* ---------- 电脑为什么这么猜 ---------- */
  const pct = v => Math.round(v * 100) + '%';
  /* 取整后分不出高下时多给一位小数。 */
  const versusText = (a, b) => (pct(a) === pct(b) ? [a, b].map(v => (v * 100).toFixed(1) + '%') : [pct(a), pct(b)]);
  function reading(round, seat, by) {
    const target = rules.targetsOf(game, round)[seat], tool = rules.toolOf(seat, round), data = game.rounds[round].works[seat];
    return { target, tool, data, eye: eyeOf(by), x: ai.explain(tool, data, wall(), eyeOf(by), target, rules.lotOf(game, round, by) + seat) };
  }
  /* 一句话说清：看的是哪儿，像在哪儿，和谁差多少。 */
  function reason({ tool, eye, x }) {
    const a = x.top, b = x.rival, [p, q] = versusText(a.score, b.score), close = `${wall()[a.at].name} ${p}，${wall()[b.at].name} ${q}`;
    if (x.tie) return `${eye.name}，有几幅分不出高下，抽签选了${wall()[a.at].name}。`;
    if (tool !== 4 && a.score < 0.2) return `${eye.name}，那里几乎没有东西可认，勉强选了${wall()[a.at].name}。`;
    if (tool === 4) return a.shared.length ? `${eye.name}，认出${a.shared.map(i => tools.STAMPS[i]).join('、')}。${close}。` : `${eye.name}，三枚章都对不上，勉强挑了一幅。`;
    return `${eye.name}，${pieces.PLACES[x.zone]}格最说明问题。${close}。`;
  }
  const whyHTML = (round, seat, by) => { const r = reading(round, seat, by); return `<p class="why">${reason(r)}<button class="btn" data-why="${round},${seat},${by}" aria-label="看${name(by)}怎么比对的">比对</button></p>`; };
  function openWhy(round, seat, by) {
    const r = reading(round, seat, by), rows = r.x.list.slice(0, 3);
    if (!rows.some(o => o.at === r.target)) rows.push(r.x.list.find(o => o.at === r.target));
    const lens = r.tool === 4 ? '' : `<i class="lens" style="grid-template-rows:repeat(3,1fr)" aria-hidden="true">${[0, 3, 6].map(z => `<b style="opacity:${(1 - r.eye.zones[z]) * 0.75}"></b>`).join('')}</i>`;
    whyEl.innerHTML = `<header class="bar"><h2>${name(by)}${r.eye.name}</h2><button class="btn" data-close>收起</button></header>
      <div class="pair"><figure class="lensed">${pieces.html(r.tool, r.data)}${lens}<figcaption>${name(seat)}的作品</figcaption></figure><figure class="lensed">${scenes.svg(wall()[r.x.top.at])}${lens}<figcaption>${name(by)}认成${wall()[r.x.top.at].name}</figcaption></figure></div>
      <p>${reason(r)}</p>
      <ol class="sims">${rows.map(o => `<li>${scenes.svg(wall()[o.at])}<span>${title(o.at)}${o.at === r.target ? '<small>正确答案</small>' : ''}<i style="width:${pct(o.score)}"></i></span><b>${(o.score * 100).toFixed(1)}%</b></li>`).join('')}</ol>
      <p class="note">${r.tool === 4 ? `${r.eye.name}的电脑，对${r.eye.key === 'high' ? '日月云山' : '地上的东西'}更上心。` : '暗下去的部分它不看或看得很轻。'}相似度由图形算出，与图名无关。</p>`;
    whyEl.showModal();
  }
  function roundHTML(round) {
    const targets = rules.targetsOf(game, round);
    return game.rounds[round].works.map((data, seat) => `<section class="result">
      <h2>${name(seat)}造的是 ${title(targets[seat])}</h2>
      <div class="pair"><figure>${pieces.html(rules.toolOf(seat, round), data)}</figure><figure>${scenes.svg(wall()[targets[seat]])}</figure></div>
      <ul class="edges">${verdicts(round, seat)}</ul></section>`).join('');
  }
  function revealHTML() {
    const r = rules.resultOf(game, game.round), sum = rules.totals(game);
    return `${top(`第 ${game.round + 1} 轮揭晓`)}
      <table class="score"><thead><tr><th scope="col">席位</th><th scope="col">猜中别人</th><th scope="col">被人猜中</th><th scope="col">本轮</th><th scope="col">累计</th></tr></thead>
      <tbody>${SEATS.map((n, i) => `<tr><th scope="row">${name(i)}${rules.isBot(game, i) ? `<small>${eyeOf(i).name}</small>` : ''}</th><td>${r.guessed[i]}</td><td>${r.read[i]}</td><td><b>+${r.total[i]}</b></td><td>${sum[i]}</td></tr>`).join('')}</tbody></table>
      ${roundHTML(game.round)}
      <button class="btn main" data-act="next" data-seq="${game.seq}">${game.round + 1 < ROUNDS ? `进入第 ${game.round + 2} 轮，材料轮换` : '看总榜'}</button>`;
  }
  function rankHTML() {
    const rank = rules.ranking(rules.totals(game));
    const best = rank.filter(x => x.rank === 1).map(x => name(x.seat));
    return `${top('总榜')}
      <p class="lead">${best.length === 1 ? `${best[0]}胜出` : best.length === SEATS.length ? '三席同分，并列胜出' : `${best.join('、')}并列胜出`}</p>
      <ol class="rank">${rank.map(x => `<li class="${x.rank === 1 ? 'first' : ''}"><span>第 ${x.rank} 名</span><strong>${name(x.seat)}</strong><b>${x.score} 分</b></li>`).join('')}</ol>
      <div class="stack">${game.rounds.map((_, r) => `<details><summary>第 ${r + 1} 轮　${rules.resultOf(game, r).total.map((v, i) => `${name(i)} +${v}`).join('　')}</summary>${roundHTML(r)}</details>`).join('')}</div>
      <div class="stack">${againHTML()}</div>`;
  }

  const otherGroup = () => (game.group === MIXED ? MIXED : (game.group + 1) % FIXED);
  const againHTML = () => `<button class="btn main" data-act="other">${game.group === MIXED ? '再混一组图' : `换${GROUP_NAMES[otherGroup()]}图再来`}</button><button class="btn" data-act="fresh">还用这组图，换坐标</button><button class="btn" data-act="again">同样的图和坐标重玩</button>`;

  /* 单人练习 */
  function compareHTML() {
    const t = rules.targetsOf(game, game.round)[0];
    return `${top(`第 ${game.round + 1} 件已封存`)}
      <p class="lead">${title(t)}</p>
      <div class="pair"><figure>${work(rules.view(game, 0).works[0])}<figcaption>你的作品</figcaption></figure><figure>${scenes.svg(wall()[t])}<figcaption>原景</figcaption></figure></div>
      <div class="result"><h2>电脑会认成什么</h2><ul class="edges">${[1, 2].map(by => { const r = reading(game.round, 0, by), at = r.x.top.at; return `<li class="${r.x.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${r.x.hit ? '✓' : '✗'}</b><span>${SEATS[by]}认成 ${coord(at)} ${wall()[at].name}</span><em>${r.x.hit ? '认出来了' : '认错了'}</em>${whyHTML(game.round, 0, by)}</li>`; }).join('')}</ul></div>
      <button class="btn main" data-act="next" data-seq="${game.seq}">${game.round + 1 < ROUNDS ? `下一件，换${TOOLS[rules.toolOf(0, game.round + 1)].name}` : '看这组作品'}</button>`;
  }
  function endHTML() {
    return `${top('这组作品')}
      <ol class="works">${game.rounds.map((r, i) => { const t = rules.targetsOf(game, i)[0]; return `<li>${pieces.html(rules.toolOf(0, i), r.works[0])}${scenes.svg(wall()[t])}<span>${title(t)}</span></li>`; }).join('')}</ol>
      <div class="stack">${againHTML()}</div>`;
  }

  /* ---------- 点按 ---------- */
  function begin(mode, seed = newSeed(), group = choice, deck = group === MIXED ? scenes.deal(newSeed()) : null) {
    const go = () => start(seed, mode, group, deck);
    if (!game || game.phase === 'end') return go();
    ask({ head: '放弃进行中的这局？', body: `<p>${progress()}。已造好的作品和分数会清掉。</p>`, no: '留着', yes: '开新局', onYes: go });
  }
  const actions = {
    versus: () => begin('versus'),
    duo: () => begin('duo'),
    trio: () => begin('trio'),
    fresh: () => begin(game.mode, undefined, game.group, game.deck),
    other: () => begin(game.mode, undefined, otherGroup()),
    solo: () => begin('solo'),
    lesson: () => {
      prefs.learned = 1; remember();
      lesson.begin({ app, name, reason, title, toast, blocked: () => performance.now() < guardUntil, redraw: () => show('lesson'), play: () => begin('versus') });
      show('lesson');
    },
    again: () => begin(game.mode, game.seed, game.group, game.deck),
    resume: enter,
    home: () => show('home'),
    uncover: () => { covered = false; show('play'); },
    wall: () => openWall(null),
    zoom: () => openWall(mine().target),
    help: () => ask({
      head: '规则', yes: '知道了',
      body: `<ol class="help"><li>每人暗抽一个坐标，用分到的材料造出那幅景。坐标可能重复。</li><li>三件都封存后，轮流猜另外两件造的是哪幅。</li><li>猜中一次，猜的人和造的人各得 1 分。一轮最多 4 分。</li><li>电脑和你一样只看图墙与作品。乙看重画的上边，丙看重下边，揭晓后点“比对”能看它怎么认的。</li><li>材料每轮换手，五轮里每人用遍彩砖、长绳、棍石、积木、印章。总分高者胜，同分并列。</li></ol>`
    }),
    next: b => act({ type: 'next' }, +b.dataset.seq),
    seal: () => {
      const v = mine(), miss = TOOLS[v.tool].missing(game.draft);
      if (miss) return toast(miss);
      ask({ head: '完成这件作品？', body: `${pieces.html(v.tool, v.draft)}<p>封存后不能再改。</p>`, no: '再改改', yes: '封存', onYes: () => act({ type: 'seal' }, v.seq) });
    },
    confirm: () => {
      const v = mine();
      if (v.picks[of] === null) return toast('先在图墙里选一幅');
      const next = v.works.find(w => w.seat !== v.seat && v.picks[w.seat] === null);
      if (next) { of = next.seat; guardUntil = performance.now() + PHASE_GUARD; return patchGuess(); }
      ask({
        head: '交出这两个猜测？', no: '再看看', yes: '交出',
        body: `<div class="pair">${v.works.filter(w => w.seat !== v.seat).map(w => `<figure>${work(w)}<figcaption>${title(v.picks[w.seat])}</figcaption></figure>`).join('')}</div>`,
        onYes: () => act({ type: 'lock' }, v.seq)
      });
    }
  };

  editor.listen(app);
  app.addEventListener('click', e => {
    if (performance.now() < guardUntil || editor.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lesson) return lesson.click(b);
    if (b.dataset.why) return openWhy(...b.dataset.why.split(',').map(Number));
    if (b.dataset.level) {
      level = +b.dataset.level;
      app.querySelectorAll('[data-level]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      app.querySelector('.levelnote').textContent = levelNote();
      return remember();
    }
    if (b.dataset.choice) {
      choice = +b.dataset.choice;
      remember();
      render();
      return app.querySelector(`[data-choice="${choice}"]`).focus({ preventScroll: true });
    }
    if (b.dataset.look !== undefined) return openBig(!!b.dataset.look);
    if (b.dataset.of) { of = +b.dataset.of; return patchGuess(); }
    if (b.dataset.at) { act({ type: 'pick', of, at: +b.dataset.at }); return patchGuess(); }
    if (actions[b.dataset.act]) actions[b.dataset.act](b);
  });

  const closeAll = () => [askEl, wallEl, whyEl, bigEl].forEach(d => { if (d.open) d.close(); d.innerHTML = ''; });
  /* 切到后台或离开页面就遮屏，回来（包括浏览器“后退”恢复的页面）要重新接手。 */
  function conceal() {
    if (!isPrivate() || covered) return;
    closeAll();
    toastEl.classList.remove('on'); toastEl.textContent = '';
    covered = true;
    render();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) conceal(); });
  addEventListener('pagehide', conceal);
  /* 同一局在另一个标签页里走了一步：以存档为准，不拿旧局面去覆盖。 */
  addEventListener('storage', e => {
    if (e.key !== store.KEY) return;
    clearTimeout(botTimer);
    closeAll();
    game = store.load();
    show('home');
    toast('这局在另一个页面有了变动，已换成最新进度');
  });

  render();
  if (!store.isUsable()) { warned = true; toast('存储不可用，本局无法续玩'); }
})();
