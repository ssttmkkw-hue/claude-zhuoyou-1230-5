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
  /* 轮廓每一点的走向：看近旁的轮廓点大致排成什么方向，归到 WAYS 档；拐角和碎点说不清走向，记 -1。 */
  const WAYS = 8, WAY = Math.PI / WAYS, NEARBY = 6;
  function ways(points) {
    return points.map(p => {
      let xx = 0, yy = 0, xy = 0;
      for (const q of points) { const dx = q.x - p.x, dy = q.y - p.y; if (dx * dx + dy * dy <= NEARBY * NEARBY) { xx += dx * dx; yy += dy * dy; xy += dx * dy; } }
      return Math.hypot(xx - yy, 2 * xy) < 0.5 * (xx + yy) || !(xx + yy) ? -1 : Math.round((Math.atan2(2 * xy, xx - yy) / 2 + Math.PI) / WAY) % WAYS;
    });
  }
  /* 两个走向差多少：十来度以内当作同向，差到五十度就几乎不算描到。说不清走向的地方折中。 */
  const FLAT = 12, CROSS = 50, OFF = 0.2, VAGUE = 0.7;
  function along(angle, way) {
    if (way < 0) return VAGUE;
    let d = Math.abs(angle - way * WAY) % Math.PI; d = Math.min(d, Math.PI - d) * 180 / Math.PI;
    return 1 - (1 - OFF) * Math.max(0, Math.min(1, (d - FLAT) / (CROSS - FLAT)));
  }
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
    /* 认结构用的几样：各点离每种走向的轮廓多远，显著轮廓的走向，抹匀的占用份额。 */
    f.paths = Array.from({ length: WAYS + 1 }, () => new Float32Array(GRID.length).fill(Infinity));
    /* 只记够得着的地方，REACH 以外反正不算分。 */
    ways(lines).forEach((w, k) => {
      const to = f.paths[w + 1], p = lines[k], lo = v => Math.max(0, Math.floor((v - REACH) * N / 100)), hi = v => Math.min(N - 1, Math.ceil((v + REACH) * N / 100));
      for (let r = lo(p.y); r <= hi(p.y); r++) for (let c = lo(p.x); c <= hi(p.x); c++) { const g = GRID[r * N + c], d = Math.hypot(p.x - g.x, p.y - g.y); if (d < to[r * N + c]) to[r * N + c] = d; }
    });
    f.ways = ways(f.outline);
    f.soft = soften(f.shares);
    cache.set(scene, f);
    return f;
  }
  /* 积木摆偏一点不该算没摆：每格分一些给邻格，再比。 */
  function soften(a) {
    const at = (x, y) => a[Math.max(0, Math.min(FINE - 1, x)) + FINE * Math.max(0, Math.min(FINE - 1, y))], k = [0.25, 0.5, 0.25];
    return a.map((_, i) => { let t = 0; k.forEach((u, dx) => k.forEach((v, dy) => { t += u * v * at(i % FINE + dx - 1, Math.floor(i / FINE) + dy - 1); })); return t; });
  }

  /* 一项比对写成 [份额, 逐条记录]，每条记录是 [区, 得分 0–1, 分量]；再汇成九区的得分与分量。 */
  function tallyUp([share, rows]) {
    const got = nine(), all = nine();
    rows.forEach(([z, v, w = 1]) => { got[z] += v * w; all[z] += w; });
    return { share, got, all };
  }
  const nearest = (list, f) => list.reduce((b, s) => Math.min(b, f(s)), Infinity);

  const filled = new WeakMap();       // 一堆积木要和九幅图比，占用格只算一次
  const COMPARE = {
    brick: (d, f) => [[1, d.map((c, z) => [z, 1 - apart(RGB[c], f.mean[z])])]],
    cord: (d, f) => trace(TOOLS[1].shapes(d), f, 1),
    stick(d, f) {
      const s = TOOLS[2].shapes(d), stones = s.filter(x => x.t === 'circle'), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const lone = (from, to) => from.map(a => [zoneOf(a.x, a.y), close(nearest(to, b => gap(a, b)), DOT_REACH)]);
      const none = !stones.length && !f.dots.length;
      return trace(s.filter(x => x.t === 'line'), f, 1 - DOT_SHARE).concat(none ? [[DOT_SHARE, [[4, 1]]]]
        : [[DOT_SHARE / 2, lone(stones, f.dots)], [DOT_SHARE / 2, lone(f.dots, stones)]]);
    },
    block(d, f) {
      let a = filled.get(d);
      if (!a) filled.set(d, a = shares(raster(TOOLS[3].shapes(d)).map(k => k >= 0)));
      return [[1, a.map((v, i) => { const w = (v + f.shares[i]) / 2; return [zoneOf((i % FINE + 0.5) * 100 / FINE, (Math.floor(i / FINE) + 0.5) * 100 / FINE), w ? Math.min(v, f.shares[i]) / w : 0, w]; })]];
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
    return [[share / 2, on], [share / 2, f.outline.map(g => [g.z, close(nearest(lines, s => distance(s, g.x, g.y)), REACH)])]];
  }

  /* 认结构：不光看线离轮廓近不近，还看走向合不合。斜的帆不会因为横穿几根竹子就得分。 */
  function follow(lines, f, share) {
    const on = [], segs = [];
    lines.forEach(s => {
      for (let i = 2; i < s.p.length; i += 2) {
        const x0 = s.p[i - 2], y0 = s.p[i - 1], dx = s.p[i] - x0, dy = s.p[i + 1] - y0, len = Math.hypot(dx, dy), n = Math.ceil(len / 3), a = (Math.atan2(dy, dx) + Math.PI) % Math.PI;
        if (!len) continue;
        const fit = f.paths.map((_, w) => along(a, w - 1));
        segs.push({ x0, y0, dx, dy, q: dx * dx + dy * dy, a, half: s.w / 2 });
        for (let k = 0; k < n; k++) {
          const x = x0 + dx * (k + 0.5) / n, y = y0 + dy * (k + 0.5) / n, at = indexAt(x, y);
          on.push([zoneOf(x, y), f.paths.reduce((b, to, w) => Math.max(b, close(to[at], REACH) * fit[w]), 0)]);
        }
      }
    });
    const fits = segs.map(s => Array.from({ length: WAYS + 1 }, (_, w) => along(s.a, w - 1)));
    return [[share / 2, on], [share / 2, f.outline.map((g, k) => [g.z, segs.reduce((b, s, j) => {
      const t = Math.max(0, Math.min(1, ((g.x - s.x0) * s.dx + (g.y - s.y0) * s.dy) / s.q));
      return Math.max(b, close(Math.max(0, Math.hypot(g.x - s.x0 - t * s.dx, g.y - s.y0 - t * s.dy) - s.half), REACH) * fits[j][f.ways[k] + 1]);
    }, 0)])]];
  }
  const KEEN = {
    cord: (d, f) => follow(TOOLS[1].shapes(d), f, 1),
    stick: (d, f) => follow(TOOLS[2].shapes(d).filter(x => x.t === 'line'), f, 1 - DOT_SHARE).concat(COMPARE.stick(d, f).slice(2)),
    block(d, f) {
      COMPARE.block(d, f);
      let a = melted.get(d); if (!a) melted.set(d, a = soften(filled.get(d)));
      return [[1, a.map((v, i) => { const w = (v + f.soft[i]) / 2; return [zoneOf((i % FINE + 0.5) * 100 / FINE, (Math.floor(i / FINE) + 0.5) * 100 / FINE), w ? Math.min(v, f.soft[i]) / w : 0, w]; })]];
    }
  };
  const melted = new WeakMap();

  /* 逐点比对与眼光无关，同一件作品只算一次。作品数据从不就地修改，可以按对象缓存。 */
  const seen = [new WeakMap(), new WeakMap()];
  function tallies(key, data, scene, f, keen) {
    const how = keen && KEEN[key] ? 1 : 0;
    let m = seen[how].get(data);
    if (!m) seen[how].set(data, m = new Map());
    if (!m.has(scene)) m.set(scene, (how ? KEEN : COMPARE)[key](data, f).map(tallyUp));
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
    tallies(key, data, scene, f, eye && eye.keen).forEach(p => {
      const sum = p.all.reduce((t, v, z) => t + v * w[z], 0);
      if (sum) p.got.forEach((v, z) => { zones[z] += p.share * v * w[z] / sum; });
    });
    return { score: zones.reduce((a, b) => a + b), zones };
  }

  /* 给人看的明细，整幅按认结构的那套比（长绳、棍石、积木）：
     want 是原景里该有的每一处 { x, y, z, got 描到几成, w 分量 }；lack 与 stray 是九区各因为缺了、多了而丢掉的分。 */
  function detail(tool, data, scene) {
    const f = ofScene(scene), key = TOOLS[tool].key, rows = KEEN[key](data, f), lack = nine(), stray = nine();
    const lose = (to, [share, list]) => { const all = list.reduce((t, [, , w = 1]) => t + w, 0); list.forEach(([z, v, w = 1]) => { to[z] += share * (1 - v) * w / all; }); };
    if (key === 'block') {
      const mine = melted.get(data), mid = v => (v + 0.5) * 100 / FINE, all = rows[0][1].reduce((t, r) => t + r[2], 0);
      const want = mine.map((v, i) => { const w = f.soft[i], z = rows[0][1][i][0]; (v < w ? lack : stray)[z] += Math.abs(v - w) / 2 / all; return { x: mid(i % FINE), y: mid(Math.floor(i / FINE)), z, got: w ? Math.min(v, w) / w : 1, w }; }).filter(p => p.w);
      return { want, lack, stray };
    }
    lose(stray, rows[0]); lose(lack, rows[1]);
    const want = rows[1][1].map(([z, got], i) => ({ x: f.outline[i].x, y: f.outline[i].y, z, got, w: 1 }));
    /* 日月这样的圆，放一颗石子就算描到，不必再绕一圈。 */
    if (rows.length > 3) { lose(stray, rows[2]); lose(lack, rows[3]); rows[3][1].forEach(([, got], i) => { const o = f.dots[i]; want.forEach(p => { if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + 4) p.got = Math.max(p.got, got); }); }); }
    return { want, lack, stray };
  }

  G.features = { RGB, ofScene, compare, detail, apart };
})(globalThis);
