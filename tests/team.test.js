/* 合作、限时、音效与卡片的规则部分：node --test tests/team.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const box = new Map();
globalThis.localStorage = { getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, v) };
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'record', 'sound', 'clock'].forEach(f => require('../js/' + f + '.js'));
const { rules, record, sound, clock } = globalThis.JG;
/* 直接摆出已结算的局面：hits 是每轮六条猜测里猜中几条。目标全是第 0 幅。 */
const played = (hits, over = {}) => {
  const s = { ...rules.newGame({ seed: 1, mode: 'versus', id: 1, coop: true, len: hits.length, ...over }), bag: Array(27).fill(0), phase: 'end', round: hits.length - 1 };
  s.rounds = hits.map(n => { let k = 0; const at = () => (k++ < n ? 0 : 5); return { works: [], guesses: [[null, at(), at()], [at(), null, at()], [at(), at(), null]] }; });
  return s;
};

test('合作总账：一条命中只算一次，满分按轮数，星级卡在门槛上', () => {
  assert.deepEqual(rules.team(played([6, 6, 6, 6, 6])), { hits: 30, full: 30, goals: rules.GOALS[5][0], stars: 3, need: 0 });
  assert.deepEqual(rules.team(played([0, 0, 0])), { hits: 0, full: 18, goals: rules.GOALS[3][0], stars: 0, need: rules.GOALS[3][0][0] });
  const [a, b] = rules.GOALS[3][1];
  const at = n => rules.team(played([6, 6, n - 12], { level: 1 }));
  assert.deepEqual([at(a).stars, at(a).need], [1, b - a]); assert.equal(a - 1 >= 12 ? at(a - 1).stars : 0, 0);
  assert.deepEqual(rules.team(played([6, 6, 6], { mode: 'trio', level: 1 })).goals, rules.GOALS[3][0]);   // 三人同机没有电脑
  for (const len of [3, 5]) for (const g of rules.GOALS[len]) assert.ok(g[0] < g[1] && g[1] < g[2] && g[2] < len * 6);
});

test('合作与限时写进存档：旧存档补默认值，坏值不采用，练习与单人不受影响', () => {
  const s = rules.newGame({ seed: 3, mode: 'duo', id: 1, coop: true, limit: 120 }); assert.deepEqual([s.coop, s.limit], [true, 120]); assert.deepEqual(rules.restore(JSON.stringify(s)), s);
  const old = JSON.parse(JSON.stringify(rules.newGame({ seed: 3, mode: 'trio', id: 1 }))); delete old.coop; delete old.limit; const back = rules.restore(JSON.stringify(old)); assert.deepEqual([back.coop, back.limit], [false, 0]);
  assert.equal(rules.newGame({ seed: 3, mode: 'versus', id: 1, limit: 60 }).limit, 0); assert.equal(rules.newGame({ seed: 3, mode: 'solo', id: 1, coop: true, limit: 60 }).coop, false);
  for (const bad of [{ coop: 1 }, { limit: 61 }, { limit: '60' }, { limit: -60 }]) assert.equal(rules.restore(JSON.stringify({ ...s, ...bad })), null);
  assert.equal(rules.restore(JSON.stringify({ ...rules.newGame({ seed: 3, mode: 'versus', id: 1 }), limit: 60 })), null); assert.equal(rules.restore(JSON.stringify({ ...rules.newGame({ seed: 3, mode: 'solo', id: 1 }), coop: true })), null);
});

test('合作局不进名次记录', () => { record.clear(); record.note(played([6, 6, 6])); assert.equal(record.digest().games, 0); record.note({ ...played([6, 6, 6]), coop: false }); assert.equal(record.digest().games, 1); });

test('音效：认出来的人越多音越多，与动画同拍；减少动态时只有最后的和音；没打开时不出声也不报错', () => {
  const n = r => sound.score(r, false).filter(x => x[1] < 1.5).length;
  assert.deepEqual([n([0, 0, 0]), n([1, 0, 2]), n([2, 2, 2])], [3, 6, 9]);
  assert.ok(sound.score([2, 1, 0], true).every(x => x[1] < 0.2)); assert.equal(sound.score([0, 0, 0], true).length, 1);
  sound.score([2, 2, 2], false).forEach(([hz, at, loud, long]) => assert.ok(hz > 300 && hz < 1000 && at >= 0 && loud <= 0.2 && long > 0));
  sound.arm(); sound.reveal([1, 1, 1]); sound.enable(true); sound.arm(); sound.reveal([1, 1, 1]); sound.enable(false);
});

test('限时：停下不走，同一件接着走，换一件从头走，坏记录当作没走过', async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms)); let sec;
  const beat = s => { sec = s; };
  box.set(clock.KEY, JSON.stringify({ k: '1.0.0', used: 58500 })); clock.run('1.0.0', 60, beat); assert.equal(sec, 2); await wait(900); assert.equal(sec, 1); clock.stop(); const kept = box.get(clock.KEY);
  await wait(500); assert.equal(box.get(clock.KEY), kept); clock.run('1.0.0', 60, beat); assert.equal(sec, 1); await wait(900); assert.equal(sec, 0); clock.run('1.0.1', 60, beat); assert.equal(sec, 60); clock.stop();
  box.set(clock.KEY, '{坏'); clock.run('1.0.2', 60, beat); assert.equal(sec, 60); clock.stop(); assert.deepEqual([clock.show(120), clock.show(9)], ['2:00', '0:09']);
});
