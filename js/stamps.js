/* 原创物象章的图形，顺序与 tools.STAMPS 一致，图元格式与场景相同。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { rect, circle, poly, line, arc, draw } = G.shape;
  const K = '#20302e', I = 0, S = 1, O = 2, N = 3, B = 5, W = '#ffffff';
  const wave = y => line(I, 6, ...[0, 1, 2, 3, 4].flatMap(k => arc(18 + k * 16, y, 8, 7, 180, k % 2 ? 0 : 360, 6)));

  const star = (x, y, r) => poly(I, ...Array.from({ length: 10 }, (_, i) => { const a = (i * 36 - 90) * Math.PI / 180, d = i % 2 ? r * 0.42 : r; return [x + d * Math.cos(a), y + d * Math.sin(a)]; }).flat());

  const ART = [
    [circle(O, 50, 50, 20), ...[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return line(O, 6, 50 + 29 * c, 50 + 29 * s, 50 + 40 * c, 50 + 40 * s); })],
    [poly(I, ...arc(46, 50, 34, 34, -60, -300, 24), ...arc(64, 50, 29, 29, -243, -117, 18))],
    [circle(S, 30, 56, 17), circle(S, 52, 44, 22), circle(S, 73, 57, 16), rect(S, 30, 55, 43, 18)],
    [poly(K, 4, 82, 36, 26, 54, 58, 64, 42, 96, 82)],
    [...[0, 60, 120].map(a => { const c = 38 * Math.cos(a * Math.PI / 180), s = 38 * Math.sin(a * Math.PI / 180); return line(I, 6, 50 - c, 50 - s, 50 + c, 50 + s); }),
      ...[0, 60, 120, 180, 240, 300].map(a => { const q = d => [50 + 27 * Math.cos(a * Math.PI / 180) + 13 * Math.cos((a + d) * Math.PI / 180), 50 + 27 * Math.sin(a * Math.PI / 180) + 13 * Math.sin((a + d) * Math.PI / 180)]; return line(I, 5, ...q(55), 50 + 25 * Math.cos(a * Math.PI / 180), 50 + 25 * Math.sin(a * Math.PI / 180), ...q(-55)); })],
    [wave(32), wave(52), wave(72)],
    [rect(B, 45, 58, 10, 32), circle(N, 50, 30, 20), circle(N, 33, 48, 17), circle(N, 67, 48, 17)],
    [line(N, 9, 36, 92, 36, 8), line(N, 9, 64, 92, 64, 20), ...[30, 54, 76].map(y => line(W, 3, 30, y, 42, y)), ...[42, 66].map(y => line(W, 3, 58, y, 70, y)),
      poly(N, 38, 28, 58, 12, 52, 30), poly(N, 66, 44, 90, 32, 80, 50), poly(N, 34, 52, 10, 40, 18, 58)],
    [line(O, 5, 50, 94, 50, 26), poly(O, 50, 4, 58, 16, 50, 28, 42, 16), ...[28, 44, 60].flatMap(y => [poly(O, 53, y + 12, 58, y - 2, 74, y - 6, 70, y + 8), poly(O, 47, y + 12, 42, y - 2, 26, y - 6, 30, y + 8)])],
    [poly(B, 46, 12, 56, 12, 60, 34, 46, 54, 84, 92, 20, 92, 28, 54, 46, 34)],
    [poly(O, 2, 80, 34, 40, 50, 58, 66, 50, 98, 80), line(B, 4, 34, 41, 42, 60, 36, 79)],
    [line(K, 8, 50, 92, 62, 74, 40, 56, 62, 38, 44, 22, 54, 8)],
    [poly(B, 4, 36, 96, 36, 96, 80, 84, 80, ...arc(50, 80, 32, 30, 0, -180), 16, 80, 4, 80), line(B, 5, 4, 26, 96, 26)],
    [poly(B, 10, 64, 90, 64, 74, 84, 26, 84), line(K, 5, 48, 64, 48, 10), poly(O, 54, 14, 84, 56, 54, 56), poly(O, 42, 24, 42, 56, 20, 56)],
    [poly(O, 8, 48, 50, 14, 92, 48), rect(B, 20, 48, 60, 40), rect(W, 43, 62, 15, 26)],
    [poly(K, 40, 30, 60, 30, 68, 92, 32, 92), rect(O, 41, 16, 18, 14), poly(K, 36, 16, 50, 4, 64, 16), line(W, 5, 37, 50, 63, 50), line(W, 5, 35, 70, 65, 70)],
    [poly(B, 42, 44, 58, 44, 64, 94, 36, 94), line(K, 7, 22, 14, 78, 66), line(K, 7, 78, 14, 22, 66), circle(O, 50, 40, 7)],
    [poly(B, 18, 54, 28, 32, 40, 46, 52, 32, 66, 54, 66, 66, 18, 66), ...[23, 32, 53, 62].map(x => line(B, 5, x, 62, x, 90)), line(B, 8, 64, 58, 78, 48, 80, 24), line(B, 8, 80, 24, 91, 27)],
    [star(44, 54, 34), star(82, 20, 13), star(84, 82, 9)],
    [line(K, 5, 50, 4, 50, 16), rect(K, 34, 16, 32, 8), poly(O, ...arc(50, 48, 34, 27, 0, 360, 28)), line(W, 3, 36, 28, 32, 48, 36, 68), line(W, 3, 64, 28, 68, 48, 64, 68), rect(K, 34, 72, 32, 8), ...[42, 50, 58].map(x => line(O, 4, x, 82, x, 95))]
  ];
  G.stamps = { svg: i => draw(ART[i], 'glyph'), shapes: i => ART[i], count: ART.length };
})(globalThis);
