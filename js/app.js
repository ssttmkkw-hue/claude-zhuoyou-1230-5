/* 界面层。所有改动都经 rules.apply，这里只负责显示与手势。 */
(function () {
  'use strict';
  const { rules, scenes, store } = globalThis.JG;
  const { BRICKS, PIECES, coord } = rules;
  const wall = scenes.groups[0];
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const DRAG_START = 9;      // 手指移动超过这个距离才算拖拽
  const PHASE_GUARD = 400;   // 换阶段后短暂不收点击，防止连点穿透到新按钮

  let session = store.load();
  let screen = 'home';
  let tool = null;           // null | 0–5 | 'erase'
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
  const brick = c => `<i class="brick c${c}"><b>${BRICKS[c].mark}</b></i>`;
  const cellLabel = (i, c) => `第 ${Math.floor(i / 3) + 1} 行第 ${i % 3 + 1} 列，${c === null ? '空格' : BRICKS[c].name}`;
  const workLabel = cells => '彩砖作品：' + cells.map(c => c === null ? '空' : BRICKS[c].name).join('、');
  const work = cells => `<div class="work" role="img" aria-label="${workLabel(cells)}">${cells.map(c => c === null ? '<i class="brick"></i>' : brick(c)).join('')}</div>`;
  const title = i => `<span class="coord">${coord(i)}</span>${wall[i].name}`;

  function persist() {
    if (!store.save(session) && !warned) {
      warned = true;
      toast('存储不可用，本局无法续玩');
    }
  }
  function show(name) {
    screen = name;
    guardUntil = performance.now() + PHASE_GUARD;
    render();
    scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) h.focus({ preventScroll: true });
  }
  function start(seed) {
    session = rules.newSession(seed);
    tool = null;
    persist();
    show('play');
  }
  function act(action, seq) {
    const before = session.phase;
    const r = rules.apply(session, Object.assign({ seq: seq === undefined ? session.seq : seq }, action));
    if (!r.ok) return r.error;
    session = r.state;
    persist();
    if (session.phase !== before) { tool = null; show('play'); } else patchBuild();
    return null;
  }

  /* ---------- 对话框 ---------- */
  function makeDialog(id, label) {
    const d = document.createElement('dialog');
    d.id = id;
    d.setAttribute('aria-label', label);
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    return d;
  }
  const askEl = makeDialog('ask', '请确认');
  const wallEl = makeDialog('wall', '图墙');

  function ask({ head, body = '', yes, no, onYes }) {
    askEl.innerHTML = `<h2>${head}</h2>${body}<div class="row"><button class="btn" data-no autofocus>${no}</button><button class="btn main" data-yes>${yes}</button></div>`;
    askEl.querySelector('[data-no]').onclick = () => askEl.close();
    askEl.querySelector('[data-yes]').onclick = () => { askEl.close(); onYes(); };
    askEl.showModal();
  }

  function openWall(zoom) {
    drawWall(zoom);
    if (!wallEl.open) wallEl.showModal();
  }
  function drawWall(zoom) {
    const mine = screen === 'play' && session.phase !== 'end' ? rules.target(session) : -1;
    const head = h => `<header class="bar"><h2>${h}</h2><button class="btn" data-wall="close">收起</button></header>`;
    if (zoom === null) {
      wallEl.innerHTML = head('图墙') + `<div class="wallgrid">${wall.map((s, i) =>
        `<button class="card${i === mine ? ' mine' : ''}" data-wall="${i}" aria-label="${coord(i)} ${s.name}${i === mine ? '，你的目标' : ''}，放大查看">${scenes.svg(s)}<span class="cap"><b>${coord(i)}</b>${s.name}</span></button>`).join('')}</div>
        <p class="note">点任意一幅放大。${mine >= 0 ? '深色底的是你这次要造的景。' : ''}</p>`;
    } else {
      wallEl.innerHTML = head(title(zoom)) + `<div class="zoom">${scenes.svg(wall[zoom])}</div>
        <p class="note">${zoom === mine ? '这是你这次要造的景。' : '对照看看，它和你的目标差在哪里。'}</p>
        <div class="row three"><button class="btn" data-wall="${(zoom + 8) % 9}">上一幅</button><button class="btn" data-wall="all">全部</button><button class="btn" data-wall="${(zoom + 1) % 9}">下一幅</button></div>`;
      if (mine < 0) wallEl.querySelector('.note').remove();
    }
  }
  wallEl.addEventListener('click', e => {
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
    if (screen === 'home' || !session) app.innerHTML = homeHTML();
    else if (session.phase === 'build') { app.innerHTML = buildHTML(); patchBuild(); }
    else if (session.phase === 'compare') app.innerHTML = compareHTML();
    else app.innerHTML = endHTML();
    app.className = screen === 'home' ? 'home' : session.phase;
  }

  function homeHTML() {
    const going = session && session.phase !== 'end';
    const sample = [2, 2, 2, 5, 4, 5, 0, 4, 0];
    return `<h1 tabindex="-1">九格造景局</h1>
      <p class="lead">抽一个坐标，用九块彩砖把那幅景造出来。</p>
      <div class="pair hero"><figure>${scenes.svg(wall[0])}<figcaption>原景</figcaption></figure><figure>${work(sample)}<figcaption>九块砖</figcaption></figure></div>
      <div class="stack">
        ${going ? `<button class="btn main" data-act="resume">继续，第 ${session.drawn} 件</button><button class="btn" data-act="restart">重新开始</button>`
          : '<button class="btn main" data-act="start">开始造景</button>'}
        ${session && session.phase === 'end' ? '<button class="btn" data-act="resume">回看上一组</button>' : ''}
        <button class="btn" data-act="wall">先看图墙</button>
      </div>
      <p class="note">现在是单人彩砖练习，连造 ${PIECES} 件。对手、猜图和计分还没开放。</p>`;
  }

  function buildHTML() {
    const t = rules.target(session);
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">第 ${session.drawn} / ${PIECES} 件</h1><button class="btn" data-act="wall">图墙</button></header>
      <button class="target" data-act="zoom" aria-label="你的目标 ${coord(t)} ${wall[t].name}，放大查看">${scenes.svg(wall[t])}<span><small>你抽到的坐标</small><strong>${title(t)}</strong><small>点这里放大</small></span></button>
      <div class="board" role="group" aria-label="九宫格编辑台">${session.cells.map((c, i) => `<button class="cell" data-cell="${i}"></button>`).join('')}</div>
      <div class="palette" role="group" aria-label="彩砖">${BRICKS.map((b, i) => `<button class="swatch" data-tool="${i}" aria-label="${b.name}">${brick(i)}</button>`).join('')}</div>
      <div class="row three tools"><button class="btn" data-tool="erase">拆砖</button><button class="btn" data-act="undo">撤销</button><button class="btn" data-act="clear">清空</button></div>
      <button class="btn main seal" data-act="seal"></button>`;
  }

  /* 编辑时只更新变化的部分，保住键盘焦点。 */
  function patchBuild() {
    session.cells.forEach((c, i) => {
      const el = app.querySelector(`[data-cell="${i}"]`);
      el.innerHTML = c === null ? '' : brick(c);
      el.setAttribute('aria-label', cellLabel(i, c));
    });
    app.querySelectorAll('[data-tool]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.tool === String(tool))));
    app.querySelector('[data-act="undo"]').disabled = !session.history.length;
    app.querySelector('[data-act="clear"]').disabled = session.cells.every(c => c === null);
    const left = session.cells.filter(c => c === null).length;
    const seal = app.querySelector('.seal');
    seal.setAttribute('aria-disabled', String(left > 0));
    seal.textContent = left ? `还差 ${left} 块砖` : '完成这件';
  }

  function compareHTML() {
    const w = session.works[session.works.length - 1];
    const last = session.works.length >= PIECES;
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">第 ${session.drawn} 件已封存</h1><button class="btn" data-act="wall">图墙</button></header>
      <p class="lead">${title(w.target)}</p>
      <div class="pair"><figure>${work(w.cells)}<figcaption>你的作品</figcaption></figure><figure>${scenes.svg(wall[w.target])}<figcaption>原景</figcaption></figure></div>
      <p class="note">打开图墙，看看这件作品会不会被认成别的景。</p>
      <button class="btn main" data-act="next" data-seq="${session.seq}">${last ? '看这组作品' : '抽下一个坐标'}</button>`;
  }

  function endHTML() {
    return `<header class="bar"><button class="btn" data-act="home">首页</button><h1 tabindex="-1">这组作品</h1><button class="btn" data-act="wall">图墙</button></header>
      <ol class="works">${session.works.map(w => `<li>${work(w.cells)}${scenes.svg(wall[w.target])}<span>${title(w.target)}</span></li>`).join('')}</ol>
      <div class="stack"><button class="btn main" data-act="start">换一组坐标</button><button class="btn" data-act="again">同样的坐标再造一次</button></div>`;
  }

  /* ---------- 点按 ---------- */
  function useCell(i) {
    if (tool === null) {
      return toast(session.cells[i] === null ? '先在下面选一块砖' : '选一块砖替换，或选“拆砖”');
    }
    act(tool === 'erase' ? { type: 'erase', cell: i } : { type: 'place', cell: i, brick: tool });
  }

  const actions = {
    start: () => start(newSeed()),
    again: () => start(session.seed),
    resume: () => show('play'),
    home: () => show('home'),
    wall: () => openWall(null),
    zoom: () => openWall(rules.target(session)),
    restart: () => ask({ head: '放弃这一组？', body: '<p>已经造好的作品会清掉，坐标也会重抽。</p>', no: '接着玩', yes: '重新开始', onYes: () => start(newSeed()) }),
    undo: () => act({ type: 'undo' }),
    clear: () => { if (!act({ type: 'clear' })) toast('已清空，可以撤销'); },
    next: b => act({ type: 'next' }, +b.dataset.seq),
    seal: () => {
      if (!rules.isFull(session.cells)) return toast('九格都要放上砖才能完成');
      const seq = session.seq;
      ask({ head: '完成这件作品？', body: `${work(session.cells)}<p>封存后不能再改。</p>`, no: '再改改', yes: '封存', onYes: () => act({ type: 'seal' }, seq) });
    }
  };

  app.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || performance.now() < guardUntil) return;
    if (b.dataset.cell) return useCell(+b.dataset.cell);
    if (b.dataset.tool) {
      const v = b.dataset.tool === 'erase' ? 'erase' : +b.dataset.tool;
      tool = tool === v ? null : v;
      return patchBuild();
    }
    if (actions[b.dataset.act]) actions[b.dataset.act](b);
  });

  app.addEventListener('keydown', e => {
    const c = e.target.closest('[data-cell]');
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
    if (!c || !step) return;
    e.preventDefault();
    const i = +c.dataset.cell;
    if (Math.abs(step) === 1 && Math.floor((i + step) / 3) !== Math.floor(i / 3)) return;
    const to = app.querySelector(`[data-cell="${i + step}"]`);
    if (to) to.focus();
  });

  /* ---------- 拖拽 ----------
     只跟踪一根手指。拖到九格以外松手、系统打断、切走页面、按 Esc 都算取消，局面不变。 */
  let drag = null;
  let dragEnded = -1e9;

  function dropCell(x, y) {
    const el = document.elementFromPoint(x, y);
    const c = el && el.closest('[data-cell]');
    return c ? +c.dataset.cell : null;
  }
  function mark(i) {
    app.querySelectorAll('.cell.over').forEach(el => el.classList.remove('over'));
    if (i !== null) app.querySelector(`[data-cell="${i}"]`).classList.add('over');
  }
  function endDrag() {
    if (!drag) return;
    if (drag.ghost) { drag.ghost.remove(); mark(null); dragEnded = performance.now(); }
    drag = null;
  }

  app.addEventListener('pointerdown', e => {
    if (drag) return;
    if (!e.isPrimary || e.button !== 0) return;
    const src = e.target.closest('.swatch, .cell');
    if (!src) return;
    const from = src.dataset.cell ? +src.dataset.cell : null;
    const color = from === null ? +src.dataset.tool : session.cells[from];
    if (color === null) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from, color, ghost: null };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_START) return;
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'ghost';
      drag.ghost.innerHTML = brick(drag.color);
      document.body.appendChild(drag.ghost);
    }
    drag.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
    mark(dropCell(e.clientX, e.clientY));
  });
  addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    endDrag();
    if (!d.ghost) return;
    const to = dropCell(e.clientX, e.clientY);
    if (to === null) return;
    act(d.from === null ? { type: 'place', cell: to, brick: d.color } : { type: 'swap', from: d.from, to });
  });
  addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) endDrag(); });
  addEventListener('blur', endDrag);
  document.addEventListener('visibilitychange', () => { if (document.hidden) endDrag(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') endDrag(); });
  /* 拖完紧跟着的 click 不再当点按处理。 */
  app.addEventListener('click', e => {
    if (performance.now() - dragEnded < 60) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  app.addEventListener('contextmenu', e => { if (e.target.closest('.swatch, .cell')) e.preventDefault(); });

  render();
  if (!store.isUsable()) { warned = true; toast('存储不可用，本局无法续玩'); }
})();
