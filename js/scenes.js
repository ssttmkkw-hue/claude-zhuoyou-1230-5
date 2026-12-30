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
    { key: '夜渡小舟', name: '夜渡小舟', things: '月亮 星 水 船 灯',
      sky: [fill(I), bold(circle(W, 78, 20, 11)), circle(I, 73, 17, 9), ...[[14, 14], [34, 24], [50, 10], [22, 38], [60, 34]].map(p => bold(circle(W, p[0], p[1], 1.6)))],
      land: [rect(S, 0, 62, 100, 38), rect(I, 8, 88, 26, 3), rect(I, 58, 92, 30, 3), rect(W, 70, 70, 18, 3)],
      main: [poly(B, 16, 66, 74, 66, 63, 80, 27, 80), poly(B, 32, 56, ...arc(46, 56, 14, 14, 180, 360), 60, 66, 32, 66),
        line(B, 3, 68, 68, 68, 42, 76, 42), circle(O, 76, 49, 6)] },
    { key: '麦田风车', name: '麦田风车', things: '云 麦穗 房屋',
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
    { key: '海角灯塔', name: '海角灯塔', things: '水 塔 灯',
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
    { key: '沙丘驼影', name: '沙丘驼影', things: '太阳 沙丘',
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
    { key: '雪夜小屋', name: '雪夜小屋', things: '月亮 星 雪 房屋 灯',
      sky: [fill(I), bold(circle(W, 18, 18, 9)), ...stars([42, 12], [62, 20], [84, 12], [10, 46])],
      land: [poly(W, 0, 72, 34, 66, 70, 72, 100, 66, 100, 100, 0, 100), poly(S, 58, 78, 68, 78, 54, 100, 30, 100)],
      main: [rect(B, 72, 34, 7, 16), rect(B, 42, 54, 42, 25), poly(W, 34, 56, 48, 36, 78, 36, 92, 56), rect(O, 49, 61, 10, 9), rect(O, 68, 61, 9, 18)] },
    { key: '雪夜古塔', name: '雪夜古塔', things: '月亮 星 雪 塔 树 灯',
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
    { key: '水岸风车', name: '水岸风车', things: '云 水 房屋',
      sky: [fill(W), bold(line(S, 4, 48, 14, 66, 14)), bold(line(S, 4, 58, 21, 78, 21))],
      land: [rect(N, 0, 70, 100, 12), rect(I, 0, 80, 100, 20), rect(W, 14, 86, 24, 3), rect(W, 62, 91, 22, 3)],
      main: [...mill(28, 36, 23, 11), ...mill(76, 50, 14, 7)] },
    { key: '绿洲歇驼', name: '绿洲歇驼', things: '水 树 沙丘',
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

  /* 第三组，城镇与出游。近似对是“纸鸢越岭”和“气球越岭”：同样的天空、云和山，区别在天上飞的东西。
     伞、纸鸢、气球、列车、雪人、窗、鲸都没有对应的印章，得靠周围的物象去拼。 */
  const lantern = (x, y, r, top) => [line(B, 2, x, top, x, y - r), circle(O, x, y, r), rect(W, x - r * 0.5, y - r - 1, r, 4), rect(W, x - r * 0.5, y + r - 3, r, 4), line(O, 3, x, y + r + 2, x, y + r + 9)];
  const ridge = [bold(circle(S, 14, 18, 7)), bold(circle(S, 23, 15, 8)), bold(circle(S, 32, 19, 6))];
  const hills = [bold(poly(I, -10, 84, 20, 50, 40, 74, 54, 62, 78, 84)), rect(N, 0, 82, 100, 18)];
  const GROUP_3 = [
    { key: '檐下灯笼', name: '檐下灯笼', things: '月亮 房屋 小路 灯',
      sky: [fill(I), bold(circle(W, 52, 32, 7))],
      land: [rect(N, 0, 76, 100, 24), poly(W, 44, 76, 58, 76, 78, 100, 24, 100)],
      main: [poly(B, 0, 0, 100, 0, 100, 10, 92, 18, 8, 18, 0, 10), ...lantern(24, 50, 16, 18), ...lantern(78, 50, 16, 18)] },
    { key: '雨夜撑伞', name: '雨夜撑伞', things: '云 水 小路',
      sky: [fill(I), ...[[16, 10, 8], [28, 7, 9], [72, 7, 9], [84, 10, 8]].map(p => bold(circle(S, ...p))), ...[[8, 30], [92, 30], [6, 58], [94, 58], [24, 66], [74, 66]].map(([x, y]) => line(S, 2, x + 2, y, x - 2, y + 11))],
      land: [rect(B, 0, 82, 100, 18), poly(W, 34, 82, 66, 82, 88, 100, 12, 100), poly(I, ...arc(72, 94, 16, 3.5, 0, 360, 20))],
      main: [line(B, 4, 50, 14, 50, 82, 47, 88, 41, 88, 38, 82), poly(O, ...arc(50, 54, 40, 34, 180, 360), ...arc(76.7, 54, 13.3, 6, 0, -180, 8), ...arc(50, 54, 13.3, 6, 0, -180, 8), ...arc(23.3, 54, 13.3, 6, 0, -180, 8))] },
    { key: '纸鸢越岭', name: '纸鸢越岭', things: '云 山 树',
      sky: [fill(W), ...ridge], land: [...hills],
      main: [poly(O, 68, 6, 90, 32, 68, 62, 46, 32), line(B, 2, 68, 6, 68, 62), line(B, 2, 46, 32, 90, 32), line(O, 3, 68, 62, 62, 68, 70, 74, 64, 80), rect(B, 86, 74, 4, 14), poly(N, 88, 54, 97, 78, 79, 78)] },
    { key: '气球越岭', name: '气球越岭', things: '云 山 水',
      sky: [fill(W), ...ridge], land: [hills[0], rect(S, 0, 80, 100, 20), rect(W, 12, 88, 24, 3), rect(W, 46, 93, 30, 3)],
      main: [poly(O, ...arc(68, 30, 23, 23, 150, 390, 20), 75, 60, 61, 60), poly(S, 62, 8, 74, 8, 77, 30, 71, 60, 65, 60, 59, 30), line(B, 2, 62, 60, 63, 68), line(B, 2, 74, 60, 73, 68), rect(B, 61, 67, 14, 10)] },
    { key: '楼群灯火', name: '楼群灯火', things: '月亮 房屋 塔 灯',
      sky: [fill(I), bold(circle(W, 14, 16, 8))],
      land: [],
      main: [rect(S, 4, 50, 20, 42), rect(B, 28, 24, 22, 68), rect(S, 54, 44, 18, 48), poly(W, 85, 26, 90, 60, 94, 92, 76, 92, 80, 60), line(W, 2, 85, 8, 85, 28), rect(O, 77, 52, 16, 6),
        rect(I, 9, 58, 10, 6), rect(I, 9, 72, 10, 6), rect(O, 33, 32, 12, 8), rect(O, 33, 50, 12, 8), rect(O, 33, 68, 12, 8), rect(I, 58, 52, 10, 6), rect(I, 58, 68, 10, 6), rect(B, 0, 86, 100, 14)] },
    { key: '列车过桥', name: '列车过桥', things: '山 炊烟 桥',
      sky: [fill(W)],
      land: [poly(N, 0, 62, 34, 28, 62, 62), poly(N, 44, 62, 82, 38, 116, 62), rect(S, 0, 60, 100, 40)],
      main: [bold(circle(S, 78, 24, 5)), bold(circle(S, 66, 17, 7)), bold(circle(S, 50, 12, 9)), rect(I, 6, 42, 28, 18), rect(I, 38, 42, 24, 18), rect(I, 66, 36, 12, 24), rect(I, 78, 44, 16, 16), rect(I, 84, 32, 5, 12), ...[10, 22, 42, 52].map(x => rect(W, x, 45, 7, 6)),
        poly(B, 0, 60, 100, 60, 100, 100, 92, 100, 92, 86, ...arc(80, 86, 12, 14, 0, -180, 10), 68, 100, 62, 100, 62, 86, ...arc(50, 86, 12, 14, 0, -180, 10), 38, 100, 32, 100, 32, 86, ...arc(20, 86, 12, 14, 0, -180, 10), 8, 100, 0, 100)] },
    { key: '院中雪人', name: '院中雪人', things: '雪 树 房屋',
      sky: [fill(S)],
      land: [rect(W, 0, 82, 100, 18), rect(I, 0, 60, 100, 24)],
      main: [circle(W, 50, 70, 21), circle(W, 50, 37, 14), rect(I, 36, 22, 28, 4), rect(I, 41, 8, 18, 15), rect(O, 38, 48, 24, 5), circle(I, 45, 36, 2), circle(I, 55, 36, 2), poly(O, 50, 39, 60, 42, 50, 43),
        line(B, 3, 31, 62, 14, 48), line(B, 3, 69, 62, 86, 48), rect(B, 10, 74, 4, 12), poly(N, 12, 46, 22, 76, 2, 76), rect(B, 80, 68, 16, 16), rect(O, 85, 74, 6, 10), poly(W, 75, 69, 88, 56, 100, 69)] },
    { key: '窗外竹影', name: '窗外竹影', things: '月亮 竹',
      sky: [fill(W)],
      land: [],
      main: [rect(B, 14, 10, 72, 72), rect(I, 19, 15, 62, 62), bold(circle(W, 66, 30, 9)), line(N, 5, 30, 15, 30, 77), line(N, 5, 41, 15, 41, 77), poly(N, 30, 26, 20, 40, 20, 30), poly(N, 41, 52, 47, 68, 47, 56), ...[34, 60].flatMap(y => [line(W, 1.5, 27, y, 33, y), line(W, 1.5, 38, y - 6, 44, y - 6)]), rect(B, 48, 10, 4, 72), rect(B, 14, 44, 72, 4), rect(B, 8, 82, 84, 6)] },
    { key: '鲸游晴海', name: '鲸游晴海', things: '太阳 云 水',
      sky: [fill(W), bold(circle(O, 62, 22, 9)), bold(line(S, 5, 5, 14, 26, 14)), bold(line(S, 5, 12, 21, 33, 21))],
      land: [rect(S, 0, 58, 100, 42), rect(W, 10, 92, 26, 3), rect(W, 60, 95, 28, 3)],
      main: [poly(I, 8, 66, 10, 56, 18, 48, 32, 44, 48, 48, 64, 60, 76, 62, 84, 52, 82, 40, 74, 32, 86, 34, 91, 40, 98, 32, 100, 44, 92, 52, 88, 68, 76, 80, 52, 86, 24, 84, 12, 76), poly(W, 9, 70, 40, 74, 30, 82, 20, 82, 12, 76), circle(W, 24, 60, 2), line(S, 3, 36, 43, 36, 34, 29, 29), line(S, 3, 36, 34, 43, 29)] }
  ];

  /* 第四组，动物。近似对是“屋脊花猫”和“屋脊夜枭”：同样的月亮和屋脊，区别在蹲着的是谁。
     动物都没有对应的印章，盖章只能说清它在什么地方。 */
  const oval = (c, x, y, rx, ry, a = 0) => { const p = arc(x, y, rx, ry, 0, 345, 23), k = a * Math.PI / 180; return poly(c, ...p.map((v, i) => { const u = p[i - i % 2] - x, w = p[i - i % 2 + 1] - y; return +(i % 2 ? y + u * Math.sin(k) + w * Math.cos(k) : x + u * Math.cos(k) - w * Math.sin(k)).toFixed(1); })); };
  const roof = [poly(B, -10, 100, 10, 73, 90, 73, 110, 100), line(O, 3, 10, 73, 90, 73), ...[[26, 18], [42, 38], [58, 62], [74, 82]].map(([a, b]) => line(I, 2, a, 78, b, 100))];
  const wheat = (x, y) => [line(O, 2, x, 98, x, y), ...[0, 9, 18].map(d => poly(O, x, y + d + 9, x - 5, y + d + 1, x, y + d - 5, x + 5, y + d + 1))];
  const goose = (x, y) => line(I, 4, x - 9, y - 2, x - 4, y - 4, x, y + 2, x + 4, y - 4, x + 9, y - 2);
  const GROUP_4 = [
    { key: '屋脊花猫', name: '屋脊花猫', things: '月亮 星 房屋',
      sky: [fill(I), bold(circle(W, 20, 24, 14)), ...stars([42, 12], [88, 16], [10, 52])], land: roof,
      main: [poly(O, 48, 73, 49, 52, 54, 42, 68, 44, 77, 58, 79, 73), circle(O, 57, 35, 11), poly(O, 46, 34, 46, 18, 56, 27), poly(O, 58, 27, 68, 18, 68, 34), line(O, 5, 76, 70, 90, 67, 93, 54, 86, 46), poly(W, 51, 73, 51, 56, 57, 50, 62, 58, 62, 73), circle(I, 53, 35, 1.8), circle(I, 61, 35, 1.8), line(B, 2, 66, 50, 73, 60), line(B, 2, 68, 58, 75, 68)] },
    { key: '屋脊夜枭', name: '屋脊夜枭', things: '月亮 树 房屋',
      sky: [fill(I), bold(circle(W, 20, 24, 11))], land: roof,
      main: [oval(S, 56, 49, 17, 25), poly(S, 40, 42, 40, 18, 55, 28), poly(S, 57, 28, 72, 18, 72, 42), oval(W, 56, 60, 9, 11), circle(W, 49, 38, 6), circle(W, 63, 38, 6), circle(I, 49, 38, 2.5), circle(I, 63, 38, 2.5), poly(O, 53, 43, 59, 43, 56, 50), poly(N, 90, 8, 103, 40, 77, 40), poly(N, 90, 26, 106, 74, 74, 74)] },
    { key: '竹影锦鲤', name: '竹影锦鲤', things: '水 竹',
      sky: [fill(S)],
      land: [line(W, 2, ...arc(28, 80, 20, 9, 0, 360, 20)), line(W, 2, ...arc(28, 80, 11, 5, 0, 360, 16)), oval(N, 72, 84, 13, 8), oval(N, 12, 14, 11, 7)],
      main: [poly(O, 80, 48, 74, 37, 60, 32, 44, 36, 30, 46, 10, 32, 15, 50, 8, 68, 30, 56, 44, 64, 60, 65, 74, 58), poly(O, 50, 36, 44, 22, 62, 32), poly(O, 52, 64, 46, 77, 62, 65), oval(W, 50, 48, 8, 9), oval(W, 66, 42, 5, 6), circle(I, 73, 46, 2),
        line(N, 7, 92, 0, 92, 100), ...[22, 52, 80].map(y => line(W, 2, 88, y, 96, y)), poly(N, 90, 20, 68, 8, 74, 24), poly(N, 90, 52, 74, 66, 88, 62)] },
    { key: '冰原企鹅', name: '冰原企鹅', things: '山 雪 水',
      sky: [fill(W)],
      land: [bold(poly(S, 44, 52, 74, 12, 86, 26, 92, 20, 116, 52)), poly(W, 74, 12, 81, 20, 76, 25, 72, 21, 66, 24), rect(I, 0, 50, 100, 14), rect(W, 0, 62, 100, 38)],
      main: [oval(I, 32, 56, 18, 31), circle(I, 32, 24, 12), oval(W, 34, 62, 11, 22), circle(W, 36, 24, 5), circle(I, 37, 23, 1.8), poly(O, 43, 21, 55, 26, 43, 28), poly(I, 17, 42, 6, 66, 18, 60), poly(I, 47, 42, 58, 66, 46, 60), oval(O, 25, 88, 8, 3), oval(O, 41, 88, 8, 3),
        oval(I, 78, 74, 11, 17), circle(I, 78, 55, 8), oval(W, 78, 78, 7, 11), poly(O, 72, 54, 63, 57, 72, 59), oval(O, 73, 92, 5, 2.5), oval(O, 84, 92, 5, 2.5)] },
    { key: '沙滩海龟', name: '沙滩海龟', things: '太阳 水 沙丘',
      sky: [fill(W), bold(circle(O, 82, 16, 9))],
      land: [rect(I, 0, 32, 100, 18), rect(S, 12, 39, 20, 3), rect(S, 58, 43, 22, 3), poly(O, 0, 46, 24, 42, 60, 50, 100, 46, 100, 100, 0, 100), poly(W, 0, 84, 40, 90, 100, 82, 100, 100, 0, 100)],
      main: [poly(B, 26, 72, 10, 90, 22, 92, 40, 78), poly(B, 66, 74, 76, 92, 88, 90, 76, 70), line(B, 8, 74, 70, 86, 58), circle(B, 88, 56, 7), circle(W, 90, 54, 1.8), poly(N, ...arc(48, 76, 32, 32, 180, 360), 80, 80, 16, 80), line(W, 2, 34, 78, 38, 60, 48, 45), line(W, 2, 62, 78, 58, 60, 48, 45), line(W, 2, 22, 62, 74, 62)] },
    { key: '雪林小鹿', name: '雪林小鹿', things: '雪 树 小路',
      sky: [fill(W)],
      land: [poly(N, 0, 60, 0, 30, 8, 14, 18, 40, 26, 22, 36, 48, 46, 26, 56, 48, 66, 20, 76, 42, 88, 10, 100, 34, 100, 60), rect(W, 0, 58, 100, 42), poly(S, 60, 62, 70, 62, 94, 100, 50, 100)],
      main: [poly(O, 32, 50, 66, 48, 72, 54, 70, 66, 36, 68), ...[37, 44, 62, 68].map(x => line(O, 4, x, 64, x, 90)), poly(O, 30, 54, 24, 30, 32, 26, 44, 52), poly(O, 12, 34, 24, 22, 34, 24, 32, 34, 16, 38), line(B, 3, 28, 24, 24, 6), line(B, 3, 26, 15, 14, 8), line(B, 3, 32, 24, 40, 6), line(B, 3, 36, 15, 48, 10), poly(W, 70, 50, 78, 46, 74, 58), circle(I, 24, 29, 1.6), ...[[44, 54], [53, 57], [61, 53]].map(p => circle(W, ...p, 2))] },
    { key: '麦地白兔', name: '麦地白兔', things: '太阳 麦穗',
      sky: [fill(S), bold(circle(O, 18, 16, 10))],
      land: [poly(N, 0, 34, 30, 42, 70, 36, 100, 44, 100, 100, 0, 100), poly(O, 0, 90, 40, 94, 100, 88, 100, 100, 0, 100)],
      main: [oval(W, 46, 74, 24, 20), oval(W, 66, 54, 14, 12), oval(W, 72, 28, 5, 19, 10), oval(W, 58, 27, 5, 19, -12), oval(O, 72, 28, 2, 13, 10), oval(O, 58, 27, 2, 13, -12), circle(B, 71, 52, 2.2), circle(W, 20, 72, 6), oval(W, 62, 92, 12, 4), oval(W, 38, 93, 13, 4), ...[7, 90].flatMap(x => wheat(x, 52)), ...wheat(97, 64)] },
    { key: '雁过秋山', name: '雁过秋山', things: '太阳 山',
      sky: [fill(W), bold(circle(O, 50, 58, 13))],
      land: [bold(poly(B, -12, 96, 22, 50, 52, 86, 80, 54, 114, 96)), poly(O, 0, 84, 30, 74, 62, 86, 100, 74, 100, 100, 0, 100)],
      main: [goose(50, 12), goose(33, 22), goose(67, 22), goose(16, 33), goose(84, 33)] },
    { key: '水乡白鹭', name: '水乡白鹭', things: '山 水 房屋',
      sky: [fill(O)],
      land: [poly(N, 0, 44, 30, 34, 60, 26, 100, 30, 100, 68, 0, 68), rect(I, 0, 66, 100, 34), rect(W, 8, 78, 20, 3), rect(W, 70, 90, 22, 3)],
      main: [rect(W, 8, 50, 24, 16), poly(B, 2, 52, 20, 36, 38, 52), rect(B, 17, 56, 7, 10), line(O, 3, 62, 64, 62, 92), line(O, 3, 70, 64, 72, 78, 66, 82), poly(W, 50, 50, 62, 44, 78, 52, 94, 68, 74, 67, 58, 64), line(W, 7, 55, 54, 50, 42, 60, 32, 56, 18), circle(W, 55, 16, 6), poly(B, 51, 13, 34, 20, 51, 20), circle(I, 54, 15, 1.6)] }
  ];

  /* 混编：从三十六幅里挑九幅，一组出三幅，其余三组各两幅，先放进一对题材相近的，再补满并打乱。
     编号 = 组 × 9 + 组内位置。CLASH 里的两幅会让某件电脑草案分不清，不同时出现。
     图组代号 0、1、3、4 是四组固定的图，2 一直是混编，改动会认错以前的存档。
     from 是从前几组里挑：只有三组图的时候每组三幅，那时出的同题要照原样重现，所以留着这一档。 */
  const GROUPS = [GROUP_1, GROUP_2, GROUP_3, GROUP_4], ALL = GROUPS.flat(), MIXED = 2;
  const CODES = [0, 1, 3, 4], fixed = group => GROUPS[CODES.indexOf(group)];
  const TWINS = [[0, 1], [9, 10], [4, 15], [8, 16], [3, 11], [2, 13], [0, 12], [6, 10], [5, 14], [7, 9], [7, 17],
    [20, 21], [18, 22], [22, 10], [23, 0], [23, 12], [24, 9], [25, 5], [25, 17], [26, 11]], CLASH = [[6, 17]];
  const NEW_TWINS = [[27, 28], [27, 9], [28, 10], [29, 25], [29, 5], [30, 24], [31, 8], [31, 16], [32, 14], [33, 4], [34, 13], [34, 2], [35, 15], [35, 26]];
  /* 画里最显眼、印章盒里却没有章的东西。只用来念画面，不参与电脑比对，也不改 things，免得盖章的规则跟着变。 */
  const ALSO = { 麦田风车: '风车', 沙丘驼影: '骆驼', 水岸风车: '两座风车', 绿洲歇驼: '骆驼', 雨夜撑伞: '雨伞', 纸鸢越岭: '纸鸢', 气球越岭: '热气球', 列车过桥: '列车', 院中雪人: '雪人', 窗外竹影: '窗', 鲸游晴海: '鲸',
    屋脊花猫: '花猫', 屋脊夜枭: '猫头鹰', 竹影锦鲤: '锦鲤', 冰原企鹅: '企鹅', 沙滩海龟: '海龟', 雪林小鹿: '小鹿', 麦地白兔: '白兔', 雁过秋山: '雁群', 水乡白鹭: '白鹭' };
  ALL.forEach(s => { s.also = ALSO[s.key] || ''; });
  const sight = s => '画面有' + (s.also ? [s.also] : []).concat(s.things.split(' ')).join('、');
  const side = i => Math.floor(i / 9);
  function deal(seed, from = GROUPS.length) {
    let st = seed >>> 0;
    const roll = () => { const r = G.rng.next(st); st = r.state; return r.value; };
    const twins = from < 4 ? TWINS : TWINS.concat(NEW_TWINS), deck = twins[Math.floor(roll() * twins.length)].slice();
    const extra = from < 4 ? -1 : Math.floor(roll() * from), room = g => (from < 4 || g === extra ? 3 : 2);
    const rest = G.rng.shuffle(ALL.slice(0, from * 9).map((_, i) => i), Math.floor(roll() * 4294967296)).list;
    rest.forEach(i => {
      if (deck.includes(i) || deck.filter(k => side(k) === side(i)).length >= room(side(i))) return;
      if (!CLASH.some(p => p.includes(i) && p.some(k => deck.includes(k)))) deck.push(i);
    });
    return G.rng.shuffle(deck, Math.floor(roll() * 4294967296)).list;
  }
  /* 一局的图墙。混编时同一副 deck 总给同一个数组，草案缓存才认得。 */
  let last = { key: '', wall: null };
  function wallOf(group, deck) {
    if (group !== MIXED) return fixed(group);
    const key = deck.join();
    if (last.key !== key) last = { key, wall: deck.map(i => ALL[i]) };
    return last.wall;
  }

  /* 图墙上第 i 幅在三十六幅里的编号，以及反过来查它在哪组第几幅。跨局记录用编号，换了图墙也认得。 */
  const idAt = (group, deck, i) => (group === MIXED ? deck[i] : CODES.indexOf(group) * 9 + i);
  const spotOf = id => ({ group: CODES[side(id)], at: id % 9 });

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
  G.scenes = { COLORS, groups: GROUPS, CODES, MIXED, TWINS: TWINS.concat(NEW_TWINS), CLASH, ALL, deal, wallOf, idAt, spotOf, shapes, sight, svg };
})(globalThis);
