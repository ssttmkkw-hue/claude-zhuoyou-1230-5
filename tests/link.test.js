/* 短棍、谜面链接与每日同题：node --test tests/link.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const box = new Map();
globalThis.localStorage = { getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, v) };
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'daily', 'link', 'store', 'record', 'pieces'].forEach(f => require('../js/' + f + '.js'));
const { rules, tools, scenes, drafts, ai, daily, link, store, record, rng, pieces } = globalThis.JG;
const { TOOLS } = tools, S = TOOLS[2];

test('短棍：放、移、转都保住长短，贴边推回；石子、积木和乱写的长短拒绝；旧数据不带长短照常有效', () => {
  let d = S.empty(); const ed = a => { const r = S.edit(d, a); assert.ok(r.data, JSON.stringify(a)); d = r.data; assert.ok(S.valid(d)); };
  ed({ op: 'put', i: 0, x: 0, y: 50, s: 1 }); assert.deepEqual(d[0], { x: 12, y: 50, r: 0, s: 1 }); ed({ op: 'put', i: 0, x: 60, y: 40 }); ed({ op: 'turn', i: 0, by: 90 }); ed({ op: 'turn', i: 0, to: 45 }); assert.deepEqual(d[0], { x: 60, y: 40, r: 45, s: 1 });
  ed({ op: 'put', i: 1, x: 0, y: 50 }); assert.deepEqual(d[1], { x: 20, y: 50, r: 0 }); ed({ op: 'put', i: 1, x: 50, y: 50, s: 1 }); assert.equal(d[1].s, undefined, '已在台上的不改长短');
  assert.equal(S.edit(d, { op: 'put', i: 4, x: 50, y: 50, s: 1 }).error, 'input'); assert.equal(TOOLS[3].edit(TOOLS[3].empty(), { op: 'put', i: 0, x: 50, y: 50, s: 1 }).error, 'input');
  for (const s of [0, 2, true, '1', null]) assert.equal(S.valid([{ x: 50, y: 50, r: 0, s }].concat(Array(7).fill(null))), false);
  assert.equal(S.valid(Array(4).fill(null).concat([{ x: 50, y: 50, r: 0, s: 1 }, null, null, null])), false);
  const len = p => Math.hypot(p[2] - p[0], p[3] - p[1]), [a, b] = S.shapes(d); assert.ok(Math.abs(len(a.p) - 20) < 0.2 && Math.abs(len(b.p) - 36) < 0.2);
  /* 改长短：中心和角度不变，伸出台外的推回来，来回两次回到原样；石子、空位、积木不能改。 */
  const size = (w, i) => S.edit(w, { op: 'size', i }), once = size(d, 0).data; assert.deepEqual(once[0], { x: 60, y: 40, r: 45 }); assert.ok(S.valid(once)); assert.deepEqual(size(once, 0).data, d);
  const rim = S.edit(S.empty(), { op: 'put', i: 0, x: 0, y: 50, s: 1 }).data; assert.deepEqual(size(rim, 0).data[0], { x: 20, y: 50, r: 0 });
  for (const [w, i] of [[d, 2], [S.edit(d, { op: 'put', i: 4, x: 50, y: 50 }).data, 4], [d, 8]]) assert.equal(size(w, i).error, 'input'); assert.equal(TOOLS[3].edit(TOOLS[3].edit(TOOLS[3].empty(), { op: 'put', i: 0, x: 50, y: 50 }).data, { op: 'size', i: 0 }).error, 'input');
  assert.match(pieces.label(2, d), /短棍在正中左高右低、木棍在正中横放/);
});

test('谜面链接：五组与混编、五种材料的每份草案原样来回，不露题名；同一作品编码固定', () => {
  let n = 0, long = 0; const decks = [scenes.deal(1), scenes.deal(2)];
  for (const [group, deck] of [[0, null], [1, null], [3, null], [4, null], [5, null], [2, decks[0]], [2, decks[1]]]) { const wall = scenes.wallOf(group, deck).slice();
    for (let tool = 0; tool < 5; tool++) wall.forEach((s, target) => drafts.of(s, tool, wall).forEach((data, k) => { const o = { group, deck, tool, data, target, bot: !!k }, c = link.encode(o); assert.match(c, /^[\w-]+$/); assert.deepEqual(link.decode(c), o); assert.equal(link.encode(o), c); long = Math.max(long, c.length); n++; })); }
  const full = { group: 2, deck: decks[0], tool: 2, target: 8, bot: false, data: [0, 1, 2, 3].map(i => ({ x: 50, y: 20 + i, r: 165, s: 1 })).concat([0, 1, 2, 3].map(i => ({ x: 9, y: 9 + i, r: 0 }))) };
  assert.deepEqual(link.decode(link.encode(full)), full); const one = { ...full, tool: 1, data: [[], [[2, 2], [98, 98], [50, 2], [2, 50]]] }; assert.deepEqual(link.decode(link.encode(one)), one);
  const bent = { ...one, data: [[[9, 9, 1], [20, 30], [40, 9], [60, 60]], [[2, 2, 1], [98, 98], [50, 2], [2, 50]]] }; assert.deepEqual(link.decode(link.encode(bent)), bent); assert.match(pieces.label(1, bent.data), /绳一弯成弧线，依次经过左上/);
  assert.equal(n, 630); assert.ok(link.encode(full).length <= 80); console.log(`最长的谜面 ${Math.max(long, link.encode(full).length)} 个字`);
});

test('谜面链接：漏字、改字、乱字一律不认；同一作品换答案，编码从头到尾都不同', () => {
  const wall = scenes.groups[0], o = { group: 0, deck: null, tool: 2, data: drafts.of(wall[3], 2, wall)[0], target: 3, bot: false }, c = link.encode(o);
  for (let i = 0; i < c.length; i++) { assert.equal(link.decode(c.slice(0, i)), null); const x = link.decode(c.slice(0, i) + (c[i] === 'A' ? 'B' : 'A') + c.slice(i + 1)); if (x) assert.deepEqual(x, o); /* 末尾凑整的空位改了不影响内容 */ }
  for (const bad of ['', 'x', c + 'AAAA', c + '!', 'A'.repeat(60), null, undefined, '<img>']) assert.equal(link.decode(bad), null);
  let st = 7; for (let k = 0; k < 3000; k++) { let t = ''; for (let i = 0; i < 40; i++) { const r = rng.next(st); st = r.state; t += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[Math.floor(r.value * 64)]; } assert.equal(link.decode(t), null); }
  const e = link.encode({ ...o, target: 4 }); assert.ok([...c].filter((ch, i) => ch === e[i]).length < c.length / 4);
  /* 内容不合规的，就算校验和对得上也不认。 */
  for (const p of [{ target: 9 }, { tool: 0, data: [9, 0, 0, 0, 0, 0, 0, 0, 0] }, { group: 6 }, { group: 2, deck: [0, 0, 1, 2, 3, 4, 5, 6, 7] }, { group: 2, deck: [45, 0, 1, 2, 3, 4, 5, 6, 7] }, { tool: 4, data: [0, 0, 1] }, { tool: 3, data: Array(6).fill(null) }]) assert.equal(link.decode(link.encode({ ...o, ...p })), null, JSON.stringify(p));
  assert.equal(link.read(''), null); assert.equal(link.read('#x'), null); assert.deepEqual(link.read('#p=' + c), { puzzle: o }); assert.deepEqual(link.read('#p=abc'), { bad: true }); assert.deepEqual(link.read('#day=2026-12-30'), { day: '2026-12-30' }); assert.deepEqual(link.read('#day=2026-13-01'), { bad: true });
});

test('每日同题：同一天题目固定，一年里几乎天天不同，材料起点都轮得到；日期校验', () => {
  const day = i => daily.today(new Date(2026, 11, 30 + i)), seen = new Set(), first = new Set();
  assert.equal(day(0), '2026-12-30'); assert.equal(day(2), '2027-01-01'); assert.equal(daily.name('2027-01-01'), '1 月 1 日');
  for (let i = 0; i < 366; i++) { const o = daily.setup(day(i)); assert.deepEqual(daily.setup(day(i)), o); assert.deepEqual([o.coop, o.limit, o.level, o.len], [false, 0, 0, 3]); const s = rules.newGame({ id: 1, ...o }); assert.deepEqual(rules.restore(JSON.stringify(s)), s); seen.add(o.deck.slice().sort((a, b) => a - b).join() + s.bag.slice(0, 9)); first.add(o.first); }
  assert.ok(seen.size >= 365); assert.equal(first.size, 5);
  /* 这一天的题目写死在这里：改动出题方式会让已经发出去的成绩对不上，要改就得是有意的。 */
  const o = daily.setup('2026-12-30'); console.log('2026-12-30：', o.seed, o.deck.join(), o.first); assert.deepEqual([o.seed, o.deck.join(), o.first], [2116536581,'13,10,0,12,23,22,25,2,5',4]);
  /* 第四组图从 2027 年第一天进同题；在那之前的日子照旧只有三组。这一天的题目也写死。 */
  const last = daily.setup('2026-12-31'), next = daily.setup('2027-01-01'); assert.ok(last.deck.every(i => i < 27)); assert.ok(next.deck.some(i => i >= 27)); assert.deepEqual([next.seed, next.deck.join(), next.first], [3727274407, '17,10,7,24,30,2,23,34,19', 0]);
  /* 第五组从 1 月 5 日起。前一天照旧只有四组。 */
  assert.ok([1, 2, 3, 4].every(d => daily.setup(`2027-01-0${d}`).deck.every(i => i < 36))); assert.ok([5, 6, 7, 8, 9].every(d => daily.setup(`2027-01-0${d}`).deck.some(i => i >= 36)));
  for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '1999-01-01', '', null, '2026-12-30x']) assert.equal(daily.valid(bad), false); assert.ok(daily.valid('2028-02-29'));
});

/* 走完一局同题：真人照草案造，猜图猜对前 right 件。 */
function play(day, id, right) {
  let s = rules.newGame({ id, ...daily.setup(day) }), k = 0; const wall = scenes.wallOf(s.group, s.deck);
  const act = a => { const r = rules.apply(s, { id, seat: s.seat, seq: s.seq, ...a }); assert.ok(r.ok, r.error); s = r.state; record.note(s); };
  const bots = () => { while (rules.botTurn(s)) act(ai.move(rules.view(s, s.seat), wall, rules.lotOf(s, s.round, s.seat))); };
  while (s.phase !== 'end') { const t = rules.targetsOf(s, s.round), tool = rules.toolOf(0, s.round, s.first); s = { ...s, draft: drafts.of(wall[t[0]], tool, wall)[0] }; act({ type: 'seal' }); bots(); for (const of of [1, 2]) act({ type: 'pick', of, at: k++ < right ? t[of] : (t[of] + 1) % 9 }); act({ type: 'lock' }); bots(); act({ type: 'next' }); }
  return s;
}
test('同题成绩只记第一次，再玩什么都不记；电脑的作品人人一样；报出去的成绩不含图名', () => {
  record.clear(); const a = play('2026-12-30', 1, 6), log = box.get(record.KEY), b = play('2026-12-30', 2, 0);
  assert.equal(box.get(record.KEY), log); assert.deepEqual(a.rounds.map(r => r.works), b.rounds.map(r => r.works)); assert.ok(rules.totals(a)[0] >= rules.totals(b)[0] + 6);
  play('2026-12-31', 3, 3); const d = record.digest(); assert.deepEqual(d.days.map(e => e.d), ['2026-12-31', '2026-12-30']); assert.equal(d.days[1].score, rules.totals(a)[0]); assert.equal(d.games, 2);
  const text = daily.report(a, 'U'); assert.equal((text.match(/●/g) || []).length, rules.totals(a)[0]); assert.equal((text.match(/[●○]/g) || []).length, 12); assert.doesNotMatch(text, new RegExp(scenes.ALL.map(s => s.name).join('|')));
  for (const s of [a, rules.newGame({ seed: 1, mode: 'versus', id: 9 }), rules.newGame({ seed: 1, mode: 'solo', id: 8 })]) store.save(s); const got = store.load(); assert.deepEqual([got.day.id, got.play.id, got.solo.id], [1, 9, 8]);
  const old = JSON.parse(JSON.stringify(got.play)); delete old.day; assert.equal(rules.restore(JSON.stringify(old)).day, null);
  for (const p of [{ day: 'x' }, { day: 5 }, { level: 1 }, { coop: true }]) assert.equal(rules.restore(JSON.stringify({ ...a, ...p })), null); assert.equal(rules.restore(JSON.stringify({ ...got.play, day: '2026-12-30' })), null);
  box.set(record.KEY, JSON.stringify({ days: [{ d: '坏', k: '1', score: 3, rank: 1 }, { d: '2026-12-01', k: '1', score: 99, rank: 1 }] })); assert.equal(record.digest().days.length, 0);
});
