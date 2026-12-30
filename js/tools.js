/* 五套材料的规则：数据格式、单步编辑、封存条件、几何图元。不接触界面，不知道目标是什么。
   画布 100×100，坐标取整数。编辑函数都是纯函数，返回新作品；非法返回 { error }。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});

  const CELLS = 9;
  const BRICKS = [
    { name: '靛蓝', mark: '靛' }, { name: '天青', mark: '青' }, { name: '暖橙', mark: '橙' },
    { name: '草绿', mark: '绿' }, { name: '米白', mark: '白' }, { name: '赭褐', mark: '褐' }
  ];
  const CORDS = 2, POINTS = 4, CORD_MIN = 20;
  const CORD_NAMES = ['绳一', '绳二'];
  const STAMPS = ['太阳', '月亮', '云', '山', '雪', '水', '树', '竹', '麦穗', '小路', '沙丘', '炊烟', '桥', '船', '房屋', '塔', '风车', '骆驼', '星', '灯'];
  /* 印章盒里摆出来的十八枚，按天上、地上排。风车和骆驼等于直接报答案，第 8 轮起不再提供，只为旧存档留着编号与图形。 */
  const TRAY = [0, 1, 18, 2, 3, 4, 11, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 19];
  const STAMP_COUNT = 3;
  const STEP = 15;

  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;
  const bad = error => ({ error });
  const swapIn = (list, i, v) => list.map((x, k) => (k === i ? v : x));

  /* ---------- 可摆放的零件：棍石与积木 ---------- */
  const box = (w, h) => ({ poly: [-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2] });
  const arch = () => {
    const p = [-21, 13, -21, -13, 21, -13, 21, 13, 12, 13];
    for (let a = 15; a <= 180; a += 15) p.push(12 * Math.cos(a * Math.PI / 180), 13 - 12 * Math.sin(a * Math.PI / 180));
    return { poly: p };
  };
  /* 四根木棍每根可长可短：摆放数据里带 s: 1 的是短棍，不带的是长棍，旧存档因此照常有效。 */
  const STICK = { name: '木棍', c: '#7a4b2c', line: [-18, 0, 18, 0], w: 4, turn: 180 };
  STICK.short = { ...STICK, name: '短棍', line: [-10, 0, 10, 0] };
  const formOf = (kind, it) => (it && it.s && kind.short) || kind;
  const STONE = { name: '石子', c: '#5d6a70', r: 5, turn: 0 };
  const STICKS = [STICK, STICK, STICK, STICK, STONE, STONE, STONE, STONE];
  const BLOCKS = [
    { name: '长板', c: '#a8683b', ...box(52, 10), turn: 180 },
    { name: '短柱', c: '#8a5230', ...box(10, 28), turn: 180 },
    { name: '方块', c: '#c98d55', ...box(24, 24), turn: 90 },
    { name: '三角', c: '#b4502f', poly: [-18, 12, 0, -14, 18, 12], turn: 360 },
    { name: '圆饼', c: '#d9a441', r: 12, turn: 0 },
    { name: '拱门', c: '#75604f', ...arch(), turn: 360 }
  ];

  const spin = (p, r) => {
    const a = r * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), out = [];
    for (let i = 0; i < p.length; i += 2) out.push(p[i] * c - p[i + 1] * s, p[i] * s + p[i + 1] * c);
    return out;
  };
  /* 把零件推回画布内，保证整件可见。 */
  function settle(base, x, y, r, s) {
    const kind = formOf(base, { s });
    let lo = [-kind.r, -kind.r], hi = [kind.r, kind.r];
    if (!kind.r) {
      const p = spin(kind.poly || kind.line, r), pad = (kind.w || 0) / 2;
      const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2);
      lo = [Math.min(...xs) - pad, Math.min(...ys) - pad]; hi = [Math.max(...xs) + pad, Math.max(...ys) + pad];
    }
    const fit = (v, k) => Math.max(Math.ceil(-lo[k] - 1e-6), Math.min(Math.floor(100 - hi[k] + 1e-6), Math.round(v)));
    return Object.assign({ x: fit(x, 0), y: fit(y, 1), r }, kind !== base && { s: 1 });
  }
  function partShape(base, it) {
    const kind = formOf(base, it);
    if (kind.r) return { t: 'circle', c: kind.c, x: it.x, y: it.y, r: kind.r };
    const p = spin(kind.poly || kind.line, it.r).map((v, i) => +(v + (i % 2 ? it.y : it.x)).toFixed(1));
    return kind.line ? { t: 'line', c: kind.c, w: kind.w, p } : { t: 'poly', c: kind.c, p };
  }
  const okPart = (kind, it) => {
    if (it === null) return true;
    if (!it || !Number.isInteger(it.x) || !Number.isInteger(it.y) || !Number.isInteger(it.r)) return false;
    if (it.r % STEP || it.r < 0 || it.r >= (kind.turn || 1)) return false;
    if (it.s !== undefined && !(it.s === 1 && kind.short)) return false;
    const q = settle(kind, it.x, it.y, it.r, it.s);
    return q.x === it.x && q.y === it.y;
  };

  function looseTool(key, name, kinds, tip) {
    return {
      key, name, tip, kinds,
      empty: () => Array(kinds.length).fill(null),
      valid: d => Array.isArray(d) && d.length === kinds.length && d.every((it, i) => okPart(kinds[i], it)),
      missing: d => d.some(Boolean) ? null : '至少放一件',
      edit(d, a) {
        if (!isInt(a.i, 0, kinds.length)) return bad('input');
        const it = d[a.i], kind = kinds[a.i];
        if (a.op === 'put') {
          if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return bad('input');
          /* 新放的木棍由 s 定长短，已经在台上的保持原样。 */
          if (a.s && !kind.short) return bad('input');
          return { data: swapIn(d, a.i, settle(kind, a.x, a.y, it ? it.r : 0, it ? it.s : a.s)) };
        }
        if (!it) return bad('input');
        if (a.op === 'take') return { data: swapIn(d, a.i, null) };
        /* 已放下的木棍长短互换，中心与角度不变，伸出台外的推回来。 */
        if (a.op === 'size') return kind.short ? { data: swapIn(d, a.i, settle(kind, it.x, it.y, it.r, it.s ? 0 : 1)) } : bad('input');
        if (a.op === 'turn') {
          /* 带 to 是一次转到位（拖圆钮），带 by 是按钮一格一格转。 */
          if (a.to !== undefined) return isInt(a.to, 0, kind.turn || 1) && a.to % STEP === 0 ? { data: swapIn(d, a.i, settle(kind, it.x, it.y, a.to, it.s)) } : bad('input');
          if (![STEP, -STEP, 45, 90].includes(a.by)) return bad('input');
          if (!kind.turn) return bad('round');
          return { data: swapIn(d, a.i, settle(kind, it.x, it.y, (it.r + a.by + kind.turn) % kind.turn, it.s)) };
        }
        return bad('input');
      },
      shapes: d => d.map((it, i) => it && partShape(kinds[i], it)).filter(Boolean),
      count: d => d.filter(Boolean).length
    };
  }

  /* ---------- 五套材料，顺序即轮转环 ---------- */
  const cordLength = c => c.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - c[i - 1][0], p[1] - c[i - 1][1]) : 0), 0);
  /* 弯绳：第一个点多带一个 1，如 [x, y, 1]；不带的是折线，旧存档因此照常有效。
     弧线穿过每个绳点（向心 Catmull-Rom，间距悬殊也不打圈），画面与比对都用同一串短线。 */
  const isBent = c => !!(c[0] && c[0][2]);
  const spot = (c, k, x, y) => swapIn(c, k, k === 0 && isBent(c) ? [x, y, 1] : [x, y]);
  /* 合拢：第四点正好落在第一点上，绳子围成一圈。 */
  const isLoop = c => c.length === POINTS && c[0][0] === c[POINTS - 1][0] && c[0][1] === c[POINTS - 1][1];
  const BEND = 8;
  function curve(c) {
    const out = [], n = c.length, mix = (a, b, ta, tb, t) => (tb - ta < 1e-6 ? b : [0, 1].map(k => (a[k] * (tb - t) + b[k] * (t - ta)) / (tb - ta)));
    const mirror = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]], gap = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1]));
    const loop = isLoop(c);   // 合拢的弯绳首尾也接得圆滑，不留尖角
    const put = p => out.push(...p.slice(0, 2).map(v => +Math.max(2, Math.min(98, v)).toFixed(1)));
    put(c[0]);
    for (let i = 1; i < n; i++) {
      const b = c[i - 1], d = c[i], a = c[i - 2] || (loop ? c[n - 2] : mirror(b, d)), e = c[i + 1] || (loop ? c[1] : mirror(d, b)), t1 = gap(a, b), t2 = t1 + gap(b, d), t3 = t2 + gap(d, e);
      for (let k = 1; k <= BEND; k++) {
        const t = t1 + (t2 - t1) * k / BEND, p = mix(a, b, 0, t1, t), q = mix(b, d, t1, t2, t), r = mix(d, e, t2, t3, t);
        put(k === BEND ? d : mix(mix(p, q, 0, t2, t), mix(q, r, t1, t3, t), t1, t2, t));
      }
    }
    return out;
  }
  const TOOLS = [
    {
      key: 'brick', name: '彩砖', tip: '六色砖填满九格',
      empty: () => Array(CELLS).fill(null),
      valid: d => Array.isArray(d) && d.length === CELLS && d.every(c => c === null || isInt(c, 0, BRICKS.length)),
      missing(d) { const n = d.filter(c => c === null).length; return n ? `还差 ${n} 块砖` : null; },
      edit(d, a) {
        if (a.op === 'swap') {
          if (!isInt(a.from, 0, CELLS) || !isInt(a.to, 0, CELLS)) return bad('input');
          return { data: swapIn(swapIn(d, a.from, d[a.to]), a.to, d[a.from]) };
        }
        /* 一笔划过几格，只填空格，算一步。 */
        if (a.op === 'fill') return Array.isArray(a.cells) && a.cells.every(c => isInt(c, 0, CELLS)) && isInt(a.brick, 0, BRICKS.length) ? { data: d.map((c, i) => (c === null && a.cells.includes(i) ? a.brick : c)) } : bad('input');
        if (!isInt(a.cell, 0, CELLS)) return bad('input');
        if (a.op === 'erase') return { data: swapIn(d, a.cell, null) };
        if (a.op === 'place' && isInt(a.brick, 0, BRICKS.length)) return { data: swapIn(d, a.cell, a.brick) };
        return bad('input');
      },
      shapes: d => d.map((c, i) => c === null ? null : { t: 'rect', c, x: i % 3 * 100 / 3, y: Math.floor(i / 3) * 100 / 3, w: 100 / 3, h: 100 / 3 }).filter(Boolean)
    },
    {
      key: 'cord', name: '长绳', tip: '一两条绳，每条四点，可弯',
      empty: () => Array(CORDS).fill(null).map(() => []),
      valid: d => Array.isArray(d) && d.length === CORDS && d.every(c => Array.isArray(c) && c.length <= POINTS &&
        c.every((p, k) => Array.isArray(p) && (p.length === 2 || (p.length === 3 && k === 0 && p[2] === 1)) && isInt(p[0], 2, 99) && isInt(p[1], 2, 99))),
      missing(d) {
        if (!d.some(c => c.length)) return '至少拉一条绳';
        for (let i = 0; i < CORDS; i++) {
          if (d[i].length && d[i].length < POINTS) return `${CORD_NAMES[i]}还差 ${POINTS - d[i].length} 个点`;
          if (d[i].length && cordLength(d[i]) < CORD_MIN) return `${CORD_NAMES[i]}再拉长一点`;
        }
        return null;
      },
      edit(d, a) {
        if (!isInt(a.i, 0, CORDS)) return bad('input');
        const c = d[a.i];
        if (a.op === 'take') return c.length ? { data: swapIn(d, a.i, []) } : bad('input');
        /* 折线与弧线互换，绳点不动。两个点以内看不出差别，不让换。 */
        if (a.op === 'bend') return c.length > 2 ? { data: swapIn(d, a.i, [isBent(c) ? c[0].slice(0, 2) : c[0].concat(1)].concat(c.slice(1))) } : bad('input');
        if (a.op !== 'put' || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return bad('input');
        const fit = v => Math.max(2, Math.min(98, Math.round(v)));
        const p = [fit(a.x), fit(a.y)];
        /* 不带 p 是续一个点，带 p 是移动已有的点。 */
        if (a.p === undefined || a.p === null) return c.length < POINTS ? { data: swapIn(d, a.i, c.concat([p])) } : bad('full');
        if (!isInt(a.p, 0, c.length)) return bad('input');
        /* 带 both 时，合拢处的两个点一起动，圈不会散。 */
        const ends = a.both && isLoop(c) && a.p % (POINTS - 1) === 0 ? [0, POINTS - 1] : [a.p];
        return { data: swapIn(d, a.i, ends.reduce((o, k) => spot(o, k, p[0], p[1]), c)) };
      },
      shapes: d => d.map((c, i) => c.length > 1 && { t: 'line', c: ['#2f4a86', '#b4502f'][i], w: 3, p: isBent(c) ? curve(c) : c.flat() }).filter(Boolean)
    },
    looseTool('stick', '棍石', STICKS, '四棍长短任选加四石，可剩'),
    looseTool('block', '积木', BLOCKS, '六块可叠，不必用完'),
    {
      key: 'stamp', name: '印章', tip: '恰好选三枚物象章',
      empty: () => [],
      valid: d => Array.isArray(d) && d.length <= STAMP_COUNT && d.every(i => isInt(i, 0, STAMPS.length)) && new Set(d).size === d.length,
      missing: d => d.length < STAMP_COUNT ? `还差 ${STAMP_COUNT - d.length} 枚章` : null,
      edit(d, a) {
        if (a.op !== 'toggle' || !isInt(a.i, 0, STAMPS.length)) return bad('input');
        if (d.includes(a.i)) return { data: d.filter(x => x !== a.i) };
        if (!TRAY.includes(a.i)) return bad('input');
        return d.length < STAMP_COUNT ? { data: d.concat([a.i]) } : bad('full');
      },
      shapes: () => []
    }
  ];
  TOOLS.forEach(t => {
    const edit = t.edit;
    t.edit = (d, a) => {
      if (!a) return bad('input');
      const r = a.op === 'clear' ? { data: t.empty() } : edit(d, a);
      return r.data && JSON.stringify(r.data) === JSON.stringify(d) ? bad('same') : r;
    };
    t.sealed = d => t.valid(d) && t.missing(d) === null;
  });

  /* 点到图元的距离，落在里面为 0。供选取与以后的特征提取共用。 */
  function distance(s, x, y) {
    if (s.t === 'circle') return Math.max(0, Math.hypot(x - s.x, y - s.y) - s.r);
    if (s.t === 'rect') return Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h));
    const n = s.p.length / 2, closed = s.t === 'poly';
    let best = Infinity, inside = false;
    for (let i = closed ? 0 : 1; i < n; i++) {
      const j = (i + n - 1) % n, ax = s.p[j * 2], ay = s.p[j * 2 + 1], bx = s.p[i * 2], by = s.p[i * 2 + 1], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      if (closed && (ay > y) !== (by > y) && x < dx * (y - ay) / dy + ax) inside = !inside;
    }
    return inside ? 0 : Math.max(0, best - (s.w || 0) / 2);
  }

  G.tools = { TOOLS, BRICKS, CORD_NAMES, POINTS, STAMPS, TRAY, STAMP_COUNT, STEP, isBent, isLoop, formOf, partShape, distance };
})(globalThis);
