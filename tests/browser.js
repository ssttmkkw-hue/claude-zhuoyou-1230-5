/* 真实浏览器自测，无第三方依赖：node tests/browser.js [截图目录]
   可用 CHROME 指定浏览器路径。页面挂在 /sub/game/ 下，模拟 GitHub Pages 项目子路径。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..'), BASE = '/sub/game/', SHOTS = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const requests = [];
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(ROOT, p.slice(BASE.length) || 'index.html');
  const ok = p.startsWith(BASE) && f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile();
  requests.push([p, ok]);
  r.writeHead(ok ? 200 : 404, { 'content-type': TYPES[path.extname(f)] || 'text/plain' });
  r.end(ok ? fs.readFileSync(f) : '');
});

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}${BASE}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jg-'));
  const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    const pf = path.join(dir, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await sleep(100);
    await sleep(100);
    const port = fs.readFileSync(pf, 'utf8').split('\n')[0];
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const wait = new Map(), problems = [], external = [];
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); }
      if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') problems.push(d.params.entry.text);
      if (d.method === 'Network.requestWillBeSent' && !d.params.request.url.startsWith(url)) external.push(d.params.request.url);
    };
    const send = (method, params = {}) => new Promise((a, b) => { wait.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params })); });
    const js = async e => {
      const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(e + '\n' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    };
    const touch = (type, ...p) => send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y, i = 0]) => ({ x, y, id: i })) });
    const at = async sel => {
      const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
      assert.ok(p, '找不到 ' + sel); return p;
    };
    const tap = async sel => { const p = await at(sel); await touch('touchStart', p); await touch('touchEnd'); await sleep(40); };
    const drag = async (from, to, cancel) => {
      const a = await at(from), b = typeof to === 'string' ? await at(to) : to;
      await touch('touchStart', a);
      for (const k of [.2, .6, 1]) await touch('touchMove', [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      await touch(cancel ? 'touchCancel' : 'touchEnd'); await sleep(90);
    };
    const saved = () => js(`JSON.parse(localStorage.getItem('jiuge-zaojing:session'))`);
    const cells = async () => (await saved()).cells.map(c => c === null ? '.' : c).join('');
    const load = async () => { await send('Page.navigate', { url }); await sleep(350); };
    const key = async (k, code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, text: k === 'Enter' ? '\r' : undefined }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(30); };
    let shotSize = '';
    const shot = async n => { if (!SHOTS) return; await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${shotSize}-${n}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); };
    /* 可见按钮至少 44×44、不出横向边界、同层按钮互不重叠。 */
    const layout = async (name, noScroll) => {
      const r = await js(`(()=>{const top=document.querySelector('dialog[open]')||document.getElementById('app');
        const b=[...top.querySelectorAll('button')].map(e=>[e.getBoundingClientRect(),e.textContent.trim()||e.getAttribute('aria-label')]);
        const bad=b.filter(([r])=>r.width<44||r.height<44||r.left<0||r.right>innerWidth+.5).map(x=>x[1]);
        for(let i=0;i<b.length;i++)for(let j=0;j<i;j++){const p=b[i][0],q=b[j][0];if(p.left<q.right-.5&&q.left<p.right-.5&&p.top<q.bottom-.5&&q.top<p.bottom-.5)bad.push(b[i][1]+' 压住 '+b[j][1])}
        const d=document.documentElement;return{bad,x:Math.max(d.scrollWidth-innerWidth,top.scrollWidth-top.clientWidth),y:d.scrollHeight-innerHeight}})()`);
      assert.deepEqual(r.bad, [], name); assert.ok(r.x <= 0, name + ' 横向滚动 ' + r.x);
      if (noScroll) assert.ok(r.y <= 0, name + ' 纵向超出 ' + r.y);
    };
    for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(d + '.enable');
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const done = m => console.log('  ✔ ' + m);

    for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
      shotSize = `${w}x${h}`; console.log(shotSize);
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await load(); await js('localStorage.clear()'); await load();
      await layout('首页'); await shot('home');
      await sleep(400); await tap('[data-act=start]'); await sleep(450);
      await layout('编辑台', true); done('编辑台一屏放下，热区达标且不重叠');

      await tap('[data-cell="0"]'); assert.equal(await cells(), '.........');
      assert.match(await js(`document.getElementById('toast').textContent`), /先在下面选/);
      await tap('[data-tool="2"]'); await tap('[data-cell="0"]'); await tap('[data-cell="1"]'); assert.equal(await cells(), '22.......');
      await tap('[data-tool="2"]'); await tap('[data-cell="2"]'); assert.equal(await cells(), '22.......'); done('点选落位；再点一次取消选砖');
      await drag('[data-tool="5"]', '[data-cell="4"]'); assert.equal(await cells(), '22..5....');
      await drag('[data-cell="4"]', '[data-cell="0"]'); assert.equal(await cells(), '52..2....'); done('拖砖落位、格间互换');
      const s1 = (await saved()).seq;
      await drag('[data-tool="3"]', [4, 4]); await drag('[data-tool="3"]', '[data-cell="8"]', true); await drag('[data-cell="0"]', [4, 4]);
      assert.equal((await saved()).seq, s1); assert.equal(await js(`document.querySelectorAll('.ghost,.over').length`), 0); done('拖到格外松手、系统打断都不改局面');
      const a = await at('[data-tool="3"]'), b = await at('[data-cell="6"]'), c = await at('[data-cell="8"]');
      await touch('touchStart', a); await touch('touchMove', b); await touch('touchStart', b, [...c, 1]); await touch('touchEnd', b); await touch('touchEnd'); await sleep(90);
      assert.equal(await cells(), '52..2.3..'); done('拖拽中第二根手指不误放');
      await tap('[data-tool=erase]'); await tap('[data-cell="6"]'); assert.equal(await cells(), '52..2....');
      await tap('[data-act=clear]'); assert.equal(await cells(), '.........');
      await tap('[data-act=undo]'); assert.equal(await cells(), '52..2....'); done('拆砖、清空、撤销');

      await tap('.seal'); assert.equal(await js(`!!document.querySelector('#ask[open]')`), false); done('未满九格不能完成');
      await tap('.target'); await layout('放大'); await shot('zoom');
      await tap('[data-wall=all]'); await layout('图墙'); await shot('wall');
      await tap('.card:nth-child(9)'); assert.ok(await js(`document.querySelector('#wall h2').textContent.includes('沙丘驼影')`));
      await tap('[data-wall=close]'); done('图墙展开、放大、收起');

      const before = await saved(); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450);
      assert.deepEqual(await saved(), before); assert.equal(await js(`document.querySelectorAll('.cell .brick').length`), 3); done('刷新后续上，撤销记录还在');

      for (let k = 0; k < 5; k++) {
        const ideal = ['222515000', '222333300', '111133141', '000050131', '111111222', '333313343', '114111500', '444111313', '444434252'][(await saved()).bag[k]];
        for (let i = 0; i < 9; i++) {
          if (!(await js(`document.querySelector('[data-tool="${ideal[i]}"]').getAttribute('aria-pressed')==='true'`))) await tap(`[data-tool="${ideal[i]}"]`);
          await tap(`[data-cell="${i}"]`);
        }
        assert.equal(await cells(), ideal);
        if (!k) await shot('build');
        await tap('.seal'); await layout('确认');
        if (!k) { await shot('ask'); await tap('[data-no]'); assert.equal((await saved()).phase, 'build'); await tap('.seal'); }
        const y = await at('[data-yes]');
        await touch('touchStart', y); await touch('touchEnd'); await touch('touchStart', y); await touch('touchEnd'); await sleep(450);
        assert.equal((await saved()).phase, 'compare'); assert.equal((await saved()).works.length, k + 1);
        if (!k) { await layout('对照', true); await shot('compare'); }
        const n = await at('[data-act=next]');
        for (let z = 0; z < 3; z++) { await touch('touchStart', n); await touch('touchEnd'); } await sleep(450);
        assert.equal((await saved()).phase, k < 4 ? 'build' : 'end');
      }
      await layout('作品回看'); await shot('end'); done('取消封存、连点只算一次、五件走到回看');
      const old = await saved();
      await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await tap('[data-act=again]'); await sleep(450); let now = await saved();
      assert.deepEqual([now.seed, now.bag, now.works.length], [old.seed, old.bag, 0]);
      await tap('[data-act=home]'); await sleep(450); await tap('[data-act=restart]'); await layout('重开确认');
      await tap('[data-no]'); assert.equal((await saved()).seed, old.seed);
      await tap('[data-act=restart]'); await tap('[data-yes]'); await sleep(450); assert.notEqual((await saved()).seed, old.seed);
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); done('断网后同坐标重造、换题重开');
    }

    console.log('其他');
    await js(`document.querySelector('[data-tool="1"]').focus()`); await key('Enter', 13);
    await js(`document.querySelector('[data-cell="0"]').focus()`); await key('ArrowRight', 39); await key('ArrowDown', 40); await key('Enter', 13);
    assert.equal(await cells(), '....1....'); assert.equal(await js(`document.activeElement.dataset.cell`), '4'); done('纯键盘可选砖、移动、落位，焦点不丢');
    await js(`localStorage.setItem('jiuge-zaojing:session','{坏')`); await load(); assert.ok(await js(`!!document.querySelector('[data-act=start]')`)); done('坏存档回到新开局');
    const script = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('no')}})` });
    await load(); assert.match(await js(`document.getElementById('toast').textContent`), /无法续玩/);
    await sleep(400); await tap('[data-act=start]'); await sleep(450); await tap('[data-tool="2"]'); await tap('[data-cell="0"]');
    assert.equal(await js(`document.querySelectorAll('.cell .brick').length`), 1); done('存储不可用时有提示，仍能玩');
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier });
    assert.deepEqual(problems, []); assert.deepEqual(external, []); assert.deepEqual(requests.filter(r => !r[1]), []); done('控制台无错，无外部请求，无 404');
  } finally {
    if (ws) ws.close();
    chrome.kill(); server.close(); await sleep(300);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
