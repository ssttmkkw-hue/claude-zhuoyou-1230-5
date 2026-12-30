/* 第一次拿到某种材料时，在台面上循环演一遍怎么摆。盖在台面上但不挡手：点按直接穿过去，动手就消失。
   只是示意动画，不碰草稿，也不提目标图。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, partShape } = G.tools;
  const LOOP = 5;            // 一遍几秒

  const n2 = v => +v.toFixed(3);
  /* 某属性按时间表变化。marks：[[时刻 0–1, 值]]，步进或平滑。 */
  const anim = (attr, marks, step) => {
    const m = marks[0][0] ? [[0, marks[0][1]], ...marks] : marks, all = !step && m[m.length - 1][0] < 1 ? [...m, [1, m[m.length - 1][1]]] : m;
    return `<animate attributeName="${attr}" dur="${LOOP}s" repeatCount="indefinite" calcMode="${step ? 'discrete' : 'linear'}" keyTimes="${all.map(x => n2(x[0])).join(';')}" values="${all.map(x => x[1]).join(';')}"/>`;
  };
  const seen = (body, from, to = 1) => `<g opacity="1">${anim('opacity', [[0, 0], [from, 1], ...(to < 1 ? [[to, 0]] : [])], true)}${body}</g>`;
  const slide = (body, marks) => `<g>${body}<animateTransform attributeName="transform" type="translate" dur="${LOOP}s" repeatCount="indefinite" calcMode="linear" keyTimes="${marks.map(m => n2(m[0])).join(';')}" values="${marks.map(m => `${m[1]} ${m[2]}`).join(';')}"/></g>`;
  /* 手指：一个半透明圆点，按下时变实。path：[[时刻, x, y]]，press：[[起, 止]]。 */
  const finger = (path, press) => `<circle class="demo-finger" r="6" cx="${path[0][1]}" cy="${path[0][2]}" opacity=".35">${anim('cx', path.map(p => [p[0], p[1]]))}${anim('cy', path.map(p => [p[0], p[2]]))}${anim('opacity', [[0, 0.35], ...press.flatMap(([a, b]) => [[a, 0.85], [b, 0.35]])], true)}</circle>`;
  const dot = (x, y) => `<circle class="knot k0" cx="${x}" cy="${y}" r="3.4"/>`;
  const rope = p => `<polyline points="${p.join(' ')}" fill="none" stroke="#2f4a86" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const part = (kind, x, y, r = 0) => G.shape.draw([partShape(kind, { x, y, r })], '').replace(/<\/?svg[^>]*>/g, '');

  const SHOW = {
    brick() {
      const at = [[17, 50], [50, 50], [83, 50]], tile = (c, x, y) => `<rect x="${x - 14}" y="${y - 14}" width="28" height="28" rx="2" fill="${G.scenes.COLORS[c]}"/>`;
      const grid = [17, 50, 83].flatMap(y => [17, 50, 83].map(x => `<rect x="${x - 14}" y="${y - 14}" width="28" height="28" rx="2" fill="#35504b" opacity=".25"/>`)).join('');
      return grid + seen(tile(2, 17, 17), 0.3) + at.map(([x, y], i) => seen(tile(0, x, y), 0.62 + i * 0.08)).join('') +
        finger([[0, 50, 96], [0.12, 50, 96], [0.28, 17, 17], [0.36, 17, 17], [0.48, 30, 96], [0.6, 17, 50], [0.8, 83, 50]], [[0.08, 0.14], [0.27, 0.34], [0.46, 0.5], [0.6, 0.82]]);
    },
    cord() {
      const p = [[18, 76], [34, 34], [66, 34], [82, 76]], t = [0.1, 0.24, 0.38, 0.52], up = [34, 14];
      return seen(rope([p[0], p[1]]), t[1], t[2]) + seen(rope(p.slice(0, 3)), t[2], t[3]) + seen(rope(p), t[3], 0.74) + seen(rope([p[0], up, p[2], p[3]]), 0.74) +
        p.map((q, i) => (i === 1 ? seen(dot(...q), t[i], 0.74) + seen(dot(...up), 0.74) : seen(dot(...q), t[i]))).join('') +
        finger([[0, ...p[0]], ...p.map((q, i) => [t[i], ...q]), [0.64, ...p[1]], [0.74, ...up]], [...t.map(x => [x, x + 0.05]), [0.64, 0.78]]);
    },
    stick() { return turning(TOOLS[2].kinds[0]); },
    block() { return turning(TOOLS[3].kinds[0], part(TOOLS[3].kinds[3], 50, 26)); },
    stamp() {
      const x = [22, 50, 78];
      return x.map((v, i) => `<rect x="${v - 12}" y="14" width="24" height="24" rx="2" class="demo-slot"/>` + seen(`<svg x="${v - 11}" y="15" width="22" height="22" viewBox="0 0 100 100">${G.shape.draw(G.stamps.shapes([0, 5, 12][i]), '').replace(/<\/?svg[^>]*>/g, '')}</svg>`, 0.2 + i * 0.2)).join('') +
        `<g>${x.map((v, i) => `<svg x="${v - 9}" y="58" width="18" height="18" viewBox="0 0 100 100">${G.shape.draw(G.stamps.shapes([0, 5, 12][i]), '').replace(/<\/?svg[^>]*>/g, '')}</svg>`).join('')}</g>` +
        finger(x.map((v, i) => [i ? 0.2 + i * 0.2 : 0, v, 68]).concat([[0.7, 78, 68]]), x.map((_, i) => [0.18 + i * 0.2, 0.26 + i * 0.2]));
    }
  };
  /* 从下面拖上来放下，再按住黄圆钮转一转。 */
  function turning(kind, extra = '') {
    const spin = `<g>${part(kind, 50, 56)}<line class="stem" x1="50" y1="52" x2="50" y2="38"/><circle class="spin" cx="50" cy="36" r="5"/><animateTransform attributeName="transform" type="rotate" dur="${LOOP}s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.55;.75;1" values="0 50 56;0 50 56;45 50 56;45 50 56"/></g>`;
    return slide(seen(part(kind, 50, 56), 0.05, 0.4), [[0, 0, 38], [0.1, 0, 38], [0.32, 0, 0], [1, 0, 0]]) + seen(spin, 0.4) + (extra && seen(extra, 0.86)) +
      finger([[0, 50, 94], [0.1, 50, 94], [0.32, 50, 56], [0.4, 50, 56], [0.52, 50, 36], [0.57, 50, 36], [0.65, 58, 38], [0.75, 64, 42]], [[0.08, 0.36], [0.54, 0.78]]);
  }
  const SAY = {
    brick: '先选砖，再点格子；按住划过去连填', cord: '点四下成一条绳，圆点随时能拖', stick: '拖上来放下，绕黄圆钮转角度',
    block: '拖上来放下，能转也能叠', stamp: '点三枚盖上，再点一次取下'
  };
  /* still 时不动，只留说明。 */
  function html(tool, still) {
    const k = TOOLS[tool].key, body = SHOW[k]();
    return `<div class="demo" data-demo="${k}"><svg viewBox="${k === 'stamp' ? '8 11 84 68' : '0 0 100 100'}" aria-hidden="true">${still ? body.replace(/<animate(Transform)?[^>]*\/>/g, '') : body}</svg><p>${SAY[k]}</p></div>`;
  }
  G.demo = { html, SAY };
})(globalThis);
