'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
['rng', 'rules', 'scenes'].forEach(f => require('../js/' + f + '.js'));
const { rules, scenes } = globalThis.JG;

const go = (s, a) => { const r = rules.apply(s, { seq: s.seq, ...a }); assert.ok(r.ok, r.error); return r.state; };
const no = (s, a, error) => {
  const before = JSON.stringify(s);
  const r = rules.apply(s, { seq: s.seq, ...a });
  assert.equal(r.ok, false); assert.equal(r.error, error);
  assert.equal(r.state, s); assert.equal(JSON.stringify(s), before);
};
const fillAll = (s, f = i => i % 6) => { for (let i = 0; i < 9; i++) s = go(s, { type: 'place', cell: i, brick: f(i) }); return s; };

test('坐标袋：27 枚，每坐标恰三枚，同种子一致，可出现同轮重复', () => {
  let repeated = 0;
  const first = new Set();
  for (let seed = 0; seed < 500; seed++) {
    const bag = rules.makeBag(seed);
    assert.equal(bag.tokens.length, 27);
    for (let i = 0; i < 9; i++) assert.equal(bag.tokens.filter(t => t === i).length, 3);
    assert.deepEqual(bag, rules.makeBag(seed));
    first.add(bag.tokens[0]);
    if (new Set(bag.tokens.slice(0, 3)).size < 3) repeated++;
  }
  assert.equal(first.size, 9);
  assert.ok(repeated > 0);
});

test('铺砖、替换、拆砖、互换、清空都能逐步撤销', () => {
  const s0 = rules.newSession(7);
  const steps = [{ type: 'place', cell: 0, brick: 2 }, { type: 'place', cell: 0, brick: 3 }, { type: 'swap', from: 0, to: 8 }, { type: 'erase', cell: 8 }, { type: 'undo' }, { type: 'clear' }];
  let s = s0; const seen = [];
  for (const a of steps) { seen.push(s.cells); s = go(s, a); }
  assert.deepEqual(s.cells, Array(9).fill(null));
  s = go(s, { type: 'undo' }); assert.equal(s.cells[8], 3); assert.equal(s.cells[0], null);
  s = go(s, { type: 'undo' }); s = go(s, { type: 'undo' }); s = go(s, { type: 'undo' });
  assert.deepEqual(s.cells, s0.cells);
  no(s, { type: 'undo' }, 'empty');
});

test('非法动作不改局面', () => {
  const s = rules.newSession(7);
  no(s, { type: 'place', cell: 9, brick: 0 }, 'input');
  no(s, { type: 'place', cell: 0, brick: 6 }, 'input');
  no(s, { type: 'place', cell: 1.5, brick: 0 }, 'input');
  no(s, { type: 'erase', cell: 0 }, 'same');
  no(s, { type: 'nope' }, 'input');
  no(s, { type: 'next' }, 'phase');
});

test('九格缺一不可交，封存后不可改，旧动作只处理一次', () => {
  let s = fillAll(rules.newSession(9));
  no(go(s, { type: 'erase', cell: 4 }), { type: 'seal' }, 'incomplete');
  const seq = s.seq;
  s = go(s, { type: 'seal' });
  no(s, { type: 'seal', seq }, 'stale');
  no(s, { type: 'place', cell: 0, brick: 1 }, 'phase');
  no(s, { type: 'undo' }, 'phase');
  assert.equal(s.works.length, 1);
});

test('五件走完，目标按袋序且不超过三次，任一步存档都能恢复', () => {
  let s = rules.newSession(123);
  const check = () => assert.deepEqual(rules.restore(JSON.stringify(s)), s);
  for (let k = 0; k < 5; k++) {
    check(); s = fillAll(s, i => (i + k) % 6); check(); s = go(s, { type: 'seal' }); check(); s = go(s, { type: 'next' });
  }
  check();
  assert.equal(s.phase, 'end');
  assert.deepEqual(s.works.map(w => w.target), s.bag.slice(0, 5));
  no(s, { type: 'next' }, 'phase');
});

test('损坏或被改动的存档不采用', () => {
  const s = fillAll(rules.newSession(5));
  const bad = p => assert.equal(rules.restore(JSON.stringify({ ...s, ...p })), null);
  for (const raw of ['', '{', 'null', '[]', '{}']) assert.equal(rules.restore(raw), null);
  bad({ v: 99 }); bad({ seed: 6 }); bad({ cells: [1] }); bad({ phase: 'x' }); bad({ drawn: 2 }); bad({ rng: 1 }); bad({ history: [null] });
});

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

test('首组九图：图元合法，彩砖最近色草案都能唯一认回原景', () => {
  const g = scenes.groups[0];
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
});
