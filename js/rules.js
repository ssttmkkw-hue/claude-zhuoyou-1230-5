/* 裁判：发坐标、轮材料、封存、猜测与双向计分。不接触界面，也不知道场景长什么样。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS } = G.tools;

  const CELLS = 9;
  const COPIES = 3;
  const ROUNDS = 5;
  const LENGTHS = [5, 3];     // 完整局与快速局的轮数
  const HISTORY = 60;
  const VERSION = 2;
  const SEATS = ['甲', '乙', '丙'];
  /* 席数与真人数，真人坐前面的席位，其余由电脑坐。单人练习没有猜测与计分。 */
  const PLAYERS = { solo: 1, versus: 3, duo: 3, trio: 3 };
  const HUMANS = { solo: 1, versus: 1, duo: 2, trio: 3 };
  const LEVELS = 2;           // 电脑的眼力档位
  const BRAINS = 7;           // 电脑比对方法的代数，见 ai.js；开局时定下，旧局照旧法走完
  const LIMITS = [0, 60, 120, 180];   // 多人同机每件造景限时几秒，0 是不限。裁判只记约定，计时归界面
  /* 合作时拿一、二、三颗星要猜中几次，按轮数分，每行依次是粗看、细看、三人同机（没有电脑）。
     由 tests/goals.js 模拟得来，改了草案、场景或比对方法就重算：猜对六成的人约一半能拿到一颗，七成五的人约一半拿两颗，九成的人才常拿三颗。 */
  const GOALS = { 5: [[21, 24, 26], [23, 25, 27], [18, 22, 26]], 3: [[13, 14, 16], [14, 15, 17], [11, 13, 16]] };

  const GROUPS = 6, MIXED = 2, SCENES = 45;   // 图墙代号：0、1、3、4、5 是五组固定的图，2 是混编，另记九幅图的编号 deck

  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;
  const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const coord = i => 'ABC'[i % 3] + (Math.floor(i / 3) + 1);

  /* 坐标袋：九个坐标各三枚，洗匀后从头依次取，取出不放回。 */
  function makeBag(seed) {
    const tokens = [];
    for (let i = 0; i < CELLS; i++) for (let k = 0; k < COPIES; k++) tokens.push(i);
    const r = G.rng.shuffle(tokens, seed >>> 0);
    return { tokens: r.list, rng: r.state };
  }

  const players = s => PLAYERS[s.mode];
  const isBot = (s, seat) => seat >= HUMANS[s.mode];
  const botTurn = s => (s.phase === 'build' || s.phase === 'guess') && isBot(s, s.seat);
  /* 电脑同分时的签号，由种子、轮次、席位推出，刷新后不变。只把签号交给电脑，不给种子。 */
  const lotOf = (s, round, seat) => G.rng.next((s.seed ^ Math.imul(round * 3 + seat + 1, 0x9e3779b1)) >>> 0).state;
  /* first 是甲第一轮用的材料：五轮局从彩砖起，三轮快速局和练习可以从别的起。 */
  const toolOf = (seat, round, first = 0) => (seat + round + first) % TOOLS.length;
  /* 练习可以自己挑一幅 goal，五种材料都造它；对局一律从袋里抽。 */
  const targetOf = (s, seat, round) => (s.goal === null ? s.bag[round * players(s) + seat] : s.goal);
  /* 一局里不让同一幅图配同一种材料出现两次，免得照抄上一轮的造法。同一幅配别的材料照旧可以。
     从 seed 往下找第一个合格的种子；开局前用，局面本身仍只由种子推出，旧种子与同题不受影响。 */
  function freshSeed(seed, { mode, len, first = 0 }) {
    const n = PLAYERS[mode], total = len * n;
    for (let k = 0; k < 400; k++) {
      const at = (seed + k * 7919) >>> 0, seen = makeBag(at).tokens.slice(0, total).map((t, i) => t * TOOLS.length + toolOf(i % n, Math.floor(i / n), first));
      if (new Set(seen).size === total) return at;
    }
    return seed >>> 0;
  }
  const freshRound = () => ({ works: [], guesses: [] });
  const noPicks = s => Array(players(s)).fill(null);

  function newGame({ seed, mode, id, level = 0, group = 0, deck = null, len = ROUNDS, first = 0, goal = null, coop = false, limit = 0, day = null, brain = BRAINS - 1 }) {
    seed = seed >>> 0;
    const bag = makeBag(seed);
    const s = { v: VERSION, id, mode, level, group, deck: group === MIXED ? deck : null, len, first, goal: mode === 'solo' ? goal : null, coop: mode !== 'solo' && !!coop, limit: HUMANS[mode] > 1 ? limit : 0, day, brain, seed, rng: bag.rng, bag: bag.tokens, round: 0, phase: 'build', seat: 0, seq: 0, history: [], rounds: [freshRound()] };
    s.draft = TOOLS[toolOf(0, 0, first)].empty();
    s.picks = noPicks(s);
    return s;
  }

  /* 动作必须带上发起时看到的局号 id、席位 seat 和序号 seq；过期、重复或越席的一律拒绝。
     返回 { ok, state, error }，失败时 state 就是原对象。 */
  function apply(s, a) {
    const fail = error => ({ ok: false, state: s, error });
    if (!a || a.id !== s.id || a.seq !== s.seq) return fail('stale');
    if (a.seat !== s.seat) return fail('seat');
    const n = players(s);
    const done = patch => ({ ok: true, state: Object.assign({}, s, patch, { seq: s.seq + 1 }) });
    const now = s.rounds[s.round];
    const record = patch => s.rounds.slice(0, -1).concat([Object.assign({}, now, patch)]);
    const buildTurn = (seat, round) => ({ phase: 'build', seat, round, history: [], draft: TOOLS[toolOf(seat, round, s.first)].empty(), picks: noPicks(s) });

    if (s.phase === 'build') {
      const tool = TOOLS[toolOf(s.seat, s.round, s.first)];
      /* 电脑整件交上来，真人只能逐步编辑再封存；两条路的合法性检查相同。 */
      if (isBot(s, s.seat) !== (a.type === 'present')) return fail('phase');
      if (a.type === 'edit') {
        const r = tool.edit(s.draft, a.edit);
        return r.error ? fail(r.error) : done({ draft: r.data, history: s.history.concat([s.draft]).slice(-HISTORY) });
      }
      if (a.type === 'undo') {
        if (!s.history.length) return fail('empty');
        return done({ draft: s.history[s.history.length - 1], history: s.history.slice(0, -1) });
      }
      if (a.type === 'seal' || a.type === 'present') {
        const data = a.type === 'seal' ? s.draft : a.data;
        if (!tool.sealed(data)) return fail('incomplete');
        const rounds = record({ works: now.works.concat([data]) });
        if (s.seat + 1 < n) return done(Object.assign(buildTurn(s.seat + 1, s.round), { rounds }));
        return done({ rounds, phase: n > 1 ? 'guess' : 'reveal', seat: 0, history: [], draft: null, picks: noPicks(s) });
      }
    } else if (s.phase === 'guess') {
      if (a.type === 'pick') {
        if (!isInt(a.of, 0, n) || a.of === s.seat || !isInt(a.at, 0, CELLS)) return fail('input');
        if (s.picks[a.of] === a.at) return fail('same');
        return done({ picks: s.picks.map((p, i) => (i === a.of ? a.at : p)) });
      }
      if (a.type === 'lock') {
        if (s.picks.some((p, i) => p === null && i !== s.seat)) return fail('incomplete');
        const rounds = record({ guesses: now.guesses.concat([s.picks]) });
        const last = s.seat + 1 === n;
        return done({ rounds, picks: noPicks(s), phase: last ? 'reveal' : 'guess', seat: last ? 0 : s.seat + 1 });
      }
    } else if (s.phase === 'reveal' && a.type === 'redo' && n === 1) {
      /* 练习里看过电脑怎么认，可以拿回这件接着改。 */
      return done({ phase: 'build', draft: now.works[0], history: [], picks: noPicks(s), rounds: record(freshRound()) });
    } else if (s.phase === 'reveal' && a.type === 'next') {
      if (s.round + 1 >= s.len) return done({ phase: 'end' });
      return done(Object.assign(buildTurn(0, s.round + 1), { rounds: s.rounds.concat([freshRound()]) }));
    }
    return fail('phase');
  }

  /* 一轮的分数。每条命中的有向猜测给猜者和作者各 1 分，edges 就是全部依据。 */
  function scoreRound(targets, guesses) {
    const n = targets.length;
    const edges = [], guessed = Array(n).fill(0), read = Array(n).fill(0);
    guesses.forEach((picks, by) => picks.forEach((at, of) => {
      if (of === by) return;
      const hit = at === targets[of];
      edges.push({ by, of, at, hit });
      if (hit) { guessed[by]++; read[of]++; }
    }));
    return { edges, guessed, read, total: guessed.map((g, i) => g + read[i]) };
  }

  const targetsOf = (s, round) => Array.from({ length: players(s) }, (_, seat) => targetOf(s, seat, round));
  /* 只算已揭晓的轮次。 */
  const settled = s => (s.phase === 'reveal' || s.phase === 'end' ? s.round + 1 : s.round);
  const resultOf = (s, round) => (round < settled(s) ? scoreRound(targetsOf(s, round), s.rounds[round].guesses) : null);
  function totals(s) {
    const sum = Array(players(s)).fill(0);
    for (let r = 0; r < settled(s); r++) resultOf(s, r).total.forEach((v, i) => { sum[i] += v; });
    return sum;
  }
  /* 合作的总账：全队猜中几次、满分几次、三档目标、已拿几颗星、离下一颗差几次。一条命中只算一次，正好是各席得分之和的一半。 */
  function team(s) {
    const hits = totals(s).reduce((a, b) => a + b, 0) / 2, n = players(s), goals = GOALS[s.len][HUMANS[s.mode] === n ? 2 : s.level];
    const stars = goals.filter(g => hits >= g).length;
    return { hits, full: s.len * n * (n - 1), goals, stars, need: stars < goals.length ? goals[stars] - hits : 0 };
  }
  /* 同分并列，名次相同。 */
  const ranking = sums => sums.map((score, seat) => ({ seat, score, rank: 1 + sums.filter(v => v > score).length })).sort((a, b) => a.rank - b.rank || a.seat - b.seat);

  /* 某席能看到的副本：公开信息加自己的私密信息。界面与电脑都只拿这个。 */
  function view(s, seat) {
    const active = s.seat === seat;
    const open = s.phase !== 'build';
    return {
      id: s.id, seq: s.seq, mode: s.mode, level: s.level, brain: s.brain, group: s.group, deck: s.deck, len: s.len, round: s.round, phase: s.phase, seat, active,
      tool: toolOf(seat, s.round, s.first), target: targetOf(s, seat, s.round), totals: totals(s),
      draft: active && s.phase === 'build' ? s.draft : null,
      canUndo: active && s.phase === 'build' && s.history.length > 0,
      picks: active && s.phase === 'guess' ? s.picks : null,
      works: open ? s.rounds[s.round].works.map((data, i) => ({ seat: i, tool: toolOf(i, s.round, s.first), data })) : []
    };
  }

  /* 校验存档。坐标袋由种子重算，对不上就视为损坏。 */
  function restore(raw) {
    try {
      const s = JSON.parse(raw);
      if (!s || s.v !== VERSION || !Object.prototype.hasOwnProperty.call(PLAYERS, s.mode)) return null;
      if (s.level === undefined) s.level = 0;   // 第 2 轮的存档没有这一项
      if (s.group === undefined) s.group = 0;   // 第 3 轮以前只有一组图
      if (s.len === undefined) { s.len = ROUNDS; s.first = 0; }   // 同上，没有快速局
      if (!LENGTHS.includes(s.len) || !isInt(s.first, 0, TOOLS.length)) return null;
      if (s.deck === undefined) s.deck = null;   // 第 5 轮以前没有混编
      if (s.goal === undefined) s.goal = null;   // 第 6 轮以前不能自选目标
      if (s.coop === undefined) { s.coop = false; s.limit = 0; }   // 第 8 轮以前没有合作与限时
      if (typeof s.coop !== 'boolean' || (s.coop && s.mode === 'solo') || !LIMITS.includes(s.limit) || (s.limit && HUMANS[s.mode] < 2)) return null;
      if (s.day === undefined) s.day = null;     // 第 9 轮以前没有每日同题
      if (s.brain === undefined) s.brain = 0;    // 第 11 轮以前只有旧的比对方法
      if (!isInt(s.brain, 0, BRAINS)) return null;
      if (s.day !== null && !(isDay(s.day) && s.mode === 'versus' && s.level === 0 && s.group === MIXED && s.len === 3 && !s.coop)) return null;
      if (s.goal !== null && !(s.mode === 'solo' && isInt(s.goal, 0, CELLS))) return null;
      if (s.group === MIXED ? !(Array.isArray(s.deck) && s.deck.length === CELLS && s.deck.every(i => isInt(i, 0, SCENES)) && new Set(s.deck).size === CELLS) : s.deck !== null) return null;
      if (!isInt(s.level, 0, LEVELS) || !isInt(s.group, 0, GROUPS)) return null;
      if (!isInt(s.seed, 0, 4294967296) || !isInt(s.id, 0, Number.MAX_SAFE_INTEGER) || !isInt(s.seq, 0, Number.MAX_SAFE_INTEGER)) return null;
      const n = players(s), bag = makeBag(s.seed);
      if (JSON.stringify(bag.tokens) !== JSON.stringify(s.bag) || s.rng !== bag.rng) return null;
      if (!['build', 'guess', 'reveal', 'end'].includes(s.phase) || !isInt(s.round, 0, s.len) || !isInt(s.seat, 0, n)) return null;
      if (s.phase === 'end' && s.round !== s.len - 1) return null;
      if ((s.phase === 'guess' && n === 1) || ((s.phase === 'reveal' || s.phase === 'end') && s.seat !== 0)) return null;
      const okPicks = (p, by, full) => Array.isArray(p) && p.length === n &&
        p.every((at, of) => (at === null ? of === by || !full : of !== by && isInt(at, 0, CELLS)));
      if (!Array.isArray(s.rounds) || s.rounds.length !== s.round + 1) return null;
      const okRound = (r, i) => {
        const over = i < s.round || s.phase === 'reveal' || s.phase === 'end';
        const works = over || s.phase === 'guess' ? n : s.seat;
        const guesses = n === 1 ? 0 : over ? n : s.phase === 'guess' ? s.seat : 0;
        return r && Array.isArray(r.works) && Array.isArray(r.guesses) && r.works.length === works && r.guesses.length === guesses &&
          r.works.every((d, seat) => TOOLS[toolOf(seat, i, s.first)].sealed(d)) && r.guesses.every((p, by) => okPicks(p, by, true));
      };
      if (!s.rounds.every(okRound) || !Array.isArray(s.history) || !okPicks(s.picks, s.seat, false)) return null;
      if (s.phase === 'build') {
        const tool = TOOLS[toolOf(s.seat, s.round, s.first)];
        if (!tool.valid(s.draft) || s.history.length > HISTORY || !s.history.every(tool.valid)) return null;
      } else if (s.draft !== null || s.history.length) return null;
      return s;
    } catch (e) {
      return null;
    }
  }

  G.rules = { GROUPS, SCENES, CELLS, COPIES, ROUNDS, LENGTHS, LIMITS, GOALS, HUMANS, SEATS, isDay, coord, makeBag, freshSeed, newGame, players, isBot, botTurn, lotOf, toolOf, targetsOf, apply, scoreRound, resultOf, totals, team, ranking, view, restore };
})(globalThis);
