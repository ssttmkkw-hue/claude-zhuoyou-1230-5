/* 终局小结：把一席真人整局的作品与猜测理成几条事实。只读已揭晓的结果，不接触界面。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { rules } = G;
  const STAMP = 4;           // 印章不分上下，不能用来说“哪一头没造像”

  /* loved / lost：两位都认出、没人认出的材料。wrong：认错的作品，同一对图错得多的在前。
     blind：各台电脑有几件没认出你的作品（不算印章），多的在前。 */
  function of(s, seat) {
    const out = { loved: [], lost: [], right: 0, asked: 0, wrong: [], blind: [] }, blind = {}, pair = {};
    const key = e => [e.target, e.at].sort().join();
    s.rounds.forEach((_, round) => {
      const r = rules.resultOf(s, round);
      if (!r) return;
      const targets = rules.targetsOf(s, round), tool = who => rules.toolOf(who, round, s.first);
      if (r.read[seat] === 2) out.loved.push(tool(seat));
      if (r.read[seat] === 0) out.lost.push(tool(seat));
      r.edges.forEach(e => {
        if (e.by === seat) {
          out.asked++;
          if (e.hit) out.right++;
          else { const w = { round, of: e.of, tool: tool(e.of), target: targets[e.of], at: e.at }; out.wrong.push(w); pair[key(w)] = (pair[key(w)] || 0) + 1; }
        }
        if (e.of === seat && rules.isBot(s, e.by) && !e.hit && tool(seat) !== STAMP) blind[e.by] = (blind[e.by] || 0) + 1;
      });
    });
    out.wrong.forEach(w => { w.times = pair[key(w)]; });
    out.wrong.sort((a, b) => b.times - a.times || a.round - b.round || a.of - b.of);
    out.blind = Object.keys(blind).map(k => ({ seat: +k, count: blind[k] })).sort((a, b) => b.count - a.count || a.seat - b.seat);
    return out;
  }
  G.summary = { of };
})(globalThis);
