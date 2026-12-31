'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'pieces'].forEach(f => require('../js/' + f + '.js'));
const { rules, tools, scenes, drafts, ai, rng } = globalThis.JG;
const { TOOLS } = tools;
const wall = scenes.groups[0], walls = scenes.groups;
const T5 = [0, 1, 2, 3, 4];
const clone = x => JSON.parse(JSON.stringify(x));
const top = (tool, d, eye, w = wall) => ai.rank(tool, d, w, eye)[0].at;
const moveOf = s => ai.move(rules.view(s, s.seat), scenes.wallOf(s.group, s.deck), rules.lotOf(s, s.round, s.seat));
const act = (s, a) => { const r = rules.apply(s, { id: s.id, seat: s.seat, seq: s.seq, ...a }); assert.ok(r.ok, r.error); return r.state; };
/* 真人那席用现成作品直接落子：把草案当作编辑结果塞进局面，再走正常封存。 */
const human = (s, data) => act({ ...s, draft: data }, { type: 'seal' });
const bots = s => { while (rules.botTurn(s)) { assert.deepEqual(rules.restore(JSON.stringify(s)), s); s = act(s, moveOf(s)); } return s; };
const start = (seed, level = 0, mode = 'versus', group = 0, deck = null) => rules.newGame({ seed, mode, id: 1, level, group, deck });
const ALL = walls.flat();
function dice(seed) { let st = seed; return () => { const r = rng.next(st); st = r.state; return r.value; }; }

test('五组共二百二十五个场景材料组合：两种草案都合法且不同，至少一种能唯一命中', () => {
  let n = 0;
  walls.forEach(wall => T5.forEach(t => wall.forEach((s, i) => {
    n++;
    const two = drafts.of(s, t, wall);
    assert.equal(two.length, 2); assert.notDeepEqual(two[0], two[1]);
    two.forEach(d => assert.ok(TOOLS[t].sealed(d), s.name + TOOLS[t].name));
    assert.ok(two.some(d => { const r = ai.rank(t, d, wall); return r[0].at === i && r[0].score - r[1].score > 0.01; }), s.name + TOOLS[t].name + ' 无法唯一命中');
  })));
  assert.equal(n, 225);
});

test('相似度在 0–1 之间，九区得分之和等于相似度', () => {
  walls.forEach(wall => T5.forEach(t => wall.forEach(s => drafts.of(s, t, wall).forEach(d => [undefined, ai.eyeOf(1, 0), ai.eyeOf(2, 1)].forEach(eye => ai.rank(t, d, wall, eye).forEach(r => {
    assert.ok(r.score >= 0 && r.score <= 1 + 1e-9);
    if (r.zones) assert.ok(Math.abs(r.zones.reduce((a, b) => a + b) - r.score) < 1e-9);
  }))))));
});

test('手抖也认得：零件与绳点各偏移最多 7，一视同仁的比对仍认出八成五以上', () => {
  /* 每份草案抖四十次，各组各材料单独起种子：只抖四次时结果会随别组草案的改动忽高忽低。 */
  for (const wall of walls) for (const t of [1, 2, 3]) {
    const r = dice(9), off = () => (r() - 0.5) * 14;
    let ok = 0, n = 0;
    wall.forEach((s, i) => drafts.of(s, t, wall).forEach(d => { const was = ok; for (let k = 0; k < 40; k++) {
      const moved = d.reduce((w, it, a) => {
        if (t === 1) return it.reduce((v, p, q) => TOOLS[1].edit(v, { op: 'put', i: a, p: q, x: p[0] + off(), y: p[1] + off() }).data || v, w);
        return it ? TOOLS[t].edit(w, { op: 'put', i: a, x: it.x + off(), y: it.y + off() }).data || w : w;
      }, d);
      n++; if (top(t, moved, undefined, wall) === i) ok++;
    }
    assert.ok(ok - was >= 24, `${s.name}${TOOLS[t].name} 有一份草案经不起手抖，只认出 ${ok - was}/40`); }));
    console.log(`第 ${walls.indexOf(wall) + 1} 组${TOOLS[t].name} 抖动后 ${ok}/${n}`);
    assert.ok(ok / n >= 0.85);
  }
});

test('粗看会认错，细看很少认错', () => {
  walls.forEach((wall, g) => {
  const rate = level => {
    let ok = 0;
    for (const [a, b] of [[1, 2], [2, 1]]) T5.forEach(tool => wall.forEach((_, target) => { if (top(tool, ai.craft({ seat: a, tool, target, level }, wall, 0), ai.eyeOf(b, level), wall) === target) ok++; }));
    return ok / 90;
  };
  const quick = rate(0), sharp = rate(1);
  console.log(`第 ${g + 1} 组两台电脑互猜命中：粗看 ${(quick * 100).toFixed(0)}%，细看 ${(sharp * 100).toFixed(0)}%`);
  assert.ok(quick > 0.6 && quick < 0.93 && quick < sharp); assert.ok(sharp >= 0.8 && sharp < 1);   // 第五代有意放轻余光，下限由八成五改为八成
  });
});

test('电脑造景有变化：同图同材料多种样子，件件合法、自己认得出，同签号可复现', () => {
  const kinds = [0, 0, 0, 0, 0], miss = []; let plain = 0, n = 0, slow = 0;
  walls.forEach(wall => T5.forEach(tool => wall.forEach((s, target) => {
    const looks = new Set(), seat = 1 + (target + tool) % 2;
    for (let lot = 1; lot <= 12; lot++) {
      const v = { seat, tool, target, level: lot % 2 }, t0 = performance.now(), d = ai.craft(v, wall, lot * 7919);
      slow = Math.max(slow, performance.now() - t0);
      assert.ok(TOOLS[tool].sealed(d)); assert.deepEqual(ai.craft(v, wall, lot * 7919), d);
      looks.add(JSON.stringify(tool === 4 ? d.slice().sort() : d)); n++; if (top(tool, d, undefined, wall) === target) plain++;
    }
    kinds[tool] += looks.size; if (looks.size < 2) miss.push(s.name + TOOLS[tool].name + looks.size);
  })));
  console.log(`十二个签号平均得到几种样子：${kinds.map((k, t) => TOOLS[t].name + (k / ALL.length).toFixed(1)).join('，')}；通盘看认得出 ${plain}/${n}；最慢一件 ${slow.toFixed(0)} 毫秒；只有一种：${miss.join('、') || '无'}`);
  assert.ok(plain / n > 0.95); assert.ok(kinds.slice(0, 4).every(k => k / ALL.length >= 3)); assert.ok(kinds[4] / ALL.length >= 2);   // 三样物象齐全的图，印章本来就只有一种最好的组合
});

test('读屏描述说清位置与朝向，不提场景名和坐标', () => {
  const { label } = globalThis.JG.pieces;
  assert.equal(label(1, [[[12, 74], [24, 44], [76, 44], [88, 74]], []]), '长绳作品：绳一依次经过左下、左中、右中、右下');
  assert.equal(label(2, [{ x: 50, y: 50, r: 45 }, { x: 20, y: 20, r: 135 }, { x: 80, y: 50, r: 90 }, null, { x: 80, y: 10, r: 0 }, null, null, null]), '棍石作品：木棍在正中左高右低、木棍在左上左低右高、木棍在右中竖放、石子在右上');
  assert.equal(label(3, [{ x: 50, y: 20, r: 0 }, { x: 50, y: 80, r: 0 }, null, null, null, null]), '积木作品：长板在上中横放、短柱在下中竖放');
  walls.forEach(wall => T5.forEach(t => wall.forEach(s => drafts.of(s, t, wall).forEach(d => assert.doesNotMatch(label(t, d), new RegExp(wall.map(x => x.name).join('|') + '|[ABC][123]|undefined|null'))))));
});

test('对调看不见的信息，电脑的动作不变；换掉短名与编号也不变', () => {
  let s = human(start(77), drafts.of(wall[0], 0, wall)[0]);
  const lot = rules.lotOf(s, 0, 1), same = p => { const c = clone(s); p(c); assert.deepEqual(ai.move(rules.view(c, c.seat), wall, lot), ai.move(rules.view(s, s.seat), wall, lot)); };
  assert.equal(s.seat, 1);
  same(c => { c.bag[0] = 8 - c.bag[0]; c.bag[2] = (c.bag[2] + 1) % 9; c.rounds[0].works[0] = [5, 5, 5, 5, 5, 5, 5, 5, 5]; c.seed = 1; });
  s = act(s, moveOf(s)); s = act(s, moveOf(s)); assert.equal(s.phase, 'guess');
  s = act(s, { type: 'pick', of: 1, at: 0 }); s = act(s, { type: 'pick', of: 2, at: 0 }); s = act(s, { type: 'lock' }); assert.equal(s.seat, 1);
  same(c => { c.bag[0] = 8 - c.bag[0]; c.bag[2] = (c.bag[2] + 1) % 9; c.rounds[0].guesses[0] = [null, 5, 5]; c.seed = 1; });
  const names = '甲乙丙丁戊己庚辛壬';
  walls.forEach(wall => { const blind = wall.map((x, i) => ({ ...x, name: names[i] })); T5.forEach(t => wall.forEach(x => drafts.of(x, t, wall).forEach(d => assert.deepEqual(ai.rank(t, d, blind).map(o => o.at), ai.rank(t, d, wall).map(o => o.at))))); });
});

test('同分抽签：同一签号结果固定，不同签号会换人', () => {
  const old = by => ai.eyeOf(by, 0, 0);   // 旧的比对法没有第二眼，最容易撞上同分
  const blank = [[[2, 98], [30, 98], [60, 98], [98, 98]], []];   // 绳子全在下边，看上边的电脑什么也看不到
  const picks = Array.from({ length: 40 }, (_, lot) => ai.rank(1, blank, wall, old(1), lot)[0].at);
  assert.deepEqual(picks, Array.from({ length: 40 }, (_, lot) => ai.rank(1, blank, wall, old(1), lot)[0].at));
  assert.ok(new Set(picks).size > 1); assert.equal(ai.explain(1, blank, wall, old(1), 0, 3).tie, true);
});

test('可解释的误判：看漏的地方说得清，数字对得上', () => {
  /* 甲只用一条绳圈出月亮，下边空白：看上边的乙认得，看下边的丙只能抽签。 */
  const moon = [[[68, 26], [72, 10], [88, 12], [86, 30]], []];
  assert.equal(top(1, moon, ai.eyeOf(1, 0)), 3);
  assert.equal(ai.explain(1, moon, wall, ai.eyeOf(2, 0, 0), 3, 5).tie, true);
  const again = ai.explain(1, moon, wall, ai.eyeOf(2, 0), 3, 5); assert.equal(again.second, 'faint'); assert.equal(again.hit, true);   // 新的会退一步看整幅
  /* 两台电脑互相认错的每一次，指出的那一格确实让错图占了便宜。 */
  let wrong = 0;
  for (const wall of walls) for (const [a, b] of [[1, 2], [2, 1]]) for (const tool of [0, 1, 2, 3]) wall.forEach((s, target) => {
    const x = ai.explain(tool, ai.craft({ seat: a, tool, target, level: 0 }, wall, 0), wall, ai.eyeOf(b, 0), target, 0);
    if (x.hit || x.tie) return;
    wrong++;
    assert.equal(x.rival.at, target); assert.ok(x.scores[0] > x.scores[1]); if (x.second) return; assert.ok(x.top.zones[x.zone] > x.rival.zones[x.zone]);
    assert.ok(ai.eyeOf(b, 0).zones[x.zone] > 0, '不该拿没看的格子当理由');
  });
  assert.ok(wrong > 20);
});

test('真人不能整件上交，电脑席不能逐步编辑，非法作品被拒绝', () => {
  let s = start(3); const no = (a, e) => assert.equal(rules.apply(s, { id: 1, seat: s.seat, seq: s.seq, ...a }).error, e);
  no({ type: 'present', data: Array(9).fill(1) }, 'phase');
  s = human(s, Array(9).fill(1)); no({ type: 'seal' }, 'phase'); no({ type: 'undo' }, 'phase'); no({ type: 'edit', edit: { op: 'clear' } }, 'phase');
  no({ type: 'present', data: [[], []] }, 'incomplete'); no({ type: 'present' }, 'incomplete');
  const old = clone(start(4)); delete old.level; assert.equal(rules.restore(JSON.stringify(old)).level, 0);
  assert.equal(rules.restore(JSON.stringify({ ...start(4), level: 2 })), null);
  delete old.group; assert.equal(rules.restore(JSON.stringify(old)).group, 0);
  assert.equal(rules.GROUPS, walls.length + 1); assert.deepEqual(scenes.CODES.map(g => scenes.wallOf(g, null)), walls); assert.equal(rules.SCENES, ALL.length);
  assert.equal(rules.restore(JSON.stringify(start(4, 0, 'versus', 1))).group, 1); assert.equal(rules.view(start(4, 0, 'versus', 1), 0).group, 1); assert.equal(rules.restore(JSON.stringify(start(4, 0, 'versus', 3))).group, 3);
  for (const group of [2, 6, -1, '1', null]) assert.equal(rules.restore(JSON.stringify({ ...start(4), group })), null);
});

test('一人对两台电脑：整局可复现，每个猜测都能用 explain 复述，认真玩有机会赢', () => {
  for (const group of [0, 1, 3, 4, 5, 2]) for (const level of [0, 1]) {
    const roll = dice(2026); let win = 0, sum = [0, 0, 0]; const games = 60;
    for (let seed = 1; seed <= games; seed++) {
      const deck = group === 2 ? scenes.deal(seed) : null, wall = scenes.wallOf(group, deck);
      let s = start(seed, level, 'versus', group, deck); const log = [];
      for (let r = 0; r < 5; r++) {
        const goal = rules.targetsOf(s, r), tool = rules.toolOf(0, r);
        /* 模拟一位认真的真人：造得清楚，猜图八成五猜对。 */
        const gap = d => { const l = ai.rank(tool, d, wall); return l[0].at === goal[0] ? l[0].score - l[1].score : -1; };
        /* 画法与电脑同一代，否则比的是新旧草案，不是难度。 */
        const plans = (tool ? [] : [ai.distinct(wall, goal[0])]).concat(drafts.of(wall[goal[0]], tool, wall, 6));
        s = bots(human(s, plans.reduce((a, b) => (gap(b) > gap(a) ? b : a))));
        [1, 2].forEach(of => { s = act(s, { type: 'pick', of, at: roll() < 0.85 ? goal[of] : (goal[of] + 1 + Math.floor(roll() * 8)) % 9 }); });
        s = bots(act(s, { type: 'lock' })); assert.equal(s.phase, 'reveal');
        [1, 2].forEach(by => [0, 1, 2].forEach(of => {
          if (of === by) return;
          const at = s.rounds[r].guesses[by][of], x = ai.explain(rules.toolOf(of, r), s.rounds[r].works[of], wall, ai.eyeOf(by, level), goal[of], rules.lotOf(s, r, by) + of);
          assert.equal(x.top.at, at); assert.equal(x.hit, at === goal[of]); log.push(at);
        }));
        s = act(s, { type: 'next' });
      }
      const t = rules.totals(s); t.forEach((v, i) => { sum[i] += v; }); if (t[0] === Math.max(...t)) win++;
      if (seed === 1) { let again = start(1, level, 'versus', group, deck); again = bots(human(again, s.rounds[0].works[0])); assert.deepEqual(again.rounds[0].works, s.rounds[0].works); }
    }
    console.log(`${['第一组', '第二组', '混编', '第三组', '第四组', '第五组'][group]}${ai.LEVELS[level]}：平均分 ${sum.map(v => (v / games).toFixed(1)).join(' / ')}，真人夺冠或并列 ${(win / games * 100).toFixed(0)}%`);
    assert.ok(win / games > 0.33 && win / games < 0.75);
  }
});

test('两人加一台电脑：只有丙席由电脑坐', () => {
  let s = start(8, 0, 'duo'); assert.deepEqual([0, 1, 2].map(i => rules.isBot(s, i)), [false, false, true]);
  const play = d => { s = human(s, d); };
  play(drafts.of(wall[1], 0, wall)[0]); assert.equal(rules.botTurn(s), false); play(drafts.of(wall[2], 1, wall)[0]); assert.equal(rules.botTurn(s), true);
  s = bots(s); assert.deepEqual([s.phase, s.seat], ['guess', 0]);
});

test('混编发图：九幅不重复，一组一幅其余各两幅，必有一对题材相近，避开分不清的搭配，同种子可复现', () => {
  const seen = Array(ALL.length).fill(0), kinds = new Set();
  for (let seed = 0; seed < 3000; seed++) {
    const d = scenes.deal(seed * 7919);
    assert.equal(d.length, 9); assert.equal(new Set(d).size, 9); assert.deepEqual([0, 1, 2, 3, 4].map(g => d.filter(i => Math.floor(i / 9) === g).length).sort(), [1, 2, 2, 2, 2]);
    assert.ok(scenes.TWINS.some(p => p.every(i => d.includes(i)))); assert.ok(!scenes.CLASH.some(p => p.every(i => d.includes(i))));
    assert.deepEqual(scenes.deal(seed * 7919), d); d.forEach(i => seen[i]++); kinds.add(d.slice().sort((a, b) => a - b).join());
  }
  console.log(`三千局混编：${kinds.size} 种图墙，每幅出现 ${Math.min(...seen)}–${Math.max(...seen)} 次`);
  assert.ok(kinds.size > 2000); assert.ok(Math.min(...seen) > 350);
  /* 只用前三组的老发法还在，每组三幅。 */
  for (let seed = 0; seed < 300; seed++) assert.deepEqual([0, 1, 2, 3].map(g => scenes.deal(seed, 3).filter(i => Math.floor(i / 9) === g).length), [3, 3, 3, 0]);
  /* 四组的发法也还在：一组三幅，其余各两幅。 */
  for (let seed = 0; seed < 300; seed++) assert.deepEqual([0, 1, 2, 3, 4].map(g => scenes.deal(seed, 4).filter(i => Math.floor(i / 9) === g).length).sort(), [0, 2, 2, 2, 3]);
  const d = scenes.deal(5); assert.equal(scenes.wallOf(2, d), scenes.wallOf(2, d.slice())); assert.deepEqual(scenes.wallOf(2, d), d.map(i => ALL[i])); assert.equal(scenes.wallOf(1, null), walls[1]);
});

test('混编必可辨：每幅每种材料都有一份草案胜过其余四十四幅，例外只有列明的搭配', () => {
  /* 草案对其余各幅都占优，那么随便抽哪九幅同墙都占优。印章按墙现挑，只会更好。 */
  let n = 0; const need = new Set();
  T5.forEach(t => ALL.forEach((s, i) => {
    const home = walls[Math.floor(i / 9)], list = t === 4 ? drafts.of(s, 4, ALL) : drafts.of(s, t, home, t ? 0 : 6);   // 有一幅图改过色，彩砖按新画法算
    const lose = list.map(d => { const r = ai.rank(t, d, ALL), own = r.find(o => o.at === i).score; return r.filter(o => o.at !== i && own - o.score <= 0.01).map(o => o.at); });
    n++; lose.sort((a, b) => a.length - b.length)[0].forEach(j => need.add([i, j].sort((a, b) => a - b).join()));
  }));
  assert.equal(n, 225); assert.deepEqual([...need], scenes.CLASH.map(p => p.join()));
});

test('混编对局：换墙后印章重挑，存档带着图墙，坏图墙不采用', () => {
  const a = scenes.deal(1), s = start(9, 0, 'versus', 2, a);
  assert.deepEqual(rules.restore(JSON.stringify(s)), s); assert.deepEqual(rules.view(s, 0).deck, a);
  for (const deck of [null, [], a.slice(1), a.slice(1).concat(ALL.length), a.slice(1).concat(a[1]), a.slice(1).concat('0'), 'x']) assert.equal(rules.restore(JSON.stringify({ ...s, deck })), null);
  assert.equal(rules.restore(JSON.stringify({ ...start(9), deck: a })), null);
  const old = clone(start(9)); delete old.deck; assert.equal(rules.restore(JSON.stringify(old)).deck, null);
  for (let k = 0; k < 40; k++) { const w = scenes.wallOf(2, scenes.deal(k)); w.forEach((x, i) => assert.equal(top(4, drafts.of(x, 4, w)[0], undefined, w), i)); }
});

test('教学用的例子成立：只有桥拱时上边的认不出，补上桥面两台都认出', () => {
  const arch = [[12, 74], [24, 44], [76, 44], [88, 74]], deck = [[8, 28], [36, 28], [64, 28], [92, 28]], r = dice(3);
  assert.notEqual(top(1, [arch, []], ai.eyeOf(1, 0, 0)), 0); assert.equal(top(1, [arch, []], ai.eyeOf(2, 0, 0)), 0);
  for (let k = 0; k < 50; k++) { const d = [arch, deck].map(c => c.map(p => p.map(v => Math.max(2, Math.min(98, Math.round(v + (r() - 0.5) * 10)))))); [1, 2].forEach(b => assert.equal(top(1, d, ai.eyeOf(b, 0, 0)), 0)); }
  assert.equal(top(0, drafts.of(wall[1], 0, wall)[0]), 1);
});

test('照着画却画偏、画大画小、手抖的作品：新比对法比旧的认得多；大小两只帆船认得出', () => {
  /* 仿真真人：草案整体放大缩小两成五、挪开至多九、每点再抖五。这不是真人数据，只用来比新旧两种方法。 */
  const human = (t, d, r) => {
    const s = 1 + (r() - 0.5) * 0.5, dx = (r() - 0.5) * 18, dy = (r() - 0.5) * 18, pts = t === 1 ? d.flat() : d.filter(Boolean).map(i => [i.x, i.y]);
    const [cx, cy] = [0, 1].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length), at = (x, y) => [cx + (x - cx) * s + dx + (r() - 0.5) * 10, cy + (y - cy) * s + dy + (r() - 0.5) * 10];
    if (t === 1) return d.map(c => c.map(p => at(p[0], p[1]).map(v => Math.max(2, Math.min(98, Math.round(v)))).concat(p.slice(2))));
    return d.reduce((w, it, i) => { if (!it) return w; const [x, y] = at(it.x, it.y); return TOOLS[t].edit(w, { op: 'put', i, x, y }).data || w; }, d);
  };
  for (const t of [1, 2, 3]) {
    const r = dice(7), hits = [[0, 0], [0, 0]]; let n = 0;
    walls.forEach(w => w.forEach((s, i) => drafts.of(s, t, w).forEach(d => { for (let k = 0; k < 3; k++) { const h = human(t, d, r); n += 2; [0, 1].forEach(level => [1, 2].forEach(by => [0, 1].forEach(brain => { if (top(t, h, ai.eyeOf(by, level, brain), w) === i) hits[level][brain]++; }))); } })));
    console.log(`走样的${TOOLS[t].name}：` + ['粗看', '细看'].map((m, l) => `${m} ${hits[l].map(v => (v / n * 100).toFixed(0) + '%').join(' → ')}`).join('，'));
    hits.forEach(([a, b]) => assert.ok(b > a));
  }
  const w = walls[1], boats = [[[[20, 60], [45, 12], [45, 60], [20, 60]], [[60, 62], [78, 38], [78, 62], [60, 62]]], [[[12, 62], [42, 10], [64, 62], [12, 62]], [[68, 66], [82, 40], [94, 66], [68, 66]]], [[[15, 58], [40, 20], [40, 58], [15, 58]], [[58, 58], [72, 34], [72, 58], [58, 58]]]];
  boats.forEach(b => [1, 2].forEach(by => assert.equal(top(1, b, ai.eyeOf(by, 0), w), 2)));
});

test('比对法分代：旧存档与旧同题照旧法，新局用新法，坏值不采用', () => {
  const s = start(5), old = clone(s); assert.equal(s.brain, ai.BRAIN); delete old.brain; assert.equal(rules.restore(JSON.stringify(old)).brain, 0);
  assert.equal(rules.restore(JSON.stringify({ ...s, brain: 7 })), null); assert.equal(rules.view(s, 0).brain, 6);
  ['store', 'daily'].forEach(f => require('../js/' + f + '.js')); const { daily } = globalThis.JG;
  assert.equal(daily.setup('2026-12-31').brain, 0); assert.equal(daily.setup('2027-01-01').brain, 1); assert.equal(daily.setup('2027-01-02').brain, 1); assert.equal(daily.setup('2027-01-03').brain, 2); assert.equal(daily.setup('2027-01-06').brain, 2); assert.equal(daily.setup('2027-01-07').brain, 3); assert.equal(daily.setup('2027-01-08').brain, 3); assert.equal(daily.setup('2027-01-09').brain, 4); assert.equal(daily.setup('2027-01-10').brain, 4); assert.equal(daily.setup('2027-01-11').brain, 5); assert.equal(daily.setup('2027-01-12').brain, 5); assert.equal(daily.setup('2027-01-13').brain, 6);
});

test('第三代只动细看与长绳草案：粗看的眼光与第二代逐项相同；弯绳草案只多了弧线，认得更准，旧局不用', () => {
  [1, 2].forEach(by => { const [a, b] = [1, 2].map(v => ai.eyeOf(by, 0, v)); assert.deepEqual(a.zones, b.zones); tools.STAMPS.forEach(t => assert.equal(a.things(t), b.things(t))); assert.ok(ai.eyeOf(by, 1, 2).zones[3] < ai.eyeOf(by, 1, 1).zones[3]); });
  let n = 0;
  walls.slice(0, 4).forEach(w => w.forEach((s, i) => {
    const [a, b] = [drafts.of(s, 1, w), drafts.of(s, 1, w, 2)]; assert.equal(drafts.of(s, 1, w), a);
    a.forEach((d, k) => { if (JSON.stringify(d) === JSON.stringify(b[k])) return; n++; assert.ok(TOOLS[1].sealed(b[k])); assert.deepEqual(b[k].map(c => c.map(p => p.slice(0, 2))), d.map(c => c.map(p => p.slice(0, 2)))); assert.equal(top(1, b[k], undefined, w), i); assert.ok(ai.likeness(1, b[k], s) > ai.likeness(1, d, s)); });
    [0, 2, 3].forEach(t => assert.equal(drafts.of(s, t, w, 2), drafts.of(s, t, w)));
  }));
  assert.equal(n, 16);
  const g = scenes.wallOf(0, null), look = brain => Array.from({ length: 12 }, (_, lot) => ai.craft({ tool: 1, target: 0, brain }, g, lot * 77)).some(d => d.some(tools.isBent));
  assert.deepEqual([0, 1, 2].map(look), [false, false, true]);
});

test('作品展：同一件不重复上榜，说法与逐轮结果相符', () => {
  require('../js/summary.js'); const seen = { clear: 0, lean: 0, puzzling: 0 };
  for (let seed = 1; seed <= 12; seed++) {
    let s = start(seed); const r = dice(seed);
    for (let k = 0; k < 5; k++) { const goal = rules.targetsOf(s, k), t = rules.toolOf(0, k); s = bots(human(s, drafts.of(wall[goal[0]], t, wall)[seed % 2])); [1, 2].forEach(of => { s = act(s, { type: 'pick', of, at: r() < 0.6 ? goal[of] : (goal[of] + 1) % 9 }); }); s = act(bots(act(s, { type: 'lock' })), { type: 'next' }); }
    const list = globalThis.JG.summary.awards(s, wall); assert.equal(new Set(list.map(w => `${w.round}.${w.seat}`)).size, list.length);
    list.forEach(w => { seen[w.key]++; const read = rules.resultOf(s, w.round).read[w.seat]; assert.equal(w.read, read); assert.equal(w.target, rules.targetsOf(s, w.round)[w.seat]); assert.equal(w.data, s.rounds[w.round].works[w.seat]);
      if (w.key === 'clear') assert.equal(read, 2); if (w.key === 'puzzling') assert.ok(read === 0 && w.at.every(a => a !== w.target)); if (w.key === 'lean') assert.ok(read > 0 && w.used >= 1 && w.used <= 3); });
  }
  assert.ok(seen.clear > 8 && seen.lean > 8);
});

test('第五代：粗看不变，细看余光更轻；四份新草案合法、经得起手抖、混编不撞，两台粗看的电脑多半认得；旧局不用', () => {
  [1, 2].forEach(by => { assert.deepEqual(ai.eyeOf(by, 0, 4).zones, ai.eyeOf(by, 0, 3).zones); assert.ok(ai.eyeOf(by, 1, 4).zones[3] < ai.eyeOf(by, 1, 3).zones[3]); assert.ok(ai.eyeOf(by, 1, 4).zones[3] > ai.eyeOf(by, 0, 4).zones[3]); });
  let n = 0;
  for (const [key, set] of Object.entries(drafts.LATE)) for (const t of Object.keys(set).map(Number)) {
    const id = ALL.findIndex(s => s.key === key), w = walls[Math.floor(id / 9)], i = id % 9, two = drafts.of(ALL[id], t, w, 4), old = drafts.of(ALL[id], t, w, 3), r = dice(5);
    n++; assert.equal(two.length, 2); assert.notDeepEqual(two[0], two[1]); assert.notDeepEqual(two, old); assert.equal(drafts.of(ALL[id], t, w, 3), old);
    two.forEach(d => { assert.ok(TOOLS[t].sealed(d)); const x = ai.rank(t, d, ALL), own = x.find(o => o.at === id).score; assert.ok(x.every(o => o.at === id || own - o.score > 0.01), key + ' 混编会撞'); assert.ok(ai.rank(t, d, w)[0].at === i); });
    let hit = 0, was = 0; const N = 40;
    for (let lot = 1; lot <= N; lot++) [3, 4].forEach(brain => { const d = ai.craft({ tool: t, target: i, brain }, w, lot * 7919); assert.ok(TOOLS[t].sealed(d)); [1, 2].forEach(by => { if (top(t, d, ai.eyeOf(by, 0, brain), w) === i) { if (brain === 4) hit++; else was++; } }); });
    console.log(`${key}${TOOLS[t].name}：粗看认出 ${Math.round(was / N * 50)}% → ${Math.round(hit / N * 50)}%`);
    assert.ok(hit / N / 2 >= 0.6 && hit > was);
  }
  assert.equal(n, 4);
});

test('第六代：眼光与第五代相同；四份新草案合法、手抖也认得、混编不撞；四幅图的印章不再总是只有一台认得；旧局不用', () => {
  [0, 1].forEach(level => [1, 2].forEach(by => assert.deepEqual(ai.eyeOf(by, level, 5).zones, ai.eyeOf(by, level, 4).zones)));
  const rate = (id, t, brain, w = walls[Math.floor(id / 9)], i = id % 9) => { let hit = 0; for (let lot = 1; lot <= 40; lot++) { const d = ai.craft({ tool: t, target: i, brain }, w, lot * 7919); assert.ok(TOOLS[t].sealed(d)); [1, 2].forEach(by => { if (top(t, d, ai.eyeOf(by, 0, brain), w) === i) hit++; }); } return hit / 80; };
  const list = Object.entries(drafts.LAST).flatMap(([key, set]) => Object.keys(set).map(t => [ALL.findIndex(s => s.key === key), +t])); assert.equal(list.length, 4);
  list.forEach(([id, t]) => {
    const w = walls[Math.floor(id / 9)], two = drafts.of(ALL[id], t, w, 5), old = drafts.of(ALL[id], t, w, 4);
    assert.notDeepEqual(two[0], two[1]); assert.notDeepEqual(two, old); assert.equal(drafts.of(ALL[id], t, w, 4), old);
    two.forEach(d => { assert.ok(TOOLS[t].sealed(d)); const x = ai.rank(t, d, ALL), own = x.find(o => o.at === id).score; assert.ok(x.every(o => o.at === id || own - o.score > 0.01), ALL[id].key + ' 混编会撞'); });
    const [a, b] = [4, 5].map(brain => rate(id, t, brain)); console.log(`${ALL[id].key}${TOOLS[t].name}：粗看认出 ${Math.round(a * 100)}% → ${Math.round(b * 100)}%`); assert.ok(b >= 0.7 && b > a);
  });
  drafts.SHY.forEach(key => { const id = ALL.findIndex(s => s.key === key), [a, b] = [4, 5].map(brain => rate(id, 4, brain)); console.log(`${key}印章：粗看认出 ${Math.round(a * 100)}% → ${Math.round(b * 100)}%`); assert.ok(b > a && b >= 0.65 && b < 0.95); });
  /* 混编的墙上也照样合法、三枚不重复。 */
  for (let k = 0; k < 60; k++) { const deck = scenes.deal(k), w = scenes.wallOf(2, deck); w.forEach((s, target) => { if (!drafts.SHY.includes(s.key)) return; const d = ai.craft({ tool: 4, target, brain: 5 }, w, k * 7919); assert.ok(TOOLS[4].sealed(d)); assert.equal(new Set(d).size, 3); assert.deepEqual(ai.craft({ tool: 4, target, brain: 5 }, w, k * 7919), d); }); }
});

test('第七代：眼光与第五代相同；十一份新草案合法、手抖也认得、混编不撞；旧局不用', () => {
  [0, 1].forEach(level => [1, 2].forEach(by => assert.deepEqual(ai.eyeOf(by, level, 6).zones, ai.eyeOf(by, level, 4).zones)));
  const list = Object.entries(drafts.NEXT).flatMap(([key, set]) => Object.keys(set).map(t => [ALL.findIndex(s => s.key === key), +t])); assert.equal(list.length, 11);
  list.forEach(([id, t]) => {
    const w = walls[Math.floor(id / 9)], i = id % 9, two = drafts.of(ALL[id], t, w, 6), old = drafts.of(ALL[id], t, w, 5);
    const rate = brain => { let hit = 0; for (let lot = 1; lot <= 40; lot++) { const d = ai.craft({ tool: t, target: i, brain }, w, lot * 7919); assert.ok(TOOLS[t].sealed(d)); [1, 2].forEach(by => { if (top(t, d, ai.eyeOf(by, 0, brain), w) === i) hit++; }); } return hit / 80; };
    assert.equal(two.length, 2); assert.notDeepEqual(two[0], two[1]); assert.notDeepEqual(two, old); assert.equal(drafts.of(ALL[id], t, w, 5), old); assert.equal(drafts.of(ALL[id], t, w, 6), two);
    two.forEach(d => { assert.ok(TOOLS[t].sealed(d)); const x = ai.rank(t, d, ALL), own = x.find(o => o.at === id).score; assert.ok(x.every(o => o.at === id || own - o.score > 0.01), ALL[id].key + ' 混编会撞'); });
    const [a, b] = [5, 6].map(rate); console.log(`${ALL[id].key}${TOOLS[t].name}：粗看认出 ${Math.round(a * 100)}% → ${Math.round(b * 100)}%`); assert.ok(b >= 0.75 && (b > a || ALL[id].before));   // 改过色的那幅，旧草案在新画上也认得，另有专测
  });
});

test('列车过桥改色：只有彩砖受影响，新局两台都认得出；旧局、旧同题仍用旧画，图墙数组不变样', () => {
  const id = ALL.findIndex(s => s.key === '列车过桥'), now = ALL[id], was = now.before, F = globalThis.JG.features, at = id % 9, g = scenes.CODES[Math.floor(id / 9)];
  assert.deepEqual([was.key, was.name, was.things, was.also], [now.key, now.name, now.things, now.also]); assert.notDeepEqual(scenes.shapes(was), scenes.shapes(now));
  const bare = s => scenes.shapes(s).map(({ c, ...rest }) => rest); assert.deepEqual(bare(was), bare(now));
  [1, 2, 3].forEach(t => [0, 4, 6].forEach(brain => drafts.of(now, t, walls[2], brain).forEach(d => [undefined, ai.eyeOf(1, 0), ai.eyeOf(2, 0)].forEach(eye => assert.equal(F.compare(t, d, was, eye).score, F.compare(t, d, now, eye).score)))));
  for (let brain = 0; brain < 6; brain++) { assert.equal(scenes.wallOf(g, null, brain)[at], was); assert.equal(scenes.wallOf(g, null, brain), scenes.wallOf(g, null, 0)); }
  assert.equal(scenes.wallOf(g, null, 6), walls[2]); assert.equal(scenes.wallOf(g, null), walls[2]); assert.equal(scenes.wallOf(0, null, 0), walls[0]);
  const deck = [id, 0, 1, 2, 3, 9, 10, 11, 12]; assert.equal(scenes.wallOf(2, deck, 5)[0], was); assert.equal(scenes.wallOf(2, deck, 6)[0], now); assert.equal(scenes.wallOf(2, deck)[0], now);
  const rate = brain => { const w = scenes.wallOf(g, null, brain), at = id % 9; let hit = 0; for (let lot = 1; lot <= 40; lot++) { const d = ai.craft({ tool: 0, target: at, brain }, w, lot * 7919); [1, 2].forEach(by => { if (top(0, d, ai.eyeOf(by, 0, brain), w) === at) hit++; }); } return hit / 80; };
  const [a, b] = [5, 6].map(rate); console.log(`列车过桥彩砖：粗看认出 ${Math.round(a * 100)}% → ${Math.round(b * 100)}%`); assert.ok(a <= 0.55 && b >= 0.9);
});
