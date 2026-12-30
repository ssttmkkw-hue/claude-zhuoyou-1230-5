/* 重算合作的星级门槛：node tests/goals.js [每种人数打几局，默认 60]
   改过草案、场景或眼力之后跑一遍，看 rules.GOALS 还合不合适。打印真人猜对六成、七成五、九成时各拿几颗星。 */
'use strict';
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai'].forEach(f => require('../js/' + f + '.js'));
const { rules, scenes, drafts, ai, rng } = globalThis.JG;
const GAMES = +process.argv[2] || 60, GROUPS = [0, 1, 3, 4, 5, 2];

function play(mode, level, len, seed, skill, roll) {
  const group = GROUPS[seed % GROUPS.length], deck = group === scenes.MIXED ? scenes.deal(seed) : null, wall = scenes.wallOf(group, deck);
  let s = rules.newGame({ seed, id: 1, mode, level, group, deck, len, first: len < 5 ? seed % 5 : 0, coop: true });
  const act = a => { const r = rules.apply(s, { id: 1, seat: s.seat, seq: s.seq, ...a }); if (!r.ok) throw new Error(r.error); s = r.state; };
  while (s.phase !== 'end') {
    if (s.phase === 'reveal') { act({ type: 'next' }); continue; }
    if (rules.botTurn(s)) { act(ai.move(rules.view(s, s.seat), wall, rules.lotOf(s, s.round, s.seat))); continue; }
    const goal = rules.targetsOf(s, s.round);
    /* 真人造景取两份草案里的随便一份，猜图按 skill 猜对。 */
    if (s.phase === 'build') { s = { ...s, draft: drafts.of(wall[goal[s.seat]], rules.toolOf(s.seat, s.round, s.first), wall, true)[roll() < 0.5 ? 0 : 1] }; act({ type: 'seal' }); continue; }
    [0, 1, 2].filter(of => of !== s.seat).forEach(of => act({ type: 'pick', of, at: roll() < skill ? goal[of] : (goal[of] + 1 + Math.floor(roll() * 8)) % 9 }));
    act({ type: 'lock' });
  }
  return rules.team(s);
}
for (const len of [5, 3]) for (const level of [0, 1]) for (const modes of [['versus', 'duo'], ['trio']]) {
  if (level && modes[0] === 'trio') continue;   // 三人同机没有电脑，不分眼力
  for (const skill of [0.6, 0.75, 0.9]) {
    let st = 2026; const roll = () => { const r = rng.next(st); st = r.state; return r.value; }, got = [0, 0, 0, 0], hits = [];
    let goals;
    modes.forEach(mode => { for (let seed = 1; seed <= GAMES; seed++) { const t = play(mode, level, len, seed, skill, roll); got[t.stars]++; hits.push(t.hits); goals = t.goals; } });
    hits.sort((a, b) => a - b);
    const q = p => hits[Math.floor((hits.length - 1) * p)], pct = n => `${Math.round(n / hits.length * 100)}%`;
    console.log(`${len} 轮 ${modes[0] === 'trio' ? '三人' : ai.LEVELS[level]} 门槛 ${goals} 猜对 ${skill * 100}%：中位 ${q(0.5)}（两成 ${q(0.2)}，八成 ${q(0.8)}），至少一颗 ${pct(got[1] + got[2] + got[3])}，两颗 ${pct(got[2] + got[3])}，三颗 ${pct(got[3])}`);
  }
}
