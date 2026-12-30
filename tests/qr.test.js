/* 二维码：node --test tests/qr.test.js
   指纹是与 npm 的 qrcode 1.5 逐格比对一致、并用 jsQR 读回原文之后记下的，改动编码器时要重新比对。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { createHash } = require('node:crypto');
require('../js/qr.js');
const { make } = globalThis.JG.qr;
const text = len => { let t = 'https://x.io/#p='; while (t.length < len) t += 'abcXYZ019-_'[(t.length * 7 + len) % 11]; return t.slice(0, len); };
const flat = m => m.map(r => r.map(v => (v ? 1 : 0)).join('')).join('\n');

test('二维码：一到二百一十三个字节都编得出，方阵与核对过的一致，再长就不画', () => {
  const h = createHash('sha256'), sizes = new Set();
  for (let len = 1; len <= 213; len++) { const m = make(text(len)); assert.ok(m.every(r => r.length === m.length && r.every(v => typeof v === 'boolean'))); sizes.add(m.length); h.update(flat(m)); }
  assert.deepEqual([...sizes], [21, 25, 29, 33, 37, 41, 45, 49, 53, 57]); assert.equal(h.digest('hex'), 'f1ff5a06355ad7c3b27252226df0f9b551499a4c8d54bdeda339987bc7d6ea16');
  assert.equal(make(text(214)), null);
});

test('线上网址加最长的谜面放得下，每格在卡片上不小于六个像素', () => {
  const m = make('https://ssttmkkw-hue.github.io/claude-zhuoyou-1230-5/#p=' + 'A'.repeat(80)); assert.ok(m.length <= 53); assert.ok(Math.floor(400 / (m.length + 8)) >= 6);
});
