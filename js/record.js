/* 跨局记录：各材料最近被认出几成、最近常把哪两幅看混。只记已揭晓的结果，只记一人对局和练习，
   多人同机时席位上坐的是谁说不准，不记。写不进存储时只在内存里有效。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { rules, scenes } = G;
  const KEY = 'jiuge-zaojing:record';
  const RECENT = 8, GUESSES = 60, GAMES = 30, DAYS = 30;   // 每种材料看最近几件，猜测与对局留最近几条
  const ENOUGH = 2, FINE = 0.75;                // 至少造过两件才评；认出七成五以上就不算弱项
  const EYES = [1, 2];
  const blank = () => ({ works: [], guesses: [], games: [], days: [] });

  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;
  const scene = n => isInt(n, 0, rules.SCENES), key = k => typeof k === 'string' && k.length < 40;
  const OK = {
    works: e => key(e.k) && isInt(e.t, 0, 5) && scene(e.s) && isInt(e.h, 0, 3),
    guesses: e => key(e.k) && isInt(e.t, 0, 5) && scene(e.s) && scene(e.g),
    games: e => key(e.k) && isInt(e.score, 0, 21) && isInt(e.rank, 1, 4) && rules.LENGTHS.includes(e.len),
    days: e => rules.isDay(e.d) && key(e.k) && isInt(e.score, 0, 13) && isInt(e.rank, 1, 4)
  };
  let kept = null;           // 存储不可用时的替身
  function load() {
    if (kept) return kept;
    try {
      const raw = JSON.parse(root.localStorage.getItem(KEY)) || {}, out = blank();
      for (const part in out) if (Array.isArray(raw[part])) out[part] = raw[part].filter(e => e && OK[part](e));
      return out;
    } catch (e) { return blank(); }
  }
  function save(r) {
    try { root.localStorage.setItem(KEY, JSON.stringify(r)); kept = null; } catch (e) { kept = r; }
  }
  function clear() { save(blank()); }

  /* 练习没有电脑的猜测可查，揭晓时现算一遍，与界面上显示的是同一个结果。 */
  function seen(s, round, wall) {
    const tool = rules.toolOf(0, round, s.first), at = rules.targetsOf(s, round)[0];
    return EYES.filter(by => G.ai.rank(tool, s.rounds[round].works[0], wall, G.ai.eyeOf(by, s.level, s.brain), rules.lotOf(s, round, by))[0].at === at).length;
  }
  /* 揭晓或终局时调用。同一局同一轮只占一条，刷新、重看或练习里拿回再改都是改写原来那条。 */
  function note(s) {
    const solo = s.mode === 'solo';
    if (!(solo || s.mode === 'versus') || !(s.phase === 'reveal' || s.phase === 'end')) return;
    const r = load();
    /* 同题只算第一次。再玩时题目都见过，连造景和猜图也不记。 */
    const first = s.day && r.days.find(e => e.d === s.day);
    if (first && first.k !== String(s.id)) return;
    const put = (part, e) => { const i = r[part].findIndex(x => x.k === e.k); if (i < 0) r[part].push(e); else r[part][i] = e; };
    if (s.phase === 'end') {
      if (solo || s.coop) return;   // 合作没有名次
      const me = rules.ranking(rules.totals(s)).find(x => x.seat === 0);
      put('games', { k: String(s.id), score: me.score, rank: me.rank, len: s.len });
      r.games = r.games.slice(-GAMES);
      if (s.day && !first) r.days = r.days.concat({ d: s.day, k: String(s.id), score: me.score, rank: me.rank }).slice(-DAYS);
      return save(r);
    }
    const round = s.round, k = `${s.id}.${round}`, id = at => scenes.idAt(s.group, s.deck, at), targets = rules.targetsOf(s, round), res = rules.resultOf(s, round);
    const tool = seat => rules.toolOf(seat, round, s.first);
    put('works', { k, t: tool(0), s: id(targets[0]), h: solo ? seen(s, round, scenes.wallOf(s.group, s.deck, s.brain)) : res.read[0] });
    r.works = r.works.filter((e, i) => r.works.slice(i + 1).filter(x => x.t === e.t).length < RECENT);
    res.edges.filter(e => e.by === 0).forEach(e => put('guesses', { k: `${k}.${e.of}`, t: tool(e.of), s: id(targets[e.of]), g: id(e.at) }));
    r.guesses = r.guesses.slice(-GUESSES);
    save(r);
  }

  /* 整理成界面要用的几条：tools 按材料排；weak 是最该练的一种；pairs 是看混的图，次数多的在前。 */
  function digest() {
    const r = load(), tools = [0, 1, 2, 3, 4].map(t => {
      const w = r.works.filter(e => e.t === t), hits = w.reduce((n, e) => n + e.h, 0);
      return { n: w.length, hits, asked: w.length * 2, rate: w.length ? hits / (w.length * 2) : null };
    });
    const poor = tools.map((x, t) => ({ t, ...x })).filter(x => x.n >= ENOUGH && x.rate < FINE).sort((a, b) => a.rate - b.rate || b.n - a.n || a.t - b.t);
    const map = new Map();
    r.guesses.forEach((e, i) => {
      if (e.s === e.g) return;
      const pair = [e.s, e.g].sort((a, b) => a - b), p = map.get(pair.join()) || { pair, times: 0 };
      map.set(pair.join(), Object.assign(p, { times: p.times + 1, last: i }));
    });
    return {
      tools, weak: poor.length ? poor[0].t : null,
      pairs: [...map.values()].sort((a, b) => b.times - a.times || b.last - a.last),
      asked: r.guesses.length, right: r.guesses.filter(e => e.s === e.g).length,
      games: r.games.length, wins: r.games.filter(e => e.rank === 1).length,
      days: r.days.slice().sort((a, b) => (a.d < b.d ? 1 : -1)),
      any: r.works.length + r.guesses.length + r.games.length > 0
    };
  }
  G.record = { KEY, ENOUGH, note, digest, clear };
})(globalThis);
