/* 极简挑战：node --test tests/lean.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'pieces', 'daily', 'link', 'pars', 'lean'].forEach(f => require('../js/' + f + '.js'));
const { tools, scenes, pars, lean, ai, link, daily } = globalThis.JG, { TOOLS } = tools;
const each = f => lean.KINDS.forEach(t => scenes.ALL.forEach((s, id) => f(t, id, s)));

test('九十道题：电脑的省法都合法、件数与标准相符、按同一套规则过得了关', () => {
  const sizes = {};
  each((t, id, s) => {
    const [line, parts] = pars[t][id], d = lean.solution(t, id), r = lean.check(t, id, d);
    assert.ok(TOOLS[t].sealed(d), s.name); assert.equal(d.filter(Boolean).length, parts.length); assert.ok(Number.isInteger(line) && line > 40 && line < 96);
    assert.ok(r.pass, `${TOOLS[t].name}${s.name} 的省法过不了关：${r.like} 对 ${line}`);
    const k = `${TOOLS[t].name} ${parts.length} 件`; sizes[k] = (sizes[k] || 0) + 1;
  });
  console.log('标准件数：' + Object.entries(sizes).sort().map(([k, n]) => `${k} ${n} 题`).join('，'));
});

test('过关线不是随手就能过，也不苛刻到差一丝就不行', () => {
  let st = 9; const roll = () => { const r = globalThis.JG.rng.next(st); st = r.state; return r.value; };
  const tally = {};
  each((t, id) => {
    const best = lean.solution(t, id), n = best.filter(Boolean).length, c = tally[t] = tally[t] || { luck: 0, near: 0, all: 0 };
    for (let k = 0; k < 20; k++) {
      const jitter = r => best.reduce((d, it, i) => (it ? TOOLS[t].edit(d, { op: 'put', i, x: r === 0 ? roll() * 100 : it.x + (roll() - 0.5) * r, y: r === 0 ? roll() * 100 : it.y + (roll() - 0.5) * r }).data || d : d), best);
      c.all++; if (lean.check(t, id, jitter(0)).pass) c.luck++; if (lean.check(t, id, jitter(4)).pass) c.near++;
    }
    assert.ok(n >= 1 && n <= 5);
  });
  Object.entries(tally).forEach(([t, c]) => { console.log(`${TOOLS[t].name}：同样的零件乱放过关 ${(c.luck / c.all * 100).toFixed(1)}%，照省法各偏 2 以内过关 ${(c.near / c.all * 100).toFixed(0)}%`); assert.ok(c.luck / c.all < 0.05); assert.ok(c.near / c.all > 0.7); });
});

test('星数：不超过标准三颗，多一件两颗，再多一颗，没过关没有', () => {
  assert.deepEqual([0, 2, 3, 4, 5, 8].map(n => lean.starsOf(n, 3)), [0, 3, 3, 2, 1, 1]);
});

test('空台面不算；认错或不够像都过不了', () => {
  each((t, id) => { const r = lean.check(t, id, TOOLS[t].empty()); assert.equal(r.pass, false); assert.equal(r.like, 0); });
  const d = lean.solution(3, 0), r = lean.check(3, 9, d); assert.equal(r.pass, false);
  assert.ok(ai.likeness(3, d, scenes.ALL[0]) > ai.likeness(3, d, scenes.ALL[9]));
});

test('省法能编成谜面链接再解回来', () => {
  each((t, id) => { const { group, at } = scenes.spotOf(id), o = { group, deck: null, tool: t, data: lean.solution(t, id), target: at, bot: false }; assert.deepEqual(link.decode(link.encode(o)), o); });
});

test('每日极简：同一天题目固定，单双日换材料，一年里各图都轮得到；链接认得日期，不认坏日期', () => {
  const day = i => daily.today(new Date(2026, 11, 31 + i)), ids = new Set(); let same = 0;
  for (let i = 0; i < 366; i++) { const a = daily.lean(day(i)), b = daily.lean(day(i + 1)); assert.deepEqual(daily.lean(day(i)), a); assert.ok(lean.KINDS.includes(a.tool) && a.id >= 0 && a.id < scenes.ALL.length); assert.notEqual(a.tool, b.tool); ids.add(a.id); if (a.id === b.id) same++; assert.equal(lean.dayOf(a.tool, a.id, day(i)), day(i)); }
  assert.equal(ids.size, scenes.ALL.length); assert.ok(same < 25);
  /* 写死两天的题：改了出题方式，已经发出去的成绩就对不上了。 */
  assert.deepEqual([daily.lean('2026-12-31'), daily.lean('2027-01-01')], [{ tool: 3, id: 26 }, { tool: 2, id: 9 }]);
  assert.deepEqual(link.read('#lean=2027-01-01'), { lean: '2027-01-01' }); assert.deepEqual(link.read('#lean=2027-02-30'), { bad: true });
});
