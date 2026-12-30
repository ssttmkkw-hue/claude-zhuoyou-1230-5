/* 跨局记录：node --test tests/record.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const box = new Map(); let broken = false;
globalThis.localStorage = { getItem: k => { if (broken) throw new Error('no'); return box.has(k) ? box.get(k) : null; }, setItem: (k, v) => { if (broken) throw new Error('no'); box.set(k, v); } };
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'record'].forEach(f => require('../js/' + f + '.js'));
const { rules, scenes, record, drafts, ai } = globalThis.JG;

/* 一轮揭晓：mine 是甲猜乙丙，b、c 是乙丙猜甲。目标全是第 0 幅。 */
const shown = (id, round, mine, b, c, over = {}) => {
  const s = { ...rules.newGame({ seed: 1, mode: 'versus', id }), bag: Array(27).fill(0), phase: 'reveal', round, ...over };
  s.rounds = Array(round + 1).fill({ works: [], guesses: [[null, ...mine], [b, null, 0], [c, 0, null]] });
  return s;
};
test.beforeEach(() => { box.clear(); record.clear(); });

test('同一轮只记一条，重复揭晓是改写；不同局各记各的', () => {
  const s = shown(1, 0, [0, 1], 0, 5);
  record.note(s); record.note(s); let d = record.digest();
  assert.deepEqual([d.tools[0].n, d.tools[0].hits, d.tools[0].asked, d.asked, d.right], [1, 1, 2, 2, 1]);
  assert.equal(d.weak, null);   // 只有一件，不下结论
  record.note(shown(2, 0, [1, 0], 5, 5)); d = record.digest();
  assert.deepEqual([d.tools[0].n, d.tools[0].hits, d.weak], [2, 1, 0]); assert.deepEqual(d.pairs.map(p => [p.pair, p.times]), [[[0, 1], 2]]);
});

test('多人同机、没揭晓的局不记；终局记名次', () => {
  record.note(shown(1, 0, [0, 0], 0, 0, { mode: 'trio' })); record.note(shown(1, 0, [0, 0], 0, 0, { mode: 'duo' })); record.note(shown(1, 0, [0, 0], 0, 0, { phase: 'guess' }));
  assert.equal(record.digest().any, false);
  const end = shown(7, 4, [0, 0], 0, 0, { phase: 'end' }); record.note(end); record.note(end);
  assert.deepEqual([record.digest().games, record.digest().wins], [1, 1]);
});

test('每种材料只看最近八件，练好了弱项就换', () => {
  for (let i = 1; i <= 8; i++) record.note(shown(i, 0, [0, 0], 5, 5));
  record.note(shown(50, 1, [0, 0], 0, 5)); record.note(shown(51, 1, [0, 0], 0, 5));
  assert.equal(record.digest().weak, 0);
  for (let i = 11; i <= 18; i++) record.note(shown(i, 0, [0, 0], 0, 0));
  const d = record.digest(); assert.deepEqual([d.tools[0].n, d.tools[0].rate, d.weak], [8, 1, 1]);
});

test('猜错的图按次数排，方向不分；同墙位置换了编号仍是同一对', () => {
  record.note(shown(1, 0, [3, 4], 0, 0)); record.note(shown(2, 0, [4, 0], 0, 0));
  const deck = [4, 0, 9, 10, 11, 18, 19, 20, 1];   // 混编墙上第 0 幅是编号 4，第 1 幅是编号 0
  record.note(shown(3, 0, [1, 0], 0, 0, { group: 2, deck }));
  assert.deepEqual(record.digest().pairs.map(p => [p.pair, p.times]), [[[0, 4], 3], [[0, 3], 1]]);
});

test('练习也记，电脑认没认出与比对一致；拿回再改会改写', () => {
  let s = rules.newGame({ seed: 5, mode: 'solo', id: 9, goal: 3 }); const wall = scenes.wallOf(0, null);
  const act = a => { const r = rules.apply(s, { id: 9, seat: 0, seq: s.seq, ...a }); assert.ok(r.ok, r.error); s = r.state; };
  const lay = d => d.forEach((brick, cell) => { if (s.draft[cell] !== brick) act({ type: 'edit', edit: { op: 'place', cell, brick } }); });
  const real = () => [1, 2].filter(by => ai.explain(0, s.rounds[0].works[0], wall, ai.eyeOf(by, 0), 3, rules.lotOf(s, 0, by)).hit).length;
  lay(Array(9).fill(2)); act({ type: 'seal' }); record.note(s); assert.equal(record.digest().tools[0].hits, real()); assert.equal(real(), 0);
  act({ type: 'redo' }); lay(drafts.of(wall[3], 0, wall)[0]); act({ type: 'seal' }); record.note(s);
  assert.deepEqual([record.digest().tools[0].n, record.digest().tools[0].hits], [1, real()]); assert.equal(real(), 2);
});

test('坏记录逐条剔除；存储不可用时只在内存里记；清空后归零', () => {
  box.set(record.KEY, JSON.stringify({ works: [{ k: '1.0', t: 9, s: 0, h: 1 }, null, { k: '2.0', t: 1, s: 0, h: 2 }], guesses: 'x', games: [{ k: '1', score: 99, rank: 1, len: 5 }] }));
  let d = record.digest(); assert.deepEqual([d.tools[1].n, d.asked, d.games], [1, 0, 0]);
  box.set(record.KEY, '{坏'); assert.equal(record.digest().any, false);
  broken = true; record.note(shown(1, 0, [0, 1], 0, 0)); assert.equal(record.digest().tools[0].n, 1); broken = false;
  record.clear(); assert.equal(record.digest().any, false);
});
