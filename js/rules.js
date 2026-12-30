/* 规则数据与状态机。不接触界面，也不知道场景长什么样。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});

  const CELLS = 9;
  const COPIES = 3;
  const PIECES = 5;
  const HISTORY = 60;
  const VERSION = 1;
  const BRICKS = [
    { name: '靛蓝', mark: '靛' },
    { name: '天青', mark: '青' },
    { name: '暖橙', mark: '橙' },
    { name: '草绿', mark: '绿' },
    { name: '米白', mark: '白' },
    { name: '赭褐', mark: '褐' }
  ];

  const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n < hi;
  const coord = i => 'ABC'[i % 3] + (Math.floor(i / 3) + 1);

  /* 坐标袋：九个坐标各三枚，洗匀后从头依次取，取出不放回。 */
  function makeBag(seed) {
    const tokens = [];
    for (let i = 0; i < CELLS; i++) for (let k = 0; k < COPIES; k++) tokens.push(i);
    const r = G.rng.shuffle(tokens, seed >>> 0);
    return { tokens: r.list, rng: r.state };
  }

  const emptyCells = () => Array(CELLS).fill(null);
  const isFull = cells => cells.length === CELLS && cells.every(c => isInt(c, 0, BRICKS.length));

  function newSession(seed) {
    seed = seed >>> 0;
    const bag = makeBag(seed);
    return {
      v: VERSION, seed, rng: bag.rng, bag: bag.tokens, drawn: 1,
      phase: 'build', cells: emptyCells(), history: [], works: [], seq: 0
    };
  }

  const target = s => s.bag[s.drawn - 1];

  /* 动作必须带上发起时看到的 seq；过期或重复的动作一律拒绝。
     返回 { ok, state, error }，失败时 state 就是原对象。 */
  function apply(s, a) {
    const fail = error => ({ ok: false, state: s, error });
    if (!a || a.seq !== s.seq) return fail('stale');
    const done = patch => ({ ok: true, state: Object.assign({}, s, patch, { seq: s.seq + 1 }) });
    const edit = cells => {
      if (cells.every((c, i) => c === s.cells[i])) return fail('same');
      return done({ cells, history: s.history.concat([s.cells]).slice(-HISTORY) });
    };

    if (a.type === 'next') {
      if (s.phase !== 'compare') return fail('phase');
      if (s.works.length >= PIECES) return done({ phase: 'end' });
      return done({ phase: 'build', drawn: s.drawn + 1, cells: emptyCells(), history: [] });
    }

    if (s.phase !== 'build') return fail('phase');
    const cells = s.cells.slice();
    switch (a.type) {
      case 'place':
        if (!isInt(a.cell, 0, CELLS) || !isInt(a.brick, 0, BRICKS.length)) return fail('input');
        cells[a.cell] = a.brick;
        return edit(cells);
      case 'erase':
        if (!isInt(a.cell, 0, CELLS)) return fail('input');
        cells[a.cell] = null;
        return edit(cells);
      case 'swap':
        if (!isInt(a.from, 0, CELLS) || !isInt(a.to, 0, CELLS)) return fail('input');
        [cells[a.from], cells[a.to]] = [cells[a.to], cells[a.from]];
        return edit(cells);
      case 'clear':
        return edit(emptyCells());
      case 'undo':
        if (!s.history.length) return fail('empty');
        return done({ cells: s.history[s.history.length - 1], history: s.history.slice(0, -1) });
      case 'seal':
        if (!isFull(s.cells)) return fail('incomplete');
        return done({
          phase: 'compare', history: [],
          works: s.works.concat([{ target: target(s), cells: s.cells }])
        });
      default:
        return fail('input');
    }
  }

  /* 校验存档。坐标袋由种子重算，对不上就视为损坏。 */
  function restore(raw) {
    try {
      const s = JSON.parse(raw);
      const okCells = c => Array.isArray(c) && c.length === CELLS &&
        c.every(x => x === null || isInt(x, 0, BRICKS.length));
      if (!s || s.v !== VERSION || !isInt(s.seed, 0, 4294967296)) return null;
      const bag = makeBag(s.seed);
      if (JSON.stringify(bag.tokens) !== JSON.stringify(s.bag) || s.rng !== bag.rng) return null;
      if (!['build', 'compare', 'end'].includes(s.phase)) return null;
      if (!isInt(s.drawn, 1, PIECES + 1) || !isInt(s.seq, 0, Number.MAX_SAFE_INTEGER)) return null;
      if (!okCells(s.cells) || !Array.isArray(s.history) || !s.history.every(okCells)) return null;
      if (!Array.isArray(s.works) || s.works.length !== s.drawn - (s.phase === 'build' ? 1 : 0)) return null;
      if (!s.works.every((w, i) => w && okCells(w.cells) && isFull(w.cells) && w.target === bag.tokens[i])) return null;
      if (s.phase === 'end' && s.works.length !== PIECES) return null;
      return s;
    } catch (e) {
      return null;
    }
  }

  G.rules = { CELLS, COPIES, PIECES, BRICKS, coord, makeBag, newSession, target, isFull, apply, restore };
})(globalThis);
