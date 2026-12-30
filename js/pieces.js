/* 把作品数据画成 HTML。只看作品本身，不接触目标与答案。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { TOOLS, BRICKS, STAMPS } = G.tools;

  const brick = c => `<i class="brick c${c}"><b>${BRICKS[c].mark}</b></i>`;
  const PLACES = ['左上', '上中', '右上', '左中', '正中', '右中', '左下', '下中', '右下'];
  const third = v => Math.max(0, Math.min(2, Math.floor(v * 3 / 100)));
  const place = (x, y) => PLACES[third(x) + 3 * third(y)];
  /* 木棍与长板的朝向。y 轴向下，所以正角度是往右下倒。 */
  const lean = r => (r < 15 || r > 165 ? '横放' : r > 75 && r < 105 ? '竖放' : r < 90 ? '左高右低' : '左低右高');
  /* 长条零件在零度时的朝向，别的零件不报朝向。 */
  const long = kind => (kind.line || kind.name === '长板' ? 0 : kind.name === '短柱' ? 90 : null);
  /* 念给读屏的描述，与眼睛看到的同样多：放了什么、在哪儿、什么朝向。 */
  function label(tool, d) {
    const t = TOOLS[tool];
    if (t.key === 'brick') return '彩砖作品：' + d.map(c => c === null ? '空' : BRICKS[c].name).join('、');
    if (t.key === 'stamp') return '印章作品：' + d.map(i => STAMPS[i]).join('、');
    if (t.key === 'cord') return '长绳作品：' + (d.map((c, i) => c.length && `${G.tools.CORD_NAMES[i]}${G.tools.isBent(c) ? '弯成弧线，' : ''}依次经过${c.map(p => place(p[0], p[1])).filter((p, k, a) => p !== a[k - 1]).join('、')}`).filter(Boolean).join('；') || '空');
    return `${t.name}作品：` + (d.map((it, i) => it && `${G.tools.formOf(t.kinds[i], it).name}在${place(it.x, it.y)}${long(t.kinds[i]) === null ? '' : lean((it.r + long(t.kinds[i])) % 180)}`).filter(Boolean).join('、') || '空');
  }
  function html(tool, d) {
    const t = TOOLS[tool], a = `role="img" aria-label="${label(tool, d)}"`;
    if (t.key === 'brick') return `<div class="work" ${a}>${d.map(c => c === null ? '<i class="brick"></i>' : brick(c)).join('')}</div>`;
    if (t.key === 'stamp') return `<div class="work prints" ${a}>${d.map(i => `<span>${G.stamps.svg(i)}</span>`).join('')}</div>`;
    return `<div class="work free" ${a}>${G.shape.draw(t.shapes(d), 'plain')}</div>`;
  }
  G.pieces = { PLACES, brick, html, label };
})(globalThis);
