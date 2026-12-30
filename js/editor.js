/* 编辑台：五套材料的画面与手势。改动一律通过 ctx.edit 交给裁判，自己只记“选中了什么”。
   只跟踪一根手指。拖到台外松手、系统打断、切走页面、按 Esc 都算取消，局面不变。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, BRICKS, CORD_NAMES, POINTS, STAMPS, TRAY, STAMP_COUNT, STEP, isBent, isLoop, formOf, partShape, distance } = G.tools;
  const { draw } = G.shape;
  const DRAG_START = 9;     // 手指移动超过这个距离才算拖拽
  const FINGER = 20;        // 选取细小零件时放宽的像素
  const KNOB = 14, KNOB_REACH = 22;   // 旋转圆钮离零件边多远；按住它放宽到多少像素
  const EDGE = 16;          // 拖出台面多少像素算取消

  let ctx = null;           // { el, tool, draft(), canUndo(), edit(op) → 错误名或 null, toast(text) }，可选 hint(text) 报长绳正处在哪一步，preview(作品) 在每次重画时报出台面上的样子（拖动途中也报）；教学另有 cord、ghost()
  let sel = null;           // 彩砖：0–5 或 'erase'；长绳：{ i, p }；棍石与积木：零件序号
  let fixing = false;       // 长绳：绳点没放满时，点按是改旧点还是放新点
  let armed = false;        // 棍石：托盘里拿着这一种，点空处接着放下一件
  let short = false;        // 棍石：接下来放的木棍是不是短棍
  let told = false;         // “选中后点空处是移动”只提示一次
  let held = null;          // 刚用圆钮转过：{ i, r, dir }，圆钮留在手指松开的那一边
  let drag = null;
  let tap = null;           // 台面上的点按。不等 click：快速拖拽后浏览器可能吞掉下一次 click
  let dragEnded = -1e9;

  const T = () => TOOLS[ctx.tool];
  const loose = () => !!T().kinds;
  const $ = q => ctx.el.querySelector(q);
  const cellLabel = (i, c) => `第 ${Math.floor(i / 3) + 1} 行第 ${i % 3 + 1} 列，${c === null ? '空格' : BRICKS[c].name}`;
  const GUIDE = '<path class="guide" d="M33.3 0V100M66.7 0V100M0 33.3H100M0 66.7H100"/>';
  const SHORT = 8;          // 棍石托盘三样：0 长棍、8 短棍、4 石子。长短棍共用前四个零件位
  const groupOf = (i, it) => (i > 3 ? 4 : (it ? it.s : short) ? SHORT : 0);
  const icon = (kind, s) => draw([partShape(kind, { x: 50, y: 50, r: 0, s })], 'glyph').replace('0 0 100 100', '22 22 56 56');
  const tray = (id, body, name) => `<button class="swatch${body.includes('<svg') ? ' part' : ''}" data-tray="${id}" aria-label="${name}">${body}</button>`;

  /* ---------- 画面 ---------- */
  function mount(next) {
    end();
    ctx = next;
    const k = T().key;
    armed = told = short = fixing = false; held = null;
    sel = k === 'cord' ? { i: ctx.cord || 0, p: null } : null;
    const btn = (act, text, name) => `<button class="btn" data-ed="${act}"${name ? ` aria-label="${name}"` : ''}>${text}</button>`;
    const canvas = tip => `<div class="board canvas" tabindex="0" role="group" aria-label="造景台。${tip}"></div>`;
    const undo = btn('undo', '撤销') + btn('clear', '清空');
    if (k === 'brick') {
      ctx.el.innerHTML = `<div class="board" role="group" aria-label="九宫格编辑台">${Array(9).fill(0).map((_, i) => `<button class="cell" data-cell="${i}"></button>`).join('')}</div>
        <div class="palette six" role="group" aria-label="彩砖">${BRICKS.map((b, i) => tray(i, G.pieces.brick(i), b.name)).join('')}</div>
        <div class="row three tools">${btn('erase', '拆砖')}${undo}</div>`;
    } else if (k === 'cord') {
      ctx.el.innerHTML = `${canvas('回车放点，空格换点，方向键移动选中的点')}
        <div class="palette two" role="group" aria-label="绳子">${CORD_NAMES.map((n, i) => `<button class="swatch cord k${i}" data-tray="${i}"><i></i>${n}<small></small></button>`).join('')}</div>
        <div class="row five tools">${btn('fix', '改点')}${btn('bend', '拉弯')}${btn('take', '收绳')}${undo}</div>`;
    } else if (loose()) {
      const stick = k === 'stick', groups = stick ? [0, SHORT, 4] : T().kinds.map((_, i) => i), form = i => (i === SHORT ? T().kinds[0].short : T().kinds[i]);
      ctx.el.innerHTML = `${canvas('回车放下零件，空格换选零件，方向键移动')}
        <div class="palette ${stick ? 'three sticks' : 'six'}" role="group" aria-label="${T().name}">${groups.map(i => tray(i, icon(form(i)) + (stick ? `<span>${form(i).name}<small></small></span>` : ''), form(i).name)).join('')}${stick ? btn('size', '改短') : ''}</div>
        <div class="row hexa tools">${btn('left', '左转', '向左转 15 度')}${btn('right', '右转', '向右转 15 度')}${btn('eighth', '45°', '向右转 45 度')}${btn('take', '收回')}${undo}</div>`;
    } else {
      ctx.el.innerHTML = `<div class="slots"></div>
        <div class="palette stamps" role="group" aria-label="印章，选三枚">${TRAY.map(i => `<button class="swatch stamp" data-stamp="${i}">${G.stamps.svg(i)}<span>${STAMPS[i]}</span></button>`).join('')}</div>
        <div class="row tools">${undo}</div>`;
    }
    patch();
  }

  /* 只更新变化的部分，保住键盘焦点；手指按着的元素也不会被换掉。 */
  function patch() {
    const d = ctx.draft(), k = T().key;
    if (k === 'cord' && sel.p >= d[sel.i].length) sel.p = null;   // 撤销可能把选中的点撤掉
    const press = (q, on) => ctx.el.querySelectorAll(q).forEach(e => e.setAttribute('aria-pressed', String(!!on(e))));
    $('[data-ed="undo"]').disabled = !ctx.canUndo();
    $('[data-ed="clear"]').disabled = JSON.stringify(d) === JSON.stringify(T().empty());
    if (k === 'brick') {
      d.forEach((c, i) => {
        const el = $(`[data-cell="${i}"]`);
        el.innerHTML = c === null ? '' : G.pieces.brick(c);
        el.setAttribute('aria-label', cellLabel(i, c));
      });
      press('[data-tray]', e => +e.dataset.tray === sel);
      press('[data-ed="erase"]', () => sel === 'erase');
    } else if (k === 'stamp') {
      $('.slots').innerHTML = Array(STAMP_COUNT).fill(0).map((_, i) => d[i] === undefined ? '<span class="slot"></span>' : `<span class="slot on">${G.stamps.svg(d[i])}<b>${STAMPS[d[i]]}</b></span>`).join('');
      press('[data-stamp]', e => d.includes(+e.dataset.stamp));
    } else {
      paint(d);
      if (k === 'cord') {
        press('[data-tray]', e => +e.dataset.tray === sel.i);
        d.forEach((c, i) => { $(`[data-tray="${i}"] small`).textContent = `${c.length}/${POINTS} 点`; });
        $('[data-ed="take"]').disabled = !d[sel.i].length;
        const b = $('[data-ed="bend"]'); b.disabled = d[sel.i].length < 3; b.textContent = isBent(d[sel.i]) ? '拉直' : '拉弯'; b.setAttribute('aria-label', `把${CORD_NAMES[sel.i]}${b.textContent}`);
        cordState(d[sel.i]);
      } else {
        const on = sel !== null && d[sel];
        press('[data-tray]', e => sel !== null && (k === 'stick' ? groupOf(sel, d[sel]) : sel) === +e.dataset.tray);
        ctx.el.querySelectorAll('[data-tray]').forEach(e => {
          const g = +e.dataset.tray;
          if (k === 'stick') { const n = d.slice(g % SHORT, g % SHORT + 4).filter(x => !x).length; e.querySelector('small').textContent = `剩 ${n}`; e.setAttribute('aria-label', `${e.querySelector('span').firstChild.textContent}，${g === 4 ? '' : '长短合计'}剩 ${n}`); }
          else e.classList.toggle('used', !!d[g]);
        });
        $('[data-ed="take"]').disabled = !on;
        if (k === 'stick') { const b = $('[data-ed="size"]'), long = !(on && on.s); b.disabled = !on || sel > 3; b.textContent = long ? '改短' : '改长'; b.setAttribute('aria-label', `把选中的木棍${b.textContent}`); }
        $('[data-ed="eighth"]').disabled = $('[data-ed="left"]').disabled = $('[data-ed="right"]').disabled = !on || !T().kinds[sel].turn;
      }
    }
    ctx.changed();
  }

  /* 长绳两种状态：放点时点哪都是放新点，改点时先选圆点再点落处。放满四点后只剩改点。按钮与提示说清现在是哪一种。 */
  const adding = c => c.length < POINTS && !fixing;
  function cordState(c) {
    const n = c.length, full = n === POINTS, b = $('[data-ed="fix"]'), name = sel.p !== null && (isLoop(c) && sel.p % 3 === 0 ? '合拢处' : `第 ${sel.p + 1} 点`);
    if (!n) fixing = false;
    b.textContent = full ? (sel.p === null ? '改点' : '不选了') : fixing ? '接着放' : '改点';
    b.disabled = !n || (full && sel.p === null);
    b.setAttribute('aria-pressed', String(!full && fixing));
    if (ctx.hint) ctx.hint(name ? `选中${name}，点空处移过去` : full ? '点一个圆点选中，或直接拖' : fixing ? '改点：先选一个圆点' : n === POINTS - 1 ? '还差 1 点，点起点能合拢' : n ? `放点：还差 ${POINTS - n} 点` : '放点：点四下成一条绳');
  }

  /* 选中的零件旁边有个圆钮，按住绕着零件转。先放上方，出了台面就换别的方向；圆饼和石子不用转，没有。 */
  let shown = null;          // 台面上正画着的作品，拖动预演时与草稿不同
  function knob(d = shown) {
    const it = loose() && sel !== null && d[sel], kind = it && T().kinds[sel];
    if (!it || !kind.turn) return null;
    const p = partShape(kind, it).p, keep = held && held.i === sel && held.r === it.r ? [held.dir] : [];
    for (const dir of keep.concat([-90, 90, 0, 180].map(a => it.r + a))) {
      const u = Math.cos(dir * Math.PI / 180), v = Math.sin(dir * Math.PI / 180);
      let far = 0;
      for (let i = 0; i < p.length; i += 2) far = Math.max(far, (p[i] - it.x) * u + (p[i + 1] - it.y) * v);
      const at = k => [+(it.x + u * k).toFixed(1), +(it.y + v * k).toFixed(1)], [x, y] = at(far + KNOB), [x0, y0] = at(far + 2);
      if (keep.length && drag && drag.spin || Math.min(x, y) >= 5 && Math.max(x, y) <= 95) return { x, y, x0, y0, dir };
    }
    return null;
  }

  /* 自由摆放的台面。选中的零件描边，绳子的控制点带序号。 */
  function paint(d) {
    shown = d;
    if (ctx.preview) ctx.preview(d);
    let extra = '';
    const list = T().shapes(d);
    if (T().key === 'cord') {
      d.forEach((c, i) => c.forEach(([x, y], p) => {
        const mine = i === sel.i, loop = isLoop(c);
        if (loop && p === POINTS - 1) return;   // 与第一点重合，只画一个
        if (mine && p === 0 && c.length === POINTS - 1 && adding(c)) extra += `<circle class="shut" cx="${x}" cy="${y}" r="6.6"/>`;
        extra += `<circle class="knot k${i}${mine ? ' mine' : ''}${mine && p === sel.p ? ' sel' : ''}" cx="${x}" cy="${y}" r="${mine ? 4.2 : 2}"/>` +
          (mine ? `<text class="num" x="${x}" y="${y + 1.9}">${loop && !p ? '合' : p + 1}</text>` : '');
      }));
    } else if (sel !== null && d[sel]) {
      const s = partShape(T().kinds[sel], d[sel]);
      const pts = s.p && s.p.join(' ');
      extra = s.t === 'circle' ? `<circle class="halo" cx="${s.x}" cy="${s.y}" r="${s.r + 1.5}"/>`
        : s.t === 'poly' ? `<polygon class="halo" points="${pts}"/>`
          : `<polyline class="halo-line" points="${pts}"/><polyline points="${pts}" stroke="${s.c}" stroke-width="${s.w}" stroke-linecap="round"/>`;
      const g = knob();
      if (g) extra += `<line class="stem" x1="${g.x0}" y1="${g.y0}" x2="${g.x}" y2="${g.y}"/><circle class="spin" cx="${g.x}" cy="${g.y}" r="5"/><path class="spin-mark" d="M${g.x - 2.4} ${g.y + 1}A2.6 2.6 0 1 1 ${g.x + 2.4} ${g.y + 1}M${g.x + 0.8} ${g.y + 0.6}L${g.x + 2.5} ${g.y + 1.4}L${g.x + 3.4} ${g.y - 0.5}"/>`;
    }
    const ghost = ctx.ghost ? ctx.ghost() : '';   // 教学时垫在底下的虚线
    const empty = !list.length && !extra && !ghost ? `<text class="hint" x="50" y="${T().key === 'cord' ? 52 : 47}">${T().key === 'cord' ? '点一下放一个绳点' : '先选零件，再点台面'}</text>${T().key === 'cord' ? '' : '<text class="hint" x="50" y="57">也可以直接拖上来</text>'}` : '';
    $('.canvas').innerHTML = draw(list, 'plain', GUIDE + ghost + extra + empty + lines);
  }

  /* ---------- 选取与落位 ---------- */
  function point(x, y) {
    const r = $('.canvas').firstChild.getBoundingClientRect();
    return { x: (x - r.left) / r.width * 100, y: (y - r.top) / r.height * 100, unit: 100 / r.width,
      out: x < r.left - EDGE || x > r.right + EDGE || y < r.top - EDGE || y > r.bottom + EDGE };
  }
  const near = pt => Math.min(FINGER * pt.unit, 9);
  function hitKnot(pt) {
    let best = null;
    ctx.draft()[sel.i].forEach(([x, y], p) => {
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d <= near(pt) && (!best || d < best.d)) best = { p, d, x, y };
    });
    return best;
  }
  /* 由近到远；同样近时选中的优先，其次是压在上面的。 */
  function hitParts(pt) {
    return ctx.draft().map((it, i) => it && { i, d: distance(partShape(T().kinds[i], it), pt.x, pt.y) })
      .filter(h => h && h.d <= near(pt)).sort((a, b) => a.d - b.d || (b.i === sel) - (a.i === sel) || b.i - a.i);
  }
  const sized = op => (T().key === 'stick' && op.i < 4 && short ? Object.assign({ s: 1 }, op) : op);
  function send(op) {
    if (op.op === 'put') op = sized(op);
    const error = ctx.edit(op);
    if (error === 'full') ctx.toast(T().key === 'stamp' ? '已经选满三枚，先取下一枚' : '四个点都放好了，拖动圆点来改');
    return error;
  }
  function pickTray(id) {
    const d = ctx.draft();
    if (T().key === 'cord') { sel = { i: id, p: null }; fixing = false; }
    else if (T().key === 'stick') {
      const base = id % SHORT, free = d.findIndex((it, i) => i >= base && i < base + 4 && !it);
      if (free < 0) { ctx.toast(base ? '石子用完了，点台面上的来移动' : '四根木棍都用上了，选中一根可以改长短'); return false; }
      sel = free; armed = true; if (!base) short = id === SHORT;
    } else if (T().key === 'brick') sel = sel === id ? null : id;
    else sel = id;
    return true;
  }

  function tapCanvas(x, y) {
    const pt = point(x, y);
    if (T().key === 'cord') {
      const h = hitKnot(pt), c = ctx.draft()[sel.i];
      if (h && adding(c)) {
        /* 正在放点：点起点是合拢，点别的旧点什么也不做，免得悄悄从放点变成移点。 */
        if (h.p === 0 && c.length === POINTS - 1) return send({ op: 'put', i: sel.i, x: h.x, y: h.y });
        return ctx.toast(h.p === 0 && c.length === 2 ? '再放一个点，才能点起点合拢' : '这里已有绳点。要改它就拖动，或先按“改点”');
      }
      if (h) { sel.p = sel.p === h.p ? null : h.p; return patch(); }
      if (sel.p === null && c.length && c.length < POINTS && fixing) return ctx.toast('先选一个圆点，或按“接着放”');
      /* 点到另一条绳，就切过去。 */
      const other = 1 - sel.i, s = T().shapes(ctx.draft().map((c, i) => (i === other ? c : [])))[0];
      if (sel.p === null && ctx.draft()[sel.i].length === POINTS && s && distance(s, pt.x, pt.y) <= near(pt)) { sel = { i: other, p: null }; return patch(); }
      /* 移完就放开，下一次点按不会接着挪它。 */
      const p = adding(c) ? null : sel.p; sel.p = null;   // 键盘可能留着选中的点，放点时不理它
      return send({ op: 'put', i: sel.i, p, both: p !== null, x: pt.x, y: pt.y }) && patch();
    }
    if (sel !== null && !ctx.draft()[sel]) return send({ op: 'put', i: sel, x: pt.x, y: pt.y });
    const hits = hitParts(pt), g = armed ? null : knob(ctx.draft());
    if (g && Math.hypot(g.x - pt.x, g.y - pt.y) <= 6 && !(hits.length && hits[0].d === 0)) return ctx.toast('按住圆钮，绕着零件转');
    if (hits.length) {
      const next = hits[0].i === sel ? hits.find(h => h.i !== sel && h.d === hits[0].d) : hits[0];
      armed = false;
      if (next) { sel = next.i; patch(); }
      if (!told) { told = true; ctx.toast(`选中了${formOf(T().kinds[sel], ctx.draft()[sel]).name}，点空处移过去${T().kinds[sel].turn ? '，拖圆钮旋转' : ''}`); }
      return;
    }
    if (sel === null) return ctx.toast('先在下面选一个零件');
    if (armed && T().key === 'stick') {
      const base = sel < 4 ? 0 : 4, was = sel, free = ctx.draft().findIndex((it, i) => i >= base && i < base + 4 && !it);
      if (free < 0) return ctx.toast(`${base ? '石子' : '木棍'}用完了，点台面上的来移动`);
      sel = free;
      if (send({ op: 'put', i: free, x: pt.x, y: pt.y })) sel = was;
      return;
    }
    send({ op: 'put', i: sel, x: pt.x, y: pt.y });
  }

  /* 返回 true 表示这次点击归编辑台。 */
  function click(e) {
    const b = e.target.closest('[data-cell],[data-tray],[data-ed],[data-stamp],.canvas');
    if (!ctx || !b || !ctx.el.contains(b)) return false;
    const { cell, tray: t, ed, stamp } = b.dataset;
    if (cell !== undefined) {
      if (sel === null) ctx.toast(ctx.draft()[+cell] === null ? '先在下面选一块砖' : '选一块砖替换，或选“拆砖”');
      else send(sel === 'erase' ? { op: 'erase', cell: +cell } : { op: 'place', cell: +cell, brick: sel });
    } else if (t !== undefined) { if (pickTray(+t)) patch(); }
    else if (stamp !== undefined) send({ op: 'toggle', i: +stamp });
    else if (ed === 'undo') { ctx.undo(); }
    else if (ed === 'clear') { if (!send({ op: 'clear' })) ctx.toast('已清空，可以撤销'); }
    else if (ed === 'erase') { sel = sel === 'erase' ? null : 'erase'; patch(); }
    else if (ed === 'take') { if (T().key === 'cord') sel.p = null; send({ op: 'take', i: T().key === 'cord' ? sel.i : sel }); }
    else if (ed === 'fix') { if (ctx.draft()[sel.i].length < POINTS) fixing = !fixing; sel.p = null; patch(); }
    else if (ed === 'bend') send({ op: 'bend', i: sel.i });
    else if (ed === 'size') { short = !ctx.draft()[sel].s; send({ op: 'size', i: sel }); }   // 接着放的木棍也跟着用这个长短
    else if (ed) send({ op: 'turn', i: sel, by: { left: -STEP, right: STEP, eighth: 45 }[ed] });
    return true;
  }

  function keydown(e) {
    if (!ctx || !ctx.el.isConnected) return;
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const cell = e.target.closest('[data-cell]');
    if (cell && move) {
      e.preventDefault();
      const i = +cell.dataset.cell, x = i % 3 + move[0], y = Math.floor(i / 3) + move[1];
      if (x >= 0 && x < 3 && y >= 0 && y < 3) $(`[data-cell="${y * 3 + x}"]`).focus();
      return;
    }
    if (!e.target.classList.contains('canvas') || !(move || e.key === 'Enter' || e.key === ' ')) return;
    e.preventDefault();
    const d = ctx.draft(), cord = T().key === 'cord';
    if (e.key === ' ') {
      if (cord) sel.p = d[sel.i].length ? ((sel.p === null ? -1 : sel.p) + 1) % d[sel.i].length : null;
      else { const on = d.map((it, i) => it ? i : -1).filter(i => i >= 0); if (on.length) sel = on[(on.indexOf(sel) + 1) % on.length]; }
      return patch();
    }
    const at = cord ? sel.p !== null && d[sel.i][sel.p] : sel !== null && d[sel];
    if (e.key === 'Enter') {
      if (cord) {
        const n = d[sel.i].length;
        if (!send({ op: 'put', i: sel.i, x: 20 + n * 20, y: 50 })) { sel.p = n; patch(); }
      } else if (sel === null) ctx.toast('先在下面选一个零件');
      else if (!at) send({ op: 'put', i: sel, x: 50, y: 50 });
      return;
    }
    if (!at) return;
    const x = cord ? at[0] : at.x, y = cord ? at[1] : at.y, step = e.shiftKey ? 1 : 4;
    send({ op: 'put', i: cord ? sel.i : sel, p: cord ? sel.p : undefined, both: cord, x: x + move[0] * step, y: y + move[1] * step });
  }

  /* ---------- 拖拽 ---------- */
  function mark(i) {
    ctx.el.querySelectorAll('.cell.over').forEach(el => el.classList.remove('over'));
    if (i !== null) $(`[data-cell="${i}"]`).classList.add('over');
  }
  function dropCell(x, y) {
    const el = document.elementFromPoint(x, y), c = el && el.closest('[data-cell]');
    return c ? +c.dataset.cell : null;
  }
  function end() {
    tap = null;
    if (!drag) return;
    const d = drag;
    drag = null; lines = '';
    if (d.ghost) d.ghost.remove();
    if ('prev' in d) { sel = d.prev; armed = d.was; short = d.long; }   // 取消拖拽连选中也还原
    if (d.on) { dragEnded = performance.now(); if (T().key === 'brick' && !d.sweep) mark(null); else patch(); }
  }

  function down(e) {
    if (drag || !ctx || !ctx.el.isConnected || ctx.blocked() || !e.isPrimary || e.button !== 0) return;
    const src = e.target.closest('.cell,[data-tray],.canvas');
    if (!src || !ctx.el.contains(src)) return;
    if (src.classList.contains('canvas')) tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const base = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, ghost: null };
    const k = T().key;
    if (k === 'brick') {
      const from = src.dataset.cell ? +src.dataset.cell : null;
      const color = from === null ? +src.dataset.tray : ctx.draft()[from];
      if (color === null) {
        /* 拿着砖从空格划起：一路把空格填上，松手才算数。 */
        if (typeof sel === 'number') drag = Object.assign(base, { sweep: [from], color: sel });
        return;
      }
      drag = Object.assign(base, { from, color, body: G.pieces.brick(color) });
      return;
    }
    if (src.dataset.tray !== undefined) {
      if (k === 'cord') return;
      drag = Object.assign(base, { tray: +src.dataset.tray, dx: 0, dy: 0, body: src.querySelector('svg').outerHTML });
      return;
    }
    const pt = point(e.clientX, e.clientY);
    if (k === 'cord') {
      const h = hitKnot(pt);
      if (!h && ctx.draft()[sel.i].length >= POINTS) return;
      drag = Object.assign(base, { i: sel.i, p: h ? h.p : null, dx: h ? h.x - pt.x : 0, dy: h ? h.y - pt.y : 0 });
    } else {
      const fresh = sel !== null && !ctx.draft()[sel];
      const h = fresh ? null : hitParts(pt)[0], g = fresh ? null : knob(ctx.draft()), dg = g ? Math.hypot(g.x - pt.x, g.y - pt.y) : Infinity;
      /* 圆钮和零件都够得着时，算离得近的那个。 */
      if (dg <= KNOB_REACH * pt.unit && (dg <= 5 || !h || dg < h.d)) {
        const it = ctx.draft()[sel];
        drag = Object.assign(base, { spin: true, i: sel, it, dir: g.dir, from: Math.atan2(pt.y - it.y, pt.x - it.x) });
        return;
      }
      if (!fresh && !h) return;
      const i = fresh ? sel : h.i, it = ctx.draft()[i];
      drag = Object.assign(base, { i, dx: it ? it.x - pt.x : 0, dy: it ? it.y - pt.y : 0 });
    }
  }
  /* 手指快时两次事件会隔几格，沿途补采样。 */
  function sweep(e) {
    const { lx = drag.x, ly = drag.y } = drag, n = Math.max(1, Math.ceil(Math.hypot(e.clientX - lx, e.clientY - ly) / 12));
    for (let k = 1; k <= n; k++) {
      const c = dropCell(lx + (e.clientX - lx) * k / n, ly + (e.clientY - ly) * k / n);
      if (c !== null && !drag.sweep.includes(c)) drag.sweep.push(c);
    }
    drag.lx = e.clientX; drag.ly = e.clientY;
    drag.sweep.forEach(c => { if (ctx.draft()[c] === null) $(`[data-cell="${c}"]`).innerHTML = G.pieces.brick(drag.color); });
  }
  function inBoard(e) {
    const r = $('.board').getBoundingClientRect();
    return e.clientX > r.left - EDGE && e.clientX < r.right + EDGE && e.clientY > r.top - EDGE && e.clientY < r.bottom + EDGE;
  }
  const far = (e, p) => Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG_START;
  function move(e) {
    if (tap && e.pointerId === tap.id && far(e, tap)) tap = null;
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (!far(e, drag)) return;
      if (loose()) { drag.prev = sel; drag.was = armed; drag.long = short; }
      if (drag.tray !== undefined) {
        if (!pickTray(drag.tray)) { drag = null; dragEnded = performance.now(); return; }
        drag.i = sel;
      } else if (T().key !== 'brick' && T().key !== 'cord') sel = drag.i;
      drag.on = true;
      if (drag.body) {
        drag.ghost = document.createElement('div');
        drag.ghost.className = 'ghost' + (T().key === 'brick' ? '' : ' part');
        drag.ghost.innerHTML = drag.body;
        document.body.appendChild(drag.ghost);
      }
    }
    if (drag.sweep) return sweep(e);
    if (drag.ghost) drag.ghost.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
    if (T().key === 'brick') return mark(dropCell(e.clientX, e.clientY));
    /* 直接在台面上预演落点，松手才算数。 */
    const pt = point(e.clientX, e.clientY);
    if (drag.spin) {
      const { it, i } = drag, turn = T().kinds[i].turn, by = Math.round((Math.atan2(pt.y - it.y, pt.x - it.x) - drag.from) * 180 / Math.PI / STEP) * STEP;
      const to = ((it.r + by) % turn + turn) % turn;
      held = { i, r: to, dir: drag.dir + by };
      drag.op = { op: 'turn', i, to };
      const r = T().edit(ctx.draft(), drag.op);
      return paint(r.data || ctx.draft());
    }
    drag.op = pt.out ? null : { op: 'put', i: drag.i, p: drag.p, x: pt.x + drag.dx, y: pt.y + drag.dy };
    if (drag.op && T().key === 'cord') shut(drag.op);
    lines = '';
    if (drag.op && loose()) align(drag.op);
    if (drag.ghost) drag.ghost.hidden = !pt.out;
    const r = drag.op && T().edit(ctx.draft(), sized(drag.op));
    paint(r && r.data ? r.data : ctx.draft());
  }
  /* 首尾两点拖到一起就吸住合拢；已经合拢的圈，合拢处一起动。 */
  const SNAP = 5;
  function shut(op) {
    const c = ctx.draft()[op.i], last = POINTS - 1, p = op.p === null ? c.length : op.p;
    op.both = op.p !== null;
    if (isLoop(c) || p % last || c.length < last || (p === 0 && c.length < POINTS)) return;
    const [x, y] = c[last - p];
    if (Math.hypot(op.x - x, op.y - y) <= SNAP) { op.x = x; op.y = y; }
  }
  /* 积木拖到别的积木旁边，边对边、中线对中线就吸一下；木棍的头碰到另一根的头，就接上。
     只在差一点点时吸，再拖开一点就松；点按落位和转动不吸。lines 是吸住时画出来的对齐线。 */
  const ALIGN = 2, JOIN = 3.5, BESIDE = 12;
  let lines = '';
  function bounds(i, it) {
    const kind = T().kinds[i];
    if (kind.r) return [it.x - kind.r, it.y - kind.r, it.x + kind.r, it.y + kind.r];
    if (it.r % 90) return null;            // 斜放的没有平直的边，不对齐
    const p = partShape(kind, it).p, xs = p.filter((_, k) => k % 2 === 0), ys = p.filter((_, k) => k % 2);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function align(op) {
    const d = ctx.draft(), i = op.i, r = T().edit(d, sized(op)), it = r.data ? r.data[i] : d[i];
    if (!it) return;
    const others = d.map((v, k) => (v && k !== i ? [k, v] : null)).filter(Boolean);
    if (T().key === 'stick') {
      if (i > 3) return;
      let best = null;
      const ends = (k, v) => { const p = partShape(T().kinds[k], v).p; return [[p[0], p[1]], [p[2], p[3]]]; };
      others.filter(([k]) => k < 4).forEach(([k, v]) => ends(k, v).forEach(b => ends(i, it).forEach(a => { const gap = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap <= JOIN && (!best || gap < best.gap)) best = { gap, a, b }; })));
      if (!best) return;
      op.x = it.x + best.b[0] - best.a[0]; op.y = it.y + best.b[1] - best.a[1];
      lines = `<circle class="align" cx="${best.b[0]}" cy="${best.b[1]}" r="4"/>`;
      return;
    }
    const me = bounds(i, it), to = [it.x, it.y];
    if (!me) return;
    const near = others.map(([k, v]) => bounds(k, v)).filter(b => b && [0, 1].every(k => b[k] - me[k + 2] <= BESIDE && me[k] - b[k + 2] <= BESIDE));
    [0, 1].forEach(k => {
      let best = null;
      const mid = b => (b[k] + b[k + 2]) / 2;
      near.forEach(b => [[b[k + 2], me[k]], [b[k], me[k + 2]], [b[k], me[k]], [b[k + 2], me[k + 2]], [mid(b), mid(me)]].forEach(([want, have]) => { const gap = want - have; if (Math.abs(gap) <= ALIGN && (!best || Math.abs(gap) < Math.abs(best.gap))) best = { gap, want }; }));
      if (!best) return;
      to[k] += best.gap;
      lines += `<path class="align" d="${k ? `M0 ${best.want}H100` : `M${best.want} 0V100`}"/>`;
    });
    [op.x, op.y] = to;
  }
  function up(e) {
    if (tap && e.pointerId === tap.id) { end(); return tapCanvas(e.clientX, e.clientY); }
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    end();
    if (!d.on) return;
    if (d.sweep) { if (inBoard(e)) send({ op: 'fill', cells: d.sweep, brick: d.color }); return; }
    if (T().key === 'brick') {
      const to = dropCell(e.clientX, e.clientY);
      if (to !== null) send(d.from === null ? { op: 'place', cell: to, brick: d.color } : { op: 'swap', from: d.from, to });
    } else if (d.op) {
      if (loose()) { sel = d.i; armed = d.spin ? d.was : d.tray !== undefined; if (d.tray !== undefined && d.i < 4) short = d.tray === SHORT; }
      if (send(d.op)) patch();
    }
  }
  const cancel = e => { if ([drag, tap].some(p => p && p.id === e.pointerId)) end(); };

  function listen(app) {
    app.addEventListener('pointerdown', down);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    /* 拖拽时不让浏览器当成滚动惯性，否则它会吞掉拖完后的第一次点按。 */
    app.addEventListener('touchmove', e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });
    addEventListener('pointercancel', cancel);
    addEventListener('blur', end);
    document.addEventListener('visibilitychange', () => { if (document.hidden) end(); });
    addEventListener('keydown', e => { if (e.key === 'Escape') end(); });
    app.addEventListener('keydown', keydown);
    /* 拖完紧跟着的 click 不再当点按处理。 */
    app.addEventListener('click', e => {
      if (performance.now() - dragEnded < 60) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    app.addEventListener('contextmenu', e => { if (e.target.closest('.swatch, .cell, .canvas')) e.preventDefault(); });
  }
  function unmount() { end(); ctx = null; }

  G.editor = { mount, unmount, patch, click, listen };
})(globalThis);
