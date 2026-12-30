/* 重算极简挑战的题目：node tests/pars.js [从第几号图算起，默认 0；前面的照抄现有 js/pars.js]   全算约十几分钟，八个进程并跑，写出 js/pars.js。
   改过场景、草案或比对方法之后跑一遍。每幅图、棍石与积木各搜一遍：用一到五件，最多能和原景像到几成，且两台粗看的电脑都认得出。
   过关线取两者中较高的：电脑两份草案里较像的那份，或三件的最好成绩让出几个百分点（棍石六个，积木九个；寻常摆法慢慢挪也过得了）。三件搜不到两台都认得的摆法时，改用一两件的最好成绩。标准件数是还能留出余地过线的最少件数。 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { fork } = require('child_process');
['rng', 'tools', 'rules', 'scenes', 'stamps', 'features', 'drafts', 'ai'].forEach(f => require('../js/' + f + '.js'));
const { tools, scenes, ai, rng, drafts } = globalThis.JG, { TOOLS } = tools;
const MOST = 5, ROOM = 0.015, GIVE = { 2: 0.06, 3: 0.09 }, OUT = path.join(__dirname, '../js/pars.js');
const DRAWS = 400, KEEP = 6, POLISH = 150, BEAM = 3;

function search(group, at, tool) {
  const wall = scenes.wallOf(group, null), K = TOOLS[tool].kinds;
  let st = 5; const roll = () => { const r = rng.next(st); st = r.state; return r.value; };
  const like = d => ai.likeness(tool, d, wall[at]), both = d => [1, 2].every(b => ai.rank(tool, d, wall, ai.eyeOf(b, 0))[0].at === at);
  const put = (d, i, x, y, r, s) => {
    const e = TOOLS[tool].edit(d.map((v, k) => (k === i ? null : v)), { op: 'put', i, x, y, ...(s && { s: 1 }) }).data;
    return !e ? d : (r && TOOLS[tool].edit(e, { op: 'turn', i, to: r }).data) || e;
  };
  let beam = [{ d: TOOLS[tool].empty(), m: 0 }]; const best = [];
  for (let k = 1; k <= MOST; k++) {
    let next = [];
    for (const b of beam) {
      const free = (lo, hi) => b.d.findIndex((v, j) => j >= lo && j < hi && !v);
      const opts = tool === 2 ? [[free(0, 4), 0], [free(0, 4), 1], [free(4, 8), 0]].filter(o => o[0] >= 0) : K.map((_, j) => [j, 0]).filter(o => !b.d[o[0]]);
      for (let n = 0; n < DRAWS; n++) {
        const [j, s] = opts[Math.floor(roll() * opts.length)], turn = K[j].turn || 1, d = put(b.d, j, Math.round(roll() * 100), Math.round(roll() * 100), Math.floor(roll() * turn / 15) * 15, s);
        next.push({ d, m: like(d) });
      }
    }
    next = next.sort((a, b) => b.m - a.m).slice(0, KEEP).map(c => {
      const on = c.d.map((v, j) => (v ? j : -1)).filter(j => j >= 0), off = () => Math.round((roll() - 0.5) * 12);
      for (let n = 0; n < POLISH; n++) {
        const j = on[Math.floor(roll() * on.length)], v = c.d[j], t = K[j].turn || 1, d = put(c.d, j, v.x + off(), v.y + off(), roll() < 0.3 ? (v.r + (roll() < 0.5 ? 15 : -15) + t) % t : v.r, v.s), m = like(d);
        if (m > c.m) c = { d, m };
      }
      return { ...c, ok: both(c.d) };
    }).sort((a, b) => b.ok - a.ok || b.m - a.m);
    beam = next.slice(0, BEAM); best.push(next[0].ok ? next[0] : { m: 0 });
  }
  const own = Math.max(...drafts.of(wall[at], tool, wall).filter(both).map(like).concat(0));
  let line = Math.floor(100 * Math.max(own, (best[2].m || Math.max(best[0].m, best[1].m)) - GIVE[tool])), k = best.findIndex(b => b.m >= line / 100 + ROOM);
  if (k < 0) { k = best.reduce((a, b, i) => (b.m > best[a].m ? i : a), 0); line = Math.floor(100 * (best[k].m - ROOM)); }
  return { line, parts: best[k].d.map((v, i) => v && [i, v.x, v.y, v.r].concat(v.s ? 1 : [])).filter(Boolean), log: `${TOOLS[tool].name} ${wall[at].name}：草案 ${own.toFixed(3)}，逐件 ${best.map(b => b.m.toFixed(3)).join(' ')}，过关 ${line}%，标准 ${k + 1} 件` };
}

if (process.send) process.on('message', j => { const r = search(...j.args); process.send({ j, r }); });
else {
  const from = +process.argv[2] || 0, out = { 2: [], 3: [] };
  if (from) { require(OUT); [2, 3].forEach(t => { out[t] = globalThis.JG.pars[t].slice(0, from); }); }
  const jobs = [2, 3].flatMap(tool => scenes.ALL.map((_, id) => { const p = scenes.spotOf(id); return { tool, id, args: [p.group, p.at, tool] }; })).filter(j => j.id >= from);
  let left = jobs.length;
  Array.from({ length: Math.min(8, os.cpus().length) }, () => {
    const w = fork(__filename), give = () => (jobs.length ? w.send(jobs.shift()) : w.disconnect());
    w.on('message', ({ j, r }) => {
      console.log(r.log); out[j.tool][j.id] = [r.line, r.parts]; give();
      if (--left) return;
      const rows = t => out[t].map(x => '    ' + JSON.stringify(x)).join(',\n');
      fs.writeFileSync(OUT, `/* 极简挑战的题目，由 tests/pars.js 搜出来，不手改。下标是图的编号；每条是 [过关要像到百分之几, 电脑的省法]，\n   省法里每件是 [零件序号, x, y, 角度]，末尾再带 1 的是短棍。省法的件数就是标准件数。 */\n(function (root) {\n  'use strict';\n  (root.JG = root.JG || {}).pars = {\n    2: [\n${rows(2)}\n    ],\n    3: [\n${rows(3)}\n    ]\n  };\n})(globalThis);\n`);
    });
    give();
  });
}
