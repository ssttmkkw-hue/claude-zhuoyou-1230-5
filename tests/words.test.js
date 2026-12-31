/* 说明文字、极简提示、辨析训练、五种材料的识别率：node --test tests/words.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai', 'pieces', 'parts', 'words', 'daily', 'link', 'pars', 'lean', 'drill'].forEach(f => require('../js/' + f + '.js'));
const { tools, scenes, features, drafts, ai, parts, words, lean, drill, rng } = globalThis.JG, { TOOLS } = tools, WHOLE = { keen: 1, zones: Array(9).fill(1), things: () => 1 };
const home = id => { const { group, at } = scenes.spotOf(id); return { at, wall: scenes.wallOf(group, null) }; };

test('四十五幅图的部件表：每幅都有，框在画布内，每样都真有轮廓可描，轮廓大多有归属', () => {
  assert.deepEqual(Object.keys(parts.PARTS).sort(), scenes.ALL.map(s => s.key).sort());
  scenes.ALL.forEach(s => {
    const list = parts.PARTS[s.key], out = features.ofScene(s).outline, names = out.map(p => parts.at(s, p.x, p.y));
    list.forEach(([n, a, b, c, d]) => { assert.ok(a >= 0 && b >= 0 && c <= 100 && d <= 100 && a < c && b < d, s.key + n); assert.ok(names.includes(n), `${s.key}的${n}没有轮廓`); });
    assert.equal(new Set(list.map(p => p[0])).size, list.length); assert.ok(names.filter(x => !x).length < out.length * 0.12, s.key);
  });
});

test('明细与总分对得上：缺的加多的，正好是整幅丢掉的分', () => {
  scenes.ALL.forEach((s, id) => [1, 2, 3].forEach(t => drafts.of(s, t, home(id).wall).forEach(d => {
    const x = features.detail(t, d, s), sum = a => a.reduce((p, q) => p + q, 0);
    assert.ok(Math.abs(1 - sum(x.lack) - sum(x.stray) - features.compare(t, d, s, WHOLE).score) < 0.021 || t === 2 && !features.ofScene(s).dots.length, `${s.key}${t}`);
  })));
});

test('建议不说空话；彩砖照着换确实更像；描得好的不说没有', () => {
  scenes.ALL.forEach((s, id) => { const { wall } = home(id); for (let t = 0; t < 5; t++) drafts.of(s, t, wall).forEach(d => [undefined, ai.eyeOf(1, 0), ai.eyeOf(2, 0)].forEach(eye => { const a = words.advice(t, d, s, eye); assert.match(a, /。$/); assert.doesNotMatch(a, /undefined|null|NaN/); })); });
  const all4 = Array(9).fill(4), s = scenes.ALL[0], m = words.advice(0, all4, s).match(/^(..)格换成(..)/), z = globalThis.JG.pieces.PLACES.indexOf(m[1]), next = all4.slice(); next[z] = tools.BRICKS.findIndex(b => b.name === m[2]);
  assert.ok(ai.likeness(0, next, s) > ai.likeness(0, all4, s));
  /* 湖畔落日的彩砖被认成桥下落日：建议换的那格，照做后确实离它远了。 */
  { const [b, l] = scenes.ALL, d = [2, 2, 2, 3, 3, 3, 3, 0, 0], eye = ai.eyeOf(1, 0), a = words.advice(0, d, l, eye, b), x = a.match(/^(..)格换成(..)，能和桥下落日拉开。$/), n = d.slice(), gap = v => features.compare(0, v, l, eye).score - features.compare(0, v, b, eye).score; assert.ok(x, a); n[globalThis.JG.pieces.PLACES.indexOf(x[1])] = tools.BRICKS.findIndex(q => q.name === x[2]); assert.ok(gap(n) > gap(d)); }
  /* 只拉一条桥拱：说得出桥拱有了，也说得出还缺什么。 */
  assert.equal(words.advice(1, [[[10, 72, 1], [26, 48], [74, 48], [90, 72]], []], scenes.ALL[12]), '桥拱出来了，云还没有。');
});

test('极简：替摆一件，越摆越靠近标准，摆不出新花样时就是标准本身；更像的留下，一样像留用得少的', () => {
  lean.KINDS.forEach(t => scenes.ALL.forEach((_, id) => {
    let d = TOOLS[t].edit(TOOLS[t].empty(), { op: 'put', i: 0, x: 50, y: 92 }).data, n = 0;
    for (let o; (o = lean.lend(t, id, d)); n++) { assert.ok(n < 9); assert.ok(TOOLS[t].valid(o.data)); d = o.data; }
    assert.ok(lean.check(t, id, d).pass); assert.equal(d.filter(Boolean).length, lean.solution(t, id).filter(Boolean).length);
  }));
  const good = lean.solution(3, 0), poor = TOOLS[3].edit(TOOLS[3].empty(), { op: 'put', i: 4, x: 12, y: 12 }).data;
  assert.equal(lean.better(3, 0, poor, good), good); assert.equal(lean.better(3, 0, good, poor), good); assert.equal(lean.better(3, 0, null, poor), poor);
});

test('辨析训练：每对题材相近的图都出得了六题，两幅各三题，作品按整幅比确实更像答案，同一签号题目不变', () => {
  scenes.TWINS.forEach((ids, k) => {
    const p = drill.plan(ids, k + 1); assert.equal(p.list.length, drill.LEN); assert.equal(p.list.filter(q => q.target).length, 3); assert.deepEqual(drill.plan(ids, k + 1), p);
    p.list.forEach(q => { assert.ok(TOOLS[q.tool].sealed(q.data)); const [a, b] = p.wall.map(w => features.compare(q.tool, q.data, w, WHOLE).score); assert.ok(q.target ? b > a : a > b, ids.join()); assert.match(drill.clue(p.wall, q), /。$/); assert.doesNotMatch(drill.clue(p.wall, q), /undefined|null/); });
  });
});

test('识别率：五种材料粗看都在七成五到九成三之间，彼此差不过一成五，没有哪幅哪种材料两台都认不出', () => {
  let st = 3; const roll = () => { const r = rng.next(st); st = r.state; return Math.floor(r.value * 4294967296); }, N = 8;
  [0, 1].forEach(level => {
    const rate = [0, 1, 2, 3, 4].map(tool => { let hit = 0; scenes.ALL.forEach((s, id) => { const { at, wall } = home(id); let own = 0; for (let k = 0; k < N; k++) { const d = ai.craft({ tool, target: at, brain: ai.BRAIN }, wall, roll()); [1, 2].forEach(by => { if (ai.rank(tool, d, wall, ai.eyeOf(by, level), roll())[0].at === at) own++; }); } hit += own; assert.ok(own >= N * 0.35, `${s.key}用${TOOLS[tool].name}只有 ${own}/${N * 2}`); }); return hit / (45 * N * 2); });
    console.log(`${ai.LEVELS[level]}：` + rate.map((r, t) => `${TOOLS[t].name} ${(r * 100).toFixed(0)}%`).join('，'));
    if (!level) { assert.ok(Math.min(...rate) > 0.75 && Math.max(...rate) < 0.93); assert.ok(Math.max(...rate) - Math.min(...rate) < 0.15); }
  });
});

test('逐样对照：每件都有话说，框在画布内，说没说造出来与比对一致', () => {
  const inside = b => b.length === 4 && b[0] >= 0 && b[1] >= 0 && b[2] <= 100.01 && b[3] <= 100.01 && b[0] < b[2] && b[1] < b[3]; let n = 0;
  scenes.groups.forEach(w => w.forEach(s => [0, 1, 2, 3, 4].forEach(t => drafts.of(s, t, w, 6).forEach(d => {
    const list = words.steps(t, d, s); n++;
    assert.ok(list.length >= 1 && list.length <= 5, s.name + t); assert.ok(words.tally(t, list));
    list.forEach(x => { assert.ok(x.mine.length && x.mine.every(inside)); assert.ok(x.theirs.every(inside)); assert.doesNotMatch(x.text, /undefined|null|NaN/); if (t !== 4) assert.equal(x.theirs.length, 1); });
    if (t === 0) assert.ok(list.every(x => x.ok === null));
    if (t === 4) list.forEach((x, i) => assert.equal(x.ok, s.things.split(' ').includes(tools.STAMPS[d[i]])));
    if (t > 0 && t < 4) { const c = words.covers(t, d, s); list.forEach((x, i) => assert.equal(x.ok, c[i].cover >= 0.5)); }
  }))));
  assert.equal(n, 450);
  /* 印章指到的地方确是那样东西：船不会指到灯，塔不会没着落。 */
  const boat = scenes.ALL.find(s => s.key === '夜渡小舟'), ids = ['船', '灯', '水'].map(x => tools.STAMPS.indexOf(x)), got = words.steps(4, ids, boat);
  assert.deepEqual(got.map(x => x.theirs.length), [2, 1, 0]);
});

test('电脑的理由与逐样对照不打架：对照说没对上的，不说认出了、出来了；对照说对上的，不说还没有', () => {
  let part = 0, n = 0; const near = d => d.map(it => it && ({ ...it, x: Math.max(20, Math.min(80, it.x + 9)), y: Math.max(20, Math.min(80, it.y - 7)) }));
  scenes.ALL.forEach((s, id) => [1, 2, 3].forEach(t => drafts.of(s, t, home(id).wall, 6).forEach(d => [d, t === 1 ? d.map(c => c.map((p, k) => [Math.min(98, p[0] + 9), Math.max(2, p[1] - 7)].concat(p.slice(2)))) : near(d)].forEach(w => {
    const steps = words.steps(t, w, s), off = steps.filter(x => !x.ok && !x.half).map(x => x.text.split('，')[0]), on = steps.filter(x => x.ok).map(x => x.text.split('，')[0]);
    off.forEach(name => { n++; assert.equal(words.made(t, w, s, name), false); }); on.forEach(name => assert.equal(words.made(t, w, s, name), true));
    [ai.eyeOf(1, 0), ai.eyeOf(2, 0), ai.eyeOf(1, 1), ai.eyeOf(2, 1)].forEach(eye => { const a = words.advice(t, w, s, eye); off.forEach(name => assert.ok(!a.includes(name + '出来了'), a)); on.forEach(name => assert.ok(!a.includes(name + '还没有'), a)); });
    for (let z = 0; z < 9; z++) { const name = words.like(t, w, s, z); if (name && off.includes(name)) part++; }
  }))));
  assert.ok(n > 100 && part > 20);
});
