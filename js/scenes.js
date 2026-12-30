/* 原创场景图形数据。画布 100×100，六色与彩砖同序。
   每个场景 = 天空 sky、地貌 land、主体 main 三层图元，后画的盖住先画的。
   key 只用来找电脑的描摹草案，改短名 name 不影响识别。
   things 是画面里看得见的物象，用词与印章一致。
   图元只有 rect / circle / poly / line 四种，便于以后直接提取几何特征。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const COLORS = ['#2f4a86', '#93c9dc', '#e9853f', '#5b9657', '#f7edd8', '#6d4431'];
  const I = 0, S = 1, O = 2, N = 3, W = 4, B = 5;

  const rect = (c, x, y, w, h) => ({ t: 'rect', c, x, y, w, h });
  const circle = (c, x, y, r) => ({ t: 'circle', c, x, y, r });
  const poly = (c, ...p) => ({ t: 'poly', c, p });
  const line = (c, w, ...p) => ({ t: 'line', c, w, p });
  /* 椭圆弧上的点，角度按度，0 度向右、顺时针。 */
  function arc(cx, cy, rx, ry, a, b, n = 16) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = (a + (b - a) * i / n) * Math.PI / 180;
      out.push(+(cx + rx * Math.cos(t)).toFixed(1), +(cy + ry * Math.sin(t)).toFixed(1));
    }
    return out;
  }
  /* 主体层以外也很显眼的东西，提取棍石与积木特征时一并计入。 */
  const bold = s => Object.assign(s, { m: 1 });
  const fill = c => rect(c, 0, 0, 100, 100);

  const GROUP_1 = [
    { key: '桥下落日', name: '桥下落日', things: '太阳 水 桥',
      sky: [fill(O), bold(circle(W, 50, 50, 17))],
      land: [rect(I, 0, 66, 100, 34), rect(W, 40, 71, 20, 3), rect(W, 44, 78, 12, 3), rect(O, 47, 85, 6, 3)],
      main: [poly(B, 0, 32, 100, 32, 100, 74, 88, 74, ...arc(50, 74, 36, 32, 0, -180), 12, 74, 0, 74),
        line(B, 3, 0, 25, 100, 25), ...[8, 29, 50, 71, 92].map(x => line(B, 3, x, 25, x, 34))] },
    { key: '湖畔落日', name: '湖畔落日', things: '太阳 云 水 树',
      sky: [fill(O), bold(circle(W, 70, 30, 14)), bold(line(W, 3, 10, 18, 36, 18)), bold(line(W, 3, 20, 25, 44, 25))],
      land: [poly(N, 0, 36, 18, 28, 38, 42, 58, 50, 100, 46, 100, 62, 0, 62), rect(I, 0, 60, 100, 40),
        rect(W, 58, 65, 24, 3), rect(W, 63, 72, 14, 3), poly(N, 0, 78, 24, 84, 38, 100, 0, 100)],
      main: [line(B, 3, 10, 92, 12, 52), line(B, 3, 18, 94, 22, 60), line(B, 3, 27, 96, 32, 68),
        line(B, 6, 11.5, 62, 12, 52), line(B, 6, 21, 70, 22, 60), line(B, 6, 31, 77, 32, 68)] },
    { key: '雪山晨光', name: '雪山晨光', things: '太阳 山 雪 树',
      sky: [fill(S), bold(circle(O, 17, 20, 9))],
      land: [bold(poly(I, 28, 80, 72, 22, 116, 80)), bold(poly(I, -14, 80, 30, 38, 72, 80)),
        bold(poly(W, 72, 12, 91, 40, 82, 36, 75, 46, 66, 36, 54, 42)), bold(poly(W, 30, 30, 45, 50, 36, 47, 30, 55, 23, 47, 14, 52)),
        poly(W, 0, 72, 30, 66, 62, 74, 100, 67, 100, 100, 0, 100)],
      main: [poly(N, 14, 66, 23, 90, 5, 90), rect(B, 12, 90, 4, 5), poly(N, 84, 70, 91, 89, 77, 89), rect(B, 82, 89, 4, 5)] },
    { key: '夜渡小舟', name: '夜渡小舟', things: '月亮 水 船',
      sky: [fill(I), bold(circle(W, 78, 20, 11)), circle(I, 73, 17, 9), ...[[14, 14], [34, 24], [50, 10], [22, 38], [60, 34]].map(p => bold(circle(W, p[0], p[1], 1.6)))],
      land: [rect(S, 0, 62, 100, 38), rect(I, 8, 88, 26, 3), rect(I, 58, 92, 30, 3), rect(W, 70, 70, 18, 3)],
      main: [poly(B, 16, 66, 74, 66, 63, 80, 27, 80), poly(B, 32, 56, ...arc(46, 56, 14, 14, 180, 360), 60, 66, 32, 66),
        line(B, 3, 68, 68, 68, 42, 76, 42), circle(O, 76, 49, 6)] },
    { key: '麦田风车', name: '麦田风车', things: '云 麦穗 风车',
      sky: [fill(S), ...[[14, 20, 6], [22, 17, 8], [30, 21, 6]].map(p => bold(circle(W, ...p)))],
      land: [poly(N, 0, 62, 40, 56, 100, 60, 100, 72, 0, 72), poly(O, 0, 68, 50, 64, 100, 68, 100, 100, 0, 100),
        ...[10, 30, 50, 70, 90].map(x => line(B, 2, x, 98, 50 + (x - 50) * 0.6, 74))],
      main: [poly(W, 43, 38, 63, 38, 70, 82, 36, 82), poly(B, 41, 39, 53, 25, 65, 39), rect(B, 48, 68, 10, 14),
        line(B, 4, 28, 12, 78, 62), line(B, 4, 78, 12, 28, 62), circle(O, 53, 37, 5)] },
    { key: '竹林小径', name: '竹林小径', things: '竹 小路',
      sky: [fill(N)],
      land: [poly(W, 46, 30, 56, 30, 60, 52, 54, 70, 80, 100, 22, 100, 40, 70, 48, 50)],
      main: [...[8, 24, 78, 93].flatMap((x, k) => [line(S, 6, x, 0, x, 92 - (k % 2) * 8),
        ...[18, 40, 62].map(y => line(I, 2, x - 3, y + k * 3, x + 3, y + k * 3))]),
        poly(I, 27, 20, 42, 14, 38, 24), poly(I, 11, 48, 21, 38, 21, 50), poly(I, 75, 32, 60, 24, 63, 35), poly(I, 90, 58, 82, 48, 82, 62)] },
    { key: '海角灯塔', name: '海角灯塔', things: '水 塔',
      sky: [fill(S), poly(W, 32, 22, 100, 6, 100, 36, 32, 28)],
      land: [rect(I, 0, 60, 100, 40), poly(B, 0, 54, 34, 56, 44, 70, 40, 84, 52, 100, 0, 100),
        rect(S, 62, 70, 22, 3), rect(S, 54, 82, 30, 3), rect(W, 46, 91, 14, 3)],
      main: [poly(W, 15, 32, 31, 32, 35, 60, 11, 60), poly(O, 13.6, 42, 32.4, 42, 33.6, 50, 12.4, 50),
        rect(O, 16, 20, 14, 12), poly(B, 13, 20, 23, 10, 33, 20), rect(B, 12, 31, 22, 3)] },
    { key: '山村炊烟', name: '山村炊烟', things: '山 房屋 炊烟',
      sky: [fill(W), bold(line(S, 7, 66, 46, 61, 36, 68, 26, 61, 15, 66, 4))],
      land: [poly(S, 0, 40, 24, 22, 48, 46, 0, 60), poly(N, 0, 56, 30, 46, 62, 56, 100, 48, 100, 100, 0, 100)],
      main: [rect(W, 14, 64, 28, 18), poly(O, 9, 65, 28, 48, 47, 65), rect(B, 24, 70, 8, 12),
        rect(B, 62, 44, 8, 16), rect(W, 54, 70, 34, 20), poly(O, 48, 71, 71, 51, 94, 71), rect(B, 66, 77, 9, 13)] },
    { key: '沙丘驼影', name: '沙丘驼影', things: '太阳 沙丘 骆驼',
      sky: [fill(W), bold(circle(O, 20, 22, 10))],
      land: [poly(O, 0, 70, 26, 58, 54, 68, 100, 50, 100, 100, 0, 100), poly(B, 0, 100, 40, 80, 100, 92, 100, 100)],
      main: [poly(B, 40, 46, 46, 34, 53, 44, 60, 34, 67, 46, 67, 55, 40, 55), ...[43, 49, 59, 65].map(x => line(B, 3, x, 53, x, 70)),
        line(B, 5, 66, 50, 74, 46, 76, 32), line(B, 5, 75, 32, 83, 33), line(B, 2, 41, 46, 37, 56)] }
  ];

  /* 第二组。近似对是“雪夜小屋”和“雪夜古塔”：同样的月亮、夜空与雪地，区别在主体建筑。 */
  const stars = (...p) => p.map(([x, y]) => bold(circle(W, x, y, 1.6)));
  const tree = (x, y, w, h) => [rect(B, x - 2, y - 4, 4, 10), poly(N, x, y - h, x + w / 2, y, x - w / 2, y)];
  const mill = (x, y, r, w) => [poly(B, x - w * 0.6, y, x + w * 0.6, y, x + w, 74, x - w, 74),
    line(I, 4, x - r, y - r, x + r, y + r), line(I, 4, x + r, y - r, x - r, y + r), circle(O, x, y, 4)];
  const GROUP_2 = [
    { key: '雪夜小屋', name: '雪夜小屋', things: '月亮 雪 房屋',
      sky: [fill(I), bold(circle(W, 18, 18, 9)), ...stars([42, 12], [62, 20], [84, 12], [10, 46])],
      land: [poly(W, 0, 72, 34, 66, 70, 72, 100, 66, 100, 100, 0, 100), poly(S, 58, 78, 68, 78, 54, 100, 30, 100)],
      main: [rect(B, 72, 34, 7, 16), rect(B, 42, 54, 42, 25), poly(W, 34, 56, 48, 36, 78, 36, 92, 56), rect(O, 49, 61, 10, 9), rect(O, 68, 61, 9, 18)] },
    { key: '雪夜古塔', name: '雪夜古塔', things: '月亮 雪 塔 树',
      sky: [fill(I), bold(circle(W, 17, 18, 9)), ...stars([30, 36], [76, 14], [90, 30], [8, 48])],
      land: [poly(W, 0, 74, 30, 68, 64, 74, 100, 68, 100, 100, 0, 100), poly(S, 0, 90, 40, 84, 100, 92, 100, 100, 0, 100)],
      main: [line(B, 3, 50, 4, 50, 18), rect(B, 42, 20, 16, 14), rect(B, 39, 38, 22, 16), rect(B, 36, 58, 28, 24),
        poly(W, 34, 24, 50, 12, 66, 24), poly(W, 30, 43, 40, 33, 60, 33, 70, 43), poly(W, 26, 63, 37, 53, 63, 53, 74, 63), rect(O, 45, 69, 10, 13),
        ...tree(86, 84, 20, 30)] },
    { key: '双帆出海', name: '双帆出海', things: '太阳 水 船',
      sky: [fill(S), bold(circle(O, 84, 18, 9))],
      land: [rect(I, 0, 66, 100, 34), rect(S, 8, 84, 24, 3), rect(S, 56, 80, 30, 3), rect(S, 36, 91, 26, 3)],
      main: [poly(W, 44, 8, 44, 58, 10, 58), poly(O, 48, 18, 48, 58, 62, 58), line(B, 3, 46, 6, 46, 62), poly(B, 10, 62, 66, 62, 57, 74, 20, 74),
        poly(W, 82, 40, 82, 62, 70, 62), line(B, 2, 83, 38, 83, 64), poly(B, 70, 65, 96, 65, 91, 72, 75, 72)] },
    { key: '林间木桥', name: '林间木桥', things: '云 水 树 桥',
      sky: [fill(W), bold(circle(S, 44, 17, 6)), bold(circle(S, 53, 14, 8)), bold(circle(S, 62, 18, 5))],
      land: [poly(N, 0, 62, 26, 66, 34, 100, 0, 100), poly(N, 100, 62, 74, 66, 66, 100, 100, 100), poly(I, 26, 72, 74, 72, 84, 100, 16, 100),
        rect(B, 9, 40, 6, 30), circle(N, 12, 26, 16), rect(B, 85, 40, 6, 30), circle(N, 88, 26, 16)],
      main: [poly(B, 10, 72, ...arc(50, 72, 40, 28, 180, 360), 90, 72, ...arc(50, 76, 28, 20, 0, -180))] },
    { key: '梯田晨云', name: '梯田晨云', things: '云 山 麦穗',
      sky: [fill(S)],
      land: [bold(poly(I, 0, 44, 0, 28, 24, 8, 48, 34, 74, 14, 100, 34, 100, 44)), line(W, 8, 4, 38, 40, 38), line(W, 8, 54, 32, 94, 32), rect(N, 0, 46, 100, 54)],
      main: [poly(O, 0, 54, 50, 60, 100, 52, 100, 64, 50, 73, 0, 66), poly(O, 0, 79, 50, 86, 100, 76, 100, 100, 0, 100)] },
    { key: '林荫小路', name: '林荫小路', things: '太阳 树 小路',
      sky: [fill(W), bold(circle(O, 50, 40, 11))],
      land: [rect(O, 0, 60, 100, 40), poly(W, 46, 60, 54, 60, 78, 100, 22, 100)],
      main: [...tree(36, 64, 16, 32), ...tree(64, 64, 16, 32), ...tree(14, 82, 34, 74), ...tree(86, 82, 34, 74)] },
    { key: '水岸风车', name: '水岸风车', things: '云 水 风车',
      sky: [fill(W), bold(line(S, 4, 48, 14, 66, 14)), bold(line(S, 4, 58, 21, 78, 21))],
      land: [rect(N, 0, 70, 100, 12), rect(I, 0, 80, 100, 20), rect(W, 14, 86, 24, 3), rect(W, 62, 91, 22, 3)],
      main: [...mill(28, 36, 23, 11), ...mill(76, 50, 14, 7)] },
    { key: '绿洲歇驼', name: '绿洲歇驼', things: '水 树 沙丘 骆驼',
      sky: [fill(W)],
      land: [poly(O, 0, 56, 30, 44, 62, 58, 100, 48, 100, 100, 0, 100), poly(S, ...arc(74, 90, 24, 7, 0, 360, 24))],
      main: [line(B, 5, 82, 84, 80, 56, 74, 24), ...[[52, 32], [55, 12], [76, 6], [93, 14], [95, 34]].map(([x, y]) => line(N, 6, 74, 22, (74 + x) / 2, (22 + y) / 2 - 5, x, y)),
        poly(B, 14, 72, 14, 58, 20, 42, 28, 54, 36, 42, 45, 58, 46, 72), ...[17, 24, 37, 44].map(x => line(B, 4, x, 70, x, 88)),
        line(B, 6, 16, 64, 7, 58, 7, 38), line(B, 6, 7, 38, 1, 40)] },
    { key: '竹坞人家', name: '竹坞人家', things: '水 竹 房屋',
      sky: [fill(O)],
      land: [poly(N, 0, 68, 100, 64, 100, 84, 0, 84), rect(I, 0, 82, 100, 18), rect(W, 54, 88, 30, 3)],
      main: [...[9, 29].flatMap((x, k) => [line(N, 8, x, 0, x, 78), ...[24, 50].map(y => line(W, 2, x - 4, y + k * 8, x + 4, y + k * 8))]),
        poly(N, 32, 22, 54, 8, 46, 26), poly(N, 32, 44, 50, 34, 44, 50), rect(W, 52, 54, 38, 24), poly(B, 44, 57, 71, 32, 98, 57), rect(I, 65, 63, 12, 15)] }
  ];

  /* 混编：从十八幅里挑九幅，两组各四五幅，先放进一对题材相近的，再补满并打乱。
     编号 = 组 × 9 + 组内位置。CLASH 里的两幅会让某件电脑草案分不清，不同时出现。 */
  const ALL = GROUP_1.concat(GROUP_2), MIXED = 2;
  const TWINS = [[0, 1], [9, 10], [4, 15], [8, 16], [3, 11], [2, 13], [0, 12], [6, 10], [5, 14], [7, 9], [7, 17]], CLASH = [[6, 17]];
  const side = i => (i < 9 ? 0 : 1);
  function deal(seed) {
    let st = seed >>> 0;
    const roll = () => { const r = G.rng.next(st); st = r.state; return r.value; };
    const deck = TWINS[Math.floor(roll() * TWINS.length)].slice(), most = roll() < 0.5 ? [5, 4] : [4, 5];
    const rest = G.rng.shuffle(ALL.map((_, i) => i), Math.floor(roll() * 4294967296)).list;
    rest.forEach(i => {
      if (deck.includes(i) || deck.filter(k => side(k) === side(i)).length >= most[side(i)]) return;
      if (!CLASH.some(p => p.includes(i) && p.some(k => deck.includes(k)))) deck.push(i);
    });
    return G.rng.shuffle(deck, Math.floor(roll() * 4294967296)).list;
  }
  /* 一局的图墙。混编时同一副 deck 总给同一个数组，草案缓存才认得。 */
  let last = { key: '', wall: null };
  function wallOf(group, deck) {
    if (group !== MIXED) return [GROUP_1, GROUP_2][group];
    const key = deck.join();
    if (last.key !== key) last = { key, wall: deck.map(i => ALL[i]) };
    return last.wall;
  }

  const shapes = s => s.sky.concat(s.land, s.main);
  const pairs = p => p.reduce((a, v, i) => a + (i ? (i % 2 ? ',' : ' ') : '') + v, '');

  function shapeSVG(s) {
    const f = COLORS[s.c] || s.c;
    if (s.t === 'rect') return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${f}"/>`;
    if (s.t === 'circle') return `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${f}"/>`;
    if (s.t === 'poly') return `<polygon points="${pairs(s.p)}" fill="${f}"/>`;
    return `<polyline points="${pairs(s.p)}" fill="none" stroke="${f}" stroke-width="${s.w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const draw = (list, cls, extra = '') => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${list.map(shapeSVG).join('')}${extra}</svg>`;
  const svg = s => draw(shapes(s), 'scene');

  G.shape = { rect, circle, poly, line, arc, draw };
  G.scenes = { COLORS, groups: [GROUP_1, GROUP_2], MIXED, TWINS, CLASH, deal, wallOf, shapes, svg };
})(globalThis);
