/* 作品卡片：在本机把一件作品画成一张竖图，不上传。
   谜面只有作品和九幅候选，发给朋友猜；揭晓带原景和各席的猜测。只在作品揭晓后使用。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, BRICKS } = G.tools;
  const { COLORS } = G.scenes;
  const W = 1080, H = 1600, PAD = 60;
  const BENCH = '#dfe7e2', SHEET = '#f4f7f5', INK = '#20302e', SOFT = '#4c5f5b', GOOD = '#1f5b2a', BAD = '#a03c1f';
  const SERIF = '"Songti SC","STSong","Noto Serif CJK SC","Noto Serif SC",serif', SANS = '"PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans CJK SC","Microsoft YaHei",sans-serif';

  function text(c, str, x, y, { size = 36, face = SANS, bold = false, color = INK, align = 'left', max } = {}) {
    c.font = `${bold ? 700 : 400} ${size}px ${face}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
    c.fillText(str, x, y, max);
  }
  function round(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  /* 图元画法与页面上的 SVG 一致：坐标 0–100，圆头折线。 */
  function shapes(c, list, x, y, size, ground) {
    c.save();
    round(c, x, y, size, size, size * 0.03); c.fillStyle = ground; c.fill(); c.clip();
    c.translate(x, y); c.scale(size / 100, size / 100); c.lineCap = c.lineJoin = 'round';
    list.forEach(s => {
      c.fillStyle = c.strokeStyle = COLORS[s.c] || s.c; c.beginPath();
      if (s.t === 'rect') return c.fillRect(s.x, s.y, s.w, s.h);
      if (s.t === 'circle') { c.arc(s.x, s.y, s.r, 0, Math.PI * 2); return c.fill(); }
      for (let i = 0; i < s.p.length; i += 2) c.lineTo(s.p[i], s.p[i + 1]);
      if (s.t === 'poly') { c.closePath(); return c.fill(); }
      c.lineWidth = s.w; c.stroke();
    });
    c.restore();
  }
  function piece(c, tool, d, x, y, size) {
    const key = TOOLS[tool].key, gap = size * 0.012;
    if (key !== 'brick' && key !== 'stamp') return shapes(c, TOOLS[tool].shapes(d), x, y, size, SHEET);
    round(c, x, y, size, size, size * 0.03); c.fillStyle = INK; c.fill();
    if (key === 'stamp') {
      const s = (size - gap * 3) / 2;
      d.forEach((v, i) => {
        const w = i === 2 ? size - gap * 2 : s, px = x + gap + (i === 1 ? s + gap : 0), py = y + gap + (i === 2 ? s + gap : 0), art = s * 0.84;
        round(c, px, py, w, s, size * 0.02); c.fillStyle = '#fff'; c.fill();
        shapes(c, G.stamps.shapes(v), px + (w - art) / 2, py + (s - art) / 2, art, '#fff');
      });
      return;
    }
    const s = (size - gap * 4) / 3;
    d.forEach((v, i) => {
      const px = x + gap + i % 3 * (s + gap), py = y + gap + Math.floor(i / 3) * (s + gap);
      round(c, px, py, s, s, size * 0.012); c.fillStyle = COLORS[v]; c.fill();
      text(c, BRICKS[v].mark, px + s * 0.86, py + s * 0.86, { size: s * 0.15, bold: true, align: 'center', color: [0, 5].includes(v) ? '#fff' : '#20302e' });
    });
  }
  function tag(c, coord, name, x, y, size, max) {
    c.font = `700 ${size}px ${SANS}`; const w = c.measureText(coord).width + size * 0.7;
    round(c, x, y - size * 0.68, w, size * 1.36, 6); c.fillStyle = INK; c.fill();
    text(c, coord, x + w / 2, y, { size, bold: true, color: '#fff', align: 'center' });
    text(c, name, x + w + size * 0.3, y, { size, max: max - w - size * 0.3 });
  }

  /* 二维码：每格取整数像素，边缘才不糊；四格白边算在白底里。cx 是中线，连同下面一行字占满高 h。 */
  function mark(c, code, cx, y, h) {
    const n = code.length + 8, u = Math.floor((h - 40) / n), size = u * n, x = Math.round(cx - size / 2);
    c.fillStyle = '#fff'; c.fillRect(x, y, size, size); c.fillStyle = '#000';
    code.forEach((row, r) => row.forEach((on, k) => { if (on) c.fillRect(x + (k + 4) * u, y + (r + 4) * u, u, u); }));
    text(c, '扫一扫，猜完当场揭晓', cx, y + size + 26, { size: 30, align: 'center', color: SOFT });
  }

  /* o：{ tool, data, wall, target, maker, lines: [{ hit, text }], link, lean }。lean 是极简挑战的 { used, par, stars }，谜面多写用了几件，揭晓印上星。link 有值时谜面上印二维码。answer 为假时，答案与谁猜了什么都不会画上去。 */
  function paint(o, answer) {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), tool = TOOLS[o.tool].name;
    canvas.width = W; canvas.height = H;
    c.fillStyle = BENCH; c.fillRect(0, 0, W, H);
    text(c, '九格造景局', PAD, 78, { size: 50, face: SERIF, bold: true });
    text(c, answer ? '揭晓' : '猜猜看', W - PAD, 80, { size: 40, align: 'right', color: SOFT });
    if (answer) {
      const s = 470, y = 150, s2 = W - PAD - s;
      piece(c, o.tool, o.data, PAD, y, s); shapes(c, G.scenes.shapes(o.wall[o.target]), s2, y, s, SHEET);
      text(c, `${o.maker}用${tool}造的`, PAD, y + s + 44, { size: 34, color: SOFT }); text(c, '原景', s2, y + s + 44, { size: 34, color: SOFT });
      text(c, o.wall[o.target].name, W / 2, 800, { size: 116, face: SERIF, bold: true, align: 'center' });
      const top = 930, row = 110;
      round(c, PAD, top, W - PAD * 2, o.lines.length * row + 50, 16); c.fillStyle = SHEET; c.fill();
      o.lines.forEach((l, i) => {
        const y = top + 25 + row * (i + 0.5);
        text(c, l.hit ? '✓' : '✗', PAD + 60, y, { size: 52, bold: true, align: 'center', color: l.hit ? GOOD : BAD });
        text(c, l.text, PAD + 120, y, { size: 44, max: W - PAD * 2 - 160 });
      });
      const all = o.lines.length, hit = o.lines.filter(l => l.hit).length;
      text(c, hit === all ? '都认出来了' : hit ? `${all} 席里 ${hit} 席认出来了` : '谁也没认出来', W / 2, 1310, { size: 56, face: SERIF, bold: true, align: 'center' });
      if (o.lean) text(c, `极简挑战　只用 ${o.lean.used} 件　${'★'.repeat(o.lean.stars)}${'☆'.repeat(3 - o.lean.stars)}`, W / 2, 1400, { size: 46, bold: true, align: 'center' });
      text(c, o.lean ? `标准 ${o.lean.par} 件，你能用更少吗？` : '用手边的材料造一幅景，让别人认出来', W / 2, 1480, { size: 34, align: 'center', color: SOFT });
      return canvas;
    }
    const s = 440, cell = 226, gap = 36, x0 = (W - cell * 3 - gap * 2) / 2;
    const code = o.link && G.qr.make(o.link);
    piece(c, o.tool, o.data, code ? PAD : (W - s) / 2, 136, s);
    if (code) mark(c, code, (s + W) / 2, 136, s);
    text(c, o.lean ? `只用 ${o.lean.used} 件${tool}，造的是哪幅景？` : `这件${tool}作品，造的是哪幅景？`, W / 2, 634, { size: 46, face: SERIF, bold: true, align: 'center' });
    o.wall.forEach((v, i) => {
      const x = x0 + i % 3 * (cell + gap), y = 690 + Math.floor(i / 3) * (cell + 50);
      shapes(c, G.scenes.shapes(v), x, y, cell, SHEET);
      tag(c, G.rules.coord(i), v.name, x, y + cell + 24, 27, cell);
    });
    text(c, code ? '扫码猜，或者回一个坐标' : '回一个坐标就行', W / 2, 1560, { size: 32, align: 'center', color: SOFT });
    return canvas;
  }
  G.card = { W, H, paint };
})(globalThis);
