'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
['rng', 'tools', 'rules', 'scenes', 'stamps'].forEach(f => require('../js/' + f + '.js'));
const { rules, tools, scenes, stamps } = globalThis.JG;
const { TOOLS } = tools;

const base = s => ({ id: s.id, seat: s.seat, seq: s.seq });
const go = (s, a) => { const r = rules.apply(s, { ...base(s), ...a }); assert.ok(r.ok, r.error); return r.state; };
const no = (s, a, error) => {
  const before = JSON.stringify(s);
  const r = rules.apply(s, { ...base(s), ...a });
  assert.equal(r.ok, false); assert.equal(r.error, error);
  assert.equal(r.state, s); assert.equal(JSON.stringify(s), before);
};
const ed = (s, edit) => go(s, { type: 'edit', edit });
const noEd = (s, edit, error) => no(s, { type: 'edit', edit }, error);
const game = (seed = 7, mode = 'trio') => rules.newGame({ seed, mode, id: 1 });

/* 每套材料一份最小合法作品的编辑步骤。 */
const STEPS = {
  brick: Array.from({ length: 9 }, (_, cell) => ({ op: 'place', cell, brick: cell % 6 })),
  cord: [[10, 70], [30, 40], [70, 40], [90, 70]].map(([x, y]) => ({ op: 'put', i: 0, x, y })),
  stick: [{ op: 'put', i: 0, x: 50, y: 50 }, { op: 'turn', i: 0, by: 15 }, { op: 'put', i: 4, x: 20, y: 20 }],
  block: [{ op: 'put', i: 5, x: 50, y: 60 }],
  stamp: [{ op: 'toggle', i: 0 }, { op: 'toggle', i: 5 }, { op: 'toggle', i: 12 }]
};
const make = s => STEPS[TOOLS[rules.toolOf(s.seat, s.round)].key].reduce(ed, s);
const seal = s => go(make(s), { type: 'seal' });
/* 用指定坐标猜完一席；picks 按席位给出，自己那格忽略。 */
const guess = (s, picks) => {
  picks.forEach((at, of) => { if (of !== s.seat) s = go(s, { type: 'pick', of, at }); });
  return go(s, { type: 'lock' });
};
/* 只换材料不走轮次的单席局面，用来单测每套工具。 */
const bench = k => { let s = game(1, 'solo'); while (s.round < k) s = go(seal(s), { type: 'next' }); return s; };

test('坐标袋：27 枚，每坐标恰三枚，同种子一致，可出现同轮重复', () => {
  let repeated = 0;
  for (let seed = 0; seed < 500; seed++) {
    const bag = rules.makeBag(seed);
    assert.equal(bag.tokens.length, 27);
    for (let i = 0; i < 9; i++) assert.equal(bag.tokens.filter(t => t === i).length, 3);
    assert.deepEqual(bag, rules.makeBag(seed));
    if (new Set(bag.tokens.slice(0, 3)).size < 3) repeated++;
  }
  assert.ok(repeated > 0);
});

test('材料轮转：每席五轮各用一次，同轮三席互不相同', () => {
  for (let seat = 0; seat < 3; seat++) assert.equal(new Set([0, 1, 2, 3, 4].map(r => rules.toolOf(seat, r))).size, 5);
  for (let r = 0; r < 5; r++) assert.equal(new Set([0, 1, 2].map(s => rules.toolOf(s, r))).size, 3);
});

test('彩砖：缺一格不可封存，铺换拆撤都可逆，越界拒绝', () => {
  let s = make(bench(0));
  const full = s.draft;
  s = ed(s, { op: 'erase', cell: 4 }); no(s, { type: 'seal' }, 'incomplete');
  s = go(s, { type: 'undo' }); assert.deepEqual(s.draft, full);
  s = ed(s, { op: 'swap', from: 0, to: 8 }); assert.equal(s.draft[0], full[8]);
  noEd(s, { op: 'place', cell: 9, brick: 0 }, 'input'); noEd(s, { op: 'place', cell: 0, brick: 6 }, 'input'); noEd(s, { op: 'place', cell: 1.5, brick: 0 }, 'input');
  noEd(s, { op: 'put', i: 0, x: 1, y: 1 }, 'input'); noEd(s, undefined, 'input');
  s = ed(s, { op: 'clear' }); noEd(s, { op: 'clear' }, 'same'); no(s, { type: 'seal' }, 'incomplete');
  no(bench(0), { type: 'undo' }, 'empty');
});

test('长绳：四点成绳，半条、过短、第五点都不行，可只用一条', () => {
  const s0 = bench(1); no(s0, { type: 'seal' }, 'incomplete');
  let s = make(s0);
  noEd(s, { op: 'put', i: 0, x: 5, y: 5 }, 'full'); noEd(s, { op: 'put', i: 0, p: 4, x: 5, y: 5 }, 'input'); noEd(s, { op: 'put', i: 2, x: 5, y: 5 }, 'input'); noEd(s, { op: 'put', i: 1, x: NaN, y: 5 }, 'input');
  go(s, { type: 'seal' });
  const half = ed(s, { op: 'put', i: 1, x: 200, y: -9 });
  assert.deepEqual(half.draft[1], [[98, 2]]); no(half, { type: 'seal' }, 'incomplete');
  go(ed(half, { op: 'take', i: 1 }), { type: 'seal' });
  s = ed(s, { op: 'put', i: 0, p: 2, x: 60, y: 30 }); assert.deepEqual(s.draft[0][2], [60, 30]);
  let dot = s0; for (let k = 0; k < 4; k++) dot = ed(dot, { op: 'put', i: 0, x: 50, y: 50 + k });
  no(dot, { type: 'seal' }, 'incomplete');
});

test('弯绳：绳点不动，弧线穿过每个绳点且留在台内；移点不变直，来回两次还原；坏标记不收', () => {
  const C = TOOLS[1], bend = (d, i = 0) => C.edit(d, { op: 'bend', i }), points = [[10, 70], [30, 40], [70, 40], [90, 70]], d = [points, []];
  const b = bend(d).data; assert.deepEqual(b, [[[10, 70, 1], [30, 40], [70, 40], [90, 70]], []]); assert.ok(C.sealed(b)); assert.deepEqual(bend(b).data, d);
  assert.deepEqual(C.shapes(d)[0].p, points.flat());
  const through = c => { const p = C.shapes([c, []])[0].p; assert.ok(p.every(v => Number.isFinite(v) && v >= 2 && v <= 98)); const at = p.reduce((a, v, i) => (i % 2 ? a : a.concat([[v, p[i + 1]]])), []); c.forEach(q => assert.ok(at.some(k => k[0] === q[0] && k[1] === q[1]))); return at; };
  assert.ok(Math.min(...through(b[0]).map(q => q[1])) < 39, '拱顶高过两个绳点');
  /* 贴边、重合、首尾相接都算得出来。 */
  through([[2, 2, 1], [98, 2], [98, 98], [2, 98]]); through([[50, 50, 1], [50, 50], [50, 50], [90, 50]]); through([[20, 20, 1], [80, 20], [50, 80], [20, 20]]);
  const moved = C.edit(b, { op: 'put', i: 0, p: 0, x: 5, y: 60 }).data; assert.deepEqual(moved[0][0], [5, 60, 1]); assert.deepEqual(C.edit(b, { op: 'put', i: 0, p: 2, x: 60, y: 30 }).data[0].slice(0, 3), [[10, 70, 1], [30, 40], [60, 30]]);
  assert.equal(bend([points.slice(0, 2), []]).error, 'input'); assert.equal(bend(d, 1).error, 'input'); assert.equal(bend(d, 2).error, 'input');
  for (const c of [[[10, 70, 0]], [[10, 70, 2]], [[10, 70, true]], [[10, 70, 1, 1]], [[10, 70], [30, 40, 1]]]) assert.equal(C.valid([c, []]), false);
});

test('棍石与积木：整件留在画布内，旋转成圈，空台不可封存', () => {
  for (const k of [2, 3]) {
    const s0 = bench(k), kinds = TOOLS[k].kinds;
    no(s0, { type: 'seal' }, 'incomplete'); noEd(s0, { op: 'turn', i: 0, by: 15 }, 'input'); noEd(s0, { op: 'take', i: 0 }, 'input'); noEd(s0, { op: 'put', i: kinds.length, x: 1, y: 1 }, 'input');
    kinds.forEach((kind, i) => {
      for (const [x, y] of [[-50, -50], [150, 150], [50, 50], [0, 100]]) {
        let s = ed(s0, { op: 'put', i, x, y });
        if (!kind.turn) { noEd(s, { op: 'turn', i, by: 15 }, 'round'); continue; }
        noEd(s, { op: 'turn', i, by: 7 }, 'input');
        for (let n = 0; n < kind.turn / 15; n++) {
          assert.ok(TOOLS[k].valid(s.draft), kind.name);
          const sh = tools.partShape(kind, s.draft[i]), pad = (sh.w || 0) / 2;
          sh.p.forEach(v => assert.ok(v - pad >= -0.1 && v + pad <= 100.1, `${kind.name} 出界 ${v}`));
          s = ed(s, { op: 'turn', i, by: 15 });
        }
        assert.equal(s.draft[i].r, 0);
      }
    });
    go(ed(s0, { op: 'put', i: 1, x: 50, y: 50 }), { type: 'seal' });
  }
});

test('印章：恰选三枚，不重复，第四枚拒绝', () => {
  assert.equal(stamps.count, tools.STAMPS.length);
  let s = bench(4); no(ed(s, { op: 'toggle', i: 1 }), { type: 'seal' }, 'incomplete');
  s = make(s); noEd(s, { op: 'toggle', i: 1 }, 'full'); [20, 16, 17].forEach(i => noEd(s, { op: 'toggle', i }, 'input'));
  assert.equal(tools.TRAY.length, 18); assert.equal(new Set(tools.TRAY).size, 18); assert.ok(TOOLS[4].valid([0, 10, 17]), '旧存档里的骆驼章仍算合法');
  no(ed(s, { op: 'toggle', i: 5 }), { type: 'seal' }, 'incomplete');
  go(s, { type: 'seal' });
  assert.equal(TOOLS[4].valid([1, 1, 2]), false);
});

test('封存后不可改；越席、过期、别局的动作不处理；没猜完不能交', () => {
  const s0 = make(game()), s1 = go(s0, { type: 'seal' });
  no(s1, { type: 'seal', seq: s0.seq, seat: 0 }, 'stale'); no(s1, { type: 'seal', seat: 0 }, 'seat'); no(s1, { type: 'undo' }, 'empty'); no(s1, { type: 'undo', id: 2 }, 'stale');
  no(s1, { type: 'pick', of: 0, at: 1 }, 'phase');
  let g = seal(seal(s1)); assert.equal(g.phase, 'guess');
  no(g, { type: 'edit', edit: { op: 'clear' } }, 'phase'); no(g, { type: 'pick', of: 0, at: 1 }, 'input'); no(g, { type: 'pick', of: 1, at: 9 }, 'input'); no(g, { type: 'pick', of: 3, at: 1 }, 'input');
  g = go(g, { type: 'pick', of: 1, at: 4 }); no(g, { type: 'lock' }, 'incomplete');
  g = go(g, { type: 'pick', of: 2, at: 4 }); g = go(g, { type: 'pick', of: 2, at: 5 });
  g = go(g, { type: 'lock' }); assert.deepEqual(g.rounds[0].guesses[0], [null, 4, 5]); assert.equal(g.seat, 1);
});

test('固定局面：甲乙造 3，丙造 7，三席各得 2 分，每分都有来源', () => {
  const r = rules.scoreRound([3, 3, 7], [[null, 3, 0], [1, null, 1], [3, 3, null]]);
  assert.deepEqual(r.edges.filter(e => e.hit).map(e => [e.by, e.of]), [[0, 1], [2, 0], [2, 1]]);
  assert.deepEqual(r.guessed, [1, 0, 2]); assert.deepEqual(r.read, [1, 2, 0]); assert.deepEqual(r.total, [2, 2, 2]);

  /* 同一局面从发坐标走到揭晓。找一个前三枚恰为 甲＝乙≠丙 的种子。 */
  let seed = 0; const first = () => rules.makeBag(seed).tokens;
  while (!(first()[0] === 3 && first()[1] === 3 && first()[2] === 7)) seed++;
  let s = seal(seal(seal(game(seed))));
  s = guess(s, [null, 3, 0]); s = guess(s, [1, null, 1]);
  assert.equal(rules.resultOf(s, 0), null); assert.deepEqual(rules.totals(s), [0, 0, 0]);
  s = guess(s, [3, 3, null]);
  assert.equal(s.phase, 'reveal'); assert.deepEqual(rules.totals(s), [2, 2, 2]);
});

test('穷举一轮全部命中组合：总分是命中边的两倍，每席不超过 4', () => {
  const pairs = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
  for (const targets of [[3, 3, 7], [1, 1, 1], [0, 4, 8]]) for (let m = 0; m < 64; m++) {
    const g = [0, 1, 2].map(() => [null, null, null]);
    pairs.forEach(([by, of], k) => { g[by][of] = m >> k & 1 ? targets[of] : (targets[of] + 1) % 9; });
    const r = rules.scoreRound(targets, g), hits = pairs.filter((_, k) => m >> k & 1);
    assert.equal(r.total.reduce((a, b) => a + b), hits.length * 2);
    r.total.forEach((v, i) => { assert.ok(v <= 4); assert.equal(v, hits.filter(e => e.includes(i)).length); });
  }
  assert.deepEqual(rules.ranking([5, 9, 9]).map(x => [x.seat, x.rank]), [[1, 1], [2, 1], [0, 3]]);
});

test('三人局五轮走完：全猜中得 20 分封顶，每一步存档都能恢复', () => {
  let s = game(123);
  const check = () => assert.deepEqual(rules.restore(JSON.stringify(s)), s);
  for (let r = 0; r < 5; r++) {
    for (let k = 0; k < 3; k++) { check(); s = make(s); check(); s = go(s, { type: 'seal' }); }
    const t = rules.targetsOf(s, r); assert.deepEqual(t, s.bag.slice(r * 3, r * 3 + 3));
    for (let k = 0; k < 3; k++) { check(); s = go(s, { type: 'pick', of: (k + 1) % 3, at: t[(k + 1) % 3] }); check(); s = guess(go(s, { type: 'pick', of: (k + 1) % 3, at: (t[(k + 1) % 3] + 1) % 9 }), t); }
    check(); assert.deepEqual(rules.totals(s), Array(3).fill(4 * (r + 1))); s = go(s, { type: 'next' });
  }
  check(); assert.equal(s.phase, 'end'); assert.deepEqual(rules.totals(s), [20, 20, 20]); no(s, { type: 'next' }, 'phase');
});

test('席位副本不含别人的目标、作品和暗选', () => {
  let s = seal(game(5));
  const alter = p => { const c = JSON.parse(JSON.stringify(s)); p(c); return c; };
  const same = (seat, p) => assert.deepEqual(rules.view(alter(p), seat), rules.view(s, seat));
  same(1, c => { c.bag[0] = (c.bag[0] + 1) % 9; c.bag[2] = (c.bag[2] + 1) % 9; c.rounds[0].works[0][0] = 5; });
  same(0, c => { c.draft = [[[9, 9]], []]; c.history = [1]; });
  s = guess(seal(seal(s)), [null, 1, 2]);
  same(1, c => { c.bag[0] = 8 - c.bag[0]; c.bag[2] = 8 - c.bag[2]; c.rounds[0].guesses[0] = [null, 7, 7]; });
  same(2, c => { c.picks = [6, null, 6]; });
});

test('损坏或被改动的存档不采用', () => {
  const s = guess(seal(seal(seal(game(5)))), [null, 1, 2]);
  assert.ok(rules.restore(JSON.stringify(s)));
  const bad = (p, from = s) => assert.equal(rules.restore(JSON.stringify({ ...from, ...p })), null);
  for (const raw of ['', '{', 'null', '[]', '{}', '{"v":1}']) assert.equal(rules.restore(raw), null);
  bad({ v: 99 }); bad({ mode: 'x' }); bad({ mode: 'toString' }); bad({ seed: 6 }); bad({ phase: 'x' }); bad({ round: 1 }); bad({ seat: 2 }); bad({ seat: 3 }); bad({ rng: 1 });
  bad({ picks: [1, 1, 1] }); bad({ draft: [] }); bad({ rounds: [] }); bad({ phase: 'reveal', seat: 0 });
  bad({ rounds: [{ ...s.rounds[0], guesses: [[null, 1, null]] }] }); bad({ rounds: [{ ...s.rounds[0], works: [[], [], []] }] });
  bad({ draft: [1] }, game()); bad({ history: [null] }, game());
});

test('三轮快局：任意材料起步，三轮收尾，每席三种材料不重样；存档校验轮数与起点', () => {
  for (let first = 0; first < 5; first++) {
    let s = rules.newGame({ seed: 11, mode: 'trio', id: 1, len: 3, first });
    const go = a => { const r = rules.apply(s, { id: 1, seat: s.seat, seq: s.seq, ...a }); assert.ok(r.ok, r.error); s = r.state; assert.deepEqual(rules.restore(JSON.stringify(s)), s); };
    const SAMPLE = [Array(9).fill(1), [[[10, 10], [40, 10], [70, 10], [90, 10]], []], tools.TOOLS[2].edit(tools.TOOLS[2].empty(), { op: 'put', i: 0, x: 50, y: 50 }).data, tools.TOOLS[3].edit(tools.TOOLS[3].empty(), { op: 'put', i: 0, x: 50, y: 50 }).data, [0, 1, 2]];
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 3; k++) { const t = rules.view(s, k).tool; assert.equal(t, (k + r + first) % 5); s = { ...s, draft: SAMPLE[t] }; go({ type: 'seal' }); }
      const goal = rules.targetsOf(s, r);
      for (let k = 0; k < 3; k++) { [0, 1, 2].filter(o => o !== k).forEach(of => go({ type: 'pick', of, at: goal[of] })); go({ type: 'lock' }); }
      go({ type: 'next' });
    }
    assert.equal(s.phase, 'end'); assert.deepEqual(rules.totals(s), [12, 12, 12]);
    for (const p of [{ len: 4 }, { len: 5 }, { first: 5 }, { first: (first + 1) % 5 }]) assert.equal(rules.restore(JSON.stringify({ ...s, ...p })), null);
  }
  const old = JSON.parse(JSON.stringify(rules.newGame({ seed: 1, mode: 'trio', id: 1 }))); delete old.len; delete old.first;
  assert.deepEqual([rules.restore(JSON.stringify(old)).len, rules.restore(JSON.stringify(old)).first], [5, 0]);
});

test('对局与练习分开存；旧版存在同一格的练习仍能读到', () => {
  const box = new Map(); globalThis.localStorage = { getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, v) };
  require('../js/store.js'); const { store } = globalThis.JG, a = rules.newGame({ seed: 1, mode: 'versus', id: 1 }), b = rules.newGame({ seed: 2, mode: 'solo', id: 2 });
  store.save(a); store.save(b); assert.deepEqual(store.load(), { play: a, solo: b, day: null });
  box.clear(); box.set(store.KEYS.play, JSON.stringify(b)); assert.deepEqual(store.load(), { play: null, solo: b, day: null });
  box.set(store.KEYS.play, '{坏'); assert.deepEqual(store.load(), { play: null, solo: null, day: null });
});

scenes.groups.forEach((g, no) => test(`第 ${no + 1} 组每幅场景都有一组三枚印章，与它的交并比高过其余八幅`, () => {
  const sets = g.map(s => s.things.split(' '));
  sets.flat().forEach(t => assert.ok(tools.STAMPS.includes(t), t));
  const iou = (a, b) => { const k = a.filter(x => b.includes(x)).length; return k / (a.length + b.length - k); };
  const n = tools.STAMPS.length;
  sets.forEach((own, i) => {
    let best = -1;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) {
      const pick = [a, b, c].map(x => tools.STAMPS[x]);
      best = Math.max(best, iou(pick, own) - Math.max(...sets.map((o, k) => (k === i ? 0 : iou(pick, o)))));
    }
    assert.ok(best > 0.1, g[i].name + ' 印章无法区分');
  });
}));

/* 内容预检：以点采样求各区平均色，再取最接近的砖。 */
function colorAt(shapes, x, y) {
  let c = -1;
  for (const s of shapes) {
    let hit = false;
    if (s.t === 'rect') hit = x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
    else if (s.t === 'circle') hit = Math.hypot(x - s.x, y - s.y) <= s.r;
    else {
      const n = s.p.length / 2, P = i => [s.p[i * 2], s.p[i * 2 + 1]];
      if (s.t === 'poly') for (let i = 0, j = n - 1; i < n; j = i++) {
        const [ax, ay] = P(i), [bx, by] = P(j);
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
      } else for (let i = 1; i < n; i++) {
        const [ax, ay] = P(i - 1), [bx, by] = P(i), dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= s.w / 2) hit = true;
      }
    }
    if (hit) c = s.c;
  }
  return c;
}
const RGB = scenes.COLORS.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
const dist = (a, b) => a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0);
function means(scene) {
  const all = scenes.shapes(scene);
  return Array.from({ length: 9 }, (_, k) => {
    const sum = [0, 0, 0]; let n = 0;
    for (let y = 1; y < 33; y += 2) for (let x = 1; x < 33; x += 2) {
      const c = colorAt(all, k % 3 * 33.33 + x, Math.floor(k / 3) * 33.33 + y);
      assert.ok(c >= 0, scene.name + ' 有未涂色区域');
      RGB[c].forEach((v, i) => { sum[i] += v; }); n++;
    }
    return sum.map(v => v / n);
  });
}

scenes.groups.forEach((g, no) => test(`第 ${no + 1} 组九图：图元合法，彩砖最近色草案都能唯一认回原景`, () => {
  assert.equal(g.length, 9);
  assert.equal(new Set(g.map(s => s.name)).size, 9);
  const M = g.map(means);
  M.forEach((m, i) => {
    const draft = m.map(c => RGB.reduce((b, v, k) => dist(v, c) < dist(RGB[b], c) ? k : b, 0));
    const d = M.map(o => o.reduce((t, c, k) => t + dist(c, RGB[draft[k]]), 0) / (9 * 3 * 255));
    const order = d.map((v, k) => [v, k]).sort((a, b) => a[0] - b[0]);
    console.log(`${g[i].name} 草案 ${draft.join('')} 距离 ${order[0][0].toFixed(3)}，次近 ${g[order[1][1]].name} ${order[1][0].toFixed(3)}`);
    assert.equal(order[0][1], i, g[i].name + ' 会被认成 ' + g[order[0][1]].name);
    assert.ok(order[1][0] - order[0][0] > 0.01, g[i].name + ' 与次近图差距过小');
  });
}));

test('五组共四十五幅场景，短名与编号各不相同', () => {
  const all = scenes.groups.flat();
  assert.equal(all.length, 45);
  for (const k of ['name', 'key']) assert.equal(new Set(all.map(s => s[k])).size, 45);
});

test('练习自选目标：五种材料都造这一幅；拿回来再改；对局不许指定，坏目标不采用', () => {
  let s = rules.newGame({ seed: 3, mode: 'solo', id: 1, goal: 6, first: 2 });
  const go = a => { const r = rules.apply(s, { id: 1, seat: 0, seq: s.seq, ...a }); assert.ok(r.ok, r.error); s = r.state; assert.deepEqual(rules.restore(JSON.stringify(s)), s); };
  for (let r = 0; r < 5; r++) assert.deepEqual(rules.targetsOf(s, r), [6]);
  go({ type: 'edit', edit: { op: 'put', i: 0, x: 50, y: 50 } }); const work = s.draft; go({ type: 'seal' }); assert.equal(s.phase, 'reveal');
  go({ type: 'redo' }); assert.deepEqual([s.phase, s.round, s.draft, s.history], ['build', 0, work, []]);
  go({ type: 'edit', edit: { op: 'turn', i: 0, by: 90 } }); go({ type: 'undo' }); assert.deepEqual(s.draft, work); go({ type: 'seal' }); go({ type: 'next' }); assert.equal(rules.view(s, 0).target, 6); assert.equal(s.round, 1);
  for (const goal of [9, -1, '6', 1.5]) assert.equal(rules.restore(JSON.stringify({ ...s, goal })), null);
  const old = JSON.parse(JSON.stringify(s)); delete old.goal; assert.equal(rules.restore(JSON.stringify(old)).goal, null);
  const v = rules.newGame({ seed: 3, mode: 'versus', id: 1, goal: 6 }); assert.equal(v.goal, null); assert.equal(rules.restore(JSON.stringify({ ...v, goal: 6 })), null);
  let t = guess(guess(guess(seal(seal(seal(game(5)))), [null, 1, 2]), [1, null, 1]), [1, 1, null]); assert.equal(t.phase, 'reveal'); no(t, { type: 'redo' }, 'phase');
});

test('终局小结：与逐轮结果逐条相符，印章不计入上下盲区，只说真人那几席', () => {
  require('../js/summary.js'); const { summary } = globalThis.JG;
  /* 只需要 resultOf 用得到的字段。五轮全抽 0，甲依次用彩砖、长绳、棍石、积木、印章。 */
  const s = { ...rules.newGame({ seed: 1, mode: 'versus', id: 1 }), bag: Array(27).fill(0), phase: 'end', round: 4 };
  const mk = (mine, b, c) => ({ works: [], guesses: [[null, ...mine], [b, null, 0], [c, 0, null]] });
  s.rounds = [mk([0, 0], 0, 0), mk([5, 0], 1, 0), mk([0, 1], 1, 1), mk([5, 0], 1, 0), mk([0, 0], 1, 1)];
  const o = summary.of(s, 0);
  assert.deepEqual([o.loved, o.lost, o.asked, o.right], [[0], [2, 4], 10, 7]);
  assert.deepEqual(o.blind, [{ seat: 1, count: 3 }, { seat: 2, count: 1 }]);
  assert.deepEqual(o.wrong.map(w => [w.round, w.of, w.tool, w.target, w.at, w.times]), [[1, 1, 2, 0, 5, 2], [3, 1, 4, 0, 5, 2], [2, 2, 4, 0, 1, 1]]);
  s.rounds = Array(5).fill(mk([0, 0], 0, 0)); const all = summary.of(s, 0); assert.deepEqual([all.loved.length, all.lost, all.wrong, all.blind, all.right], [5, [], [], [], 10]);
  const trio = { ...s, mode: 'trio' }; trio.rounds = Array(5).fill(mk([0, 0], 1, 1)); assert.deepEqual(summary.of(trio, 0).blind, []); assert.equal(summary.of(trio, 1).asked, 10);
  assert.equal(summary.of({ ...s, phase: 'build', round: 2, rounds: s.rounds.slice(0, 3) }, 0).asked, 4);
});

test('没有哪枚印章只属于一幅图：摆出来的每枚至少两幅用得上，场景里不出现停用的章', () => {
  const all = scenes.ALL.flatMap(s => s.things.split(' ')), uses = i => all.filter(t => t === tools.STAMPS[i]).length;
  tools.TRAY.forEach(i => assert.ok(uses(i) >= 2, tools.STAMPS[i] + uses(i))); [16, 17].forEach(i => assert.equal(uses(i), 0));
});

test('拖圆钮旋转：一次转到位，只收 15 度的整数倍，圆形不能转，贴边时推回台内', () => {
  const T = TOOLS[2], put = (i, x, y) => T.edit(T.empty(), { op: 'put', i, x, y }).data, d = put(0, 50, 50), turn = (w, i, to) => T.edit(w, { op: 'turn', i, to });
  assert.equal(turn(d, 0, 105).data[0].r, 105); assert.equal(d[0].r, 0);
  [7, 180, -15, 1.5, '15', null, NaN].forEach(to => assert.equal(turn(d, 0, to).error, 'input', String(to))); assert.equal(turn(d, 0, 0).error, 'same'); assert.equal(turn(d, 1, 15).error, 'input');
  assert.equal(turn(put(4, 50, 50), 4, 15).error, 'input'); const edge = turn(put(0, 50, 2), 0, 90).data; assert.ok(edge[0].y >= 20 && T.valid(edge));
});

test('图墙编号：每组每幅来回换算一致，混编按 deck 查', () => {
  scenes.CODES.forEach(g => scenes.wallOf(g, null).forEach((s, i) => { const id = scenes.idAt(g, null, i); assert.equal(scenes.ALL[id], s); assert.deepEqual(scenes.spotOf(id), { group: g, at: i }); }));
  const d = scenes.deal(9); scenes.wallOf(2, d).forEach((s, i) => assert.equal(scenes.ALL[scenes.idAt(2, d, i)], s));
});

test('彩砖一笔划过：只填空格，算一步，越界拒绝，全是满格时不算动作', () => {
  const T = TOOLS[0], d = T.edit(T.empty(), { op: 'place', cell: 1, brick: 5 }).data, f = (w, cells, brick = 2) => T.edit(w, { op: 'fill', cells, brick });
  assert.deepEqual(f(d, [0, 1, 2]).data, [2, 5, 2, null, null, null, null, null, null]); assert.equal(f(d, [1]).error, 'same');
  [[[9]], [[0], 6], ['0'], [null]].forEach(a => assert.equal(f(d, ...a).error, 'input'));
});

test('合拢的绳：第四点落在起点上，合拢处带 both 一起动，不带就拆开；弯着合拢首尾圆滑；四十五度旋转', () => {
  const t = tools.TOOLS[1], put = (d, x, y, o = {}) => t.edit(d, { op: 'put', i: 0, x, y, ...o }).data;
  let d = [[20, 70], [50, 20], [80, 70], [20, 70]].reduce((w, p) => put(w, ...p), t.empty());
  assert.ok(tools.isLoop(d[0])); assert.ok(t.sealed(d));
  let m = put(d, 30, 80, { p: 3, both: true }); assert.deepEqual([m[0][0], m[0][3]], [[30, 80], [30, 80]]); m = put(d, 30, 80, { p: 0, both: true }); assert.ok(tools.isLoop(m[0]));
  m = put(d, 30, 80, { p: 1, both: true }); assert.deepEqual(m[0], [[20, 70], [30, 80], [80, 70], [20, 70]]); assert.ok(!tools.isLoop(put(d, 30, 80, { p: 3 })[0]));
  const bent = t.edit(d, { op: 'bend', i: 0 }).data; assert.ok(tools.isLoop(bent[0])); assert.deepEqual(put(bent, 30, 80, { p: 3, both: true })[0][0], [30, 80, 1]);
  const p = t.shapes(bent)[0].p, n = p.length, a = [p[2] - p[0], p[3] - p[1]], b = [p[n - 2] - p[n - 4], p[n - 1] - p[n - 3]], turn = Math.acos((a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b)) * 180 / Math.PI;
  assert.ok(turn < 55, '接口转了 ' + turn + ' 度');
  const s = tools.TOOLS[3]; let q = s.edit(s.empty(), { op: 'put', i: 2, x: 50, y: 50 }).data; q = s.edit(q, { op: 'turn', i: 2, by: 45 }).data; assert.equal(q[2].r, 45); q = s.edit(q, { op: 'turn', i: 2, by: 45 }).data; assert.equal(q[2].r, 0);
});

test('开局种子：同一局里没有同图同材料；同种子结果不变；同图配别的材料仍会出现', () => {
  let again = 0;
  for (const mode of ['versus', 'duo', 'trio']) for (const len of [3, 5]) for (let k = 0; k < 120; k++) {
    const first = k % 5, seed = rules.freshSeed(k * 104729, { mode, len, first }); assert.equal(rules.freshSeed(k * 104729, { mode, len, first }), seed); assert.equal(rules.freshSeed(seed, { mode, len, first }), seed);
    const s = rules.newGame({ seed, mode, id: 1, len, first }), all = []; for (let r = 0; r < len; r++) rules.targetsOf(s, r).forEach((t, seat) => all.push([t, rules.toolOf(seat, r, first)]));
    assert.equal(new Set(all.map(String)).size, all.length); if (new Set(all.map(x => x[0])).size < all.length) again++; assert.deepEqual(rules.restore(JSON.stringify(s)), s);
  }
  assert.ok(again > 300);
});
