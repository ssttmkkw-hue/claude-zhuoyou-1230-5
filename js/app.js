/* 流程层：首页、教学入口、传机、造景、猜图、揭晓、总榜。局面只经 rules.apply 改动，私密画面只读 rules.view。 */
(function () {
  'use strict';
  const { rules, tools, scenes, store, pieces, editor, ai, lesson, summary, record, card, sound, clock, daily, link, puzzle, demo, lean, duel, words, drill } = globalThis.JG;
  const { ROUNDS, LENGTHS, LIMITS, SEATS, coord } = rules;
  const { TOOLS } = tools;
  const GROUP_NAMES = ['第一组', '第二组', '混编', '第三组', '第四组', '第五组'], MIXED = scenes.MIXED, FIXED = scenes.CODES, CHOICES = FIXED.concat(MIXED);   // 名字按图组代号排
  const LENGTH_NAMES = ['五轮', '三轮快局'], TEAM_NAMES = ['各自比分', '合作闯关'], LIMIT_NAMES = ['不限', '1 分钟', '2 分钟', '3 分钟'];
  const HURRY = 15;          // 剩这么多秒时提醒一次
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const BOT_PAUSE = 500, BOT_STEP = { build: 160, guess: 60 };     // 先让“电脑在动手”画出来，再一步一步算，进度看得见
  const PHASE_GUARD = 400;   // 换画面后短暂不收点击，防止连点穿透到新按钮

  let slots = store.load();                 // 对局、练习、每日同题各一份
  let game = slots.play || slots.solo || slots.day;      // 正在进行的那一份
  let screen = 'home';       // home | lesson | puzzle | lean | duel | drill | play
  let covered = true;        // 多人同机时私密画面前的遮屏
  const prefs = store.loadPrefs();
  const pref = (key, n, fallback) => (Number.isInteger(prefs[key]) && prefs[key] >= 0 && prefs[key] < n ? prefs[key] : fallback);
  let level = pref('level', ai.LEVELS.length, game ? game.level : 0);
  let choice = pref('choice', GROUP_NAMES.length, game ? game.group : 0);   // 下一局用哪组图
  let quick = pref('quick', 2, 0);          // 1 是三轮快速局
  let pace = pref('pace', 2, 1);            // 多人同机几轮，另记；传来传去费时间，默认三轮
  let coop = pref('coop', 2, 0);            // 1 是三席合作
  let limit = pref('limit', LIMITS.length, 0);   // 多人同机每件限时，LIMITS 的序号
  let ring = pref('ring', 2, 0);            // 1 是揭晓时出声
  let lens = 0;              // 造景时用谁的视角看，0 是整幅
  let tour = null;           // 揭晓时正逐样对照的那件 { box, key, list, k, timer }
  let browsing = 0;          // 在首页翻看的是哪组图
  let aim = null;            // 练习时自己挑的那幅 { group, at }，null 是每件随机抽
  let botTimer;
  let of = null;             // 正在猜哪一席的作品
  let guardUntil = 0;
  let fresh = false;         // 刚揭晓：三件依次亮相。续玩和刷新时直接摆好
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
  const wall = () => (screen === 'play' && game ? scenes.wallOf(game.group, game.deck, game.brain) : screen === 'puzzle' ? puzzle.wall() : screen === 'lean' ? lean.wall() : screen === 'duel' ? duel.wall() : scenes.wallOf(screen === 'lesson' ? 0 : browsing, null));
  const remember = () => store.savePrefs({ level, choice, quick, pace, coop, limit, ring, learned: prefs.learned, shown: prefs.shown });
  const title = i => `<span class="coord">${coord(i)}</span>${wall()[i].name}`;
  const sight = i => scenes.sight(wall()[i]);   // 只念看得见的东西
  const scored = () => game.mode !== 'solo';
  const passing = () => game.mode === 'duo' || game.mode === 'trio';   // 需要传机
  const name = i => (i === 0 && (screen === 'lesson' || game.mode === 'versus') ? '你' : SEATS[i]);
  const toolAt = (seat, round) => rules.toolOf(seat, round, game.first);
  const eyeOf = seat => ai.eyeOf(seat, game.level, game.brain);
  const isPrivate = () => screen === 'play' && !!game && passing() && !rules.botTurn(game) && (game.phase === 'build' || game.phase === 'guess');
  const mine = () => rules.view(game, game.seat);
  const work = w => pieces.html(w.tool, w.data);

  function persist() {
    slots[store.slotOf(game)] = game;
    record.note(game);
    if (!store.save(game) && !warned) {
      warned = true;
      toast('存储不可用，本局无法续玩');
    }
  }
  function show(name) {
    screen = name;
    if (name !== 'puzzle' && location.hash) history.replaceState(null, '', location.pathname + location.search);   // 离开谜面后，刷新不再回到它
    toastEl.classList.remove('on');
    guardUntil = performance.now() + PHASE_GUARD;
    render();
    scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) h.focus({ preventScroll: true });
  }
  function start(opts) {
    const { draft, ...rest } = opts;   // draft 是带进来接着改的作品
    game = rules.newGame(Object.assign({ level, id: Math.max(Date.now(), ...Object.values(slots).map(s => (s ? s.id + 1 : 0))) }, rest));
    if (draft) game = Object.assign({}, game, { draft });
    persist();
    enter();
    if (game.mode === 'versus' && game.len < ROUNDS) toast(`这局你依次用${kitOf(0, game.len, game.first).join('、')}`);
  }
  function enter() {
    covered = true; of = null; lens = 0; show('play');
    clearTimeout(botTimer);
    if (rules.botTurn(game)) botTimer = setTimeout(runBots, BOT_PAUSE, game.id);
  }
  /* 让电脑一直走到轮到真人或揭晓。电脑只拿到自己的席位副本和公开图墙。
     走到头才写回 game：中途回首页或刷新，就从头再算，结果一样。 */
  function runBots(id, g = game) {
    if (screen !== 'play' || game.id !== id) return;
    const move = ai.move(rules.view(g, g.seat), wall(), rules.lotOf(g, g.round, g.seat));
    const r = rules.apply(g, Object.assign({ id: g.id, seat: g.seat, seq: g.seq }, move));
    if (!r.ok) throw new Error('电脑的动作被裁判拒绝：' + r.error);
    g = r.state;
    if (rules.botTurn(g)) { patchBots(g); botTimer = setTimeout(runBots, BOT_STEP[g.phase], id, g); return; }
    game = g;
    persist();
    fresh = game.phase === 'reveal';
    enter();
  }
  /* 发起动作时记下的 seq 一起交给裁判，连点和旧按钮只会生效一次。 */
  function act(action, seq) {
    const was = game;
    const r = rules.apply(game, Object.assign({ id: game.id, seat: game.seat, seq: seq === undefined ? game.seq : seq }, action));
    if (!r.ok) return r.error;
    game = r.state;
    persist();
    if (was.phase !== game.phase || was.seat !== game.seat || was.round !== game.round) { fresh = game.phase === 'reveal'; enter(); }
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
  whyEl.addEventListener('click', e => { const m = e.target.closest('[data-mend]'); if (m) { const at = m.dataset.mend.split(',').map(Number); whyEl.close(); return mend(...at); } if (e.target.closest('[data-close]')) whyEl.close(); });

  const hintEl = makeDialog('hint', '极简挑战的提示');
  hintEl.addEventListener('click', e => { const b = e.target.closest('button'); if (b) lean.hint(b); });

  /* 猜图时的大图：同一位置来回翻看作品与候选图，看中了再选。 */
  const bigEl = makeDialog('big', '放大对比');
  let big = null;            // { at, piece }
  const bigSource = () => (screen === 'puzzle' ? puzzle.big() : { w: mine().works[of], at: mine().picks[of], choose: at => { act({ type: 'pick', of, at }); patchGuess(); } });
  function drawBig() {
    const { w, at: picked } = bigSource(), { at, piece } = big;
    bigEl.innerHTML = `<header class="bar"><h2 aria-live="polite">${piece ? '封存的作品' : title(at)}</h2><button class="btn" data-big="close">收起</button></header>
      <button class="flip" data-big="flip" aria-label="${piece ? pieces.label(w.tool, w.data) : `${coord(at)} ${wall()[at].name}，${sight(at)}`}。点一下翻到${piece ? '候选图' : '作品'}">${piece ? work(w) : scenes.svg(wall()[at])}</button>
      <div class="row" role="group" aria-label="看哪一张"><button class="btn" data-big="piece" aria-pressed="${piece}">作品</button><button class="btn" data-big="scene" aria-pressed="${!piece}">${coord(at)} ${wall()[at].name}</button></div>
      <div class="row three"><button class="btn" data-big="prev">上一幅</button><button class="btn" data-big="pick">${picked === at ? `已选 ${coord(at)}` : `选 ${coord(at)}`}</button><button class="btn" data-big="next">下一幅</button></div>`;
  }
  function openBig(piece) {
    const { at } = bigSource();
    big = { at: at === null ? 0 : at, piece };
    drawBig();
    bigEl.showModal();
  }
  bigEl.addEventListener('click', e => {
    const b = e.target.closest('[data-big]');
    if (!b) return;
    const v = b.dataset.big;
    if (v === 'close') return bigEl.close();
    if (v === 'pick') { const { at } = big; bigEl.close(); return bigSource().choose(at); }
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
  askEl.addEventListener('click', e => {
    const b = e.target.closest('[data-redemo]');
    if (b) { prefs.shown = 0; remember(); b.textContent = '下次拿到每种材料时各演一遍'; b.disabled = true; }
  });
  /* 对局与极简挑战里只看这一面墙，不能换组；造景时标出目标。 */
  const inside = () => screen === 'play' || screen === 'lean' || screen === 'duel';
  const goalNow = () => (screen === 'lean' ? lean.goal() : screen === 'duel' ? duel.goal() : screen === 'play' && game.phase === 'build' && !rules.botTurn(game) && !(passing() && covered) ? mine().target : -1);
  /* 造景时把原景铺到台面上，同样大小、同样位置，再点一下收起。印章没有台面，仍开弹层放大。 */
  const unpeek = () => { const p = app.querySelector('.peek'); if (p) { p.remove(); app.querySelector('.target').setAttribute('aria-pressed', 'false'); } };
  function peek(b) {
    const stage = app.querySelector('.editor'), board = stage && stage.querySelector('.board'), s = wall()[goalNow()];
    if (!board || !s) return false;
    if (app.querySelector('.peek')) { unpeek(); return true; }
    const el = document.createElement('button');
    el.className = 'peek';
    el.setAttribute('aria-label', `原景，${sight(goalNow())}。点一下回到台面`);
    el.style.cssText = `left:${board.offsetLeft}px;top:${board.offsetTop}px;width:${board.offsetWidth}px;height:${board.offsetHeight}px`;
    el.innerHTML = globalThis.JG.shape.draw(scenes.shapes(s), 'scene', '<path class="guide" d="M33.3 0V100M66.7 0V100M0 33.3H100M0 66.7H100"/>') + '<span>原景，点一下收起</span>';
    stage.appendChild(el);
    b.setAttribute('aria-pressed', 'true');
    return true;
  }
  addEventListener('resize', unpeek);
  app.addEventListener('focusin', e => { if (!e.target.closest('.peek, .target')) unpeek(); });
  function openWall(zoom) {
    if (!inside()) browsing = choice === MIXED ? browsing : choice;
    drawWall(zoom);
    if (!wallEl.open) wallEl.showModal();
  }
  function drawWall(zoom) {
    const goal = goalNow();
    const tabs = inside() ? '' : `<div class="row five" role="group" aria-label="翻看哪组图">${FIXED.map(g => `<button class="btn" data-group="${g}" aria-pressed="${g === browsing}">${GROUP_NAMES[g]}</button>`).join('')}</div>`;
    const head = h => `<header class="bar"><h2>${h}</h2><button class="btn" data-wall="close">收起</button></header>`;
    if (zoom === null) {
      wallEl.innerHTML = head(inside() ? `图墙，${screen === 'lean' ? lean.groupName() : GROUP_NAMES[screen === 'duel' ? duel.group() : game.group]}` : '图墙') + tabs + `<div class="wallgrid">${wall().map((s, i) =>
        `<button class="card${i === goal ? ' mine' : ''}" data-wall="${i}" aria-label="${coord(i)} ${s.name}，${sight(i)}${i === goal ? '，你的目标' : ''}，放大查看">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
        <p class="note">点任意一幅放大。${goal >= 0 ? '深色底的是你这次要造的景。' : ''}</p>`;
    } else {
      wallEl.innerHTML = head(title(zoom)) + `<div class="zoom${screen === 'home' ? ' roomy' : ''}" role="img" aria-label="${sight(zoom)}">${scenes.svg(wall()[zoom])}</div>
        ${goal < 0 ? '' : `<p class="note">${zoom === goal ? '这是你这次要造的景。' : '对照看看，它和你的目标差在哪里。'}</p>`}
        <div class="row three"><button class="btn" data-wall="${(zoom + 8) % 9}">上一幅</button><button class="btn" data-wall="all">全部</button><button class="btn" data-wall="${(zoom + 1) % 9}">下一幅</button></div>
        ${screen === 'home' ? `<div class="stack"><button class="btn" data-practice="${zoom}">练这幅</button></div>` : ''}`;
    }
  }
  wallEl.addEventListener('click', e => {
    const g = e.target.closest('[data-group]');
    if (g) { browsing = +g.dataset.group; drawWall(null); return wallEl.querySelector(`[data-group="${browsing}"]`).focus(); }
    const p = e.target.closest('[data-practice]');
    if (p) { aim = { group: browsing, at: +p.dataset.practice }; wallEl.close(); return openSolo(); }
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
    editor.unmount(); clock.stop(); clearTimeout(leadTimer); if (tour) { clearTimeout(tour.timer); tour = null; }
    if (screen === 'lesson') return lesson.render();
    if (screen === 'puzzle') return puzzle.render();
    if (screen === 'lean') { lean.render(); return patchSide(); }
    if (screen === 'duel') { duel.render(); return patchSide(); }
    if (screen === 'drill') return drill.render();
    if (screen === 'home' || !game) { app.className = 'home'; app.innerHTML = homeHTML(); return; }
    if (isPrivate() && covered) { app.className = 'cover'; app.innerHTML = coverHTML(); return; }
    if (rules.botTurn(game)) { app.className = 'cover'; app.innerHTML = botHTML(); patchBots(game); return; }
    app.className = game.phase + (scored() ? ' scored' : '');
    if (game.phase === 'build') {
      app.innerHTML = buildHTML();
      editor.mount({
        el: app.querySelector('.editor'), tool: mine().tool, toast,
        draft: () => game.draft,
        canUndo: () => game.history.length > 0,
        edit: op => { const e = act({ type: 'edit', edit: op }); if (!e) editor.patch(); return e; },
        undo: () => { if (!act({ type: 'undo' })) editor.patch(); },
        blocked: () => performance.now() < guardUntil,
        hint: text => { app.querySelector('.target .say').textContent = text; },
        changed: () => { patchSeal(); patchLive(); }
      });
      showDemo();
      patchLens();
      patchSide();
      if (game.limit) timed(`${game.id}.${game.round}.${game.seat}`, game.limit, () => !!TOOLS[mine().tool].missing(game.draft), () => act({ type: 'seal' }));
    } else if (game.phase === 'guess') { app.innerHTML = guessHTML(); patchGuess(); }
    else if (game.phase === 'reveal') { app.innerHTML = scored() ? revealHTML() : compareHTML(); app.classList.toggle('unveil', fresh && scored()); if (fresh && scored()) sound.reveal(rules.resultOf(game, game.round).read, still.matches); if (fresh && scored()) tourLead(); fresh = false; }
    else app.innerHTML = scored() ? rankHTML() : endHTML();
  }
  /* 每种材料第一次上手时演一遍；动手就收起，之后不再出现。限时局不演，不占时间。 */
  function showDemo() {
    const tool = mine().tool;
    if ((prefs.shown | 0) & 1 << tool || game.limit || game.draft.some(x => (Array.isArray(x) ? x.length : x !== null))) return;
    const stage = app.querySelector('.editor'), end = () => {
      stage.removeEventListener('pointerdown', end, true); stage.removeEventListener('keydown', end, true); stage.removeEventListener('click', end, true);
      stage.querySelectorAll('.demo').forEach(e => e.remove());
      prefs.shown = (prefs.shown | 0) | 1 << tool; remember();
    };
    stage.querySelector('.board, .slots').insertAdjacentHTML('beforeend', demo.html(tool, still.matches));
    ['pointerdown', 'keydown', 'click'].forEach(k => stage.addEventListener(k, end, true));
  }
  /* 练习时边造边认：够封存了就让两台电脑看一眼，停手片刻再算，不拖慢拖拽。 */
  let liveTimer;
  function patchLive() {
    clearTimeout(liveTimer);
    const el = app.querySelector('.live');
    if (!el) return;
    if (TOOLS[mine().tool].missing(game.draft)) { el.textContent = '造好一点，电脑就边看边认'; return; }
    liveTimer = setTimeout(() => {
      if (!el.isConnected) return;
      const v = mine();
      el.innerHTML = [1, 2].map(by => { const at = ai.rank(v.tool, v.draft, wall(), eyeOf(by), rules.lotOf(game, v.round, by))[0].at, hit = at === v.target; return `<span class="${hit ? 'hit' : 'miss'}">${SEATS[by]} ${hit ? '✓ 认出' : `✗ ${wall()[at].name}`}</span>`; }).join('');
    }, 180);
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  /* 限时：剩十五秒提醒一次；到点时够封存就替他封存，还缺材料就等补齐的那一刻。 */
  function timed(key, limit, lacking, seal) {
    let left = null;
    clock.run(key, limit, sec => {
      const el = app.querySelector('.clock'), was = left;
      left = sec;
      if (!sec && !lacking()) { closeAll(); seal(); return toast('时间到，已经封存'); }
      el.textContent = sec ? `剩 ${clock.show(sec)}` : '时间到，补齐就封存';
      el.classList.toggle('late', sec <= HURRY);
      if (was > HURRY && sec <= HURRY && sec) toast(`还剩 ${sec} 秒`);
    });
  }
  /* 宽屏造景时图墙直接摆在旁边，不用来回开弹层；窄屏不生成。窗口变宽变窄只增减这一块，不动编辑台。 */
  const wide = matchMedia('(min-width: 900px) and (min-height: 560px)');
  function patchSide() {
    const old = app.querySelector('.sidewall'), want = wide.matches && inside() && app.classList.contains('build');
    if (old && !want) old.remove();
    if (old || !want) return;
    const goal = goalNow();
    app.querySelector('.bar').insertAdjacentHTML('afterend', `<aside class="sidewall" aria-label="图墙"><div class="wallgrid">${wall().map((s, i) =>
      `<button class="card${i === goal ? ' mine' : ''}" data-side="${i}" aria-label="${coord(i)} ${s.name}，${sight(i)}${i === goal ? '，你的目标' : ''}，放大查看">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div></aside>`);
  }
  wide.addEventListener('change', patchSide);
  const top = h => `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">${h}</h1><button class="btn" data-act="wall">图墙</button></header>`;

  /* 对局中一直看得见的两样：第几轮，各席累计几分。分数本来就是公开的。 */
  const roundText = () => `第 ${game.round + 1} / ${game.len} 轮`;
  const tallyText = () => `<small class="tally">${game.coop ? `全队猜中 ${rules.team(game).hits} 次` : rules.totals(game).map((v, i) => `${name(i)} ${v}`).join('　')}</small>`;
  function progress(g) {
    const round = `第 ${g.round + 1} 轮`, who = g.mode === 'versus' && !g.seat ? '你' : SEATS[g.seat];
    return round + { build: `，轮到${who}造景`, guess: `，轮到${who}猜图`, reveal: '，已揭晓' }[g.phase];
  }
  function homeHTML() {
    const last = slots.play, going = last && last.phase !== 'end';
    /* 首页的样张跟着所选的图组换。 */
    const [pic, demo] = {
      1: [0, [[34, 56, 48, 36, 78, 36, 92, 56], [42, 56, 42, 79, 84, 79, 84, 56]]],
      3: [1, [[10, 54, 26, 24, 74, 24, 90, 54], [50, 16, 50, 82, 44, 90, 38, 82]]],
      5: [2, [[10, 54, 26, 21, 74, 21, 90, 54, 1], [36, 54, 32, 88, 68, 88, 64, 54]]],
      4: [0, [[48, 72, 46, 19, 68, 19, 79, 72], [77, 71, 90, 67, 93, 54, 86, 46]]]
    }[choice] || [0, [[12, 74, 24, 44, 76, 44, 88, 74], [40, 74, 42, 58, 58, 58, 60, 74]]];
    const cords = TOOLS[1].shapes(demo.map(c => [0, 2, 4, 6].map(k => [c[k], c[k + 1]].concat(k === 0 && c[8] ? 1 : []))));
    const fresh = !last && !slots.solo && !prefs.learned, lead = going || fresh;
    return `<h1 tabindex="-1">九格造景局</h1>
      <p class="lead">用手边的材料造一幅景，让别人从九幅图里认出来。</p>
      <div class="pair hero"><figure>${scenes.svg(scenes.wallOf(choice === MIXED ? 0 : choice, null)[pic])}<figcaption>原景</figcaption></figure><figure><div class="work free">${globalThis.JG.shape.draw(cords, 'plain')}</div><figcaption>两条绳</figcaption></figure></div>
      <div class="stack">
        ${going ? `<button class="btn main" data-act="resume">继续，${progress(last)}</button>` : ''}
        ${fresh ? '<button class="btn main" data-act="lesson">第一次玩，跟着做一轮</button>' : ''}
        <button class="btn${lead ? '' : ' main'}" data-act="versus">一个人，对两台电脑</button>
        <div class="row three modes"><button class="btn" data-act="day">${dayLabel()}</button><button class="btn" data-act="duo">两人加电脑</button><button class="btn" data-act="trio">三人同机</button></div>
        <div class="row ${fresh ? 'five' : 'hexa'}">${fresh ? '' : '<button class="btn" data-act="lesson">教学</button>'}<button class="btn" data-act="solo">练习</button><button class="btn" data-act="lean">极简</button><button class="btn" data-act="duel">对决</button><button class="btn" data-act="wall">图墙</button><button class="btn" data-act="help">规则</button></div>
        <button class="btn options" data-act="options"><span>${GROUP_NAMES[choice]}图，${ai.LEVELS[level]}，${LENGTH_NAMES[quick]}${coop ? '，合作' : ''}</span><b>更改</b></button>
        ${last && !going ? '<button class="btn" data-act="resume">回看上一局</button>' : ''}
      </div>`;
  }
  /* 开局选项收在弹层里，首页小屏也放得下。 */
  const optionsEl = makeDialog('options', '开局选项');
  function drawOptions() {
    const line = (label, key, now, list) => `<div class="level${list.length > 2 ? '' : ' flat'}" role="group" aria-label="${label}"><span>${label}</span><div class="row ${list.length > 5 ? 'three' : list.length > 4 ? 'five' : list.length > 2 ? 'four' : ''}">${list.map(([v, n]) => `<button class="btn" data-${key}="${v}" aria-pressed="${v === now}">${n}</button>`).join('')}</div></div>`;
    optionsEl.innerHTML = `<header class="bar"><h2>开局选项</h2><button class="btn" data-close>收起</button></header>
      ${line('用哪组图', 'choice', choice, CHOICES.map(g => [g, GROUP_NAMES[g]]))}${line('电脑眼力', 'level', level, ai.LEVELS.map((n, i) => [i, n]))}${line('一人几轮', 'quick', quick, LENGTH_NAMES.map((n, i) => [i, n]))}${line('多人几轮', 'pace', pace, LENGTH_NAMES.map((n, i) => [i, n]))}${line('怎么算分', 'coop', coop, TEAM_NAMES.map((n, i) => [i, n]))}${line('多人造景限时', 'limit', limit, LIMIT_NAMES.map((n, i) => [i, n]))}${line('揭晓音效', 'ring', ring, [[0, '关'], [1, '开']])}
      <p class="note levelnote" aria-live="polite">${levelNote()}</p>`;
  }
  optionsEl.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.close !== undefined) return optionsEl.close();
    const [k, v] = Object.entries(b.dataset)[0];
    if (k === 'choice') choice = +v; else if (k === 'level') level = +v; else if (k === 'quick') quick = +v; else if (k === 'pace') pace = +v; else if (k === 'coop') coop = +v; else if (k === 'limit') limit = +v; else { ring = +v; sound.enable(ring); sound.arm(); if (ring) sound.reveal([1, 2, 2], true); }
    remember(); drawOptions();
    optionsEl.querySelector(`[data-${k}="${v}"]`).focus();
  });
  optionsEl.addEventListener('close', () => {
    if (screen !== 'home') return;
    render();
    app.querySelector('.options').focus({ preventScroll: true });
  });
  const levelNote = () => (level ? '乙主要看画的上边，丙主要看下边，中间也会扫一眼，很少认错。' : '乙只看画的上边三格，丙只看下边三格。造景时两头都照顾到，才容易被认出来。那里几乎空着，或头两名难分高下时，才退一步看整幅。') + (choice === MIXED ? '混编从五组里挑九幅，每局都不同，总有一对题材相近。' : '') + '印章不分上下，乙先认天上的，丙先认地上的。' + (quick || pace ? '三轮快局里每人随机轮到三种材料，各人不同，所以一局里五种都可能出现。' : '') + (coop ? '合作时三席一队，猜中一次全队加 1 分，按总分拿星。' : '') + (limit ? '限时只管两人和三人同机，也管同题对决，到点自动封存。' : '') + '这些选择从下一局生效。';

  function botHTML() {
    const n = rules.HUMANS[game.mode], names = SEATS.slice(n).join('、');
    return `<header class="bar"><button class="btn" data-act="home">首页</button><span class="note">${roundText()}</span></header>
      <div class="mid"><div class="busy ${game.phase}" aria-hidden="true">${'<i></i>'.repeat(9)}</div><h1 tabindex="-1">${names}在${game.phase === 'build' ? '造景' : '猜图'}</h1>
      <ul class="turns">${SEATS.map((_, i) => `<li data-turn="${i}">${name(i)}<small></small></li>`).join('')}</ul>
      <p class="note">电脑只看得到自己的坐标和公开的图墙。</p></div>`;
  }
  function patchBots(g) {
    app.querySelectorAll('[data-turn]').forEach(e => {
      const i = +e.dataset.turn, state = i < g.seat ? 'done' : i === g.seat ? 'now' : '';
      e.className = state; e.querySelector('small').textContent = { done: '好了', now: g.phase === 'build' ? '在造' : '在猜', '': '等着' }[state];
    });
  }

  function coverHTML() {
    const who = SEATS[game.seat], build = game.phase === 'build', n = rules.HUMANS[game.mode];
    return `<header class="bar"><button class="btn" data-act="home">首页</button><span class="note">第 ${game.round + 1} / ${game.len} 轮，第 ${game.seat + 1 + (build ? 0 : n)} / ${n * 2} 步${tallyText()}</span></header>
      <div class="mid"><p class="seal-mark" aria-hidden="true">${who}</p>
      <h1 tabindex="-1">请交给${who}</h1>
      <p class="lead">${build ? `用${TOOLS[mine().tool].name}造一幅景` : '猜另外两件作品造的是哪幅景'}</p>
      <p class="note">${build ? '下一屏有你的秘密坐标，' : '你的猜测要保密到揭晓，'}别让其他人看到。${build && !game.round ? `你这局依次用${kitOf(game.seat, game.len, game.first).join('、')}。` : ''}${build && game.limit ? `打开后限时 ${LIMIT_NAMES[LIMITS.indexOf(game.limit)]}。` : ''}</p></div>
      <button class="btn main" data-act="uncover">我是${who}，打开</button>`;
  }

  function buildHTML() {
    const v = mine(), t = v.target;
    return `${top(scored() ? `${passing() ? `${name(v.seat)}，` : ''}${roundText()}${game.limit ? '<small class="clock" role="timer"></small>' : tallyText()}` : `第 ${v.round + 1} / ${game.len} 件`)}
      <button class="target" data-act="zoom" aria-label="你的目标 ${coord(t)} ${wall()[t].name}，${sight(t)}，${v.tool === 4 ? '放大查看' : '铺到台面上对照'}">${scenes.svg(wall()[t])}<span><small${scored() ? '' : ' class="live"'}>${game.goal === null ? '你抽到的坐标' : '你挑的这幅'}，${v.tool === 4 ? '点开放大' : '点图对照'}</small><strong>${title(t)}</strong><small><b>${TOOLS[v.tool].name}</b>　<span class="say">${TOOLS[v.tool].tip}</span></small></span></button>
      <div class="editor"></div>
      ${lenses().length ? '<div class="finish"><button class="btn" data-act="lens"></button>' : ''}<button class="btn main seal" data-act="seal"></button>${lenses().length ? '</div>' : ''}`;
  }
  /* 造景时可以换成电脑的眼睛看：它不看的地方压暗，印章则淡掉它不上心的。只演示眼光，不透露认没认出。 */
  const lenses = () => [1, 2].filter(i => !scored() || rules.isBot(game, i));
  function patchLens() {
    const b = app.querySelector('[data-act="lens"]'), who = lens ? lenses()[lens - 1] : null;
    if (!b) return;
    const eye = who === null ? null : eyeOf(who), board = app.querySelector('.board');
    b.textContent = eye ? `视角：${SEATS[who]}` : '视角：整幅';
    b.setAttribute('aria-pressed', String(!!eye));
    b.setAttribute('aria-label', `${eye ? `${SEATS[who]}的视角，${mine().tool === 4 ? stampLead(eye) : eye.name}` : '看整幅'}。点一下换视角`);
    if (board) {
      board.classList.toggle('lit', !!eye);
      if (eye) [0, 1, 2].forEach(r => board.style.setProperty('--l' + r, (1 - eye.zones[r * 3]) * 0.7));
    }
    app.querySelectorAll('[data-stamp]').forEach(e => e.classList.toggle('faint', !!eye && eye.things(tools.STAMPS[+e.dataset.stamp]) < 1));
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
    return `${top(`${passing() ? `${name(v.seat)}来猜，` : ''}${roundText()}${tallyText()}`)}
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
      `<li class="${e.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${e.hit ? '✓' : '✗'}</b><span>${name(e.by)}猜 ${coord(e.at)} ${wall()[e.at].name}</span><em>${e.hit ? game.coop ? '全队 +1' : `${name(e.by)}、${name(seat)}各 +1` : '不得分'}</em>${rules.isBot(game, e.by) ? whyHTML(round, seat, e.by, e.at) : ''}</li>`).join('');
  }

  /* ---------- 电脑为什么这么猜 ---------- */
  const pct = v => Math.round(v * 100) + '%';
  /* 取整后分不出高下时多给一位小数。 */
  const versusText = (a, b) => (pct(a) === pct(b) ? [a, b].map(v => (v * 100).toFixed(1) + '%') : [pct(a), pct(b)]);
  function reading(round, seat, by) {
    const target = rules.targetsOf(game, round)[seat], tool = toolAt(seat, round), data = game.rounds[round].works[seat];
    return { by, target, tool, data, eye: eyeOf(by), x: ai.explain(tool, data, wall(), eyeOf(by), target, rules.lotOf(game, round, by) + seat) };
  }
  /* 一句话说清：看的是哪儿，像在哪儿，和谁差多少。 */
  const stampLead = eye => (eye.key === 'high' ? '先认天上的章' : '先认地上的章');
  const things = list => list.map(i => tools.STAMPS[i]).join('、');
  /* 印章不看位置，只看对上了哪几枚。 */
  function stampReason(eye, x) {
    const a = x.top, lead = stampLead(eye), pick = `选了${wall()[a.at].name}`, prized = a.shared.filter(i => eye.things(tools.STAMPS[i]) === 1), rest = a.shared.filter(i => !prized.includes(i));
    if (x.second && !x.tie) return `${lead}，有几幅分不出高下，三枚一起看，${pick}。`;
    if (!a.shared.length) return `${lead}，三枚都对不上，勉强${pick}。`;
    if (x.tie) return `${lead}，有几幅分不出高下，抽签${pick}。`;
    if (!prized.length) return `${lead}，一枚也没对上，靠${things(rest)}${pick}。`;
    return `${lead}，对上${things(prized)}${rest.length ? `，另有${things(rest)}` : ''}，${pick}。`;
  }
  function reason({ tool, eye, x }) {
    if (tool === 4) return stampReason(eye, x);
    const a = x.top, b = x.rival, [p, q] = versusText(...x.scores), close = `${wall()[a.at].name} ${p}，${wall()[b.at].name} ${q}`;
    if (x.tie) return `${eye.name}，有几幅分不出高下，抽签选了${wall()[a.at].name}。`;
    if (x.second) return `${eye.name}，${x.second === 'faint' ? '那里几乎没有东西可认' : '前几名难分高下'}，退一步看整幅，选了${wall()[a.at].name}。${close}。`;
    if (a.score < 0.2) return `${eye.name}，那里几乎没有东西可认，勉强选了${wall()[a.at].name}。`;
    const place = pieces.PLACES[x.zone] + '格', part = words.like(tool, x.data, wall()[a.at], x.zone);
    if (tool === 0) return `${eye.name}，${part}${x.hit ? '最' : '更'}贴近${wall()[a.at].name}。${close}。`;
    if (x.hit && part && !words.made(tool, x.data, wall()[a.at], part)) return `${eye.name}，${part}没有造全，但${place}那一截有几分像，猜对了${wall()[a.at].name}。${close}。`;
    return `${eye.name}，${x.hit ? `认出了${place}的${part || '形状'}` : `把${place}看成了${wall()[a.at].name}${part ? `的${part}` : ''}`}。${close}。`;
  }
  /* 认错时再给一句照着改的话：用它的眼光看，正确答案里哪样有了、哪样还缺。 */
  const adviceHTML = r => (r.x.hit ? '' : `<span class="mend">想让${SEATS[r.by]}认出${wall()[r.target].name}：${words.advice(r.tool, r.data, wall()[r.target], r.eye, wall()[r.x.top.at])}</span>`);
  /* at 是当时记下的猜测。旧存档按旧版物象表猜的，重算对不上时不硬给理由。 */
  const whyHTML = (round, seat, by, at) => { const r = reading(round, seat, by); return at !== undefined && r.x.top.at !== at ? '' : `<p class="why"><span>${reason(r)}${scored() ? '' : adviceHTML(r)}</span><button class="btn" data-why="${round},${seat},${by}" aria-label="看${name(by)}怎么比对的">比对</button></p>`; };
  /* ---------- 逐样对照：作品和原景对应的地方一起亮，一样一样过 ---------- */
  const TOUR_STEP = 1700, TOUR_LEAD = 2600;
  let beams = 0;
  function beam(figure, boxes) {
    const old = figure.querySelector('.beam'); if (old) old.remove();
    if (!boxes) return;
    const id = 'beam' + ++beams, rects = extra => boxes.map(b => `<rect x="${b[0]}" y="${b[1]}" width="${b[2] - b[0]}" height="${b[3] - b[1]}" ${extra}/>`).join('');
    figure.insertAdjacentHTML('beforeend', `<svg class="beam" viewBox="0 0 100 100" aria-hidden="true"><mask id="${id}"><rect width="100" height="100" fill="#fff"/>${rects('fill="#000"')}</mask><rect class="shade" width="100" height="100" mask="url(#${id})"/>${rects('class="ring"')}</svg>`);
  }
  /* key 是“轮,席”，或 lean、puzzle，或“duel,轮,谁”：极简过关页、谜面答案页、对决揭晓也用同一套。 */
  function tourHTML(key) { return `<div class="tour"><p>对照作品和原景</p><button class="btn" data-tour="${key}">逐样看</button></div>`; }
  function tourOf(key) {
    if (key === 'lean') return lean.shown();
    if (key === 'puzzle') return puzzle.shown();
    if (key.startsWith('duel')) return duel.shown(...key.split(',').slice(1).map(Number));
    const [round, seat] = key.split(',').map(Number);
    return { tool: toolAt(seat, round), data: game.rounds[round].works[seat], scene: wall()[rules.targetsOf(game, round)[seat]] };
  }
  function tourShow() {
    const { box, list, k, tool, btn, at, who } = tour, s = list[k], all = box.querySelectorAll('figure'), a = all[at[0]], b = all[at[1]], say = box.querySelector('.tour p');
    clearTimeout(tour.timer);
    beam(a, s && s.mine); beam(b, s && s.theirs);
    say.className = !s || s.ok === null || s.half ? '' : s.ok ? 'hit' : 'miss';
    say.textContent = who + (s ? s.text : words.tally(tool, list));
    if (who) btn.setAttribute('aria-pressed', String(!!s));
    btn.textContent = !s ? tour.done : k + 1 < list.length ? `下一样 ${k + 1}/${list.length}` : '看完了';
    if (!s) { tour = null; return; }
    const mine = tour;
    if (mine.auto) mine.timer = setTimeout(() => { if (tour === mine && box.isConnected) { mine.k++; tourShow(); } }, TOUR_STEP);
  }
  const tourStop = () => { if (tour) { tour.k = tour.list.length; tourShow(); } };
  /* 按一下开始自己走；中途再按就改成手动，一下一样。开了减弱动态效果就一直手动。 */
  function tourStart(b, silent) {
    if (tour && tour.btn === b) { tour.auto = false; tour.k++; return tourShow(); }
    tourStop();
    /* at 是作品与原景各在第几张图；一处摆着几个人的作品时，who 说明正在看谁的，走完按钮变回名字。 */
    const { tool, data, scene, at = [0, 1], who } = tourOf(b.dataset.tour), box = b.closest('.toured'), list = words.steps(tool, data, scene);
    if (!silent) box.querySelector('.tour p').setAttribute('aria-live', 'polite');
    tour = { box, tool, list, btn: b, at, who: who ? who + '：' : '', done: who || '再看一遍', k: 0, auto: !still.matches };
    tourShow();
  }
  /* 揭晓亮相之后，第一件自己先走一遍；这期间点了哪儿就不再自动开始。 */
  let leadTimer;
  function tourLead() {
    clearTimeout(leadTimer);
    const b = app.querySelector('[data-tour]');
    if (b && !still.matches) leadTimer = setTimeout(() => { if (b.isConnected && !tour && !document.querySelector('dialog[open]')) tourStart(b, true); }, TOUR_LEAD);
  }
  function openWhy(round, seat, by) {
    const r = reading(round, seat, by), rows = r.x.list.slice(0, 3);
    if (!rows.some(o => o.at === r.target)) rows.push(r.x.list.find(o => o.at === r.target));
    const lens = r.tool === 4 ? '' : `<i class="lens" style="grid-template-rows:repeat(3,1fr)" aria-hidden="true">${[0, 3, 6].map(z => `<b style="opacity:${(1 - r.eye.zones[z]) * 0.75}"></b>`).join('')}</i>`;
    whyEl.innerHTML = `<header class="bar"><h2>${name(by)}${r.tool === 4 ? stampLead(r.eye) : r.eye.name}</h2><button class="btn" data-close>收起</button></header>
      <div class="pair"><figure class="lensed">${pieces.html(r.tool, r.data)}${lens}<figcaption>${name(seat)}的作品</figcaption></figure><figure class="lensed">${scenes.svg(wall()[r.x.top.at])}${lens}<figcaption>${name(by)}认成${wall()[r.x.top.at].name}</figcaption></figure></div>
      <p>${reason(r)}${adviceHTML(r)}</p>
      <ol class="sims">${rows.map(o => `<li>${scenes.svg(wall()[o.at])}<span>${title(o.at)}${o.at === r.target ? '<small>正确答案</small>' : ''}${r.tool === 4 ? `<small class="marks">${o.shared.length ? '对上' + things(o.shared) : '一枚也没对上'}${o.missing.length ? '，缺' + things(o.missing) : ''}</small>` : `${o.whole ? `<small class="marks">按整幅比；只${r.eye.name} ${(o.score * 100).toFixed(1)}%</small>` : ''}<i style="width:${pct((o.whole || o).score)}"></i>`}</span><b>${r.tool === 4 ? `${o.shared.length} 枚` : ((o.whole || o).score * 100).toFixed(1) + '%'}</b></li>`).join('')}</ol>
      <p class="note">${r.tool === 4 ? `印章没有位置，不分上下三格。${name(by)}看重${r.eye.key === 'high' ? '太阳、月亮、星、云、山、雪、炊烟' : '水、树、桥、房屋、灯这些地上的东西'}，别的章只算一点点，看重的对上越多、缺得越少，就越靠前。` : `暗下去的部分它不看或看得很轻。${r.x.second ? '拿不准的几幅改按整幅的相似度排。' : ''}相似度由图形算出，只用来排先后，不是猜对的把握。`}</p>`;
    if (scored() && game.phase === 'reveal' && round === game.round && !r.x.hit && !rules.isBot(game, seat)) whyEl.insertAdjacentHTML('beforeend', `<button class="btn main wide" data-mend="${round},${seat}">改一改，再让电脑认一次</button>`);
    whyEl.showModal();
  }
  function roundHTML(round) {
    const targets = rules.targetsOf(game, round), edges = rules.resultOf(game, round).edges;
    /* 窄屏一次只摆一件，用上面三个按钮换；宽屏三件并排，按钮藏起来。 */
    const tabs = SEATS.map((_, seat) => { const got = edges.filter(e => e.of === seat), n = got.filter(e => e.hit).length; return `<button class="btn" data-turn-to="${seat}" aria-pressed="${!seat}" aria-label="看${name(seat)}的作品，两席里有 ${n} 席认出"><span>${name(seat)}的</span><em aria-hidden="true">${got.map(e => (e.hit ? '✓' : '✗')).join('')}</em></button>`; }).join('');
    return `<div class="row seats" role="group" aria-label="看谁的作品">${tabs}</div><div class="rounds">${game.rounds[round].works.map((data, seat) => `<section class="result toured${seat ? '' : ' on'}">
      <div class="head"><h2>${name(seat)}造的是 ${title(targets[seat])}</h2><button class="btn" data-card="${round},${seat}" aria-label="把${name(seat)}这件发给朋友猜">给朋友猜</button></div>
      <div class="pair"><figure>${pieces.html(toolAt(seat, round), data)}</figure><figure>${scenes.svg(wall()[targets[seat]])}</figure></div>
      ${tourHTML(`${round},${seat}`)}
      <ul class="edges">${verdicts(round, seat)}</ul></section>`).join('')}</div>`;
  }
  /* 换看另一席的作品。正在走的逐样对照先停下。 */
  function turnTo(b) {
    const strip = b.parentNode, k = +b.dataset.turnTo;
    tourStop(); app.classList.remove('unveil');
    [...strip.children].forEach((x, i) => x.setAttribute('aria-pressed', String(i === k)));
    [...strip.nextElementSibling.children].forEach((x, i) => x.classList.toggle('on', i === k));
  }
  /* 一句话点出这轮最值得看的。 */
  function cheer(r) {
    const best = SEATS.map((_, i) => i).filter(i => r.read[i] === 2).map(i => `${name(i)}的${TOOLS[toolAt(i, game.round)].name}`);
    if (best.length === SEATS.length) return '三件作品全被认出来，这轮心有灵犀。';
    if (best.length) return `本轮最佳造景：${best.join('、')}，另外两席都认出来了。`;
    return r.edges.some(e => e.hit) ? '这轮每件作品都有人看走眼。' : '这轮谁也没认出谁，看看大家都想到哪儿去了。';
  }
  /* 合作的进度：一条满分长的条，三个记号是三颗星的位置。 */
  function teamHTML() {
    const t = rules.team(game), over = game.phase === 'end', next = '一二三'[t.stars], now = rules.resultOf(game, game.round).edges.filter(e => e.hit).length;
    return `<section class="team"><p><span>${over ? '' : `全队本轮 +${now}`}<small>${!t.need ? '三颗星都拿到了' : over ? `离第${next}颗星差 ${t.need} 次` : `再中 ${t.need} 次拿到第${next}颗星`}</small></span><strong>${t.hits}<small> / ${t.full}</small></strong></p>
      <div class="gauge" role="img" aria-label="猜中 ${t.hits} 次，满分 ${t.full}，三颗星分别要 ${t.goals.join('、')} 次"><b style="width:${t.hits / t.full * 100}%"></b>${t.goals.map((g, i) => `<i class="${i < t.stars ? 'got' : ''}" style="left:${g / t.full * 100}%">${i < t.stars ? '★' : '☆'}<small>${g}</small></i>`).join('')}</div></section>`;
  }
  function revealHTML() {
    const r = rules.resultOf(game, game.round), sum = rules.totals(game);
    return `${top(`第 ${game.round + 1} 轮揭晓`)}
      ${game.coop ? teamHTML() : `<table class="score"><thead><tr><th scope="col">席位</th><th scope="col">猜中别人</th><th scope="col">被人猜中</th><th scope="col">本轮</th><th scope="col">累计</th></tr></thead>
      <tbody>${SEATS.map((n, i) => `<tr><th scope="row">${name(i)}${rules.isBot(game, i) ? `<small>${eyeOf(i).name}</small>` : ''}</th><td>${r.guessed[i]}</td><td>${r.read[i]}</td><td><b>+${r.total[i]}</b></td><td>${sum[i]}</td></tr>`).join('')}</tbody></table>`}
      <p class="cheer">${cheer(r)}</p>
      ${roundHTML(game.round)}
      <button class="btn main" data-act="next" data-seq="${game.seq}">${game.round + 1 < game.len ? `进入第 ${game.round + 2} 轮${passing() ? '，材料轮换' : `，你换${TOOLS[toolAt(0, game.round + 1)].name}`}` : game.coop ? '看成绩' : '看总榜'}</button>`;
  }
  function rankHTML() {
    const rank = rules.ranking(rules.totals(game));
    const best = rank.filter(x => x.rank === 1).map(x => name(x.seat));
    const stars = game.coop && rules.team(game).stars;
    return game.coop ? `${top('合作成绩')}
      <p class="lead">${['这回没拿到星，再来一局', '拿到一颗星', '拿到两颗星', '三颗星，全拿下'][stars]}</p>
      ${teamHTML()}
      ${tailHTML()}` : `${top('总榜')}
      <p class="lead">${best.length === 1 ? `${best[0]}胜出` : best.length === SEATS.length ? '三席同分，并列胜出' : `${best.join('、')}并列胜出`}</p>
      <ol class="rank">${rank.map(x => `<li class="${x.rank === 1 ? 'first' : ''}"><span>第 ${x.rank} 名</span><strong>${name(x.seat)}</strong><b>${x.score} 分</b></li>`).join('')}</ol>
      ${tailHTML()}`;
  }
  function tailHTML() {
    return `${game.day ? dayResultHTML() : ''}${showHTML()}${SEATS.map((_, i) => (rules.isBot(game, i) ? '' : summaryHTML(i))).join('')}
      ${game.mode === 'versus' ? '<button class="btn" data-act="record">看我的跨局记录</button>' : ''}
      <div class="stack history">${game.rounds.map((_, r) => `<details><summary>第 ${r + 1} 轮　${game.coop ? `全队 +${rules.resultOf(game, r).edges.filter(e => e.hit).length}` : rules.resultOf(game, r).total.map((v, i) => `${name(i)} +${v}`).join('　')}</summary>${roundHTML(r)}</details>`).join('')}</div>
      <div class="stack">${againHTML()}</div>`;
  }

  /* 终局作品展：三件值得回头看的作品。 */
  function showHTML() {
    const list = summary.awards(game, wall()), LABEL = { clear: '最传神', lean: '最省料', puzzling: '最像别的' };
    if (!list.length) return '';
    const say = w => ({ clear: '两席都认出来了', lean: `只用了 ${w.used} ${w.tool === 1 ? '条绳' : '件'}`, puzzling: w.same ? `都看成${wall()[w.at[0]].name}` : `看成${w.at.map(i => wall()[i].name).join('、')}` }[w.key]);
    return `<section class="result show"><h2>本局作品展</h2><ul>${list.map(w => `<li><b>${LABEL[w.key]}</b><button class="look" data-card="${w.round},${w.seat}" aria-label="${LABEL[w.key]}：${name(w.seat)}第 ${w.round + 1} 轮的${wall()[w.target].name}，${say(w)}。发给朋友猜">${work(w)}</button><span>${name(w.seat)}的${wall()[w.target].name}</span><small>${say(w)}</small></li>`).join('')}</ul></section>`;
  }
  /* 小结只说这一局的事实，再给一条下回能照做的建议。 */
  function summaryHTML(seat) {
    const s = summary.of(game, seat), tool = list => list.map(i => TOOLS[i].name).join('、'), lines = [];
    if (s.loved.length) lines.push(`${tool(s.loved)}造得最清楚，另外两席都认出来了。`);
    if (s.lost.length) lines.push(`${tool(s.lost)}没人认出，可以去练习里再造几次。`);
    if (!s.loved.length && !s.lost.length) lines.push('每件作品都恰好被一席认出。');
    lines.push(s.wrong.length ? `猜图 ${s.asked} 次，对 ${s.right} 次。${s.wrong.slice(0, 2).map(w => `${name(w.of)}用${TOOLS[w.tool].name}造的${wall()[w.target].name}，${name(seat)}认成了${wall()[w.at].name}`).join('；')}。` : `猜图 ${s.asked} 次，全对。`);
    const most = s.blind.filter(b => b.count === s.blind[0].count);
    if (most.length > 1) lines.push(`${most.map(b => name(b.seat)).join('、')}除印章外各有 ${most[0].count} 件没认出。造景时切换视角，上下两头都看一遍。`);
    else if (most.length) { const b = most[0], row = eyeOf(b.seat).key === 'high' ? '上边' : '下边'; lines.push(`${name(b.seat)}看${row}，除印章外有 ${b.count} 件没认出。下回把${row}三格造得更像原景。`); }
    return `<section class="result summary"><h2>${name(seat)}的小结</h2><ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul>${s.wrong.length ? (w => `<button class="btn" data-pair="${[w.target, w.at].map(i => scenes.idAt(game.group, game.deck, i))}">辨析${wall()[w.target].name}和${wall()[w.at].name}</button>`)(s.wrong[0]) : ''}</section>`;
  }

  const otherGroup = () => (game.group === MIXED ? MIXED : FIXED[(FIXED.indexOf(game.group) + 1) % FIXED.length]);
  const againHTML = () => game.day ? '<button class="btn main" data-act="versus">打一局平常的</button><button class="btn" data-act="redaily">同题再玩一次，不改成绩</button>' : game.goal !== null ? '<button class="btn main" data-act="solo">换一幅再练</button><button class="btn" data-act="again">还练这幅</button>' : `<button class="btn main" data-act="other">${game.group === MIXED ? '再混一组图' : `换${GROUP_NAMES[otherGroup()]}图再来`}</button><button class="btn" data-act="fresh">还用这组图，换坐标</button><button class="btn" data-act="again">同样的图和坐标重玩</button>`;

  /* 单人练习 */
  function compareHTML() {
    const t = rules.targetsOf(game, game.round)[0];
    return `${top(`第 ${game.round + 1} 件已封存`)}
      <p class="lead">${title(t)}</p>
      <div class="toured"><div class="pair"><figure>${work(rules.view(game, 0).works[0])}<figcaption>你的作品</figcaption></figure><figure>${scenes.svg(wall()[t])}<figcaption>原景</figcaption></figure></div>${tourHTML(`${game.round},0`)}</div>
      <div class="result"><h2>电脑会认成什么</h2><ul class="edges">${[1, 2].map(by => { const r = reading(game.round, 0, by), at = r.x.top.at; return `<li class="${r.x.hit ? 'hit' : 'miss'}"><b aria-hidden="true">${r.x.hit ? '✓' : '✗'}</b><span>${SEATS[by]}认成 ${coord(at)} ${wall()[at].name}</span><em>${r.x.hit ? '认出来了' : '认错了'}</em>${whyHTML(game.round, 0, by)}</li>`; }).join('')}</ul></div>
      <div class="row redo"><button class="btn" data-act="redo" data-seq="${game.seq}">拿回来再改改</button><button class="btn" data-card="${game.round},0">给朋友猜</button></div>
      <button class="btn main" data-act="next" data-seq="${game.seq}">${game.round + 1 < game.len ? `下一件，换${TOOLS[toolAt(0, game.round + 1)].name}` : '看这组作品'}</button>`;
  }
  function endHTML() {
    return `${top('这组作品')}
      <ol class="works">${game.rounds.map((r, i) => { const t = rules.targetsOf(game, i)[0]; return `<li>${pieces.html(toolAt(0, i), r.works[0])}${scenes.svg(wall()[t])}<span>${title(t)}<small>${[1, 2].map(by => `${SEATS[by]}${reading(i, 0, by).x.hit ? '认出' : '认错'}`).join('，')}</small></span></li>`; }).join('')}</ol>
      <div class="stack">${againHTML()}</div>`;
  }

  /* ---------- 点按 ---------- */
  function begin(mode, o = {}) {
    const group = o.group === undefined ? choice : o.group, len = mode === 'solo' ? ROUNDS : o.len || LENGTHS[quick];
    const first = o.first !== undefined ? o.first : len < ROUNDS ? newSeed() % TOOLS.length : 0;
    const go = () => start({
      mode, group, len, first, goal: o.goal === undefined ? null : o.goal, seed: o.seed === undefined ? rules.freshSeed(newSeed(), { mode, len, first }) : o.seed,
      coop: o.coop === undefined ? !!coop : o.coop, limit: o.limit === undefined ? LIMITS[limit] : o.limit,
      deck: group === MIXED ? o.deck || scenes.deal(newSeed()) : null,
      ...(o.day && { day: o.day, level: o.level, brain: o.brain })
    });
    const old = slots.play;
    if (mode === 'solo' || o.day || !old || old.phase === 'end') return go();   // 练习与同题另存，不碰对局
    ask({ head: '放弃进行中的这局？', body: `<p>${progress(old)}。已造好的作品和分数会清掉。</p>`, no: '留着', yes: '开新局', onYes: go });
  }
  /* 没被认出的作品拿到练习里接着改，图墙、眼力、比对方法都与原局相同。原局另存，成绩不动。 */
  function mend(round, seat) {
    const g = game, tool = toolAt(seat, round), draft = g.rounds[round].works[seat];
    start({ mode: 'solo', level: g.level, brain: g.brain, group: g.group, deck: g.deck, len: ROUNDS, first: tool, goal: rules.targetsOf(g, round)[seat], seed: newSeed(), draft });
    toast('在练习里改，原来的成绩不变。改完回首页接着打');
  }
  /* 多人开局先看一眼：几轮，各人会轮到哪些材料。材料按席位和轮次定，本来就公开。 */
  const lobbyEl = makeDialog('lobby', '多人开局');
  const kitOf = (seat, len, first) => Array.from({ length: len }, (_, r) => TOOLS[rules.toolOf(seat, r, first)].name);
  let lobby = null;          // { mode, first }：first 先抽好，开局照用，列出来的才作数
  function openLobby(mode) {
    lobby = { mode, first: newSeed() % TOOLS.length };
    drawLobby();
    lobbyEl.showModal();
  }
  function drawLobby() {
    const { mode, first } = lobby, len = LENGTHS[pace], n = rules.HUMANS[mode];
    lobbyEl.innerHTML = `<header class="bar"><h2>${mode === 'duo' ? '两人加电脑' : '三人同机'}</h2><button class="btn" data-lobby="close">收起</button></header>
      <div class="row" role="group" aria-label="打几轮">${LENGTH_NAMES.map((t, i) => `<button class="btn" data-pace="${i}" aria-pressed="${i === pace}">${t}</button>`).join('')}</div>
      <ul class="kits">${SEATS.map((s, i) => `<li><b>${s}${i < n ? '' : '<small>电脑</small>'}</b><span>${pace ? kitOf(i, len, first).join('、') : `五种都用一遍，从${kitOf(i, 1, 0)[0]}起`}</span></li>`).join('')}</ul>
      <p class="note">一轮要传 ${n * 2} 次手机，${len} 轮共 ${n * 2 * len} 次。${GROUP_NAMES[choice]}图，${TEAM_NAMES[coop]}，造景${limit ? `限时 ${LIMIT_NAMES[limit]}` : '不限时'}，可在首页的开局选项里改。</p>
      <button class="btn main wide" data-lobby="start">开始，先交给甲</button>`;
  }
  lobbyEl.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pace) { pace = +b.dataset.pace; remember(); drawLobby(); return lobbyEl.querySelector(`[data-pace="${pace}"]`).focus(); }
    const { mode, first } = lobby;
    lobbyEl.close();
    if (b.dataset.lobby === 'start') begin(mode, { len: LENGTHS[pace], first: pace ? first : 0 });
  });
  /* 辨析训练：ids 是两幅图在四十五幅里的编号。 */
  function openDrill(ids) {
    drill.begin({ app, redraw: () => show('drill'), again: openDrill, make: id => { const p = scenes.spotOf(id); aim = { group: p.group, at: p.at }; show('home'); openSolo(); } }, ids, newSeed());
    show('drill');
  }
  const soloEl = makeDialog('solo', '练习');
  function openSolo() {
    drawSolo(false);
    soloEl.showModal();
  }
  /* picking 时整个弹层换成图墙，挑一幅就回来选材料。 */
  function drawSolo(picking, group = aim ? aim.group : choice === MIXED ? 0 : choice) {
    if (picking) {
      soloEl.innerHTML = `<header class="bar"><h2>挑一幅来练</h2><button class="btn" data-solo="back">返回</button></header>
        <div class="row five" role="group" aria-label="翻看哪组图">${FIXED.map(g => `<button class="btn" data-tab="${g}" aria-pressed="${g === group}">${GROUP_NAMES[g]}</button>`).join('')}</div>
        <div class="wallgrid">${scenes.wallOf(group, null).map((s, i) => { const on = !!aim && aim.group === group && aim.at === i; return `<button class="card${on ? ' mine' : ''}" data-aim="${group},${i}" aria-pressed="${on}" aria-label="${coord(i)} ${s.name}，${scenes.sight(s)}">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`; }).join('')}</div>
        <div class="stack"><button class="btn" data-solo="any">不挑了，每件随机抽</button></div>`;
      return;
    }
    const s = slots.solo, going = s && s.phase !== 'end', log = record.digest(), weak = log.weak, pic = aim && scenes.wallOf(aim.group, null)[aim.at];
    soloEl.innerHTML = `<header class="bar"><h2>练习</h2><button class="btn" data-solo="close">收起</button></header>
      ${going ? `<div class="stack"><button class="btn main" data-solo="resume">接着练第 ${s.round + 1} 件，${TOOLS[rules.toolOf(0, s.round, s.first)].name}</button></div>` : ''}
      <p class="note">${weak === null ? '五种材料各造一件，看电脑认不认得出。不影响进行中的对局。' : weakText(log)}</p>
      <button class="target aim${pic ? '' : ' plainaim'}" data-solo="goal">${pic ? scenes.svg(pic) : ''}<span><strong>${pic ? pic.name : '每件随机抽一幅'}</strong><small>${pic ? `${GROUP_NAMES[aim.group]}，点这里换一幅` : '点这里自己挑一幅'}</small></span></button>
      <p>${going ? '重新开始，' : ''}先练哪一种？</p>
      <div class="materials">${TOOLS.map((t, i) => `<button class="btn${i === weak ? ' weak' : ''}" data-solo="${i}">${t.name}<small>${t.tip}</small>${i === weak ? '<em>建议先练</em>' : ''}</button>`).join('')}</div>
      <button class="btn" data-solo="record">我的记录</button>`;
  }
  soloEl.addEventListener('click', e => {
    const b = e.target.closest('[data-solo],[data-tab],[data-aim]');
    if (!b) return;
    const v = b.dataset.solo, focus = q => soloEl.querySelector(q).focus();
    if (b.dataset.tab) { drawSolo(true, +b.dataset.tab); return focus(`[data-tab="${b.dataset.tab}"]`); }
    if (v === 'goal') { drawSolo(true); return focus('.mine,.card'); }
    if (b.dataset.aim || v === 'any' || v === 'back') {
      if (b.dataset.aim) { const [group, at] = b.dataset.aim.split(',').map(Number); aim = { group, at }; }
      if (v === 'any') aim = null;
      drawSolo(false); return focus('[data-solo=goal]');
    }
    soloEl.close();
    if (v === 'record') return openRecord();
    if (v === 'resume') { game = slots.solo; enter(); } else if (v !== 'close') begin('solo', Object.assign({ first: +v }, aim ? { group: aim.group, goal: aim.at } : {}));
  });
  /* ---------- 跨局记录 ---------- */
  /* 为什么推荐先练它：跟谁比、比出多少，件数不够的也说一声。 */
  function weakText(r) {
    const few = r.tools.map((x, t) => ({ t, ...x })).filter(x => x.n && x.n < record.ENOUGH).map(x => TOOLS[x.t].name), tail = few.length ? `${few.join('、')}只造过一件，还不作准。` : '';
    if (r.weak === null) return (r.tools.some(x => x.n >= record.ENOUGH) ? '没有明显的弱项。' : '每种材料造过两件后，这里会说该先练哪种。') + tail;
    const w = r.tools[r.weak], rest = r.tools.filter((x, t) => t !== r.weak && x.n >= record.ENOUGH).length;
    return `建议先练${TOOLS[r.weak].name}：${w.asked} 次里认出 ${w.hits} 次，${rest ? '在造过两件以上的材料里最低' : '别的材料还没造够两件，暂时只能比到它'}。${tail}`;
  }
  const recordEl = makeDialog('record', '我的记录');
  function openRecord() {
    const r = record.digest(), pic = id => `<span class="card">${scenes.svg(scenes.ALL[id])}<span class="cap">${scenes.ALL[id].name}</span></span>`;
    recordEl.innerHTML = `<header class="bar"><h2>我的记录</h2><button class="btn" data-close>收起</button></header>
      ${r.any ? `<p class="note">只记一人对局和练习。${r.games ? `最近 ${r.games} 局，${r.wins} 局第一或并列第一。` : ''}</p>
      <h3>最近几件被认出多少</h3>
      <ul class="rates">${r.tools.map((x, t) => `<li><span>${TOOLS[t].name}</span><i><b style="width:${x.n ? pct(x.rate) : 0}"></b></i><em>${x.n ? `${x.n} 件，${x.hits}/${x.asked} 次` : '还没造过'}</em></li>`).join('')}</ul>
      <p>${weakText(r)}</p>
      <h3>你常看混的图</h3>
      ${r.pairs.length ? `<p class="note">最近猜 ${r.asked} 次，对 ${r.right} 次。点一对，先练着分清它们。</p><ul class="mixups">${r.pairs.slice(0, 3).map(p => `<li><button class="btn" data-mix="${p.pair}" aria-label="辨析${p.pair.map(id => scenes.ALL[id].name).join('和')}，看混过 ${p.times} 次">${p.pair.map(pic).join('')}<span><b>去辨析</b><small>看混 ${p.times} 次</small></span></button></li>`).join('')}</ul>` : `<p class="note">${r.asked ? `最近猜 ${r.asked} 次，没有认错。` : '打过对局后才有。'}</p>`}
      <button class="btn" data-wipe>清空记录</button>` : '<p>还没有记录。打一局“一个人，对两台电脑”，或者练一件，这里就会有。</p>'}`;
    if (!recordEl.open) recordEl.showModal();
  }
  recordEl.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mix) { recordEl.close(); return openDrill(b.dataset.mix.split(',').map(Number)); }
    if (b.dataset.wipe !== undefined) return ask({ head: '清空我的记录？', body: '<p>各材料的认出次数、看混的图和同题成绩都会清掉。进行中的对局不受影响。</p>', no: '留着', yes: '清空', onYes: () => { record.clear(); openRecord(); } });
    recordEl.close();
  });
  /* ---------- 作品卡片 ---------- */
  const cardEl = makeDialog('card', '给朋友猜');
  let made = null;           // { o, say, link, answer, url, file }
  /* 对局、练习与极简挑战共用：o 见 card.js，say 是随链接一起复制的那句话。不经服务器打开时扫码也到不了，就不印码。 */
  function showCard({ o, say, link: url }) {
    made = { say, link: url, o: Object.assign({}, o, { link: /^http/.test(location.protocol) ? url : null }) };
    drawCard(false);
    cardEl.showModal();
  }
  function openCard(round, seat) {
    const targets = rules.targetsOf(game, round), solo = !scored(), says = (by, at) => { const hit = at === targets[seat]; return { hit, text: `${name(by)}${hit ? '认出来了' : `认成${wall()[at].name}`}` }; };
    const lines = solo ? [1, 2].map(by => says(by, reading(round, 0, by).x.top.at)) : rules.resultOf(game, round).edges.filter(e => e.of === seat).map(e => says(e.by, e.at));
    const who = solo ? '你' : name(seat), maker = who === '你' ? '我' : rules.isBot(game, seat) ? `电脑${who}` : who;
    const url = link.puzzle({ group: game.group, deck: game.deck, tool: toolAt(seat, round), data: game.rounds[round].works[seat], target: targets[seat], bot: rules.isBot(game, seat) });
    showCard({ link: url, say: `${maker}用${TOOLS[toolAt(seat, round)].name}造了一幅景，猜猜是哪幅？`, o: { tool: toolAt(seat, round), data: game.rounds[round].works[seat], wall: wall(), target: targets[seat], maker, lines: lines.map(l => ({ hit: l.hit, text: who === '你' ? l.text : l.text.replace(/^你/, '我') })) } });
  }
  function drawCard(answer) {
    const url = card.paint(made.o, answer).toDataURL('image/png'), raw = atob(url.split(',')[1]), name = answer ? '九格造景局-揭晓.png' : '九格造景局-猜猜看.png';
    const file = new File([Uint8Array.from(raw, ch => ch.charCodeAt(0))], name, { type: 'image/png' });
    Object.assign(made, { answer, url, file });
    let share = false;
    try { share = !!navigator.canShare && navigator.canShare({ files: [file] }); } catch (e) { /* 不支持就只给保存 */ }
    cardEl.innerHTML = `<header class="bar"><h2>给朋友猜</h2><button class="btn" data-close>收起</button></header>
      <div class="row" role="group" aria-label="画哪一张"><button class="btn" data-face="0" aria-pressed="${!answer}">谜面</button><button class="btn" data-face="1" aria-pressed="${answer}">揭晓</button></div>
      <img src="${url}" width="${card.W}" height="${card.H}" alt="${answer ? `揭晓卡：${made.o.wall[made.o.target].name}，${made.o.lines.map(l => l.text).join('，')}` : `谜面卡：一件${TOOLS[made.o.tool].name}作品和九幅候选图${made.o.link ? '，带二维码' : ''}，没有写答案`}">
      <div class="row${share && !answer ? ' three' : share || !answer ? '' : ' one'}">${answer ? '' : '<button class="btn main" data-link>复制链接</button>'}<button class="btn" data-save>保存图片</button>${share ? '<button class="btn" data-share>分享图片</button>' : ''}</div>
      <p class="note">${answer ? '带着答案，等朋友猜完再发。图片只在本机生成。' : `朋友点开链接${made.o.link ? '或扫图上的码' : ''}就能猜，猜完当场揭晓。图片保存不了就长按。`}</p>`;
  }
  cardEl.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.face) { drawCard(b.dataset.face === '1'); return cardEl.querySelector(`[data-face="${b.dataset.face}"]`).focus(); }
    if (b.dataset.link !== undefined) return give(b, `${made.say}\n${made.link}`);
    if (b.dataset.save !== undefined) { const a = document.createElement('a'); a.href = made.url; a.download = made.file.name; document.body.appendChild(a); a.click(); return a.remove(); }
    if (b.dataset.share !== undefined) return navigator.share({ files: [made.file] }).catch(err => { if (err.name !== 'AbortError') toast('没能分享，改用保存图片'); });
    cardEl.close();
  });
  cardEl.addEventListener('close', () => { if (!cardEl.open) made = null; });
  /* ---------- 复制、谜面链接、每日同题 ---------- */
  /* 弹层会盖住提示条，所以复制成功写在按钮上。剪贴板用不了就摊开来让人自己抄。 */
  async function give(b, text) {
    const was = b.dataset.was || (b.dataset.was = b.textContent);
    try { await navigator.clipboard.writeText(text); } catch (e) {
      return ask({ head: '长按下面的字来复制', body: `<textarea class="copy" readonly rows="5" aria-label="要复制的内容">${text}</textarea>`, yes: '好了' });
    }
    b.textContent = '已复制';
    setTimeout(() => { b.textContent = was; }, 1600);
  }
  function openPuzzle(o) {
    puzzle.begin({
      app, title, reason, toast, give, tour: tourHTML, redraw: () => show('puzzle'),
      make: (tool, p) => begin('solo', { first: tool, group: p.group, goal: p.at })
    }, o);
    show('puzzle');
  }
  const dayEl = makeDialog('day', '每日同题');
  let dayShown = null;
  const dayGame = d => (slots.day && slots.day.day === d ? slots.day : null);
  const dayScore = d => record.digest().days.find(e => e.d === d);
  function dayLabel() {
    const d = daily.today(), e = dayScore(d), g = dayGame(d);
    return e ? `今日 ${e.score} 分` : g && g.phase !== 'end' ? '接着同题' : '今日同题';
  }
  const dayStart = d => begin('versus', daily.setup(d));
  function openDay(d) {
    dayShown = d;
    const g = dayGame(d), going = g && g.phase !== 'end', e = dayScore(d), other = slots.day && slots.day.day !== d && slots.day.phase !== 'end' ? slots.day : null, past = record.digest().days.slice(0, 5);
    dayEl.innerHTML = `<header class="bar"><h2>${daily.name(d)}同题</h2><button class="btn" data-day="close">收起</button></header>
      <p>同一天里，大家的图墙、坐标和材料都一样。对两台粗看的电脑，打三轮，满分 12。</p>
      <p class="note">${e ? `你第一次打了 ${e.score} 分，以这次为准。` : '第一次打完的成绩作数。'}${other && !going ? `${daily.name(other.day)}那局打到第 ${other.round + 1} 轮，开新的会清掉它。` : ''}</p>
      <div class="stack">${going ? `<button class="btn main" data-day="resume">接着打第 ${g.round + 1} 轮</button>` : g ? '<button class="btn main" data-day="resume">看这局的成绩</button>' : ''}${going ? '' : `<button class="btn${g ? '' : ' main'}" data-day="start">${e || g ? '再玩一次，不改成绩' : '开始'}</button>`}</div>
      ${d === daily.today() ? (q => `<h3>今日极简</h3><button class="btn daily" data-day="lean"><b>${q.text}</b><i class="stars${q.used ? '' : ' none'}" role="img" aria-label="${q.used ? `用了 ${q.used} 件，${q.stars} 颗星` : '还没过关'}">${'★'.repeat(q.stars)}${'☆'.repeat(3 - q.stars)}</i></button>`)(lean.today()) : ''}
      ${past.length ? `<h3>最近几天</h3><ul class="days">${past.map(x => `<li><span>${daily.name(x.d)}</span><b>${x.score} 分</b><em>第 ${x.rank} 名</em></li>`).join('')}</ul>` : ''}`;
    if (!dayEl.open) dayEl.showModal();
  }
  dayEl.addEventListener('click', e => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    dayEl.close();
    if (b.dataset.day === 'resume') { game = slots.day; enter(); }
    if (b.dataset.day === 'start') dayStart(dayShown);
    if (b.dataset.day === 'lean') openLean(daily.today());
  });
  function dayResultHTML() {
    const e = dayScore(game.day), again = e && e.k !== String(game.id);
    return `<section class="result"><h2>${daily.name(game.day)}同题，${rules.totals(game)[0]} / 12</h2><p class="note">${again ? `这是再玩，成绩仍是第一次的 ${e.score} 分。` : '成绩已经记下。发给朋友，看谁更高，里面不提图名。'}</p><button class="btn" data-act="tellday">复制成绩</button></section>`;
  }
  /* 极简挑战。带日期就直接开那天的题。 */
  function openLean(d) {
    lean.begin({ app, toast, tour: tourHTML, give, hint: hintEl, card: showCard, wallAt: openWall, blocked: () => performance.now() < guardUntil, redraw: () => show('lean'), warn: () => toast('存储不可用，成绩只在这一次有效') });
    if (d) lean.openDay(d); else show('lean');
  }
  function openDuel() {
    duel.begin({
      app, toast, ask, time: timed, wallAt: openWall, blocked: () => performance.now() < guardUntil, redraw: () => show('duel'), warn: () => toast('存储不可用，本局无法续玩'),
      options: () => ({ name: GROUP_NAMES[choice], limit: LIMITS[limit] }),
      fresh: () => ({ group: choice, deck: choice === MIXED ? scenes.deal(newSeed()) : null, limit: LIMITS[limit], seed: newSeed() })
    });
    show('duel');
  }
  /* 网址里带着谜面、某天的同题或极简就直接打开。看不懂的链接说一声，照常进首页。 */
  function route() {
    const r = link.read(location.hash);
    if (!r) return;
    closeAll();
    if (r.puzzle) return openPuzzle(r.puzzle);
    if (r.lean) return openLean(r.lean);
    show('home');
    if (r.day) openDay(r.day); else toast('链接不完整，请朋友重新复制一次');
  }
  const actions = {
    day: () => openDay(daily.today()),
    redaily: () => dayStart(game.day),
    tellday: b => give(b, daily.report(game, link.day(game.day))),
    record: openRecord,
    versus: () => begin('versus'),
    duo: () => openLobby('duo'),
    trio: () => openLobby('trio'),
    fresh: () => begin(game.mode, { group: game.group, deck: game.deck, len: game.len, coop: game.coop, limit: game.limit }),
    other: () => begin(game.mode, { group: otherGroup(), len: game.len, coop: game.coop, limit: game.limit }),
    solo: openSolo,
    lean: () => openLean(null),
    duel: openDuel,
    options: () => { drawOptions(); optionsEl.showModal(); },
    redo: b => act({ type: 'redo' }, +b.dataset.seq),
    lens: () => { lens = (lens + 1) % (lenses().length + 1); patchLens(); },
    lesson: () => {
      prefs.learned = 1; remember();
      lesson.begin({ app, name, reason, title, toast, blocked: () => performance.now() < guardUntil, redraw: () => show('lesson'), play: () => begin('versus') });
      show('lesson');
    },
    again: () => begin(game.mode, game),
    resume: () => { game = slots.play; enter(); },
    home: () => show('home'),
    uncover: () => { covered = false; show('play'); },
    wall: () => openWall(null),
    zoom: () => openWall(mine().target),
    help: () => ask({
      head: '规则', yes: '知道了',
      body: `<ol class="help"><li>每人暗抽一个坐标，用分到的材料造出那幅景。坐标可能重复。棍石里的四根木棍，每根可长可短，放下后也能改。绳子可以拉弯，变成穿过四个点的弧线；第四点点在起点上，就合拢成一圈。</li><li>三件都封存后，轮流猜另外两件造的是哪幅。</li><li>猜中一次，猜的人和造的人各得 1 分。一轮最多 4 分。</li><li>电脑和你一样只看图墙与作品。乙看重画的上边，丙看重下边，拿不准时才看整幅。揭晓后点“比对”能看它怎么认的。造景时左下角的按钮可以换成它的视角。</li><li>印章没有位置，乙先认太阳、月亮、星、云、山、雪、炊烟，丙先认其余地上的东西。</li><li>材料每轮换手，五轮里每人用遍彩砖、长绳、棍石、积木、印章。三轮快局里每人只轮到其中三种，各人不同，开局时会列出来。多人同机默认打三轮。总分高者胜，同分并列。</li><li>开局选项里可以改成合作：三席一队，猜中一次全队加 1 分，一轮最多 6 分，按总分拿星。</li><li>极简挑战另算：挑一幅图，用尽量少的棍石或积木，造到够像、两台电脑都认得出。卡住了点“提示”，越试给得越多。每天有一题人人相同。</li><li>同题对决也另算：两三个人用同一种材料造同一幅图，两台电脑当评委，每有一台认出得 1 分，最像的再得 1 分。</li></ol><button class="btn redemo" data-redemo>重新演示材料怎么摆</button>`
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
  /* 亮相时点一下任何地方，就直接摆好。 */
  app.addEventListener('pointerdown', e => { clearTimeout(leadTimer); if (!e.target.closest('.peek, .target')) unpeek(); if (app.classList.contains('unveil')) sound.stop(); app.classList.remove('unveil'); });
  sound.enable(ring);
  addEventListener('click', sound.arm, true);
  app.addEventListener('click', e => {
    if (performance.now() < guardUntil || editor.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('peek')) { unpeek(); return app.querySelector('.target').focus({ preventScroll: true }); }
    if (b.matches('.build .target') && peek(b)) return;
    if (b.dataset.tour) return tourStart(b);
    if (b.dataset.turnTo) return turnTo(b);
    if (b.dataset.lesson) return lesson.click(b);
    if (b.dataset.puzzle) return puzzle.click(b);
    if (b.dataset.lean) return lean.click(b);
    if (b.dataset.duel) return duel.click(b);
    if (b.dataset.drill) return drill.click(b);
    if (b.dataset.pair) return openDrill(b.dataset.pair.split(',').map(Number));
    if (b.dataset.card) return openCard(...b.dataset.card.split(',').map(Number));
    if (b.dataset.why) return openWhy(...b.dataset.why.split(',').map(Number));
    if (b.dataset.look !== undefined) return openBig(!!b.dataset.look);
    if (b.dataset.side) return openWall(+b.dataset.side);
    if (b.dataset.of) { of = +b.dataset.of; return patchGuess(); }
    if (b.dataset.at) { act({ type: 'pick', of, at: +b.dataset.at }); return patchGuess(); }
    if (actions[b.dataset.act]) actions[b.dataset.act](b);
  });

  const closeAll = () => [askEl, wallEl, whyEl, bigEl, soloEl, optionsEl, recordEl, cardEl, dayEl, hintEl, lobbyEl].forEach(d => { if (d.open) d.close(); d.innerHTML = ''; });
  /* 切到后台或离开页面就遮屏，回来（包括浏览器“后退”恢复的页面）要重新接手。 */
  function conceal() {
    if (screen === 'duel' ? !duel.conceal() : !isPrivate() || covered) return;
    closeAll();
    toastEl.classList.remove('on'); toastEl.textContent = '';
    if (screen !== 'duel') covered = true;
    render();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { sound.stop(); conceal(); } });
  addEventListener('pagehide', conceal);
  /* 同一局在另一个标签页里走了一步：以存档为准，不拿旧局面去覆盖。 */
  addEventListener('storage', e => {
    if (e.key === duel.KEY && screen === 'duel') { closeAll(); show('home'); return toast('这局在另一个页面有了变动，再进对决就是最新进度'); }
    if (!Object.values(store.KEYS).includes(e.key)) return;
    clearTimeout(botTimer);
    closeAll();
    slots = store.load();
    game = slots.play || slots.solo || slots.day;
    show('home');
    toast('这局在另一个页面有了变动，已换成最新进度');
  });

  render();
  addEventListener('hashchange', route);
  route();
  if (!store.isUsable()) { warned = true; toast('存储不可用，本局无法续玩'); }
})();
