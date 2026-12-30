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
  /* 终局的作品展：从整局作品里各挑一件。同一件只上一次榜，凑不齐就少摆。
     最传神：两席都认出，且整幅看最不会认错。最省料：有人认出，用的零件最少（彩砖与印章件数固定，不比）。
     最像别的：没人认出，两席还看成同一幅的优先。 */
  function pieces(tool, data) { return tool === 1 ? data.filter(c => c.length).length : tool === 2 || tool === 3 ? data.filter(Boolean).length : null; }
  function awards(s, wall) {
    const all = s.rounds.flatMap((now, round) => {
      const r = rules.resultOf(s, round), targets = rules.targetsOf(s, round);
      return r ? now.works.map((data, seat) => {
        const tool = rules.toolOf(seat, round, s.first), list = G.ai.rank(tool, data, wall), own = list.find(x => x.at === targets[seat]).score, best = list.find(x => x.at !== targets[seat]).score;
        const at = r.edges.filter(e => e.of === seat).map(e => e.at);
        return { round, seat, tool, data, target: targets[seat], read: r.read[seat], gap: own - best, used: pieces(tool, data), at, same: at.every(x => x === at[0]) };
      }) : [];
    });
    const out = [], take = (key, list) => { const w = list.find(x => !out.some(o => o.round === x.round && o.seat === x.seat)); if (w) out.push(Object.assign({ key }, w)); };
    const by = (test, order) => all.filter(test).sort((a, b) => order(a, b) || a.round - b.round || a.seat - b.seat);
    take('clear', by(w => w.read === 2, (a, b) => b.gap - a.gap));
    take('lean', by(w => w.read && w.used !== null && w.used <= (w.tool === 1 ? 1 : 3), (a, b) => a.used - b.used || b.read - a.read || b.gap - a.gap));
    take('puzzling', by(w => !w.read, (a, b) => b.same - a.same || a.gap - b.gap));
    return out;
  }
  G.summary = { of, awards };
})(globalThis);
