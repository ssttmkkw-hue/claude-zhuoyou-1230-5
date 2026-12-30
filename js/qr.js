/* 二维码：把一段网址变成黑白方格，全在本机算。字节模式，中等纠错（约一成半污损仍能扫），版本 1–10。
   按 ISO/IEC 18004 的公开规则编写，只做这里用得到的部分。太长放不下时返回 null。 */
(function (root) {
  'use strict';
  const G = (root.JG = root.JG || {});
  /* 各版本中等纠错：每块纠错字节数、[块数, 每块数据字节数]……、校正图形的中心坐标。 */
  const PLAN = [
    [10, [[1, 16]], []], [16, [[1, 28]], [6, 18]], [26, [[1, 44]], [6, 22]], [18, [[2, 32]], [6, 26]], [24, [[2, 43]], [6, 30]],
    [16, [[4, 27]], [6, 34]], [18, [[4, 31]], [6, 22, 38]], [22, [[2, 38], [2, 39]], [6, 24, 42]], [22, [[3, 36], [2, 37]], [6, 26, 46]], [26, [[4, 43], [1, 44]], [6, 28, 50]]
  ];
  const LEVEL_M = 0;

  /* GF(256)，本原多项式 0x11d。 */
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  /* 里德-所罗门余式。 */
  function check(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) { const next = gen.concat(0); gen.forEach((g, k) => { next[k + 1] ^= mul(g, EXP[i]); }); gen = next; }
    const rest = data.concat(Array(n).fill(0));
    data.forEach((_, i) => { const f = rest[i]; if (f) gen.forEach((g, k) => { rest[i + k] ^= mul(g, f); }); });
    return rest.slice(data.length);
  }

  /* 数据字节分块、算纠错、再交错排成一串。 */
  function codewords(bytes, version) {
    const [ecc, groups] = PLAN[version - 1], room = groups.reduce((t, [n, k]) => t + n * k, 0), bits = [];
    const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push(v >>> i & 1); };
    put(4, 4); put(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(b => put(b, 8));
    if (bits.length > room * 8) return null;
    put(0, Math.min(4, room * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const all = [];
    for (let i = 0; i < bits.length; i += 8) all.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let k = 0; all.length < room; k++) all.push(k % 2 ? 0x11 : 0xec);
    const blocks = [];
    let at = 0;
    groups.forEach(([n, k]) => { for (let i = 0; i < n; i++) { blocks.push(all.slice(at, at + k)); at += k; } });
    const weave = list => Array.from({ length: Math.max(...list.map(b => b.length)) }, (_, i) => list.filter(b => i < b.length).map(b => b[i])).flat();
    return weave(blocks).concat(weave(blocks.map(b => check(b, ecc))));
  }

  /* 带校验的小字段：格式信息与版本信息都是“数据左移，再接上除法余数”。 */
  function tagged(value, poly, n) {
    const top = 31 - Math.clz32(poly);
    let r = value << n;
    for (let i = 31 - Math.clz32(r || 1); i >= top; i--) if (r >>> i & 1) r ^= poly << i - top;
    return value << n | r;
  }
  const MASKS = [
    (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => r * c % 2 + r * c % 3 === 0,
    (r, c) => (r * c % 2 + r * c % 3) % 2 === 0, (r, c) => ((r + c) % 2 + r * c % 3) % 2 === 0
  ];

  /* 固定图形：三个定位角、校正点、定时线，以及给格式与版本信息留的位置。值为 null 的格子留给数据。 */
  function frame(version) {
    const n = version * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(null)), centers = PLAN[version - 1][2];
    const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) m[r][c] = v; };
    const ring = (r, c, reach, dark) => { for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) set(r + y, c + x, dark(Math.max(Math.abs(x), Math.abs(y)))); };
    centers.forEach(r => centers.forEach(c => { if (!((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6))) ring(r, c, 2, d => d !== 1); }));
    for (let i = 0; i < n; i++) if (m[6][i] === null) m[6][i] = i % 2 === 0;
    for (let i = 0; i < n; i++) if (m[i][6] === null) m[i][6] = i % 2 === 0;
    [[3, 3], [3, n - 4], [n - 4, 3]].forEach(([r, c]) => ring(r, c, 4, d => d !== 2 && d !== 4));
    for (let i = 0; i < 9; i++) { if (m[8][i] === null) m[8][i] = false; if (m[i][8] === null) m[i][8] = false; }
    for (let i = 0; i < 8; i++) { m[8][n - 1 - i] = false; m[n - 1 - i][8] = false; }
    m[n - 8][8] = true;
    if (version >= 7) { const v = tagged(version, 0x1f25, 12); for (let i = 0; i < 18; i++) { const on = !!(v >>> i & 1), a = Math.floor(i / 3), b = n - 11 + i % 3; m[a][b] = on; m[b][a] = on; } }
    return m;
  }
  function stamp(m, mask) {
    const n = m.length, v = tagged(LEVEL_M << 3 | mask, 0x537, 10) ^ 0x5412, on = i => !!(v >>> i & 1);
    for (let i = 0; i < 6; i++) { m[i][8] = on(i); m[8][5 - i] = on(9 + i); }
    m[7][8] = on(6); m[8][8] = on(7); m[8][7] = on(8);
    for (let i = 0; i < 8; i++) m[8][n - 1 - i] = on(i);
    for (let i = 8; i < 15; i++) m[n - 15 + i][8] = on(i);
  }
  /* 难看程度：长条、整块、像定位角的花纹、黑白失衡。取最低的一种遮罩，扫起来最稳。 */
  function penalty(m) {
    const n = m.length, lines = m.concat(m.map((_, c) => m.map(r => r[c])));
    let p = 0, dark = 0;
    lines.forEach(l => {
      const s = l.map(v => (v ? 1 : 0)).join('');
      (s.match(/0{5,}|1{5,}/g) || []).forEach(run => { p += run.length - 2; });
      for (let i = 0; i + 11 <= n; i++) if (s.startsWith('10111010000', i) || s.startsWith('00001011101', i)) p += 40;
    });
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (m[r][c]) dark++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
    return p + 10 * Math.floor(Math.abs(dark * 20 / (n * n) - 10));
  }

  /* 返回方阵，每格 true 是黑。四周还要留四格白边，由画的人负责。 */
  function make(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    let version = 1, words = null;
    for (; version <= PLAN.length; version++) if ((words = codewords(bytes, version))) break;
    if (!words) return null;
    const base = frame(version), n = base.length, bit = i => (i < words.length * 8 ? words[i >> 3] >>> 7 - i % 8 & 1 : 0);
    let best = null;
    MASKS.forEach((flip, k) => {
      const m = base.map(r => r.slice());
      let i = 0, up = true;
      /* 从右下角起，两列一组上下来回铺，跳过竖着的定时线。 */
      for (let right = n - 1; right > 0; right -= 2) {
        if (right === 6) right--;
        for (let s = 0; s < n; s++) { const r = up ? n - 1 - s : s; [right, right - 1].forEach(c => { if (base[r][c] === null) m[r][c] = !!(bit(i++) ^ (flip(r, c) ? 1 : 0)); }); }
        up = !up;
      }
      stamp(m, k);
      const p = penalty(m);
      if (!best || p < best.p) best = { m, p };
    });
    return best.m;
  }
  G.qr = { make };
})(globalThis);
