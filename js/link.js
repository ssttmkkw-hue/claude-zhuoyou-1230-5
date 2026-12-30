/* 谜面链接：把一件作品和它的图墙压成一小段字，放在网址的 # 后面。# 后面的内容浏览器不会发给服务器。
   字段先校验再打乱，防止一眼看出答案，也防止漏抄几个字还照样打开；懂技术的人仍能解开，不当作保密手段。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { rules, tools, scenes, rng } = G;
  const { TOOLS, STEP } = tools;
  const VERSION = 1, MARK = 4;          // 开头四个字节是校验和

  function sum(bytes) {
    let h = 0x811c9dc5;
    bytes.forEach(b => { h = Math.imul(h ^ b, 0x01000193) >>> 0; });
    return h;
  }
  /* 校验和同时是打乱用的种子：同一幅答案在不同链接里看起来也不同。 */
  function mask(bytes, seed) {
    let st = seed;
    return bytes.map(b => { const r = rng.next(st); st = r.state; return b ^ Math.floor(r.value * 256); });
  }

  const PACK = {
    brick: { out: d => d, take: next => Array.from({ length: 9 }, next) },
    cord: { out: d => d.flatMap(c => [c.length + (tools.isBent(c) ? 8 : 0)].concat(c.flatMap(p => p.slice(0, 2)))), take: next => [0, 1].map(() => { const n = next(); return Array.from({ length: Math.min(n & 7, 4) }, (_, k) => (k === 0 && n & 8 ? [next(), next(), 1] : [next(), next()])); }) },
    loose: {
      out: d => d.flatMap(it => (it ? [it.s ? 2 : 1, it.x, it.y, it.r / STEP] : [0])),
      take: (next, n) => Array.from({ length: n }, () => { const f = next(); return f ? Object.assign({ x: next(), y: next(), r: next() * STEP }, f === 2 && { s: 1 }) : null; })
    },
    stamp: { out: d => d, take: next => Array.from({ length: 3 }, next) }
  };
  const packOf = t => PACK[t.kinds ? 'loose' : t.key];

  /* o：{ group, deck, tool, data, target, bot }。bot 表示作品是电脑造的。 */
  function encode(o) {
    const t = TOOLS[o.tool], body = [VERSION, o.group, o.tool, o.target, o.bot ? 1 : 0].concat(o.group === scenes.MIXED ? o.deck : [], packOf(t).out(o.data));
    const h = sum(body), all = [24, 16, 8, 0].map(k => h >>> k & 255).concat(mask(body, h));
    return btoa(String.fromCharCode(...all)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  /* 任何一处对不上都返回 null。 */
  function decode(code) {
    try {
      if (!/^[\w-]{12,120}$/.test(code)) return null;
      const all = Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
      const h = all.slice(0, MARK).reduce((a, b) => (a * 256 + b) >>> 0, 0), body = mask(all.slice(MARK), h);
      if (sum(body) !== h || body[0] !== VERSION) return null;
      let i = 1; const next = () => { if (i >= body.length) throw new Error('short'); return body[i++]; };
      const group = next(), tool = next(), target = next(), bot = next() === 1;
      if (!TOOLS[tool] || target >= rules.CELLS || !(group === scenes.MIXED || scenes.CODES.includes(group))) return null;
      const deck = group === scenes.MIXED ? Array.from({ length: rules.CELLS }, next) : null;
      if (deck && (new Set(deck).size !== rules.CELLS || deck.some(n => n >= rules.SCENES))) return null;
      const t = TOOLS[tool], data = packOf(t).take(next, t.kinds && t.kinds.length);
      return i === body.length && t.sealed(data) ? { group, deck, tool, data, target, bot } : null;
    } catch (e) { return null; }
  }
  const base = () => root.location.href.split(/[?#]/)[0];
  const puzzle = o => `${base()}#p=${encode(o)}`, day = d => `${base()}#day=${d}`, lean = d => `${base()}#lean=${d}`;
  /* 网址里带的是什么：谜面、某天的同题、某天的极简，或者看不懂的谜面。没有就返回 null。 */
  function read(hash) {
    const m = /^#(p|day|lean)=(.*)$/.exec(hash);
    if (!m) return null;
    if (m[1] !== 'p') return G.daily.valid(m[2]) ? { [m[1]]: m[2] } : { bad: true };
    const o = decode(m[2]);
    return o ? { puzzle: o } : { bad: true };
  }
  G.link = { encode, decode, puzzle, day, lean, read };
})(globalThis);
