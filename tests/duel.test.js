/* 同题对决：node --test tests/duel.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'pieces', 'duel'].forEach(f => require('../js/' + f + '.js'));
const { tools, scenes, drafts, duel, ai } = globalThis.JG, { TOOLS } = tools;
const make = (seed, o = {}) => duel.newGame(Object.assign({ id: 1, n: 3, group: 0, deck: null, limit: 0, seed }, o));
const POOR = { 1: [[[2, 2], [12, 2], [22, 2], [32, 2]], []], 2: TOOLS[2].edit(TOOLS[2].empty(), { op: 'put', i: 4, x: 3, y: 97 }).data, 3: TOOLS[3].edit(TOOLS[3].empty(), { op: 'put', i: 0, x: 3, y: 97 }).data };
const good = (g, k = 0) => { const w = scenes.wallOf(g.group, g.deck); return drafts.of(w[g.goals[g.round]], g.tools[g.round], w)[k]; };
const put = (g, draft) => duel.seal(Object.assign({}, g, { draft }));
const copy = g => JSON.parse(JSON.stringify(g));

test('开局：三幅图不重复，长绳、棍石、积木各一轮，同种子一致', () => {
  const seen = new Set();
  for (let s = 0; s < 300; s++) { const g = make(s); assert.ok(duel.valid(g)); assert.equal(new Set(g.goals).size, 3); assert.deepEqual([...g.tools].sort(), [1, 2, 3]); assert.deepEqual(g, make(s)); g.goals.forEach(x => seen.add(x)); }
  assert.equal(seen.size, 9);
});

test('走完三轮：没造好不收，轮流封存，揭晓后才能下一轮；每一步都能存了再读', () => {
  for (const n of [2, 3]) {
    let g = make(7, { n }); assert.equal(duel.seal(g), g); assert.equal(duel.next(g), g);
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < n; i++) { assert.deepEqual([g.phase, g.round, g.seat], ['build', r, i]); g = put(g, good(g, i % 2)); assert.ok(duel.valid(copy(g))); }
      assert.equal(g.phase, 'reveal'); assert.equal(duel.seal(g), g); g = duel.next(g); assert.ok(duel.valid(copy(g)));
    }
    assert.equal(g.phase, 'end'); assert.equal(duel.next(g), g); assert.ok(duel.totals(g).every(v => v >= 0 && v <= 9));
  }
});

test('计分：认出几台得几分，最像加 1，并列都加；逐条与电脑的判断相符', () => {
  let ties = 0;
  for (const group of scenes.CODES) for (let s = 0; s < 6; s++) {
    let g = make(s, { group }); const a = good(g), wall = scenes.wallOf(group, null), at = g.goals[0], tool = g.tools[0];
    g = put(put(put(g, a), POOR[tool]), a); const rows = duel.score(g, 0);
    assert.deepEqual([rows[0].like, rows[0].points, rows[0].best], [rows[2].like, rows[2].points, true]); assert.equal(rows[1].best, false); ties++;
    rows.forEach((x, i) => { const hits = [1, 2].filter(by => ai.rank(tool, g.works[0][i], wall, ai.eyeOf(by, 0))[0].at === at).length; assert.equal(x.hits, hits); assert.equal(x.points, hits + (x.best ? 1 : 0)); });
    assert.deepEqual(duel.totals(g), rows.map(x => x.points));
  }
  assert.equal(ties, 30);
});

test('撤销回到上一步；没揭晓的一轮不计入累计', () => {
  let g = make(3); const before = g.draft, op = g.tools[0] === 1 ? { op: 'add', i: 0, x: 20, y: 20 } : { op: 'put', i: 0, x: 50, y: 50 }, r = duel.edit(g, op);
  assert.ok(!r.error, r.error); assert.deepEqual(duel.undo(r.state).draft, before); assert.equal(duel.undo(g), g);
  g = put(g, good(g)); assert.deepEqual(duel.totals(g), [0, 0, 0]);
});

test('混编能开局；坏存档一律不收', () => {
  const g = make(5, { group: scenes.MIXED, deck: scenes.deal(5) }), h = put(make(5), good(make(5))); assert.ok(duel.valid(g) && duel.valid(h));
  const bad = [null, {}, { n: 4 }, { limit: 7 }, { deck: [1] }, { group: scenes.MIXED }, { tools: [0, 1, 2] }, { tools: [1, 1, 2] }, { goals: [0, 1, 9] }, { goals: [1, 1, 2] }, { round: 3 }, { seat: 2 }, { phase: 'end' }, { phase: 'reveal', seat: 0 }, { works: [] }, { works: [[[1]]] }, { draft: [9] }, { history: [[9]] }, { history: null }];
  bad.forEach(p => assert.equal(duel.valid(p && Object.keys(p).length ? Object.assign({}, h, p) : p), false, JSON.stringify(p)));
});
