/* 特征比对：把作品和场景放在同一边界里取样，得到 0–1 的相似度。
   只读图元与可见物象，不读场景名、坐标和目标。用固定点阵而不经 Canvas，各设备结果一致。
   每个相似度都是九区得分之和，所以“为什么认成这幅”可以直接从算式里读出来。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, STAMPS, distance } = G.tools;

  const N = 48;                       // 48×48 个采样点
  const FINE = 8;                     // 积木的占用格 8×8，再归到九区
  const REACH = 12;                   // 线离轮廓超过这么远就算没描到
  const DOT_REACH = 20, DOT_SHARE = 0.2;
  const RGB = G.scenes.COLORS.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
  const nine = () => Array(9).fill(0);
  const zoneOf = (x, y) => Math.max(0, Math.min(2, Math.floor(x * 3 / 100))) + 3 * Math.max(0, Math.min(2, Math.floor(y * 3 / 100)));
  const GRID = Array.from({ length: N * N }, (_, i) => { const x = (i % N + 0.5) * 100 / N, y = (Math.floor(i / N) + 0.5) * 100 / N; return { x, y, z: zoneOf(x, y) }; });
  const indexAt = (x, y) => { const k = v => Math.max(0, Math.min(N - 1, Math.floor(v * N / 100))); return k(y) * N + k(x); };
  const close = (d, reach) => Math.max(0, 1 - d / reach);
  const apart = (a, b) => a.reduce((t, v, k) => t + Math.abs(v - b[k]), 0) / a.length;

  /* 每个采样点上最后画的是第几个图元，没画到为 -1。 */
  const raster = shapes => GRID.map(g => { let k = shapes.length - 1; while (k >= 0 && distance(shapes[k], g.x, g.y) > 0) k--; return k; });
  const borders = tint => GRID.filter((_, i) => (i % N + 1 < N && tint[i] !== tint[i + 1]) || (i + N < N * N && tint[i] !== tint[i + N]));
  /* 占用份额：每个小格占全部面积的几成，只比形状与位置，不比总量。 */
  function shares(solid) {
    const out = Array(FINE * FINE).fill(0); let sum = 0;
    solid.forEach((on, i) => { if (on) { out[Math.floor(i % N * FINE / N) + FINE * Math.floor(Math.floor(i / N) * FINE / N)]++; sum++; } });
    return out.map(v => v / (sum || 1));
  }

  /* 场景特征。“显著部分”是主体层加上标了 m 的日月、云、山。 */
  const cache = new WeakMap();
  function ofScene(scene) {
    let f = cache.get(scene);
    if (f) return f;
    const all = G.scenes.shapes(scene), top = raster(all), isBold = s => s.m || scene.main.includes(s), bold = top.map(k => isBold(all[k]));
    const sum = Array.from({ length: 9 }, () => [0, 0, 0]), tally = Array.from({ length: 9 }, () => RGB.map(() => 0));
    top.forEach((k, i) => { const c = all[k].c, z = GRID[i].z; tally[z][c]++; RGB[c].forEach((v, j) => { sum[z][j] += v / (N * N / 9); }); });
    const lines = borders(top.map(k => all[k].c));
    f = {
      mean: sum,                                            // 九区平均色
      most: tally.map(t => t.indexOf(Math.max(...t))),      // 九区最多的颜色
      reach: GRID.map(g => Math.sqrt(lines.reduce((b, p) => Math.min(b, (p.x - g.x) ** 2 + (p.y - g.y) ** 2), Infinity))),   // 各点离最近轮廓多远
      outline: borders(bold),                               // 显著部分的外轮廓
      dots: all.filter(s => s.t === 'circle' && isBold(s)),
      shares: shares(bold),
      things: scene.things.split(' ').map(t => STAMPS.indexOf(t))
    };
    cache.set(scene, f);
    return f;
  }

  /* 一项比对：每条记录 [区, 得分 0–1, 分量]，汇成九区的得分与分量。 */
  function tallyUp(share, rows) {
    const got = nine(), all = nine();
    rows.forEach(([z, v, w = 1]) => { got[z] += v * w; all[z] += w; });
    return { share, got, all };
  }
  const nearest = (list, f) => list.reduce((b, s) => Math.min(b, f(s)), Infinity);

  const filled = new WeakMap();       // 一堆积木要和九幅图比，占用格只算一次
  const COMPARE = {
    brick: (d, f) => [tallyUp(1, d.map((c, z) => [z, 1 - apart(RGB[c], f.mean[z])]))],
    cord: (d, f) => trace(TOOLS[1].shapes(d), f, 1),
    stick(d, f) {
      const s = TOOLS[2].shapes(d), stones = s.filter(x => x.t === 'circle'), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const lone = (from, to) => from.map(a => [zoneOf(a.x, a.y), close(nearest(to, b => gap(a, b)), DOT_REACH)]);
      const none = !stones.length && !f.dots.length;
      return trace(s.filter(x => x.t === 'line'), f, 1 - DOT_SHARE).concat(none ? [tallyUp(DOT_SHARE, [[4, 1]])]
        : [tallyUp(DOT_SHARE / 2, lone(stones, f.dots)), tallyUp(DOT_SHARE / 2, lone(f.dots, stones))]);
    },
    block(d, f) {
      let a = filled.get(d);
      if (!a) filled.set(d, a = shares(raster(TOOLS[3].shapes(d)).map(k => k >= 0)));
      return [tallyUp(1, a.map((v, i) => { const w = (v + f.shares[i]) / 2; return [zoneOf((i % FINE + 0.5) * 100 / FINE, (Math.floor(i / FINE) + 0.5) * 100 / FINE), w ? Math.min(v, f.shares[i]) / w : 0, w]; }))];
    }
  };
  /* 描得准不准：线上的点离画面轮廓多近。描得全不全：显著轮廓离线多近。各占一半。 */
  function trace(lines, f, share) {
    const on = [];
    lines.forEach(s => {
      for (let i = 2; i < s.p.length; i += 2) {
        const dx = s.p[i] - s.p[i - 2], dy = s.p[i + 1] - s.p[i - 1], n = Math.ceil(Math.hypot(dx, dy) / 3);
        for (let k = 0; k < n; k++) { const x = s.p[i - 2] + dx * (k + 0.5) / n, y = s.p[i - 1] + dy * (k + 0.5) / n; on.push([zoneOf(x, y), close(f.reach[indexAt(x, y)], REACH)]); }
      }
    });
    return [tallyUp(share / 2, on), tallyUp(share / 2, f.outline.map(g => [g.z, close(nearest(lines, s => distance(s, g.x, g.y)), REACH)]))];
  }

  /* 逐点比对与眼光无关，同一件作品只算一次。作品数据从不就地修改，可以按对象缓存。 */
  const seen = new WeakMap();
  function tallies(key, data, scene, f) {
    let m = seen.get(data);
    if (!m) seen.set(data, m = new Map());
    if (!m.has(scene)) m.set(scene, COMPARE[key](data, f));
    return m.get(scene);
  }

  /* 返回 { score, zones }，zones 之和就是 score。eye 是某双眼睛的九区权重与物象权重，缺省一视同仁。 */
  function compare(tool, data, scene, eye) {
    const f = ofScene(scene), key = TOOLS[tool].key;
    if (key === 'stamp') {
      const sum = list => list.reduce((t, i) => t + (eye ? eye.things(STAMPS[i]) : 1), 0);
      const shared = data.filter(i => f.things.includes(i));
      return { score: sum(shared) / sum([...new Set(data.concat(f.things))]), zones: null, shared, missing: f.things.filter(i => !data.includes(i)) };
    }
    const w = eye ? eye.zones : Array(9).fill(1), zones = nine();
    tallies(key, data, scene, f).forEach(p => {
      const sum = p.all.reduce((t, v, z) => t + v * w[z], 0);
      if (sum) p.got.forEach((v, z) => { zones[z] += p.share * v * w[z] / sum; });
    });
    return { score: zones.reduce((a, b) => a + b), zones };
  }

  G.features = { RGB, ofScene, compare, apart };
})(globalThis);
