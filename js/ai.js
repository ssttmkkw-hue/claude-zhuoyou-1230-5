/* 电脑对手。造景：从两种草案里挑自己看来最不会认错的。猜图：拿封存作品逐幅比对公开图墙，取最像的。
   输入只有席位副本 rules.view、公开图墙和同分时用的签号，拿不到答案与别人的暗选。
   两台电脑的眼光不同，所以会各自认错；认错的原因能用 explain 说清。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { compare } = G.features;
  const TIE = 1e-9;

  const SKY = ['太阳', '月亮', '云', '山', '雪', '炊烟'];
  /* 眼光 = 九区权重加物象权重。粗看只盯一排，会认错；细看捎带中间一排，很少认错。
     两台都一视同仁的话几乎总能互相猜中，真人满分也只能打平，所以盲区是玩法的一部分。 */
  const eye = (key, name, row, sky, land) => [0, 0.3].map(mid => ({
    key, name, zones: [0, 1, 2].flatMap(r => Array(3).fill(r === row ? 1 : r === 1 ? mid : 0)),
    things: t => (SKY.includes(t) ? sky : land) || (mid ? 0.2 : 0.01)
  }));
  const LOOKS = { high: eye('high', '看上边', 0, 1, 0), low: eye('low', '看下边', 2, 0, 1) };
  const LEVELS = ['粗看', '细看'];
  /* 乙看上边，丙看下边；甲总是真人。 */
  const eyeOf = (seat, level) => LOOKS[seat === 1 ? 'high' : 'low'][level];

  /* 图墙按相似度排好。同分用签号打乱，签号固定则结果固定。 */
  function rank(tool, data, wall, eye, lot = 0) {
    const order = G.rng.shuffle(wall.map((_, i) => i), lot).list;
    return wall.map((scene, at) => Object.assign({ at }, compare(tool, data, scene, eye)))
      .sort((a, b) => (Math.abs(a.score - b.score) > TIE ? b.score - a.score : order.indexOf(a.at) - order.indexOf(b.at)));
  }
  /* 每份草案的把握 = 与目标的相似度 − 与最像的干扰图的相似度。 */
  function craft(view, wall, lot) {
    const eye = eyeOf(view.seat, view.level);
    const plans = G.drafts.of(wall[view.target], view.tool, wall).map(data => {
      const r = rank(view.tool, data, wall, eye, lot);
      return { data, gap: r.find(x => x.at === view.target).score - r.find(x => x.at !== view.target).score };
    });
    return plans.reduce((a, b) => (b.gap > a.gap + TIE ? b : a)).data;
  }
  const guess = (view, wall, lot) => view.works.map(w => (w.seat === view.seat ? null : rank(w.tool, w.data, wall, eyeOf(view.seat, view.level), lot + w.seat)[0].at));

  /* 轮到电脑时该做的一个动作，交给裁判裁定。 */
  function move(view, wall, lot) {
    if (view.phase === 'build') return { type: 'present', data: craft(view, wall, lot) };
    const want = guess(view, wall, lot), of = want.findIndex((at, i) => at !== null && at !== view.picks[i]);
    return of < 0 ? { type: 'lock' } : { type: 'pick', of, at: want[of] };
  }

  /* 揭晓后复述当时的比对：认成了哪幅，与目标各多像，差在哪一区。 */
  function explain(tool, data, wall, eye, target, lot) {
    const list = rank(tool, data, wall, eye, lot), top = list[0], goal = list.find(x => x.at === target);
    const rival = top.at === target ? list[1] : goal;       // 认对时和第二名比，认错时和目标比
    let zone = null;
    if (top.zones) { const d = top.zones.map((v, z) => v - rival.zones[z]); zone = d.indexOf(Math.max(...d)); }
    return { list, top, rival, hit: top.at === target, zone, tie: Math.abs(top.score - list[1].score) <= TIE };
  }
  G.ai = { LEVELS, eyeOf, rank, craft, guess, move, explain };
})(globalThis);
