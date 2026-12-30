/* 把作品数据画成 HTML。只看作品本身，不接触目标与答案。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, BRICKS, STAMPS } = G.tools;

  const brick = c => `<i class="brick c${c}"><b>${BRICKS[c].mark}</b></i>`;
  function label(tool, d) {
    const t = TOOLS[tool];
    if (t.key === 'brick') return '彩砖作品：' + d.map(c => c === null ? '空' : BRICKS[c].name).join('、');
    if (t.key === 'stamp') return '印章作品：' + d.map(i => STAMPS[i]).join('、');
    if (t.key === 'cord') return `长绳作品：${d.filter(c => c.length).length} 条绳`;
    const tally = {};
    d.forEach((it, i) => { if (it) tally[t.kinds[i].name] = (tally[t.kinds[i].name] || 0) + 1; });
    return `${t.name}作品：` + Object.keys(tally).map(k => `${k} ${tally[k]} 件`).join('、');
  }
  function html(tool, d) {
    const t = TOOLS[tool], a = `role="img" aria-label="${label(tool, d)}"`;
    if (t.key === 'brick') return `<div class="work" ${a}>${d.map(c => c === null ? '<i class="brick"></i>' : brick(c)).join('')}</div>`;
    if (t.key === 'stamp') return `<div class="work prints" ${a}>${d.map(i => `<span>${G.stamps.svg(i)}</span>`).join('')}</div>`;
    return `<div class="work free" ${a}>${G.shape.draw(t.shapes(d), 'plain')}</div>`;
  }
  G.pieces = { brick, html, label };
})(globalThis);
