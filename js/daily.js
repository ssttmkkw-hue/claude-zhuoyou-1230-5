/* 每日同题：由日期推出图墙、坐标和材料，谁在哪台设备上打开都一样。不联网，按本机日期算。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { rules, scenes, tools } = G;
  const LEN = 3;
  const FOURTH = '2027-01-01';   // 从这天起第四组图也进同题；之前的日子照旧只用三组，已发出去的成绩才对得上。电脑的新比对方法也从这天起用

  const THIRD = '2027-01-03';    // 从这天起电脑的长绳草案里有弯绳

  const FIFTH = '2027-01-05';    // 从这天起第五组图也进同题

  const SEVENTH = '2027-01-07';  // 从这天起电脑的彩砖与六幅积木用新画法

  const NINTH = '2027-01-09';    // 从这天起电脑又有四份新草案

  const ELEVENTH = '2027-01-11'; // 从这天起电脑又有四份新草案，四幅难认的印章也换了挑法

  const THIRTEENTH = '2027-01-13'; // 从这天起电脑再换一批草案，列车过桥用新配色
  const LEAN = { kinds: [3, 2], pool: 45 };   // 每日极简的题库，写死；以后加了图，要按日期另起一档

  function hash(text) {
    let h = 0x811c9dc5;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    return G.rng.next(h).state ^ h >>> 13;
  }
  const seedOf = text => hash(text) >>> 0;
  const two = n => String(n).padStart(2, '0');
  const today = (now = new Date()) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  function valid(day) {
    if (!rules.isDay(day)) return false;
    const [y, m, d] = day.split('-').map(Number), t = new Date(y, m - 1, d);
    return y >= 2020 && t.getMonth() === m - 1 && t.getDate() === d;
  }
  /* 开局参数。每一项都写死，首页的开局选项一概不管。改动这里会让同一天的题目变样，已发出去的成绩就对不上了。 */
  const setup = day => ({ day, mode: 'versus', level: 0, coop: false, limit: 0, group: scenes.MIXED, len: LEN, seed: seedOf('坐标' + day), brain: day < FOURTH ? 0 : day < THIRD ? 1 : day < SEVENTH ? 2 : day < NINTH ? 3 : day < ELEVENTH ? 4 : day < THIRTEENTH ? 5 : 6, deck: scenes.deal(seedOf('图墙' + day), day < FOURTH ? 3 : day < FIFTH ? 4 : 5), first: seedOf('材料' + day) % tools.TOOLS.length });
  /* 每日极简：这一天造哪幅、用哪种材料。材料单双日轮换。 */
  const lean = day => { const [y, m, d] = day.split('-').map(Number); return { tool: LEAN.kinds[Math.round(Date.UTC(y, m - 1, d) / 864e5) % 2], id: seedOf('极简' + day) % LEAN.pool }; };
  const name = day => { const [, m, d] = day.split('-').map(Number); return `${m} 月 ${d} 日`; };

  /* 发给朋友的成绩：每轮四个点，猜中两件里的几件、自己那件被几台电脑认出。不提图名和坐标。 */
  function report(s, url) {
    const t = rules.totals(s), dots = (n, of) => '●'.repeat(n) + '○'.repeat(of - n);
    const rows = s.rounds.map((_, r) => { const x = rules.resultOf(s, r); return `第 ${r + 1} 轮 猜图 ${dots(x.guessed[0], 2)} 被认出 ${dots(x.read[0], 2)}`; });
    return [`九格造景局 ${name(s.day)}同题`, `我 ${t[0]} 分，电脑 ${t[1]} 分和 ${t[2]} 分`, ...rows, url].join('\n');
  }
  G.daily = { LEN, today, valid, setup, lean, name, report };
})(globalThis);
