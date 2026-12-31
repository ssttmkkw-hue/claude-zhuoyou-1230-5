/* 电脑对手。造景：从两种草案里挑整幅看最不会认错的，再随手变一变。猜图：拿封存作品逐幅比对公开图墙，取最像的。
   输入只有席位副本 rules.view、公开图墙和同分时用的签号，拿不到答案与别人的暗选。
   两台电脑的眼光不同，所以会各自认错；认错的原因能用 explain 说清。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { compare } = G.features;
  const TIE = 1e-9;

  const SKY = ['太阳', '月亮', '云', '山', '雪', '炊烟', '星'];
  /* 眼光 = 九区权重加物象权重。粗看只盯一排，会认错；细看捎带中间一排，很少认错。
     两台都一视同仁的话几乎总能互相猜中，真人满分也只能打平，所以盲区是玩法的一部分。 */
  const eye = (key, name, row, sky, land, mids) => mids.map(([mid, rest]) => ({
    key, name, zones: [0, 1, 2].flatMap(r => Array(3).fill(r === row ? 1 : r === 1 ? mid : 0)),
    things: t => (SKY.includes(t) ? sky : land) || rest
  }));
  /* 每档是 [中间一排看几成, 不上心的印章算几成]，先粗看后细看。 */
  const pairOf = mids => ({ high: eye('high', '看上边', 0, 1, 0, mids), low: eye('low', '看下边', 2, 0, 1, mids) });
  const LOOKS = pairOf([[0, 0.01], [0.3, 0.2]]);
  /* 脑子有七代。旧的只比远近，留给第 12 轮以前的存档和同题，免得揭晓过的结果说不通。
     新的会认线的走向；前几名咬得太紧，或自己那几格几乎没东西可认时，退一步看整幅再定。
     第三代（第 13 轮）只把细看的余光调轻，粗看不变；造景时长绳草案里适合的改用弯绳。
     第四代（第 15 轮）眼光与第三代相同，只改造景：彩砖顾及两头的眼光，六幅难认的积木换了草案。
     第五代（第 15 轮续）细看的余光再调轻一档，免得两台电脑几乎不失手；又换了四份难认的草案。粗看不变。
     第六代（第 16 轮）眼光与第五代相同，再换四份只有一台认得出的草案；四幅图的印章有一半机会挑两台都认得的。
     第七代（第 17 轮）眼光仍与第五代相同，再换一批只有一台认得出的草案；列车过桥的原景换了桥和谷地的颜色，见 scenes.js。 */
  const BRAIN = 6, CLOSE = 0.005, FAINT = 0.3;
  const WHOLE = { keen: 1, zones: Array(9).fill(1), things: () => 1 };
  const keen = looks => Object.fromEntries(Object.entries(looks).map(([k, list]) => [k, list.map(e => Object.assign({ keen: 1 }, e))]));
  const THIRD = keen(pairOf([[0, 0.01], [0.15, 0.1]])), FIFTH = keen(pairOf([[0, 0.01], [0.1, 0.05]])), BRAINS = [LOOKS, keen(LOOKS), THIRD, THIRD, FIFTH, FIFTH, FIFTH];
  const LEVELS = ['粗看', '细看'];
  /* 乙看上边，丙看下边；甲总是真人。 */
  const eyeOf = (seat, level, brain = BRAIN) => BRAINS[brain][seat === 1 ? 'high' : 'low'][level];

  /* 图墙按相似度排好。同分用签号打乱，签号固定则结果固定。 */
  function rank(tool, data, wall, eye, lot = 0) {
    const order = G.rng.shuffle(wall.map((_, i) => i), lot).list;
    const sort = list => list.sort((a, b) => (Math.abs(a.score - b.score) > TIE ? b.score - a.score : order.indexOf(a.at) - order.indexOf(b.at)));
    const list = sort(wall.map((scene, at) => Object.assign({ at }, compare(tool, data, scene, eye))));
    if (!eye || !eye.keen || eye === WHOLE) return list;
    /* 印章只在完全分不出时才看第二眼：它的分数是一格一格跳的，没有“咬得紧”。 */
    const stamp = !list[0].zones, faint = !stamp && list[0].score < FAINT, torn = list.filter(x => faint || list[0].score - x.score < (stamp ? TIE : CLOSE));
    if (torn.length < 2) return list;
    const again = sort(torn.map(x => Object.assign({ at: x.at }, compare(tool, data, wall[x.at], WHOLE))));
    const head = again.map(w => Object.assign({}, list.find(x => x.at === w.at), { whole: w }));
    head[0].second = faint ? 'faint' : 'close';
    return head.concat(list.filter(x => !torn.includes(x)));
  }
  /* 把握 = 与目标的相似度 − 与最像的干扰图的相似度。 */
  function margin(tool, data, wall, eye, target) {
    const r = wall.map(s => compare(tool, data, s, eye).score);
    return r[target] - Math.max(...r.filter((_, i) => i !== target));
  }
  /* 整幅看有几成像。极简挑战拿它当过关线。 */
  const likeness = (tool, data, scene) => compare(tool, data, scene, WHOLE).score;
  const TRIES = 6, KEEP = [0.7, 0.7, 0.7, 0.7, 0.45];   // 印章的好组合少，放宽些才有变化
  const FREE = [0.7, 0.5, 0.5, 0.5, 0.45];
  /* 彩砖只有颜色可比，挑整幅最像的，常常是上三格或下三格和别的图分不开，两台粗看的电脑都认错。
     这里每格从贴近原画的几种颜色里选，上中下三行各自选离别的图最远的一组。 */
  const NEARBY = 0.2, ROWS = [0, 1, 2].map(r => ({ key: 'row', zones: [0, 1, 2].flatMap(k => Array(3).fill(k === r ? 1 : 0)) }));
  function distinct(wall, target) {
    const { RGB, apart, ofScene } = G.features, f = ofScene(wall[target]);
    const picks = f.mean.map((m, z) => {
      const near = RGB.map((_, k) => k).sort((a, b) => apart(RGB[a], m) - apart(RGB[b], m)), least = apart(RGB[near[0]], m);
      return near.filter((k, i) => (i < 3 && apart(RGB[k], m) - least < NEARBY) || k === f.most[z]);
    });
    return ROWS.flatMap((row, r) => {
      const [a, b, c] = picks.slice(r * 3, r * 3 + 3), all = a.flatMap(x => b.flatMap(y => c.map(z => [x, y, z])));
      return all.map(three => ({ three, gap: margin(0, Array(9).fill(0).map((_, z) => (Math.floor(z / 3) === r ? three[z % 3] : 0)), wall, row, target) })).reduce((x, y) => (y.gap > x.gap ? y : x)).three;
    });
  }
  /* 两台粗看的电脑里有几台认得出。 */
  const readers = (tool, data, wall, target) => [1, 2].filter(by => rank(tool, data, wall, eyeOf(by, 0))[0].at === target).length;
  /* 造景给人看，也给另一台电脑看，所以按整幅画的把握来挑，不用自己那双偏心的眼睛。
     先从两种草案里挑把握大的，把握相近就由签号定；再换几次手势，只收下把握没掉太多的。都不行就照原草案交。 */
  function craft(view, wall, lot) {
    const { tool, target } = view, scene = wall[target], free = view.brain !== 0, keep = free ? FREE[tool] : KEEP[tool];
    let st = lot >>> 0;
    const roll = () => { const r = G.rng.next(st); st = r.state; return r.value; };
    const sure = d => margin(tool, d, wall, free ? WHOLE : undefined, target);
    const keyed = tool === 0 && G.drafts.redone(scene, 0, view.brain);   // 这幅的彩砖另有草案，只收不减少认出人数的改动
    if (view.brain > 2 && tool === 0 && !keyed) {
      const d = distinct(wall, target), base = readers(0, G.drafts.of(scene, 0, wall)[0], wall, target);
      if (readers(0, d, wall, target) > base && (!base || roll() < 0.5)) return d;      // 原来就有一台认得出的，两种画法各占一半，免得次次一样
    }
    /* 印章总按三枚合起来的把握挑，有几幅几乎总挑到只有一台认得出的。一半机会改从两台都认得的里挑，另一半照旧，不让印章太好认。 */
    if (view.brain > 4 && tool === 4 && G.drafts.SHY.includes(scene.key) && roll() < 0.5) {
      const both = G.drafts.prints(scene, wall).filter(d => readers(4, d, wall, target) === 2).slice(0, 6);
      if (both.length) return G.rng.shuffle(both[Math.floor(roll() * both.length)], Math.floor(roll() * 1e6)).list;
    }
    const plans = G.drafts.of(scene, tool, wall, view.brain).map(data => ({ data, gap: sure(data) })).sort((a, b) => b.gap - a.gap);
    const best = plans[0].gap, near = plans.filter((p, i) => !i || p.gap >= best * keep), base = near[Math.floor(roll() * near.length)], was = JSON.stringify(base.data);
    for (let k = 0; k < TRIES; k++) {
      const d = G.drafts.vary(scene, tool, base.data, wall, roll, free);
      if (G.tools.TOOLS[tool].sealed(d) && JSON.stringify(d) !== was && sure(d) >= best * keep && (!keyed || readers(0, d, wall, target) >= readers(0, base.data, wall, target))) return d;
    }
    return base.data;
  }
  const guess = (view, wall, lot) => view.works.map(w => (w.seat === view.seat ? null : rank(w.tool, w.data, wall, eyeOf(view.seat, view.level, view.brain), lot + w.seat)[0].at));

  /* 轮到电脑时该做的一个动作，交给裁判裁定。 */
  function move(view, wall, lot) {
    if (view.phase === 'build') return { type: 'present', data: craft(view, wall, lot) };
    const want = guess(view, wall, lot), of = want.findIndex((at, i) => at !== null && at !== view.picks[i]);
    return of < 0 ? { type: 'lock' } : { type: 'pick', of, at: want[of] };
  }

  /* 揭晓后复述当时的比对：认成了哪幅，与目标各多像，差在哪一区。看过第二眼的，就按整幅的分数来说。 */
  function explain(tool, data, wall, eye, target, lot) {
    const list = rank(tool, data, wall, eye, lot), top = list[0], second = top.second || null, goal = list.find(x => x.at === target);
    const rival = top.at === target ? list[1] : goal;       // 认对时和第二名比，认错时和目标比
    /* 目标第一眼就落选时，它没有整幅的分数，仍拿第一眼的分数比。 */
    const [a, b] = second && rival.whole ? [top.whole, rival.whole] : [top, rival], next = second ? list[1].whole : list[1];
    let zone = null;
    if (a.zones) { const d = a.zones.map((v, z) => v - b.zones[z]); zone = d.indexOf(Math.max(...d)); }
    return { data, list, top, rival, second, scores: [a.score, b.score], hit: top.at === target, zone, tie: Math.abs((second ? top.whole : top).score - next.score) <= TIE };
  }
  G.ai = { BRAIN, LEVELS, eyeOf, rank, likeness, distinct, craft, guess, move, explain };
})(globalThis);
