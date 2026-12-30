/* 把比对结果说成人话：这件作品哪样东西描出来了、哪样还没有、先改哪一格。
   只读作品与公开的原景，分数全来自 features.js，这里不另算输赢。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  const { features: F, parts, tools, pieces } = G;
  const BRICK = 0, STAMP = 4;
  const SEEN = 0.5, UNSEEN = 0.42;       // 描到五成算出来了，不到四成二算没有
  const LEAST = 0.05;                    // 太小的东西不提：分量不到看得见部分的这么多
  const weightOf = (eye, z) => (eye ? eye.zones[z] : 1);

  /* 原景里每样东西描到几成，按分量排好。eye 看不见的地方不算。 */
  function covers(tool, data, scene, eye) {
    const map = new Map(); let sum = 0;
    F.detail(tool, data, scene).want.forEach(p => {
      const w = p.w * weightOf(eye, p.z); if (!w) return;
      sum += w;
      const name = parts.at(scene, p.x, p.y); if (!name) return;
      const e = map.get(name) || { name, w: 0, got: 0 }; e.w += w; e.got += p.got * w; map.set(name, e);
    });
    return [...map.values()].filter(e => e.w >= sum * LEAST).map(e => ({ name: e.name, w: e.w / sum, cover: e.got / e.w })).sort((a, b) => b.w - a.w);
  }
  /* 最该改的一格：丢分最多的那格，以及主要是缺了还是多了。彩砖与印章另说。 */
  function worst(tool, data, scene, eye) {
    const d = F.detail(tool, data, scene), loss = d.lack.map((v, z) => (v + d.stray[z]) * weightOf(eye, z)), zone = loss.indexOf(Math.max(...loss));
    const inside = new Map(); d.want.filter(p => p.z === zone).forEach(p => { const n = parts.at(scene, p.x, p.y); if (n) inside.set(n, (inside.get(n) || 0) + p.w * (1 - p.got)); });
    const miss = [...inside].sort((a, b) => b[1] - a[1])[0];
    return { zone, loss: loss[zone], stray: d.stray[zone] > d.lack[zone], part: miss ? miss[0] : null };
  }
  const nearest = m => F.RGB.map((v, k) => k).sort((a, b) => F.apart(F.RGB[a], m) - F.apart(F.RGB[b], m))[0];
  /* 颜色都贴近原画了还认错：换哪一格，能和认错的那幅拉开。 */
  function apartBy(data, scene, eye, rival) {
    const gap = d => F.compare(BRICK, d, scene, eye).score - F.compare(BRICK, d, rival, eye).score, now = gap(data);
    const best = data.flatMap((c, z) => tools.BRICKS.map((_, to) => ({ z, to, gain: to === c || !weightOf(eye, z) ? 0 : gap(data.map((v, i) => (i === z ? to : v))) - now }))).sort((a, b) => b.gain - a.gain)[0];
    return best.gain > 0.005 ? `${pieces.PLACES[best.z]}格换成${tools.BRICKS[best.to].name}，能和${rival.name}拉开。` : null;
  }
  function bricks(data, scene, eye, rival) {
    const mean = F.ofScene(scene).mean;
    const list = mean.map((m, z) => { const to = nearest(m); return { z, to, gain: (F.apart(F.RGB[data[z]], m) - F.apart(F.RGB[to], m)) * weightOf(eye, z) }; }).filter(x => x.gain > 0.04).sort((a, b) => b.gain - a.gain).slice(0, 2);
    return list.length ? list.map(x => `${pieces.PLACES[x.z]}格换成${tools.BRICKS[x.to].name}`).join('，') + '，会更像。' : (rival && apartBy(data, scene, eye, rival)) || '颜色已经是最接近的，只是这几格和别的图太像。';
  }
  function stamps(data, scene, eye) {
    const own = scene.things.split(' '), rate = t => (eye ? eye.things(t) : 1);
    const lack = own.filter(t => { const i = tools.STAMPS.indexOf(t); return tools.TRAY.includes(i) && !data.includes(i); }).sort((a, b) => rate(b) - rate(a)), spare = data.map(i => tools.STAMPS[i]).filter(t => !own.includes(t)).sort((a, b) => rate(b) - rate(a));
    if (!lack.length) return spare.length ? `章都盖对了，多出来的${spare.join('、')}让它犹豫。` : '章都盖对了，只是别的图也有这几样。';
    return spare.length ? `把${spare[0]}换成${lack[0]}，会更像。` : `画里还有${lack.slice(0, 2).join('、')}，换上试试。`;
  }
  /* 一句可以照着改的话。scene 是想让人认出的那幅，eye 是谁的眼光，不给就按整幅；rival 是它认成的那幅，只有彩砖用得上。 */
  function advice(tool, data, scene, eye, rival) {
    if (tool === BRICK) return bricks(data, scene, eye, rival);
    if (tool === STAMP) return stamps(data, scene, eye);
    const list = covers(tool, data, scene, eye), good = list.filter(e => e.cover >= SEEN)[0], lack = list.filter(e => e.cover < UNSEEN).sort((a, b) => b.w * (1 - b.cover) - a.w * (1 - a.cover))[0];
    const w = worst(tool, data, scene, eye), place = pieces.PLACES[w.zone] + '格';
    if (lack) return good ? `${good.name}出来了，${lack.name}还没有。` : `${lack.name}还没有，先把它造出来。`;
    if (w.stray) return `${good ? good.name + '出来了，' : ''}${place}有摆偏或多出来的东西。`;
    return `${good ? good.name + '出来了，' : ''}${w.part && !(good && good.name === w.part) ? `${place}的${w.part}` : place}再对准一些。`;
  }
  /* 它把作品的哪儿当成了 scene 的什么：某一格里描得最到位的那样东西。 */
  function like(tool, data, scene, zone) {
    if (tool === BRICK) return `${pieces.PLACES[zone]}格的${tools.BRICKS[data[zone]].name}`;
    const map = new Map(); F.detail(tool, data, scene).want.filter(p => p.z === zone).forEach(p => { const n = parts.at(scene, p.x, p.y); if (n) map.set(n, (map.get(n) || 0) + p.got * p.w); });
    const best = [...map].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] > 0 ? best[0] : null;
  }
  G.words = { covers, worst, advice, like };
})(globalThis);
