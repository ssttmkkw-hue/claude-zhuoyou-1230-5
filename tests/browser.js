/* 真实浏览器自测，无第三方依赖：node tests/browser.js [截图目录]
   可用 CHROME 指定浏览器路径。ONLY=320 只跑一档视口加末段，ONLY=wide 只跑宽屏加末段，ONLY=team 只跑合作、限时与卡片加末段，ONLY=link 只跑谜面链接与每日同题加末段，ONLY=lean 只跑极简挑战加末段，ONLY=duel 只跑同题对决加末段，ONLY=其他 只跑末段。页面挂在 /sub/game/ 下，模拟 GitHub Pages 项目子路径。 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..'), BASE = '/sub/game/', SHOTS = process.argv[2], ONLY = process.env.ONLY;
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
    /* 端口文件写好时调试口未必已经在听，页面也可能还没建好：一直试到拿到页面为止。 */
    let page;
    for (let i = 0; i < 150 && !page; i++) {
      await sleep(100);
      try { const port = fs.readFileSync(pf, 'utf8').split('\n')[0]; page = (await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(2000) })).json()).find(t => t.type === 'page'); } catch (e) { /* 再等 */ }
    }
    assert.ok(page, '浏览器没有起来');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0, loads = 0; const loaded = [], wait = new Map(), problems = [], external = [];
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); }
      if (d.method === 'Page.loadEventFired') { loads++; loaded.splice(0).forEach(f => f()); }
      if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') problems.push(d.params.entry.text);
      if (d.method === 'Network.requestWillBeSent' && !/^(data|blob):/.test(d.params.request.url) && !d.params.request.url.startsWith(url)) external.push(d.params.request.url);
    };
    /* 浏览器中途没了就立刻报错，不要一直等下去。 */
    let gone = null;
    const lost = why => { gone = gone || new Error('浏览器中途退出：' + why); for (const [, no] of wait.values()) no(gone); wait.clear(); };
    chrome.on('exit', (code, signal) => lost(signal || code)); ws.onclose = () => lost('连接断开');
    const send = (method, params = {}) => new Promise((yes, no) => {
      if (gone) return no(gone);
      const t = setTimeout(() => { wait.delete(me); no(new Error('一分钟没有回应：' + method)); }, 60000), me = ++id, end = f => v => { clearTimeout(t); f(v); };
      wait.set(me, [end(yes), end(no)]); ws.send(JSON.stringify({ id: me, method, params }));
    });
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
    const saved = () => js(`['',':solo',':day'].map(k=>JSON.parse(localStorage.getItem('jiuge-zaojing:session'+k))).filter(Boolean).sort((a,b)=>b.id-a.id)[0]||null`);   // 对局与练习里较新的一份
    const solo = async v => { await tap('[data-act=solo]'); await tap(`[data-solo="${v}"]`); await sleep(450); };
    const cells = async () => (await saved()).draft.map(c => c === null ? '.' : c).join('');
    /* 等页面真的载完再往下走：机器忙时固定睡几百毫秒不够，指令会落在旧页面里没有回音。只换 # 后面的不会重新载入，不用等。 */
    const go = async o => { const n = loads, r = await send('Page.navigate', o); if (r.loaderId && loads === n) await Promise.race([new Promise(f => loaded.push(f)), sleep(30000)]); };
    const load = async () => { await go({ url }); await sleep(350); };
    const key = async (k, code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, text: k === 'Enter' ? '\r' : undefined }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(30); };
    let shotSize = '';
    const shot = async n => { if (!SHOTS) return; await sleep(200); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${shotSize}-${n}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); };
    /* 可见按钮至少 44×44（揭晓动画位移途中会量出 43.999…，放过这点浮点误差）、不出横向边界、同层按钮互不重叠。 */
    const layout = async (name, noScroll) => {
      const r = await js(`(()=>{const top=document.querySelector('dialog[open]')||document.getElementById('app');
        const b=[...top.querySelectorAll('button')].filter(e=>e.checkVisibility()).map(e=>[e.getBoundingClientRect(),e.textContent.trim()||e.getAttribute('aria-label')]);
        const bad=b.filter(([r])=>r.width<43.99||r.height<43.99||r.left<0||r.right>innerWidth+.5).map(x=>x[1]);
        for(const e of top.querySelectorAll('.row .btn'))if(e.checkVisibility()){const g=document.createRange();g.selectNodeContents(e);const t=g.getBoundingClientRect(),r=e.getBoundingClientRect();if(t.width&&(t.left<r.left||t.right>r.right))bad.push(e.textContent.trim()+' 文字溢出')}
        for(let i=0;i<b.length;i++)for(let j=0;j<i;j++){const p=b[i][0],q=b[j][0];if(p.left<q.right-.5&&q.left<p.right-.5&&p.top<q.bottom-.5&&q.top<p.bottom-.5)bad.push(b[i][1]+' 压住 '+b[j][1])}
        const d=document.documentElement;return{bad,x:Math.max(d.scrollWidth-innerWidth,top.scrollWidth-top.clientWidth),y:d.scrollHeight-innerHeight}})()`);
      assert.deepEqual(r.bad, [], name); assert.ok(r.x <= 0, name + ' 横向滚动 ' + r.x);
      if (noScroll) assert.ok(r.y <= 0, name + ' 纵向超出 ' + r.y);
    };
    for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(d + '.enable');
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    const done = m => console.log('  ✔ ' + m);

    const IDEALS = [['222515000', '222333300', '111133141', '000050131', '111111222', '333313343', '114111500', '444111313', '444434252'],
      ['000013414', '000010111', '111111000', '141313303', '311333222', '444131343', '444111300', '441222222', '322322033'], null];
    require('../js/rng.js'); require('../js/tools.js'); require('../js/rules.js'); require('../js/scenes.js'); require('../js/stamps.js'); require('../js/features.js'); require('../js/drafts.js');
    { const G = globalThis.JG, plan = g => { const w = G.scenes.wallOf(g, null); return w.map(s => G.drafts.of(s, 0, w)[0].join('')); }; IDEALS[2] = plan(3); IDEALS[3] = plan(4); IDEALS[4] = plan(5); }
    const NAMES = [['桥下落日', '沙丘驼影'], ['雪夜小屋', '竹坞人家'], null, ['檐下灯笼', '鲸游晴海'], ['屋脊花猫', '水乡白鹭'], ['月下城堡', '天鹅戴冠']];
    /* 首页的选项在弹层里：打开、点选、核对说明、收起。 */
    const option = async (key, v, note, name) => { await tap('[data-act=options]'); await tap(`[data-${key}="${v}"]`); assert.equal(await js(`document.querySelector('[data-${key}="${v}"]').getAttribute('aria-pressed')`), 'true'); if (note) assert.match(await text('.levelnote'), note); if (name) { await layout(name); await shot('options-' + key); } await tap('#options [data-close]'); };
    /* 多人开局：先在弹层里选几轮，核对列出的材料，再开始。 */
    const room = async (mode, pace, name) => { await tap(`[data-act=${mode}]`); await tap(`#lobby [data-pace="${pace}"]`); assert.equal(await js(`document.querySelectorAll('.kits li').length`), 3); assert.match(await text('#lobby .note'), pace ? /3 轮共/ : /5 轮共/); await layout('多人开局'); if (name) await shot(name); await tap('[data-lobby=start]'); };
    const text = sel => js(`document.querySelector(${JSON.stringify(sel)}).textContent`);
    const draft = async () => (await saved()).draft;
    const near = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2, `落点 ${a} 应在 ${b} 附近`);
    /* 台面上 0–100 的坐标换成屏幕坐标。 */
    const spot = async (x, y) => { const r = await js(`(()=>{const r=document.querySelector('.canvas svg').getBoundingClientRect();return[r.x,r.y,r.width]})()`); return [r[0] + r[2] * x / 100, r[1] + r[2] * y / 100]; };
    const tapAt = async (x, y) => { const p = await spot(x, y); await touch('touchStart', p); await touch('touchEnd'); await sleep(40); };
    const pull = async (from, to, cancel) => { const f = typeof from === 'string' ? await at(from) : await spot(...from), g = await spot(...to);
      await touch('touchStart', f); for (const k of [.3, .7, 1]) await touch('touchMove', [f[0] + (g[0] - f[0]) * k, f[1] + (g[1] - f[1]) * k]); await touch(cancel ? 'touchCancel' : 'touchEnd'); await sleep(90); };
    /* 拖圆钮：转到竖直；取消不算；中途经过别处也不移动零件；撤销一次回到原样。 */
    const knob = () => js(`(()=>{const c=document.querySelector('.spin');return c&&[+c.getAttribute('cx'),+c.getAttribute('cy')]})()`);
    const spinTest = async () => {
      const d = await draft(), k = await knob(), i = 0, c = [d[i].x, d[i].y], len = Math.hypot(k[0] - c[0], k[1] - c[1]), a0 = Math.atan2(k[1] - c[1], k[0] - c[0]);
      const to = deg => { const a = a0 + deg * Math.PI / 180; return [c[0] + len * Math.cos(a), c[1] + len * Math.sin(a)]; };
      const seq = (await saved()).seq; await pull(k, to(60), true); assert.deepEqual(await draft(), d); assert.equal((await saved()).seq, seq);
      await pull(k, to(60)); let n = await draft(); assert.deepEqual([n[i].r, n[i].x, n[i].y], [(d[i].r + 60) % 180, d[i].x, d[i].y]); assert.deepEqual(n.slice(1), d.slice(1)); assert.equal((await saved()).seq, seq + 1);
      near(await knob(), to(60)); await tap('[data-ed=undo]'); assert.deepEqual(await draft(), d);
    };
    /* 长绳的两种状态：放点时点旧点不会变成移点，点起点合拢；改点要先按“改点”，移完就放开；合拢处一起动，弯着合拢没有尖角。做完清空。 */
    const cordStates = async () => {
      const say = () => text('.target .say'), fix = () => text('[data-ed=fix]');
      assert.match(await say(), /点四下/); await tapAt(20, 70); await tapAt(50, 20); await tapAt(20, 70); assert.equal((await draft())[0].length, 2); assert.match(await text('#toast'), /再放一个点/);
      await tapAt(80, 70); assert.match(await say(), /点起点能合拢/); let d = await draft(); await tapAt(50, 20); assert.deepEqual(await draft(), d); assert.match(await text('#toast'), /先按“改点”/); await shot('cord-close');
      await tap('[data-ed=fix]'); assert.equal(await fix(), '接着放'); await tapAt(50, 60); assert.deepEqual(await draft(), d); await tapAt(50, 20); assert.match(await say(), /选中第 2 点/); await tapAt(50, 30); d = await draft(); assert.equal(d[0].length, 3); near(d[0][1], [50, 30]);
      await tap('[data-ed=fix]'); assert.equal(await fix(), '改点'); await tapAt(22, 71); d = await draft(); assert.deepEqual(d[0][3], d[0][0]); assert.equal(d[0].length, 4); await layout('合拢', true);
      await tapAt(20, 70); assert.match(await say(), /选中合拢处/); assert.equal(await fix(), '不选了'); await shot('cord-loop'); await tap('[data-ed=fix]'); assert.equal(await js(`document.querySelectorAll('.knot.sel').length`), 0); await tapAt(60, 90); assert.deepEqual(await draft(), d);
      await pull([20, 70], [30, 80]); d = await draft(); near(d[0][0], [30, 80]); assert.deepEqual(d[0][3], d[0][0]); await tap('[data-ed=bend]'); await sleep(300); assert.match(await text('.live'), /乙.+丙/); await shot('cord-loop-bent');
      await tap('[data-ed=clear]'); await js(`document.querySelector('#toast').textContent=''`);
    };
    /* 辨析训练：六题走完，中途不能改答案，说明里没有空话；最后去造第二幅。 */
    const drillTest = async () => {
      const keep = await js(`JSON.stringify(Object.entries(localStorage).filter(e=>!e[0].includes('prefs')))`), n = await js('JG.drill.LEN');
      for (let k = 0; k < n; k++) {
        assert.match(await text('h1'), new RegExp(`第 ${k + 1} / ${n} 题`)); await layout('辨析出题', true); await tap('[data-drill=next]'); assert.match(await text('h1'), new RegExp(`第 ${k + 1} /`));
        await tap(`[data-drill=pick][data-n="${k % 2}"]`); assert.match(await text('.clue'), /(对了|不是，是).+(看.+：|三枚章里没有)/); assert.doesNotMatch(await text('#app'), /undefined|NaN|null/); assert.equal(await js(`document.querySelectorAll('.duo button:disabled').length`), 2); await layout('辨析作答', true); if (k < 2) await shot('drill' + k);
        await tap('[data-drill=next]'); await sleep(450);
      }
      assert.match(await text('.lead'), /六题对了 \d 题/); await layout('辨析结果'); await shot('drill-end'); assert.equal(await js(`JSON.stringify(Object.entries(localStorage).filter(e=>!e[0].includes('prefs')))`), keep); await tap('[data-drill=make][data-n="1"]'); await sleep(450);
    };
    const twice = async sel => { const p = await at(sel); for (let k = 0; k < 3; k++) { await touch('touchStart', p); await touch('touchEnd'); } await sleep(450); };
    /* 用界面搭一件合法作品。 */
    const build = async (tool, target, brief) => {   // brief：棍石与积木只放一件，超时后放下一件就会自动封存
      const now = await saved(), IDEAL = now.deck ? now.deck.map(i => IDEALS.flat()[i]) : IDEALS[[0, 1, 3, 4, 5].indexOf(now.group)];
      if (tool === 0) for (let i = 0; i < 9; i++) { const c = IDEAL[target][i]; if (await js(`document.querySelector('[data-tray="${c}"]').getAttribute('aria-pressed')!=='true'`)) await tap(`[data-tray="${c}"]`); await tap(`[data-cell="${i}"]`); }
      if (tool === 1) for (const p of [[12, 74], [24, 44], [76, 44], [88, 74]]) await tapAt(...p);
      if (tool === 2) { await tap('[data-tray="0"]'); await tapAt(50, 60); if (brief) return; await tap('[data-tray="4"]'); await tapAt(20, 20); }
      if (tool === 3) { await tap('[data-tray="5"]'); await tapAt(50, 60); if (brief) return; await pull('[data-tray="0"]', [50, 30]); }
      if (tool === 4) for (const i of [0, 5, 12]) await tap(`[data-stamp="${i}"]`);
    };
    const seal = async () => { await tap('.seal'); await twice('[data-yes]'); };

    const leak = () => js(`document.querySelectorAll('.scene,.work,.board,.target').length`);
    const settle = async ph => { for (let k = 0; k < 100; k++) { const s = await saved(); if (s.phase === ph && s.seat === 0) { await sleep(480); return s; } await sleep(50); } throw new Error('电脑没有走到 ' + ph); };
    /* 揭晓时换看第 k 席的作品：窄屏一次一件，宽屏三件都在、没有按钮。 */
    const shown = () => js(`[...document.querySelectorAll('.reveal > .rounds > .result')].map(e=>e.checkVisibility())`);
    const turn = async k => { if (!await js(`document.querySelector('.seats').checkVisibility()`)) return assert.deepEqual(await shown(), [true, true, true]); await tap(`.seats [data-turn-to="${k}"]`); assert.deepEqual(await shown(), [0, 1, 2].map(i => i === k)); assert.deepEqual(await js(`[...document.querySelectorAll('.seats .btn')].map(b=>b.getAttribute('aria-pressed'))`), [0, 1, 2].map(i => String(i === k))); };
    /* 逐样对照走完一遍：每步都亮，走完有总结。 */
    const walk = async () => { assert.equal(await text('[data-tour]'), '逐样看'); await tap('[data-tour]'); let n = 0; while (await js(`document.querySelectorAll('.beam').length`) && n++ < 8) { assert.doesNotMatch(await text('.tour p'), /undefined|null/); if (n === 1) await layout('逐样对照'); await tap('[data-tour]'); } assert.ok(n > 0 && n < 8); assert.match(await text('.tour p'), /对上|真有/); assert.equal(await text('[data-tour]'), '再看一遍'); };
    /* 从真人造景走起，连打若干轮，核对界面分数与每条猜测的理由。 */
    const versus = async (rounds, offline) => {
      let v = 0; const mark = [0, 0, 0], tag = 'g' + ((await saved()).group + 1) + '-';
      for (let r = 0; r < rounds; r++) {
        const bag = (await saved()).bag.slice(r * 3, r * 3 + 3);
        assert.equal(await js(`document.querySelectorAll('.target').length`), 1); assert.equal(await js(`document.querySelectorAll('.demo').length`), await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:prefs')||'{}').shown>>${(r + (await saved()).first) % 5}&1`) ? 0 : 1); assert.equal(await text('.tally'), ['你', '乙', '丙'].map((n, i) => `${n} ${mark[i]}`).join('　')); await build((r + (await saved()).first) % 5, bag[0]);
        await tap('.seal'); await tap('[data-yes]');
        if (!r) { await sleep(60); assert.match(await text('h1'), /在造景/); assert.equal(await leak(), 0); await layout('电脑造景', true);
          if (!offline) { await load(); await sleep(400); assert.equal((await saved()).seat, 1); await tap('[data-act=resume]'); await sleep(60); await shot(tag + 'bots'); } }
        await settle('guess'); await layout('对局猜图', true); if (!r) await zoomed('大图对比');
        for (const o of [1, 2]) { await tap(`[data-at="${(bag[o] + (o === 2 && r % 2)) % 9}"]`); if (r < 2) await shot(`${tag}versus-guess${r}${o}`); await tap('[data-act=confirm]'); await sleep(450); }
        await tap('[data-yes]'); const s = await settle('reveal');
        [0, 1, 2].forEach(by => [0, 1, 2].forEach(o => { if (by !== o && s.rounds[r].guesses[by][o] === bag[o]) { mark[by]++; mark[o]++; } }));
        assert.deepEqual(await js(`[...document.querySelectorAll('.score tbody tr')].map(t=>+t.children[4].textContent)`), mark); v += await js(`document.querySelectorAll('.edges .miss .why').length`);
        assert.equal(await js(`document.querySelectorAll('.edges .why').length`), 4); assert.doesNotMatch(await js(`document.getElementById('app').textContent`), /undefined|NaN/);
        assert.match(await text('.cheer'), /本轮最佳造景|三件作品全被认出|每件作品都有人看走眼|谁也没认出谁/); assert.equal(await js(`document.querySelectorAll('.unveil').length`), 1);
        if (r === 1) { await tap('.cheer'); assert.equal(await js(`document.querySelectorAll('.unveil').length`), 0); } else await sleep(1800);
        await layout('对局揭晓'); if (r < 2) await shot(tag + 'reveal' + r);
        { const seq = (await saved()).seq, read = [0, 1, 2].map(o => [0, 1, 2].filter(b => b !== o && s.rounds[r].guesses[b][o] === bag[o]).length); assert.deepEqual(await js(`[...document.querySelectorAll('.seats em')].map(e=>(e.textContent.match(/✓/g)||[]).length)`), read);
          await tap('[data-tour]'); for (const k of [2, 1]) { await turn(k); await layout('换看一件'); if (await js(`document.querySelector('.seats').checkVisibility()`)) assert.equal(await js(`document.querySelectorAll('.beam').length`), 0); if (r < 2) await shot(`${tag}reveal${r}-${k}`); } await turn(0); assert.equal((await saved()).seq, seq); }
        const all = await js(`document.querySelectorAll('[data-why]').length`);
        for (let k = 0; k < all; k++) { await js(`document.querySelectorAll('[data-why]')[${k}].click()`); if (!k) await layout('比对'); assert.doesNotMatch(await text('#why'), /undefined|NaN/); assert.match(await text('#why'), /正确答案/); if (k < 2 && r < 2) await shot(`${tag}why${r}${k}`); await tap('[data-close]'); }
        await twice('[data-act=next]');
      }
      return { v, mark };
    };

    /* 教学：照虚线造桥，先让乙认不出，补桥面后都认出；猜错有提示，猜对才算分。全程不写对局存档。 */
    const lesson = async () => {
      assert.match(await text('.btn.main'), /第一次玩/); await tap('.btn.main'); await sleep(450); await layout('教学造景', true); await shot('lesson-build');
      await tap('.seal'); assert.match(await text('#toast'), /./); assert.match(await text('.tip'), /第 1 个圈/);
      const next = async () => { const p = await js(`(()=>{const c=document.querySelector('.spot.next');return c&&[+c.getAttribute('cx'),+c.getAttribute('cy')]})()`); if (p) await tapAt(...p); return !!p; };
      let n = 0; while (await next()) n++; assert.equal(n, 4); await tap('[data-ed=undo]'); assert.match(await text('.tip'), /第 4 个圈/); await next();
      await tap('.seal'); await sleep(450); await layout('教学认图'); await shot('lesson-read'); assert.deepEqual(await js(`[...document.querySelectorAll('.edges li')].map(l=>l.className)`), ['miss', 'hit']);
      await tap('[data-lesson=fix]'); await sleep(450); await layout('教学补桥面', true); await shot('lesson-fix'); n = 0; while (await next()) n++; assert.equal(n, 4);
      await tap('.seal'); await sleep(450); assert.equal(await js(`document.querySelectorAll('.edges .hit').length`), 2); await shot('lesson-both'); await tap('[data-lesson=guess]'); await sleep(450);
      await layout('教学猜图', true); await tap('[data-lesson=answer]'); assert.match(await text('#toast'), /先在/); await tap('[data-n="0"]'); await tap('[data-lesson=answer]'); assert.match(await text('.tip'), /不是桥下落日，.+格颜色差/); await layout('教学猜错', true); await shot('lesson-guess');
      await tap('[data-n="1"]'); await tap('[data-lesson=answer]'); await sleep(450); await layout('教学数分'); await shot('lesson-tally'); assert.match(await text('.result'), /你得 3 分/); assert.equal(await js(`document.querySelectorAll('.edges .hit').length`), 3);
      assert.equal(await saved(), null); await tap('[data-lesson=play]'); await sleep(450); assert.equal((await saved()).mode, 'versus'); await js(`localStorage.removeItem('jiuge-zaojing:session')`); await load(); await sleep(400);
      assert.doesNotMatch(await text('.btn.main'), /第一次玩/); await layout('学过的首页', true); await shot('home-again'); await tap('[data-act=lesson]'); await sleep(450); await tap('[data-act=home]'); await sleep(450); assert.equal(await saved(), null); done('教学：造桥、补桥面、看电脑怎么认、猜错有提示，分数正确，不写存档');
    };

    /* 大图对比：翻看不改猜测，选中才算；关掉后不留内容。 */
    const zoomed = async name => {
      const cur = async () => { const s = await saved(); return s.picks.find((p, i) => i !== s.seat && p !== null); };
      assert.equal(await cur(), undefined); await tap('#piece'); await layout(name); assert.match(await text('#big h2'), /作品/); await shot('big-piece');
      assert.match(await js(`document.querySelector('.flip').getAttribute('aria-label')`), /作品：.+翻到候选图/);
      await tap('.flip'); assert.match(await text('#big h2'), /A1/); await layout(name); await shot('big-scene');
      await tap('[data-big=next]'); await tap('[data-big=next]'); await tap('[data-big=prev]'); assert.match(await text('#big h2'), /B1/); await tap('[data-big=piece]'); await tap('[data-big=scene]');
      assert.match(await js(`document.querySelector('.flip').getAttribute('aria-label')`), /B1 .+画面有.+翻到作品/); assert.equal(await cur(), undefined);
      const big = await js(`document.querySelector('.flip').getBoundingClientRect().width/document.querySelector('#piece').getBoundingClientRect().width`); assert.ok(big > 1.7, '大图只放大了 ' + big);
      await tap('[data-big=pick]'); assert.equal(await cur(), 1); assert.equal(await js(`document.querySelectorAll('#big *').length`), 0); assert.match(await js(`document.querySelector('#chosen').getAttribute('aria-label')`), /你选了 B1/);
      await tap('#chosen'); assert.match(await text('#big h2'), /B1/); assert.match(await text('[data-big=pick]'), /已选/); await tap('[data-big=close]');
    };

    for (const [w, h] of [[320, 568], [390, 844], [430, 932]].filter(v => !ONLY || ONLY === String(v[0]))) {
      shotSize = `${w}x${h}`; console.log(shotSize);
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await load(); await js('localStorage.clear()'); await load();
      await layout('首页', true); await shot('home');
      await sleep(400); await tap('[data-act=help]'); await layout('规则'); await tap('[data-yes]');
      await lesson(); await tap('[data-act=solo]'); await layout('练习选材料'); await tap('[data-solo=record]'); assert.match(await text('#record'), /还没有记录/); await layout('空记录'); await tap('#record [data-close]'); await tap('[data-act=solo]'); await shot('solo'); await tap('[data-solo="0"]'); await sleep(450);
      await layout('彩砖台', true); const showing = () => js(`(document.querySelector('.demo')||{dataset:{}}).dataset.demo||null`); assert.equal(await showing(), 'brick'); await sleep(2200); await shot('demo-brick');

      await tap('[data-cell="0"]'); assert.equal(await cells(), '.........');
      assert.match(await text('#toast'), /先在下面选/);
      await tap('[data-tray="2"]'); await tap('[data-cell="0"]'); await tap('[data-cell="1"]'); assert.equal(await cells(), '22.......');
      await tap('[data-tray="2"]'); await tap('[data-cell="2"]'); assert.equal(await cells(), '22.......');
      await drag('[data-tray="5"]', '[data-cell="4"]'); assert.equal(await cells(), '22..5....');
      await drag('[data-cell="4"]', '[data-cell="0"]'); assert.equal(await cells(), '52..2....');
      const s1 = (await saved()).seq;
      await drag('[data-tray="3"]', [4, 4]); await drag('[data-tray="3"]', '[data-cell="8"]', true); await drag('[data-cell="0"]', [4, 4]);
      assert.equal((await saved()).seq, s1); assert.equal(await js(`document.querySelectorAll('.ghost,.over').length`), 0);
      const a = await at('[data-tray="3"]'), b = await at('[data-cell="6"]'), c = await at('[data-cell="8"]');
      await touch('touchStart', a); await touch('touchMove', b); await touch('touchStart', b, [...c, 1]); await touch('touchEnd', b); await touch('touchEnd'); await sleep(90);
      assert.equal(await cells(), '52..2.3..');
      await tap('[data-ed=erase]'); await tap('[data-cell="6"]'); assert.equal(await cells(), '52..2....');
      await tap('[data-ed=clear]'); assert.equal(await cells(), '.........');
      await tap('[data-ed=undo]'); assert.equal(await cells(), '52..2....'); 
      /* 一笔划填：从空格划起，只填空格，不动已有的砖，一次撤销；划出台外或被打断都不算。 */
      await tap('[data-ed=clear]'); await tap('[data-tray="5"]'); await tap('[data-cell="1"]'); await tap('[data-tray="1"]'); const q2 = (await saved()).seq;
      await drag('[data-cell="0"]', '[data-cell="2"]', true); await drag('[data-cell="0"]', [4, 4]); assert.equal((await saved()).seq, q2); assert.equal(await js(`document.querySelectorAll('.cell .brick').length`), 1);
      await drag('[data-cell="0"]', '[data-cell="2"]'); assert.equal(await cells(), '151......'); assert.equal((await saved()).seq, q2 + 1); await tap('[data-ed=undo]'); assert.equal(await cells(), '.5.......');
      for (let k = 0; k < 2; k++) await tap('[data-ed=undo]'); assert.equal(await cells(), '52..2....'); done('彩砖：点选、拖放、互换、拆、清空、撤销、划填，拖出和第二指不误放');
      await tap('.seal'); assert.equal(await js(`!!document.querySelector('#ask[open]')`), false);

      /* 点原景铺到台面上，与台面同样大小；点它收起时不会在下面误放砖；去拿砖也会自动收起。 */
      { const seq = (await saved()).seq, rect = q => js(`(()=>{const r=document.querySelector('${q}').getBoundingClientRect();return[r.x,r.y,r.width,r.height].map(Math.round)})()`), on = () => js(`document.querySelectorAll('.peek').length`), board = await rect('.board');
        await tap('[data-tray="1"]'); await tap('.target'); assert.deepEqual(await rect('.peek'), board); assert.equal(await js(`document.querySelector('.target').getAttribute('aria-pressed')`), 'true'); await shot('peek');
        await tap('.peek'); assert.equal(await on(), 0); await tap('.target'); await tap('.target'); assert.equal(await on(), 0); await tap('.target'); await tap('[data-tray="2"]'); assert.equal(await on(), 0); assert.equal((await saved()).seq, seq); assert.equal(await js(`document.querySelector('.target').getAttribute('aria-pressed')`), 'false'); await layout('收起对照', true); }
      await tap('[data-act=wall]'); await tap('#wall .card.mine'); await layout('放大'); await tap('[data-wall=all]'); await layout('图墙'); await shot('wall');
      await tap('.card:nth-child(9)'); assert.ok((await text('#wall h2')).includes('沙丘驼影')); await tap('[data-wall=close]');
      const before = await saved(); await load(); await sleep(400); await solo('resume');
      assert.deepEqual(await saved(), before); assert.equal(await js(`document.querySelectorAll('.cell .brick').length`), 3); done('图墙放大收起，刷新后续上');

      await build(0, (await saved()).bag[0]); await sleep(300); await shot('brick'); const live = await js(`[...document.querySelectorAll('.live span')].map(e=>e.className)`); assert.equal(live.length, 2); await tap('.seal'); await layout('确认'); await tap('[data-no]'); await seal();
      assert.equal((await saved()).phase, 'reveal'); await layout('对照'); assert.deepEqual(await js(`[...document.querySelectorAll('.edges li')].map(e=>e.className)`), live); assert.equal(await js(`document.querySelectorAll('.edges .why').length`), 2); await shot('compare');
      /* 逐样对照：两边一起亮，再按就手动，走完收走遮罩并给总结。 */
      { const lit = () => js(`document.querySelectorAll('.beam').length`), seq = (await saved()).seq; await tap('[data-tour]'); assert.equal(await lit(), 2); const a = await text('.tour p'); assert.match(a, /用了/); await layout('逐样对照'); await shot('tour'); await tap('[data-tour]'); assert.equal(await lit(), 2); assert.notEqual(await text('.tour p'), a); await sleep(1900); const n = +(await text('[data-tour]')).match(/\/(\d)/)?.[1] || 2;
        for (let k = 0; k < n && await lit(); k++) await tap('[data-tour]'); assert.equal(await lit(), 0); assert.equal(await text('[data-tour]'), '再看一遍'); assert.equal((await saved()).seq, seq); }
      await tap('[data-why]'); await layout('练习比对'); assert.ok(await js(`document.querySelectorAll('.sims li').length>=3`)); await tap('[data-close]'); await twice('[data-act=next]');
      assert.deepEqual([(await saved()).round, (await saved()).phase], [1, 'build']); done('取消封存、连点只算一次');

      await layout('长绳台', true); assert.equal(await showing(), 'cord'); await sleep(3600); await shot('demo-cord'); await cordStates(); assert.equal(await showing(), null);
      assert.equal(await js(`document.querySelector('[data-ed=take]').disabled`), true);
      await build(1); let d = await draft(); [[12, 74], [24, 44], [76, 44], [88, 74]].forEach((p, i) => near(d[0][i], p));
      await tapAt(50, 90); assert.deepEqual(await draft(), d); assert.match(await text('#toast'), /四个点/);
      await pull([24, 44], [30, 20]); near((await draft())[0][1], [30, 20]); await tapAt(76, 44); await tapAt(70, 20); near((await draft())[0][2], [70, 20]);
      d = await draft(); await pull([30, 20], [30, 60], true); assert.deepEqual(await draft(), d);
      await tap('[data-tray="1"]'); await pull([20, 90], [30, 86]); near((await draft())[1][0], [30, 86]); assert.match(await text('.seal'), /绳二还差 3 个点/);
      /* 拉弯：点数不够时按不动；只弯选中的那条，绳点不动；一次撤销还原；弯着也能移点，刷新后还是弯的。 */
      { const d0 = await draft(), off = () => js(`document.querySelector('[data-ed=bend]').disabled`); assert.equal(await off(), true); await tap('[data-tray="0"]'); assert.equal(await off(), false); await tap('[data-ed=bend]'); const d1 = await draft(); assert.deepEqual(d1, [[[...d0[0][0], 1], ...d0[0].slice(1)], d0[1]]); assert.equal(await text('[data-ed=bend]'), '拉直'); await layout('弯绳台', true);
        assert.ok(await js(`document.querySelector('.canvas polyline').points.numberOfItems`) > 20); await tap('[data-ed=undo]'); assert.deepEqual(await draft(), d0); assert.equal(await text('[data-ed=bend]'), '拉弯'); await tap('[data-ed=bend]'); await pull(d0[0][0], [16, 70]); near((await draft())[0][0], [16, 70]); assert.equal((await draft())[0][0][2], 1); await tap('[data-tray="1"]'); }
      await tapAt(45, 80); await tapAt(60, 90); await tapAt(80, 84); await shot('cord'); await seal(); await twice('[data-act=next]'); done('长绳：续点、拖点、点选移点，满四点拒绝，半条不能封存');

      await layout('棍石台', true); assert.equal(await showing(), 'stick'); await sleep(3400); await shot('demo-stick');
      /* 连放：拿着木棍点哪放哪；转 90 度只动刚放的那根；点中一根后，点空处才是移动。 */
      await tap('[data-tray="0"]'); await tapAt(30, 20); await tapAt(30, 80); await tap('[data-ed=eighth]'); assert.equal((await draft())[1].r, 45); await tap('[data-ed=eighth]'); await tapAt(75, 20); d = await draft();
      assert.deepEqual(d.slice(0, 4).map(x => x && x.r), [0, 90, 0, null]); near([d[0].x, d[0].y], [30, 20]); near([d[2].x, d[2].y], [75, 20]);
      await tapAt(30, 20); assert.match(await text('#toast'), /选中了木棍，点空处移过去/); await tapAt(60, 50); d = await draft(); near([d[0].x, d[0].y], [60, 50]); assert.equal(d[3], null);
      await tap('[data-tray="0"]'); await tapAt(75, 85); await tapAt(20, 50); assert.match(await text('#toast'), /四根木棍都用上了|木棍用完了/); assert.equal((await draft()).filter(Boolean).length, 4);
      const lit = () => js(`(()=>{const b=document.querySelector('.board');return b.classList.contains('lit')?['--l0','--l1','--l2'].map(k=>+b.style.getPropertyValue(k)):null})()`);
      assert.equal(await lit(), null); await tap('[data-act=lens]'); assert.deepEqual(await lit(), [0, 0.7, 0.7]); assert.match(await text('[data-act=lens]'), /视角：乙/); await shot('lens'); await tap('[data-act=lens]'); assert.deepEqual(await lit(), [0.7, 0.7, 0]); await tap('[data-act=lens]'); assert.equal(await lit(), null);
      await tap('[data-ed=clear]'); await tap('[data-tray="4"]'); await tapAt(90, 90); await tap('[data-ed=take]'); await js(`document.querySelector('#toast').textContent=''`); await tap('[data-ed=undo]'); await tap('[data-ed=clear]');
      await tap('[data-tray="0"]'); await tapAt(50, 60); await tap('[data-ed=right]'); await tap('[data-ed=right]'); d = await draft(); near([d[0].x, d[0].y], [50, 60]); assert.equal(d[0].r, 30);
      await pull('[data-tray="4"]', [50, 60]); d = await draft(); near([d[4].x, d[4].y], [50, 60]); await pull('[data-tray="4"]', [120, 60]); await pull('[data-tray="4"]', [40, 160], true); assert.deepEqual(await draft(), d);
      await tapAt(40, 54); assert.equal(await js(`document.querySelector('[data-ed=left]').disabled`), false); await pull([40, 54], [40, 34]); d = await draft(); near([d[0].x, d[0].y], [50, 40]); assert.ok(d[4]);
      for (let k = 0; k < 3; k++) await pull('[data-tray="4"]', [20 + k * 20, 85]); assert.match(await text('[data-tray="4"]'), /剩 0/); await tap('[data-tray="4"]'); assert.match(await text('#toast'), /用完/);
      await tapAt(40, 34); await spinTest(); await shot('stick'); await tapAt(20, 85); await tap('[data-ed=take]'); assert.match(await text('[data-tray="4"]'), /剩 1/);
      /* 短棍：点放、拖放都是短的，换石子再换回来不变；长短合计四根；转动、移动、撤销都保住长短。 */
      { const keep = await draft(); await tap('[data-tray="8"]'); await tapAt(80, 20); let e = await draft(); assert.equal(e[1].s, 1); near([e[1].x, e[1].y], [80, 20]); assert.equal(e[0].s, undefined); assert.match(await text('[data-tray="8"]'), /剩 2/); assert.match(await text('[data-tray="0"]'), /剩 2/); assert.equal(await js(`document.querySelector('[data-tray="8"]').getAttribute('aria-pressed')`), 'true');
        await tap('[data-ed=eighth]'); await tap('[data-ed=eighth]'); await pull([80, 20], [86, 30]); e = await draft(); assert.deepEqual([e[1].s, e[1].r], [1, 90]); near([e[1].x, e[1].y], [86, 30]); await pull('[data-tray="0"]', [20, 60]); e = await draft(); assert.equal(e[2].s, undefined); await pull('[data-tray="8"]', [80, 60]); e = await draft(); assert.equal(e[3].s, 1); await shot('stick-short');
        await tap('[data-tray="8"]'); assert.match(await text('#toast'), /四根木棍都用上了/); await layout('短棍', true);
        /* 放下后改长短：中心与角度不变，按钮上的字跟着换，接着放的也用新的长短。 */
        assert.equal(await text('[data-ed=size]'), '改长'); await tap('[data-ed=size]'); let f = await draft(); assert.deepEqual(f[3], { x: e[3].x, y: e[3].y, r: e[3].r }); assert.equal(await text('[data-ed=size]'), '改短'); assert.equal(await js(`document.querySelector('[data-tray="0"]').getAttribute('aria-pressed')`), 'true');
        await tapAt(86, 30); assert.equal(await text('[data-ed=size]'), '改长'); await tap('[data-ed=size]'); f = await draft(); assert.deepEqual([f[1].s, f[1].r], [undefined, 90]); await tap('[data-ed=size]'); assert.deepEqual((await draft())[1].s, 1); await tapAt(40, 85); assert.equal(await js(`document.querySelector('[data-ed=size]').disabled`), true);
        for (let k = 0; k < 9; k++) await tap('[data-ed=undo]'); assert.deepEqual(await draft(), keep); }
      await seal(); await twice('[data-act=next]'); done('棍石：点放、拖放、选中、旋转、收回、长短棍，拖出台外不落子');

      await layout('积木台', true); await shot('demo-block'); await build(3); await tap('[data-tray="3"]'); await tapAt(75, 25); await tap('[data-tray="4"]'); await tapAt(20, 85);
      assert.equal(await js(`document.querySelector('[data-ed=left]').disabled`), true); assert.equal((await draft()).filter(Boolean).length, 4); await shot('block'); await seal(); await twice('[data-act=next]'); done('积木：六件可选，圆饼不可转');

      await layout('印章台', true); await sleep(2500); await shot('demo-stamp'); await tap('[data-act=lens]'); assert.equal(await js(`document.querySelectorAll('.stamp.faint').length`), 11); await tap('[data-act=lens]'); assert.equal(await js(`document.querySelectorAll('.stamp.faint').length`), 7); await tap('[data-act=lens]'); await build(4); await tap('[data-stamp="1"]'); assert.match(await text('#toast'), /选满三枚/); assert.deepEqual(await draft(), [0, 5, 12]); await shot('stamp'); await seal(); await tap('[data-why]'); await layout('印章比对'); await shot('stamp-why'); assert.match(await text('#why'), /先认天上的章[^]+印章没有位置/); assert.doesNotMatch(await text('#why'), /%|undefined|NaN/); await tap('[data-close]'); await twice('[data-act=next]');
      assert.equal((await saved()).phase, 'end'); await layout('作品回看'); await shot('works'); assert.equal(await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:prefs')).shown`), 31); done('印章：恰选三枚；五套材料各造一件');

      /* 三人局：固定轮换猜测，逐轮核对界面分数。 */
      await tap('[data-act=home]'); await sleep(450); await room('trio', 0); await sleep(450);
      let sum = [0, 0, 0];
      for (let r = 0; r < 5; r++) {
        const bag = (await saved()).bag.slice(r * 3, r * 3 + 3);
        for (let k = 0; k < 3; k++) {
          assert.equal(await leak(), 0); assert.match(await text('h1'), new RegExp('请交给' + '甲乙丙'[k])); if (!r && !k) { await layout('遮屏', true); await shot('cover'); }
          await tap('[data-act=uncover]'); await sleep(450); await build((k + r) % 5, bag[k]);
          if (!r && k === 1) { const s = await saved(); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); assert.equal(await leak(), 0); assert.deepEqual(await saved(), s); await tap('[data-act=uncover]'); await sleep(450);
            await tap('.target'); await js(`Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden`); assert.equal(await leak(), 0); await tap('[data-act=uncover]'); await sleep(450); }
          await seal();
        }
        const total = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          assert.equal((await saved()).phase, 'guess'); assert.equal(await leak(), 0);
          await tap('[data-act=uncover]'); await sleep(450); assert.equal(await js(`document.querySelectorAll('#ask *,#wall *').length`), 0);
          if (!r && !k) { await layout('猜图', true); await tap('[data-act=confirm]'); assert.equal((await saved()).seat, 0); }
          const others = [0, 1, 2].filter(x => x !== k);
          for (const [z, o] of others.entries()) {
            const hit = (r + k + z) % 3 !== 0, g = hit ? bag[o] : (bag[o] + 1) % 9; if (hit) { total[k]++; total[o]++; }
            if (!r && !z) await tap(`[data-at="${(g + 2) % 9}"]`);
            await tap(`[data-at="${g}"]`); if (!r && !k) await shot('guess' + z);
            await tap('[data-act=confirm]'); await sleep(450);
          }
          await layout('交猜测'); if (!r && !k) await shot('lock'); await twice('[data-yes]');
        }
        assert.equal((await saved()).phase, 'reveal'); sum = sum.map((v, i) => v + total[i]);
        assert.deepEqual(await js(`[...document.querySelectorAll('.score tbody tr')].map(t=>[t.children[3].textContent,t.children[4].textContent])`), total.map((v, i) => ['+' + v, String(sum[i])]));
        assert.equal(await js(`document.querySelectorAll('.edges .hit').length`), total.reduce((x, y) => x + y) / 2);
        if (!r) { await layout('揭晓'); await shot('reveal'); }
        if (r === 4) { const s = await saved(); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); assert.deepEqual(await saved(), s); assert.equal(await text('.score tbody tr td:last-child'), String(sum[0])); }
        await twice('[data-act=next]');
      }
      await layout('总榜'); await shot('rank'); assert.equal(await js(`document.querySelectorAll('.summary').length`), 3);
      assert.deepEqual(await js(`[...document.querySelectorAll('.rank li')].map(l=>l.querySelector('strong').textContent+parseInt(l.querySelector('b').textContent)).sort()`), sum.map((v, i) => '甲乙丙'[i] + v).sort());
      await tap('summary'); await layout('总榜展开'); done('三人局五轮：传机遮屏不泄密，刷新与切后台重新遮屏，逐轮分数与命中数相符');

      /* 一人对两台电脑：真人只动自己的席位，界面分数与逐条依据相符。 */
      await tap('[data-act=home]'); await sleep(450); await option('level', 1, /很少认错/, '选眼力'); assert.match(await text('.options'), /细看/); await option('level', 0);
      await tap('[data-act=versus]'); await sleep(450); const { v, mark } = await versus(5);
      assert.equal((await saved()).phase, 'end'); await layout('对局总榜'); await shot('versus-rank');
      { const rows = await js(`[...document.querySelectorAll('.summary')].map(e=>e.textContent)`), e = await saved(), G = globalThis.JG; let hit = 0; e.rounds.forEach((_, i) => { hit += G.rules.resultOf(e, i).guessed[0]; }); assert.equal(rows.length, 1); const log = await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:record'))`); assert.equal(log.games.length, 1); assert.equal(log.works.filter(x => x.k.startsWith(e.id + '.')).length, 5); assert.equal(log.guesses.length, 10); assert.equal(log.guesses.filter(x => x.s === x.g).length, hit);
        await tap('[data-act=record]'); await layout('跨局记录'); await shot('record'); assert.equal(await js(`document.querySelectorAll('.rates li').length`), 5); assert.doesNotMatch(await text('#record'), /undefined|NaN/); assert.match(await text('#record'), /最近 1 局/);
        if (await js(`!!document.querySelector('[data-mix]')`)) { await tap('[data-mix]'); await sleep(450); await drillTest(); await tap('[data-solo=close]'); await sleep(450); await tap('[data-act=resume]'); await sleep(450); } else await tap('#record [data-close]');
        assert.match(rows[0], new RegExp(`猜图 10 次，${hit === 10 ? '全对' : `对 ${hit} 次`}`)); assert.doesNotMatch(rows[0], /undefined|NaN/); } done(`一人对两台电脑：五轮走完，分数 ${mark.join('、')}，电脑认错 ${v} 次，逐条可查，电脑行动中刷新能接上`);

      const old = await saved();
      await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await tap('[data-act=again]'); await sleep(450); let now = await saved();
      assert.deepEqual([now.seed, now.mode, now.round], [old.seed, 'versus', 0]); assert.ok(now.id > old.id);
      assert.equal(now.group, 0);
      if (w === 390) { const o = await versus(5, true); assert.equal((await saved()).phase, 'end'); await tap('[data-act=again]'); await sleep(450); now = await saved(); assert.equal(now.round, 0); done(`断网走满五轮并再次重开，分数 ${o.mark.join('、')}`); }
      await tap('[data-act=home]'); await sleep(450); await layout('有进度的首页', true); await shot('home-going'); await room('trio', 0); await layout('重开确认');
      await tap('[data-no]'); assert.equal((await saved()).id, now.id);
      { const kept = await saved(); await solo(3); assert.deepEqual([(await saved()).mode, (await saved()).first], ['solo', 3]); assert.equal(await js(`document.querySelectorAll('.canvas').length`), 1);
        await tap('[data-act=home]'); await sleep(450); await tap('[data-act=resume]'); await sleep(450); assert.deepEqual(await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:session'))`), kept); assert.match(await text('h1'), /第 1 \/ 5 轮你 0/); }
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); done('断网后重玩、开练习，练习不动进行中的对局');
      /* 两人加电脑：甲乙传机，丙自动。 */
      await tap('[data-act=home]'); await sleep(450); await room('duo', 0); await tap('[data-yes]'); await sleep(450);
      { const bag = (await saved()).bag; for (const k of [0, 1]) { assert.match(await text('h1'), new RegExp('请交给' + '甲乙'[k])); await tap('[data-act=uncover]'); await sleep(450); await build(k, bag[k]); await tap('.seal'); await tap('[data-yes]'); await sleep(450); } }
      await settle('guess'); assert.match(await text('h1'), /请交给甲/); assert.equal(await leak(), 0); done('两人加电脑：甲乙传机，丙自动造景后回到遮屏');

      /* 三轮快局：材料起点随机，三轮后出总榜。 */
      await tap('[data-act=home]'); await sleep(450); await option('quick', 1, /三轮/, '选快局'); await tap('[data-act=versus]'); await tap('[data-yes]'); await sleep(450);
      { const s = await saved(); assert.equal(s.len, 3); const q = await versus(3); assert.equal((await saved()).phase, 'end'); assert.equal(await js(`document.querySelectorAll('details').length`), 3); await tap('[data-act=home]'); await sleep(450); await layout('打完后的首页', true); await option('quick', 0); done(`三轮快局：从第 ${s.first + 1} 种材料起，三轮后出总榜，分数 ${q.mark.join('、')}`); }
      await room('duo', 0); await sleep(450); assert.match(await text('.bar .note'), /第 1 \/ 5 轮，第 1 \/ 4 步/);

      /* 第二组图：首页选组、分组翻看、偏好记忆，走完一轮后刷新，再换组重开。 */
      await tap('[data-act=home]'); await sleep(450); await option('choice', 1, null, '选第二组'); await shot('home2'); await tap('[data-act=wall]'); await layout('分组图墙'); await shot('wall2');
      for (const g of [0, 1, 3, 4, 5]) { await tap(`[data-group="${g}"]`); assert.deepEqual(await js(`[...document.querySelectorAll('#wall .card')].filter((_,i)=>i%8===0).map(c=>c.querySelector('.cap').lastChild.textContent)`), NAMES[g]); }
      await tap('[data-wall=close]'); await load(); await sleep(400); assert.match(await text('.options'), /第二组图/);
      await tap('[data-act=versus]'); await tap('[data-yes]'); await sleep(450); assert.equal((await saved()).group, 1);
      await tap('[data-act=wall]'); assert.match(await text('#wall h2'), /第二组/); assert.equal(await js(`document.querySelectorAll('[data-group]').length`), 0); assert.match(await text('#wall .card'), /雪夜小屋/); await tap('[data-wall=close]');
      const g2 = await versus(w === 390 ? 5 : 2); const s2 = await saved(); assert.equal(s2.group, 1); await load(); await sleep(400); assert.deepEqual(await saved(), s2);
      if (w === 390) { await tap('[data-act=resume]'); await sleep(450); await layout('第二组总榜'); await shot('g2-rank'); await tap('[data-act=again]'); await sleep(450); let s = await saved(); assert.deepEqual([s.group, s.seed], [1, s2.seed]);
        const end = JSON.stringify(s2); for (const [k, g] of [['fresh', 1], ['other', 3]]) { await js(`localStorage.setItem('jiuge-zaojing:session',${JSON.stringify(end)})`); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); await tap(`[data-act=${k}]`); await sleep(450); s = await saved(); assert.deepEqual([s.group, s.round, s.mode], [g, 0, 'versus']); assert.notEqual(s.seed, s2.seed); } }
      done(`第二组图：选组、翻看、记住选择，对局分数 ${g2.mark.join('、')}，刷新不变，重玩与换组正确`);

      /* 第三组图：走两轮；从图墙挑一幅来练，看过结果拿回来再改，五件都是它。 */
      await tap('[data-act=home]').catch(() => 0); await load(); await sleep(400); await option('choice', 3); await shot('home3'); await tap('[data-act=versus]'); if (await js(`document.getElementById('ask').open`)) await tap('[data-yes]'); await sleep(450); assert.equal((await saved()).group, 3);
      await tap('[data-act=wall]'); assert.match(await text('#wall h2'), /第三组/); await shot('wall3'); await tap('[data-wall=close]'); const g3 = await versus(2); assert.equal((await saved()).group, 3); const kept3 = await js(`localStorage.getItem('jiuge-zaojing:session')`);
      await load(); await sleep(400); await tap('[data-act=wall]'); await tap('#wall .card:nth-child(2)'); await layout('首页放大'); await shot('zoom-practice'); await tap('[data-practice]'); await layout('练习已挑图'); await shot('solo-aim'); assert.match(await text('.aim'), /雨夜撑伞/);
      await tap('[data-solo=goal]'); await layout('练习挑图'); await shot('solo-pick'); assert.equal(await js(`document.querySelectorAll('#solo .mine').length`), 1); await tap('[data-solo=any]'); assert.match(await text('.aim'), /随机/); await tap('[data-solo=goal]'); await tap('[data-tab="1"]'); await tap('[data-aim="1,4"]'); assert.match(await text('.aim'), /梯田晨云/); await tap('[data-solo="4"]'); await sleep(450);
      { let s = await saved(); assert.deepEqual([s.mode, s.group, s.goal, s.first], ['solo', 1, 4, 4]); assert.match(await text('.target'), /边看边认.*梯田晨云/);
        await build(4); await seal(); await layout('练习对照'); await shot('redo'); await twice('[data-act=redo]'); s = await saved(); assert.deepEqual([s.phase, s.round, s.draft], ['build', 0, [0, 5, 12]]); await tap('[data-stamp="12"]'); await tap('[data-stamp="3"]'); await seal(); assert.deepEqual((await saved()).rounds[0].works[0], [0, 5, 3]); await twice('[data-act=next]');
        for (let k = 0; k < 4; k++) { assert.match(await text('.target'), /梯田晨云/); await build(k, 4); await seal(); await twice('[data-act=next]'); }
        assert.equal((await saved()).phase, 'end'); await layout('同图五件'); await shot('works-aim'); assert.equal(await js(`[...document.querySelectorAll('.works small')].filter(e=>/^乙认[出错]，丙认[出错]$/.test(e.textContent)).length`), 5);
        await tap('[data-act=again]'); await sleep(450); s = await saved(); assert.deepEqual([s.goal, s.group, s.first, s.phase], [4, 1, 4, 'build']); assert.equal(await js(`localStorage.getItem('jiuge-zaojing:session')`), kept3); }
      done(`第三组图：两轮分数 ${g3.mark.join('、')}；自选目标练五件，拿回再改，不动对局`);
      /* 第四组图：走两轮。 */
      await tap('[data-act=home]'); await sleep(450); await option('choice', 4); await tap('[data-act=options]'); await layout('开局选项六组'); await shot('options5'); await tap('#options [data-close]'); await layout('第四组首页', w === 320); await shot('home4'); await tap('[data-act=versus]'); if (await js(`document.getElementById('ask').open`)) await tap('[data-yes]'); await sleep(450); assert.equal((await saved()).group, 4);
      await tap('[data-act=wall]'); assert.match(await text('#wall h2'), /第四组/); await layout('第四组图墙'); await shot('wall4'); await tap('[data-wall=close]'); const g4 = await versus(2); assert.equal((await saved()).group, 4); done(`第四组图：两轮分数 ${g4.mark.join('、')}`);
      /* 第五组图：走满一局三轮，换组重来回到第一组。 */
      await tap('[data-act=home]'); await sleep(450); await option('choice', 5); await layout('第五组首页', w === 320); await shot('home5'); await tap('[data-act=versus]'); if (await js(`document.getElementById('ask').open`)) await tap('[data-yes]'); await sleep(450); assert.equal((await saved()).group, 5);
      await tap('[data-act=wall]'); assert.match(await text('#wall h2'), /第五组/); await layout('第五组图墙'); await shot('wall5'); await tap('[data-wall=close]'); const g5 = await versus(5); assert.deepEqual([(await saved()).group, (await saved()).phase], [5, 'end']); await tap('[data-act=other]'); await sleep(450); assert.equal((await saved()).group, 0); done(`第五组图：五轮分数 ${g5.mark.join('、')}`);
    }

    /* 宽屏：图墙、原景、编辑台并排，猜图与揭晓并排；拉窄再拉宽不丢手上的活。 */
    for (const [w, h] of [[1280, 720], [1440, 900], [1024, 768]].filter(() => !ONLY || ONLY === 'wide')) {
      shotSize = `${w}x${h}`; console.log(shotSize); const size = (a, b) => send('Emulation.setDeviceMetricsOverride', { width: a, height: b, deviceScaleFactor: 1, mobile: false });
      const beside = (a, b) => js(`(()=>{const [p,q]=[${JSON.stringify(a)},${JSON.stringify(b)}].map(s=>document.querySelector(s).getBoundingClientRect());return p.right<=q.left&&p.top<q.bottom&&q.top<p.bottom})()`);
      await size(w, h); await load(); await js('localStorage.clear()'); await load(); await layout('宽屏首页', true); await shot('home'); await sleep(400);
      await tap('[data-act=lesson]').catch(() => tap('.btn.main')); await sleep(450); await layout('宽屏教学', true); await shot('lesson'); await tap('[data-act=home]'); await sleep(450);
      await tap('[data-act=versus]'); await sleep(450);
      for (let r = 0; r < 5; r++) {
        const bag = (await saved()).bag.slice(r * 3, r * 3 + 3); await layout('宽屏造景' + r, true); assert.ok(await beside('.sidewall', '.board, .slots')); if (w >= 1180) { assert.ok(await beside('.sidewall', '.target')); assert.ok(await beside('.target', '.board, .slots')); }
        assert.equal(await js(`document.querySelectorAll('.sidewall .card').length`), 9); assert.equal(await js(`document.querySelector('.sidewall .mine').dataset.side`), String(bag[0]));
        await build(r, bag[0]); await shot('build' + r);
        if (r === 2) { const s = await saved(), on = await js(`document.querySelector('.canvas').innerHTML`); await size(600, h); await sleep(100); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), 0); await size(w, h); await sleep(100); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), 1); assert.equal(await js(`document.querySelector('.canvas').innerHTML`), on); assert.deepEqual(await saved(), s);
          await tap('.sidewall .card:nth-child(1), .sidewall [data-side="0"]'); assert.match(await text('#wall h2'), /A1/); await layout('宽屏放大'); await tap('[data-wall=close]');
          await tap('[data-tray="0"]'); const [x, y] = await spot(30, 80); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); await sleep(60); near([(await draft())[1].x, (await draft())[1].y], [30, 80]); }
        await tap('.seal'); await tap('[data-yes]'); await settle('guess'); await layout('宽屏猜图' + r, true); assert.ok(await beside('.match', '.picks')); await tap(`[data-at="${bag[1]}"]`); if (!r) await shot('guess'); await tap('[data-act=confirm]'); await sleep(450); await tap(`[data-at="${bag[2]}"]`); await tap('[data-act=confirm]'); await tap('[data-yes]'); await settle('reveal');
        await layout('宽屏揭晓'); assert.ok(await beside('.result:nth-child(1)', '.result:nth-child(2)')); if (!r) await shot('reveal'); await twice('[data-act=next]');
      }
      await tap('summary'); await layout('宽屏总榜'); await js('scrollTo(0,0)'); await shot('rank'); await tap('[data-act=home]'); await sleep(450); await room('duo', 0); await sleep(450); assert.equal(await leak(), 0); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), 0); await tap('[data-act=uncover]'); await sleep(450); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), 1);
      await js(`dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))`); assert.equal(await leak() + await js(`document.querySelectorAll('.sidewall').length`), 0); await size(600, h); await size(w, h); await sleep(100); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), 0); { const G = globalThis.JG; require('../js/link.js'); const w3 = G.scenes.wallOf(3, null), c = G.link.encode({ group: 3, deck: null, tool: 2, data: G.drafts.of(w3[6], 2, w3)[0], target: 6, bot: true }); await js(`location.hash='#p=${c}'`); await sleep(500); assert.match(await text('.ask'), /电脑用棍石/); await layout('宽屏谜面', true); assert.ok(await beside('.match', '.picks')); await shot('puzzle'); await tap('[data-n="6"]'); await tap('[data-puzzle=answer]'); await sleep(450); assert.equal(await text('h1'), '猜中了'); await layout('宽屏谜底'); await tap('[data-act=home]'); await sleep(450); }
      done('宽屏：五轮并排布局，改窗口大小不丢进度，鼠标可用，传机遮屏不留图墙');
    }

    /* 合作、限时、音效、卡片：限时到点自动封存，缺材料就等补齐；全队总账与逐条命中相符；谜面不带答案。 */
    for (const [w, h] of [[320, 568], [390, 844]].filter(() => !ONLY || ONLY === 'team')) {
      shotSize = `team${w}`; console.log(`合作与卡片 ${w}×${h}`); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await load(); await js('localStorage.clear()'); await load(); await sleep(400);
      await option('quick', 1); await option('coop', 1, /全队加 1 分/); await option('limit', 1, /到点自动封存/); await option('ring', 1, null, '全部选项'); assert.match(await text('.options'), /合作/); await layout('合作首页', true); await shot('home');
      const clockTo = async used => { await sleep(420); await tap('[data-act=home]').catch(() => 0); await sleep(60); await js(`(()=>{const k='jiuge-zaojing:clock',c=JSON.parse(localStorage.getItem(k));c.used=${used};localStorage.setItem(k,JSON.stringify(c))})()`); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); await tap('[data-act=uncover]'); };
      const secs = async () => { const m = (await text('.clock')).match(/剩 (\d):(\d\d)/); return +m[1] * 60 + +m[2]; };
      await room('duo', 1, 'lobby'); await sleep(450); { const s = await saved(); assert.deepEqual([s.coop, s.limit, s.len], [true, 60, 3]); } assert.match(await text('.mid'), /限时 1 分钟/); await layout('限时遮屏', true);
      await tap('[data-act=uncover]'); await sleep(450); assert.ok(await secs() >= 58); await layout('限时造景', true); await shot('clock');
      /* 遮屏时不走；只剩十五秒时提醒；到点还缺材料就等，补齐自动封存。 */
      await sleep(1300); await js(`dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))`); await sleep(1500); await tap('[data-act=uncover]'); await sleep(300); assert.ok(await secs() >= 56, '遮屏时钟还在走'); assert.ok(await secs() <= 59);
      await clockTo(43600); await sleep(1700); assert.match(await text('#toast'), /还剩 15 秒/); assert.equal(await js(`document.querySelectorAll('.clock.late').length`), 1);
      await clockTo(59500); await sleep(1200); assert.match(await text('.clock'), /补齐就封存/); assert.equal((await saved()).seat, 0); await layout('超时造景', true); await shot('late');
      { const s = await saved(); await build(s.first, s.bag[0], true); await sleep(900); assert.equal((await saved()).seat, 1); assert.match(await text('h1'), /请交给乙/); assert.match(await text('#toast'), /已经封存/); }
      /* 乙已经够了，确认框开着时到点：替他封存，确认框收掉。 */
      await tap('[data-act=uncover]'); await sleep(450); assert.ok(await secs() >= 58); { const s = await saved(); await build((s.first + 1) % 5, s.bag[1]); } await tap('[data-act=home]'); await sleep(450); await clockTo(58600); await sleep(450); await tap('.seal'); await sleep(1500);
      assert.equal((await saved()).rounds[0].works.length >= 2, true); assert.equal(await js(`document.querySelectorAll('dialog[open]').length`), 0); await settle('guess'); done('限时：遮屏与刷新不多算，剩十五秒提醒，到点自动封存，缺材料等补齐');
      const bag = (await saved()).bag;
      for (const k of [0, 1]) { await tap('[data-act=uncover]'); await sleep(450); assert.equal(await js(`document.querySelectorAll('.clock').length`), 0); for (const o of [0, 1, 2].filter(x => x !== k)) { await tap(`[data-at="${bag[o]}"]`); await tap('[data-act=confirm]'); await sleep(450); } await tap('[data-yes]'); await sleep(450); }
      await settle('reveal'); await sleep(2000); await layout('合作揭晓', h >= 844); await shot('reveal'); const hits = () => js(`document.querySelectorAll('.rounds .edges .hit').length`), n0 = await hits(); assert.ok(n0 >= 4);
      assert.match(await text('.team'), new RegExp(`全队本轮 \\+${n0}[^]*[^\\d]${n0} / 18`)); assert.equal(await js(`document.querySelectorAll('.score').length`), 0); assert.match(await text('.team'), /再中 \d+ 次拿到第.颗星/); assert.match(await text('.edges .hit em'), /全队 \+1/);
      /* 卡片：谜面的图片说明不提答案，两张图不同，能存成文件。 */
      const goal = await js(`document.querySelector('.result h2').lastChild.textContent`); await tap('[data-card="0,0"]'); await layout('谜面卡'); await shot('card-q');
      const face = async () => js(`(async()=>{const i=document.querySelector('#card img');await i.decode();return[i.naturalWidth,i.naturalHeight,i.alt,i.src]})()`), q = await face(); assert.deepEqual(q.slice(0, 2), [1080, 1600]); assert.ok(!q[2].includes(goal)); assert.ok(!(await text('#card')).includes(goal));
      await tap('[data-face="1"]'); await layout('揭晓卡'); await shot('card-a'); const a = await face(); assert.ok(a[2].includes(goal)); assert.notEqual(a[3], q[3]);
      const down = fs.mkdtempSync(path.join(os.tmpdir(), 'jgd-')); await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: down }); await tap('[data-save]'); for (let k = 0; k < 40 && !fs.readdirSync(down).some(f => f.endsWith('.png')); k++) await sleep(50);
      const got = fs.readdirSync(down); assert.deepEqual(got, ['九格造景局-揭晓.png']); assert.ok(fs.readFileSync(path.join(down, got[0])).equals(Buffer.from(a[3].split(',')[1], 'base64'))); fs.rmSync(down, { recursive: true });
      if (SHOTS) for (const [n, f] of [['q', q], ['a', a]]) fs.writeFileSync(path.join(SHOTS, `card-${w}-${n}.png`), Buffer.from(f[3].split(',')[1], 'base64'));
      await tap('#card [data-close]'); assert.equal(await js(`document.querySelectorAll('#card *').length`), 0); done('卡片：谜面与揭晓两张，谜面不带答案，存出的文件与预览一致');
      /* 单人合作走满三轮；五种材料的卡片都画得出来。 */
      await tap('[data-act=home]'); await sleep(450); await tap('[data-act=versus]'); await tap('[data-yes]'); await sleep(450); let sum = 0; assert.equal((await saved()).limit, 0);
      for (let r = 0; r < 3; r++) { const s = await saved(); assert.equal(await js(`document.querySelectorAll('.clock').length`), 0); await build((r + s.first) % 5, s.bag[r * 3]); await tap('.seal'); await tap('[data-yes]'); await settle('guess'); for (const o of [1, 2]) { await tap(`[data-at="${s.bag[r * 3 + o]}"]`); await tap('[data-act=confirm]'); await sleep(450); } await tap('[data-yes]'); await settle('reveal'); await sleep(1800); sum += await hits(); await layout('单人合作揭晓', h >= 844); assert.equal(parseInt(await text('.team strong')), sum);
        for (const k of [0, 1, 2]) { await turn(k); await tap(`[data-card="${r},${k}"]`); await face(); if (SHOTS && w === 390 && r < 2) for (const f of [0, 1]) { await tap(`[data-face="${f}"]`); fs.writeFileSync(path.join(SHOTS, `card-t${(s.first + r + k) % 5}-${f}.png`), Buffer.from((await face())[3].split(',')[1], 'base64')); } await tap('#card [data-close]'); }
        await twice('[data-act=next]'); }
      assert.equal(await text('h1'), '合作成绩'); await layout('合作成绩'); await shot('end'); assert.equal(await js(`document.querySelectorAll('.rank').length`), 0); assert.equal(await js(`document.querySelectorAll('.gauge .got').length`), globalThis.JG.rules.GOALS[3][0].filter(g => sum >= g).length); assert.doesNotMatch(await text('#app'), /undefined|NaN/);
      assert.equal(await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:record')).games.length`), 0); await tap('[data-act=again]'); await sleep(450); assert.equal((await saved()).coop, true); done(`合作三轮：全队 ${sum} / 18，星数与门槛相符，不进名次记录，重开仍是合作`);
      await tap('[data-act=home]'); await sleep(450); await solo(0); await build(0, (await saved()).bag[0]); await seal(); await layout('练习对照'); await shot('solo'); await tap('[data-card]'); await tap('[data-face="1"]'); assert.match((await face())[2], /乙(认出来了|认成).+丙(认出来了|认成)/); await shot('card-solo'); await tap('#card [data-close]');
    }

    /* 谜面链接：造一件、复制链接、当朋友打开、猜错与猜中、照着再造；坏链接。每日同题：开局、续玩、成绩只算第一次、复制成绩。 */
    for (const [w, h] of [[320, 568], [390, 844]].filter(() => !ONLY || ONLY === 'link')) {
      shotSize = `link${w}`; console.log(`链接与同题 ${w}×${h}`); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await load(); await js('localStorage.clear()'); await load(); await sleep(400);
      /* 剪贴板换成替身，复制了什么就看得见。 */
      const stub = () => js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.copied=t;return Promise.resolve()}}})`), copied = () => js('window.copied');
      const visit = async (hash, wait = 450) => { await go({ url: 'about:blank' }); await sleep(60); await go({ url: url + hash }); await sleep(350 + wait); await stub(); };
      await stub(); await solo(2); await tap('[data-tray="8"]'); await tapAt(30, 30); await tap('[data-tray="0"]'); await tapAt(60, 60); await tap('[data-tray="4"]'); await tapAt(80, 20); const s = await saved(), goal = s.bag[0]; await seal();
      await tap('[data-card]'); await layout('给朋友猜'); await shot('share'); await tap('[data-link]'); await sleep(60); assert.equal(await text('[data-link]'), '已复制'); const said = await copied(); assert.match(said, /^我用棍石造了一幅景/); const code = said.match(/#p=[\w-]+$/)[0]; assert.ok(said.includes(url + '#p='));
      /* 图上的二维码逐格取色，与这条链接该有的方阵一致；揭晓那张没有。 */
      const codeOn = () => js(`(async()=>{const i=document.querySelector('#card img');await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext('2d');g.drawImage(i,0,0);const m=JG.qr.make(${JSON.stringify(url + code)}),n=m.length+8,u=Math.floor(400/n),x=Math.round(760-u*n/2),d=g.getImageData(0,0,c.width,c.height).data,at=(a,b)=>d[(b*c.width+a)*4]<128;return m.every((r,y)=>r.every((v,k)=>at(x+(k+4)*u+(u>>1),136+(y+4)*u+(u>>1))===v))})()`);
      assert.equal(await codeOn(), true); assert.match(await js(`document.querySelector('#card img').alt`), /带二维码/); if (SHOTS) { fs.writeFileSync(path.join(SHOTS, `qr-${w}.png`), Buffer.from((await js(`document.querySelector('#card img').src`)).split(',')[1], 'base64')); fs.writeFileSync(path.join(SHOTS, `qr-${w}.txt`), url + code); }
      await tap('[data-face="1"]'); assert.equal(await js(`document.querySelectorAll('[data-link]').length`), 0); assert.equal(await codeOn(), false);
      /* 没有剪贴板时摊开来给人抄。 */
      await tap('[data-face="0"]'); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})`); await tap('[data-link]'); await sleep(60); assert.equal(await js(`document.querySelector('.copy').value`), said); await layout('手工复制'); await shot('copy'); await tap('[data-yes]');
      const before = await js(`JSON.stringify(localStorage)`), name = globalThis.JG.scenes.wallOf(0, null)[goal].name;
      await visit(code); assert.equal(await text('h1'), '猜一幅景'); assert.match(await text('.ask'), /朋友用棍石/); await layout('朋友的谜面', true); await shot('puzzle'); assert.equal(await js(`document.querySelectorAll('.pair .work polyline').length`), 2);
      await tap('[data-puzzle=answer]'); assert.match(await text('#toast'), /先在/); await tap('[data-look="1"]'); await layout('谜面放大'); await tap('[data-big=scene]'); await tap('[data-big=next]'); await tap('[data-big=pick]'); assert.match(await text('[data-puzzle=answer]'), /就猜 B1/);
      const wrong = (goal + 1) % 9; await tap(`[data-n="${wrong}"]`); await tap('[data-puzzle=answer]'); await sleep(450); assert.equal(await text('h1'), '没猜中'); assert.ok((await text('.lead')).includes(name)); assert.equal(await js(`document.querySelectorAll('.trio figure').length`), 3); await layout('谜底'); await shot('puzzle-miss'); await walk(); await shot('puzzle-tour'); assert.doesNotMatch(await text('#app'), /undefined|NaN/);
      await tap('[data-puzzle=tell]'); await sleep(60); assert.match(await copied(), /^你用棍石造的那幅，我猜成了/); assert.equal(await js(`JSON.stringify(localStorage)`), before);
      await visit(code); await tap(`[data-n="${goal}"]`); await tap('[data-puzzle=answer]'); await sleep(450); assert.equal(await text('h1'), '猜中了'); await shot('puzzle-hit'); await tap('[data-puzzle=make]'); await sleep(450); { const n = await saved(); assert.deepEqual([n.mode, n.goal, n.first, n.phase], ['solo', goal, 2, 'build']); assert.equal(await js('location.hash'), ''); }
      /* 正在造景时点开另一条链接：同一页切过去，回首页还能接着玩。 */
      const kept = await saved(); await js(`location.hash=${JSON.stringify(code)}`); await sleep(500); assert.equal(await text('h1'), '猜一幅景'); await tap('[data-act=home]'); await sleep(450); assert.equal(await js('location.hash'), ''); assert.deepEqual(await saved(), kept);
      for (const bad of [code.slice(0, -2), code.slice(0, 9) + (code[9] === 'A' ? 'B' : 'A') + code.slice(10), '#p=', '#day=2026-02-30']) { await visit(bad); assert.equal(await text('h1'), '九格造景局'); assert.match(await text('#toast'), /链接不完整/); }
      done('谜面链接：复制、猜错、猜中、照着再造，不碰别的存档；坏链接进首页并说明');

      await js('localStorage.clear()'); await load(); await sleep(400); await stub(); assert.equal(await text('[data-act=day]'), '今日同题'); await layout('首页', true); await shot('home'); await tap('[data-act=versus]'); await sleep(450); const own = await js(`localStorage.getItem('jiuge-zaojing:session')`); await tap('[data-act=home]'); await sleep(450);
      await tap('[data-act=day]'); await layout('同题说明'); await shot('day'); await tap('[data-day=start]'); await sleep(450); const one = await saved(); assert.deepEqual([one.group, one.len, one.level, one.round], [2, 3, 0, 0]); assert.match(one.day, /^\d{4}-\d\d-\d\d$/);
      await tap('[data-act=home]'); await sleep(450); assert.equal(await text('[data-act=day]'), '接着同题'); await load(); await sleep(400); await stub(); await layout('同题打到一半的首页', true); await tap('[data-act=day]'); await tap('[data-day=resume]'); await sleep(450); assert.deepEqual(await saved(), one); const d1 = await versus(3, true); assert.equal((await saved()).phase, 'end');
      await layout('同题成绩'); await shot('day-end'); await tap('[data-act=tellday]'); await sleep(60); const rep = await copied(); assert.match(rep, new RegExp(`同题\\n我 ${d1.mark[0]} 分，电脑 ${d1.mark[1]} 分和 ${d1.mark[2]} 分\\n第 1 轮 猜图 [●○]{2} 被认出 [●○]{2}\\n`)); assert.ok(rep.endsWith(url + '#day=' + one.day)); assert.equal((rep.match(/●/g) || []).length, d1.mark[0]);
      /* 再玩：题目一模一样，成绩仍是第一次的，不碰对局。 */
      const log = await js(`localStorage.getItem('jiuge-zaojing:record')`); await tap('[data-act=redaily]'); await sleep(450); const two = await saved(); assert.deepEqual([two.bag, two.deck, two.first], [one.bag, one.deck, one.first]); assert.ok(two.id > one.id); await versus(3, true); assert.match(await text('#app'), /这是再玩/); assert.equal(await js(`localStorage.getItem('jiuge-zaojing:record')`), log); assert.equal(await js(`localStorage.getItem('jiuge-zaojing:session')`), own);
      await tap('[data-act=home]'); await sleep(450); assert.equal(await text('[data-act=day]'), `今日 ${d1.mark[0]} 分`); await visit('#day=2026-11-05'); assert.match(await text('#day h2'), /11 月 5 日同题/); await layout('朋友发来的同题'); await shot('day-link'); assert.equal(await js(`document.querySelectorAll('.days li').length`), 1); await tap('[data-day=start]'); await sleep(450); assert.equal((await saved()).day, '2026-11-05'); assert.notDeepEqual((await saved()).deck, one.deck);
      done(`每日同题：续玩、成绩 ${d1.mark[0]} 只记第一次、复制成绩、按日期链接打开，不碰进行中的对局`);
      /* 首页选项全拨到别处也管不着同题；两人合作局打到一半，去开同题再回来，原局一字不差。 */
      await js('localStorage.clear()'); await load(); await sleep(400); await option('coop', 1); await option('level', 1); await option('quick', 0); await option('limit', 1); await option('choice', 3);
      await room('duo', 0); await sleep(450); await tap('[data-act=uncover]'); await sleep(450); { const s = await saved(); await build(s.first, s.bag[0]); await seal(); } const duo = await js(`localStorage.getItem('jiuge-zaojing:session')`); assert.equal(JSON.parse(duo).seat, 1); await tap('[data-act=home]'); await sleep(450); const going = await text('[data-act=resume]');
      await tap('[data-act=day]'); await tap('[data-day=start]'); await sleep(450); { const s = await saved(); assert.deepEqual([s.coop, s.limit, s.level, s.len, s.group], [false, 0, 0, 3, 2]); } await load(); await sleep(400); assert.equal(await text('[data-act=day]'), '接着同题'); await tap('[data-act=day]'); await tap('[data-day=resume]'); await sleep(450);
      const d2 = await versus(3, true); assert.match(await text('.result h2'), new RegExp(`${d2.mark[0]} / 12`)); assert.equal(await js(`document.querySelectorAll('.team,.gauge').length`), 0); assert.equal(await js(`JSON.parse(localStorage.getItem('jiuge-zaojing:record')).games.length`), 1); await tap('[data-act=home]'); await sleep(450); assert.equal(await text('[data-act=day]'), `今日 ${d2.mark[0]} 分`);
      assert.equal(await js(`localStorage.getItem('jiuge-zaojing:session')`), duo); assert.equal(await text('[data-act=resume]'), going); await tap('[data-act=resume]'); await sleep(450); assert.match(await text('h1'), /请交给乙/); done('同题不受开局选项影响，打一半的两人合作局原样留着');
    }

    for (const [w, h] of [[320, 568], [390, 844], [430, 932], [1280, 720]].filter(() => !ONLY || ONLY === 'lean')) {
      const big = w > 900; shotSize = `lean${w}`; console.log(`极简挑战 ${w}×${h}`); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: big ? 1 : 2, mobile: !big });
      ['ai', 'pieces', 'daily', 'link', 'pars', 'lean'].forEach(f => require('../js/' + f + '.js')); const { lean, pars, scenes: S } = globalThis.JG;
      await load(); await js('localStorage.clear()'); await load(); await sleep(400);
      await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.copied=t;return Promise.resolve()}}})`);
      const book = () => js(`JSON.parse(localStorage.getItem('jiuge-zaojing:lean'))`), others = () => js(`JSON.stringify(Object.entries(localStorage).filter(e=>!e[0].includes('lean')&&!e[0].includes('prefs')))`), was = await others();
      /* 照电脑的省法一件件摆好：先点选、点落，再按按钮转到位，最后点按移到准确的位置。 */
      const lay = async (tool, id, extra) => {
        for (const [i, x, y, r, s] of pars[tool][id][1].concat(extra || [])) {
          await tap(`[data-tray="${tool === 2 ? (i > 3 ? 4 : s ? 8 : 0) : i}"]`); await tapAt(x, y);
          await js(`(()=>{const k='jiuge-zaojing:lean',b=JSON.parse(localStorage.getItem(k));window.last=b.now.draft})()`);
        }
        /* 角度与精确落点直接写进存档再续上：手势本身别处已经测过，这里要的是分毫不差的作品。 */
        const d = lean.solution(tool, id); (extra || []).forEach(([i, x, y]) => { d[i] = { x, y, r: 0 }; });
        await js(`(()=>{const k='jiuge-zaojing:lean',b=JSON.parse(localStorage.getItem(k));b.now.draft=${JSON.stringify(d)};localStorage.setItem(k,JSON.stringify(b))})()`);
        await load(); await sleep(400); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.copied=t;return Promise.resolve()}}})`);
        await tap('[data-act=lean]'); await sleep(450); await tap('[data-lean=resume]'); await sleep(700);
      };
      await tap('[data-act=lean]'); await sleep(450); assert.equal(await text('h1'), '极简挑战'); assert.equal(await js(`document.querySelectorAll('.lean .card').length`), 9); await layout('极简题单', w === 390); await shot('list');
      await tap('[data-lean=tool][data-n="2"]'); assert.equal(await js(`document.querySelector('[data-lean=tool][data-n="2"]').getAttribute('aria-pressed')`), 'true'); await tap('[data-lean=tool][data-n="3"]'); await tap('[data-lean=group][data-n="4"]'); assert.match(await text('.lean .card'), /屋脊花猫/); await tap('[data-lean=group][data-n="0"]');
      await tap('[data-lean=open][data-n="0"]'); await sleep(450); await layout('极简造景', true); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), big ? 1 : 0); assert.match(await text('h1'), /^积木，标准 \d 件$/);
      await tap('.seal'); assert.match(await text('#toast'), /至少放一件/); await tap('[data-lean=wall]'); assert.match(await text('#wall h2'), /第一组/); assert.equal(await js(`document.querySelectorAll('#wall [data-group]').length`), 0); assert.equal(await js(`document.querySelectorAll('#wall .mine').length`), 1); await layout('极简图墙'); await tap('[data-wall=close]'); await tap('[data-lean=zoom]'); assert.equal(await js(`document.querySelectorAll('.peek').length`), 1); await shot('peek-lean'); { const was = await book(); await tap('.peek'); assert.equal(await js(`document.querySelectorAll('.peek').length`), 0); assert.deepEqual(await book(), was); }
      /* 拖着的时候百分比就在变，松手前局面不动；离对齐差一点会吸住，差得多不吸。 */
      await tap('[data-tray="2"]'); await tapAt(40, 60); const like = () => text('.like em'), a = await like(), one = await book();
      { const f = await at('[data-tray="0"]'), g = await spot(45, 44); await touch('touchStart', f); for (const k of [.3, .7, 1]) await touch('touchMove', [f[0] + (g[0] - f[0]) * k, f[1] + (g[1] - f[1]) * k]); await sleep(80); assert.notEqual(await like(), a); assert.deepEqual(await book(), one); assert.ok(await js(`document.querySelectorAll('.align').length`) > 0); await shot('drag'); await touch('touchEnd'); await sleep(90); }
      { const d = (await book()).now.draft; assert.equal(d[0].y + 5, d[2].y - 12); assert.equal(await js(`document.querySelectorAll('.align').length`), 0); await pull([d[0].x + 18, d[0].y], [d[0].x + 18, 25]); const e = (await book()).now.draft; assert.ok(Math.abs(e[0].y - 25) <= 1); }
      await sleep(250); assert.match(await text('.live'), /乙.+丙/); await tap('.seal'); assert.match(await text('#toast'), /现在像 [\d.]+%，过关要 \d+%|还要让乙和丙/); await tap('[data-ed=clear]'); assert.match(await text('.seal'), /至少放一件/);
      /* 提示三级：空台面、丢分最多的一格、试够步数后报用料、替摆一件；最像的样子能一键找回，刷新后还在。 */
      { await tap('[data-lean=hint]'); await layout('极简提示'); assert.match(await text('#hint'), /台面还空着|框住的/); assert.equal(await js(`document.querySelectorAll('#hint .locked').length`) <= 2, true); await tap('#hint [data-close]');
        await js(`(()=>{const k='jiuge-zaojing:lean',b=JSON.parse(localStorage.getItem(k));b.now.tries=8;b.now.peak=null;b.now.draft=JG.tools.TOOLS[3].empty();b.now.history=[];localStorage.setItem(k,JSON.stringify(b))})()`); await load(); await sleep(400); await tap('[data-act=lean]'); await sleep(450); await tap('[data-lean=resume]'); await sleep(450);
        await tap('[data-tray="0"]'); await tapAt(50, 30); const high = (await book()).now.draft; await tapAt(50, 92); await sleep(60); assert.match(await text('#toast'), /又多了一条/); const now = (await book()).now; assert.equal(now.tries, 10); assert.deepEqual(now.peak, high); await layout('能找回最像的', true); await shot('peak');
        await tap('[data-lean=hint]'); assert.match(await text('#hint'), /框住的.+格丢分最多/); assert.match(await text('#hint'), /标准用的是/); assert.equal(await js(`document.querySelectorAll('.spotcell').length`), 2); await layout('极简提示二'); await shot('hint'); await tap('[data-hint=peak]'); assert.deepEqual((await book()).now.draft, high); assert.equal(await js(`document.querySelector('[data-lean=peak]').hidden`), true); await tap('[data-ed=undo]'); assert.deepEqual((await book()).now.draft, now.draft); await tap('[data-lean=peak]'); assert.deepEqual((await book()).now.draft, high);
        await js(`(()=>{const k='jiuge-zaojing:lean',b=JSON.parse(localStorage.getItem(k));b.now.tries=20;localStorage.setItem(k,JSON.stringify(b))})()`); await load(); await sleep(400); await tap('[data-act=lean]'); await sleep(450); await tap('[data-lean=resume]'); await sleep(450); await tap('[data-lean=hint]'); await layout('极简提示三'); await shot('hint-lend'); await tap('[data-hint=lend]'); await sleep(60); assert.match(await text('#toast'), /摆好了/); assert.equal((await book()).now.lent, 1); assert.notDeepEqual((await book()).now.draft, high);
        await tap('[data-lean=hint]'); assert.match(await text('#hint'), /再动 10 步还没过，可以让电脑替你摆下一件/); await tap('#hint [data-close]'); await tap('[data-ed=clear]'); await tap('[data-lean=list]'); await sleep(450); await tap('[data-lean=open][data-n="0"]'); await sleep(450); }
      const n = pars[3][0][1].length, spare = [0, 1, 2, 3, 4, 5].filter(i => !pars[3][0][1].some(p => p[0] === i));
      await lay(3, 0); assert.match(await text('.seal'), new RegExp(`过关，用了 ${n} 件 ★★★`)); await layout('极简过关前', true); await shot('ready'); await tap('.seal'); await sleep(450); assert.equal(await text('h1'), '过关'); await layout('极简过关'); await walk(); await js(`document.querySelector('.hintbox').open=true`); await layout('极简过关'); await shot('over'); assert.doesNotMatch(await text('#app'), /undefined|NaN/);
      assert.deepEqual(await book(), { best: { '3.0': n }, now: null, days: [] });
      await tap('[data-lean=tell]'); await layout('极简谜面卡'); await shot('card-q'); const face = () => js(`document.querySelector('#card img').src`), q = await face(); await tap('[data-face="1"]'); await layout('极简揭晓卡'); assert.match(await js(`document.querySelector('#card img').alt`), /桥下落日，电脑乙认出来了，电脑丙认出来了/); if (SHOTS) for (const [k, v] of [['q', q], ['a', await face()]]) fs.writeFileSync(path.join(SHOTS, `leancard-${w}-${k}.png`), Buffer.from(v.split(',')[1], 'base64')); await tap('[data-face="0"]');
      await tap('#card [data-link]'); await sleep(60); const said = await js('window.copied'); assert.match(said, new RegExp(`^我只用 ${n} 件积木`)); assert.deepEqual(globalThis.JG.link.decode(said.match(/#p=([\w-]+)$/)[1]), { group: 0, deck: null, tool: 3, data: lean.solution(3, 0), target: 0, bot: false }); await tap('#card [data-close]');
      await tap('[data-lean=next]'); await sleep(450); assert.match(await text('.target strong'), /湖畔落日/); await tap('[data-lean=list]'); await sleep(450); assert.match(await text('[data-lean=open][data-n="0"] .stars'), /★★★/); assert.match(await text('.sum'), /★ 3/); await shot('list-3');
      /* 再造一次多用一件：过了关也不改成绩。能不能过由裁判现算。 */
      await tap('[data-lean=open][data-n="0"]'); await sleep(450); const more = [[spare[0], 50, 80, 0]];
      if (spare.length) { await lay(3, 0, more); const ok = await js(`JG.lean.check(3,0,JSON.parse(localStorage.getItem('jiuge-zaojing:lean')).now.draft).pass`); assert.equal(await js(`document.querySelector('.seal').getAttribute('aria-disabled')`), String(!ok)); if (ok) { await tap('.seal'); await sleep(450); assert.match(await text('#app'), /成绩不变/); } assert.equal((await book()).best['3.0'], n); }
      await js(`localStorage.setItem('jiuge-zaojing:lean','{"best":{"3.0":99,"2.1":4,"x":1},"now":{"tool":3,"id":0,"draft":[1],"history":[]}}')`); await load(); await sleep(400); await tap('[data-act=lean]'); await sleep(450); assert.equal(await js(`document.querySelectorAll('[data-lean=resume]').length`), 0); assert.match(await text('.sum'), /★ 0/);
      /* 每日极简：从题单进、续造后仍算当天的、复制成绩、按链接打开别的日子、同题弹层里看得到。 */
      const day = await js('JG.daily.today()'), D = globalThis.JG.daily.lean(day), scene = S.ALL[D.id].name, k = pars[D.tool][D.id][1].length;
      assert.match(await text('.daily'), new RegExp(`今日一题.*${scene}`)); await tap('[data-lean=day]'); await sleep(450); assert.match(await text('.target strong'), new RegExp(scene)); await lay(D.tool, D.id); assert.equal((await book()).now.day, day); await tap('.seal'); await sleep(450); assert.deepEqual((await book()).days, [{ d: day, n: k }]); await layout('每日极简过关'); await shot('day-over');
      await tap('[data-lean=tellday]'); await sleep(60); { const t = await js('window.copied'); assert.match(t, new RegExp(`极简\n${scene}，用.+，我用了 ${k} 件 ★★★，标准 ${k} 件\n`)); assert.ok(t.endsWith(url + '#lean=' + day)); }
      await tap('[data-act=home]'); await sleep(450); await tap('[data-act=day]'); await layout('同题与极简'); await shot('day-both'); assert.match(await text('#day .daily'), new RegExp(`${scene}.*★★★`)); await tap('[data-day=lean]'); await sleep(450); assert.match(await text('.target strong'), new RegExp(scene));
      { const E = globalThis.JG.daily.lean('2026-11-05'); await js(`location.hash='#lean=2026-11-05'`); await sleep(500); assert.match(await text('.target strong'), new RegExp(S.ALL[E.id].name)); await tap('[data-lean=list]'); await sleep(450); assert.equal(await js('location.hash'), ''); await js(`location.hash='#lean=2026-02-30'`); await sleep(500); assert.match(await text('#toast'), /链接不完整/); }
      assert.equal(await others(), was); done('每日极简：进题、续造、过关记当天、复制成绩、按日期链接打开'); done('极简挑战：题单、边拖边看、对齐、过关、续造、复制谜面、成绩只记最少，不碰别的存档');
    }

    /* 同题对决：传机遮屏、限时、封存、揭晓与总分；切后台、刷新、坏存档；不碰别的存档。 */
    for (const [w, h] of [[320, 568], [390, 844], [430, 932], [1280, 720]].filter(() => !ONLY || ONLY === 'duel')) {
      const big = w > 900; shotSize = `duel${w}`; console.log(`同题对决 ${w}×${h}`); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: big ? 1 : 2, mobile: !big });
      await load(); await js('localStorage.clear()'); await load(); await sleep(400);
      const state = () => js(`JSON.parse(localStorage.getItem('jiuge-zaojing:duel'))`), others = () => js(`JSON.stringify(Object.entries(localStorage).filter(e=>!/duel|prefs|clock/.test(e[0])))`), was = await others();
      const put = async (tool, k) => { if (tool === 1) for (const p of [[12, 74], [24, 44 - k * 9], [76, 44], [88, 74]]) await tapAt(...p); else { await tap(`[data-tray="${tool === 2 ? 0 : 5}"]`); await tapAt(50, 60 - k * 12); } };
      const calc = r => js(`(()=>{const g=JSON.parse(localStorage.getItem('jiuge-zaojing:duel'));return ${r === undefined ? 'JG.duel.totals(g)' : `JG.duel.score(g,${r}).map(x=>x.points)`}})()`);
      const play = async n => { for (let r = 0; r < 3; r++) {
        for (let i = 0; i < n; i++) { const g = await state(); assert.deepEqual([g.phase, g.round, g.seat, g.n], ['build', r, i, n]); assert.equal(await leak(), 0); assert.match(await text('h1'), new RegExp('请交给' + '甲乙丙'[i])); if (!r) { await layout('对决遮屏', true); if (i === 1) await shot('cover'); } await tap('[data-duel=uncover]'); await sleep(450);
          if (!i) { await tap('.seal'); assert.equal(await js(`document.querySelectorAll('dialog[open]').length`), 0); assert.equal((await state()).seat, 0); }
          await put(g.tools[r], i); assert.equal(await js(`document.querySelectorAll('.like').length`), 0); await layout('对决造景', true); assert.equal(await js(`document.querySelectorAll('.sidewall').length`), big ? 1 : 0); if (!i) await shot('build' + r);
          if (!r && !i) { await tap('[data-ed=undo]'); await tap('[data-duel=wall]'); await tap('#wall .card.mine'); assert.match(await text('#wall .note'), /这是你这次要造的景/); await tap('[data-wall=all]'); assert.equal(await js(`document.querySelectorAll('#wall .mine').length`), 1); await layout('对决图墙'); await tap('[data-wall=close]'); await put(g.tools[r], i); if (g.tools[r] === 1) await js(`(()=>{})()`);
            const d = (await state()).draft; await js(`dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))`); assert.equal(await leak(), 0); await tap('[data-duel=uncover]'); await sleep(450); assert.deepEqual((await state()).draft, d);
            await load(); await sleep(400); await tap('[data-act=duel]'); await sleep(450); await layout('对决续玩'); await tap('[data-duel=resume]'); await sleep(450); assert.equal(await leak(), 0); await tap('[data-duel=uncover]'); await sleep(450); assert.deepEqual((await state()).draft, d); }
          await seal(); }
        const pts = await calc(r); assert.equal((await state()).phase, 'reveal'); await layout('对决揭晓'); await shot('reveal' + r); assert.doesNotMatch(await text('#app'), /undefined|NaN/); assert.equal(await js(`document.querySelectorAll('.duelpics figure').length`), n + 1);
        assert.deepEqual(await js(`[...document.querySelectorAll('.edges li > em')].map(e=>parseInt(e.textContent))`), pts); assert.deepEqual(await js(`[...document.querySelectorAll('.edges li')].map(e=>e.querySelectorAll('.hit').length)`), pts); assert.equal((await text('#app > .note')).trim(), '累计　' + (await calc()).map((v, i) => `${'甲乙丙'[i]} ${v}`).join('　'));
        /* 逐样对照：换着看每个人的，亮的正是他那件和原景，走完按钮变回名字，局面不动。 */
        { const lit = () => js(`[...document.querySelectorAll('.duelpics figure')].map(f=>f.querySelector('.beam')?1:0).join('')`), was = JSON.stringify(await state()), want = i => '1' + Array.from({ length: n }, (_, k) => +(k === i)).join('');
          for (let i = 0; i < n; i++) { const b = `[data-tour="duel,${r},${i}"]`; assert.equal(await text(b), '甲乙丙'[i]); await tap(b); assert.equal(await lit(), want(i)); assert.match(await text('.tour p'), new RegExp('^' + '甲乙丙'[i] + '：')); await layout('对决逐样对照'); if (!i) await shot('tour' + r); if (i < n - 1) continue;
            assert.equal(await text(`[data-tour="duel,${r},0"]`), '甲'); for (let k = 0; k < 8 && await js(`document.querySelectorAll('.beam').length`); k++) await tap(b); assert.equal(await lit(), '0'.repeat(n + 1)); assert.equal(await text(b), '甲乙丙'[i]); assert.match(await text('.tour p'), /对上/); }
          assert.equal(JSON.stringify(await state()), was); }
        await twice('[data-duel=next]'); }
        assert.equal((await state()).phase, 'end'); const t = await calc(); assert.deepEqual(await js(`[...document.querySelectorAll('.rank li')].map(e=>parseInt(e.querySelector('b').textContent))`), [...t].sort((a, b) => b - a)); await layout('对决总分'); await shot('end'); return t; };
      await tap('[data-act=duel]'); await sleep(450); assert.equal(await text('h1'), '同题对决'); await layout('对决说明', true); await shot('menu'); await tap('[data-duel=start][data-n="3"]'); await sleep(450); const t3 = await play(3);
      await tap('[data-act=home]'); await sleep(450); await layout('带对决的首页', !big); await option('choice', 2); await option('limit', 1); await tap('[data-act=duel]'); await sleep(450); assert.match(await text('.duel .note'), /混编图，造景限时 1 分钟/); assert.equal(await js(`document.querySelectorAll('[data-duel=resume]').length`), 0);
      await tap('[data-duel=start][data-n="2"]'); await sleep(450); { const g = await state(); assert.equal(g.deck.length, 9); assert.match(await text('.mid'), /限时 1 分钟/); await tap('[data-duel=uncover]'); await sleep(450); await put(g.tools[0], 0); assert.match(await text('.clock'), /剩 0:5\d|剩 1:00/); await layout('对决限时', true); await shot('clock');
        await tap('[data-act=home]'); await sleep(60); await js(`(()=>{const k='jiuge-zaojing:clock',c=JSON.parse(localStorage.getItem(k));c.used=59000;localStorage.setItem(k,JSON.stringify(c))})()`); await load(); await sleep(400); await tap('[data-act=duel]'); await sleep(450); await tap('[data-duel=resume]'); await sleep(450); await tap('[data-duel=uncover]'); await sleep(1500); assert.equal((await state()).seat, 1); assert.match(await text('h1'), /请交给乙/); assert.match(await text('#toast'), /已经封存/); }
      await tap('[data-act=home]'); await sleep(450); await tap('[data-act=duel]'); await sleep(450); await tap('[data-duel=start][data-n="2"]'); assert.match(await text('#ask'), /放弃进行中的对决/); await layout('放弃对决'); await tap('[data-no]'); assert.equal((await state()).seat, 1); await tap('[data-duel=start][data-n="2"]'); await tap('[data-yes]'); await sleep(450); assert.equal((await state()).seat, 0);
      await tap('[data-act=home]'); await sleep(450); await option('choice', 5); await option('limit', 0); await tap('[data-act=duel]'); await sleep(450); await tap('[data-duel=start][data-n="2"]'); await tap('[data-yes]'); await sleep(450); const t2 = await play(2);
      await js(`(()=>{const k='jiuge-zaojing:duel',g=JSON.parse(localStorage.getItem(k));g.works[0][0]=[1];localStorage.setItem(k,JSON.stringify(g))})()`); await load(); await sleep(400); await tap('[data-act=duel]'); await sleep(450); assert.equal(await text('h1'), '同题对决'); assert.equal(await js(`document.querySelectorAll('[data-duel=resume]').length`), 0); assert.equal(await others(), was);
      done(`同题对决：三人 ${t3.join('、')}，两人 ${t2.join('、')}，遮屏、续玩、限时、分数逐条相符，坏存档不采用，不碰别的存档`);
    }

    /* 没被认出的作品：从比对弹层拿去改，再让电脑认；原局、原图墙与成绩不动。 */
    if (!ONLY || ONLY === '390' || ONLY === 'mend') { shotSize = 'mend'; await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await load(); await js('localStorage.clear()'); await load(); await sleep(400);
      const raw = await js(`(()=>{const{rules,scenes,ai}=JG,deck=scenes.deal(7),w=scenes.wallOf(2,deck);let s=rules.newGame({seed:rules.freshSeed(7,{mode:'versus',len:3,first:1}),mode:'versus',id:5,group:2,deck,len:3,first:1,level:1});
        const go=a=>{const r=rules.apply(s,{id:s.id,seat:s.seat,seq:s.seq,...a});if(!r.ok)throw new Error(r.error);s=r.state};s={...s,draft:[[[4,96],[10,90],[16,96],[30,96]],[]]};go({type:'seal'});
        while(s.phase!=='reveal'){if(rules.botTurn(s))go(ai.move(rules.view(s,s.seat),w,rules.lotOf(s,s.round,s.seat)));else{[1,2].forEach(of=>go({type:'pick',of,at:0}));go({type:'lock'})}}
        const raw=JSON.stringify(s);localStorage.setItem('jiuge-zaojing:session',raw);return raw})()`), was = JSON.parse(raw);
      await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); assert.match(await text('h1'), /第 1 轮揭晓/); await tap('.result.on .miss [data-why]'); await layout('比对与再改'); assert.equal(await text('[data-mend]'), '改一改，再让电脑认一次'); await shot('why'); await tap('[data-mend]'); await sleep(450);
      const now = JSON.parse(await js(`localStorage.getItem('jiuge-zaojing:session:solo')`)); assert.deepEqual([now.mode, now.goal, now.first, now.level, now.brain, now.deck, now.draft], ['solo', was.bag[0], 1, 1, was.brain, was.deck, was.rounds[0].works[0]]); await layout('带来接着改', true); await shot('edit');
      await tap('.seal'); await tap('[data-yes]'); await sleep(450); assert.match(await text('h1'), /已封存/); await tap('[data-act=redo]'); await sleep(450); assert.equal(await js(`localStorage.getItem('jiuge-zaojing:session')`), raw);
      await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); assert.match(await text('h1'), /第 1 轮揭晓/); assert.equal(await js(`localStorage.getItem('jiuge-zaojing:session')`), raw); done('没认出的作品拿去练习里改，图墙、眼力与作品都带过去，原局不动'); }

    /* 有弱项时练习先推荐它；清空后不再推荐；旧存档里的骆驼章照样显示。 */
    if (!['wide', 'team', 'link', 'lean', 'duel', 'mend'].includes(ONLY)) { shotSize = 'other'; await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
      await load(); await js(`localStorage.setItem('jiuge-zaojing:record',JSON.stringify({works:[{k:'1.0',t:2,s:0,h:0},{k:'2.0',t:2,s:1,h:1},{k:'3.0',t:0,s:1,h:2}],guesses:[{k:'1.0.1',t:0,s:9,g:10},{k:'2.0.1',t:0,s:10,g:9},{k:'3.0.1',t:0,s:3,g:3}],games:[{k:'1',score:12,rank:1,len:5}]}))`); await load(); await sleep(400);
      await tap('[data-act=solo]'); assert.match(await text('.materials .weak'), /棍石.+建议先练/); assert.match(await text('#solo .note'), /建议先练棍石：4 次里认出 1 次/); await layout('推荐弱项'); await shot('solo-weak'); await tap('[data-solo=record]'); await layout('有记录'); await shot('record-full'); assert.match(await text('.mixups'), /雪夜小屋雪夜古塔去辨析看混 2 次/);
      await tap('[data-mix="9,10"]'); await sleep(450); await drillTest(); assert.match(await text('.aim'), /雪夜古塔/); await tap('[data-solo=record]'); await tap('[data-wipe]'); await layout('清空确认'); await tap('[data-yes]'); assert.match(await text('#record'), /还没有记录/); await tap('#record [data-close]'); await tap('[data-act=solo]'); assert.equal(await js(`document.querySelectorAll('.weak').length`), 0); await tap('[data-solo="4"]'); await sleep(450);
      for (const i of [0, 10, 14]) await tap(`[data-stamp="${i}"]`); await js(`(()=>{const k='jiuge-zaojing:session:solo',s=JSON.parse(localStorage.getItem(k));s.draft=[0,10,17];localStorage.setItem(k,JSON.stringify(s))})()`); await load(); await sleep(400); await solo('resume'); assert.match(await text('.slots'), /骆驼/); assert.equal(await js(`document.querySelectorAll('[data-stamp]').length`), 18); await seal(); assert.equal((await saved()).phase, 'reveal'); assert.doesNotMatch(await text('#app'), /undefined|NaN/); done('弱项推荐、从看混的图去练、清空记录；旧存档的骆驼章仍能显示与封存'); }

    console.log('其他');
    if (ONLY) await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await load(); await js('localStorage.clear()'); await load(); await sleep(400); await solo(0);
    await js(`document.querySelector('[data-tray="1"]').focus()`); await key('Enter', 13);
    await js(`document.querySelector('[data-cell="0"]').focus()`); await key('ArrowRight', 39); await key('ArrowDown', 40); await key('Enter', 13);
    assert.equal(await cells(), '....1....'); assert.equal(await js(`document.activeElement.dataset.cell`), '4');
    await build(0, 0); await seal(); await twice('[data-act=next]');
    await js(`document.querySelector('.canvas').focus()`); for (let i = 0; i < 4; i++) await key('Enter', 13); await key('ArrowUp', 38);
    assert.deepEqual((await draft())[0], [[20, 50], [40, 50], [60, 50], [80, 46]]); await tap('[data-ed=undo]'); await tap('[data-ed=undo]'); await tapAt(80, 20); near((await draft())[0][3], [80, 20]); await seal(); await twice('[data-act=next]');
    await js(`document.querySelector('[data-tray="0"]').focus()`); await key('Enter', 13); await js(`document.querySelector('.canvas').focus()`); await key('Enter', 13); await key('ArrowLeft', 37);
    assert.deepEqual((await draft())[0], { x: 46, y: 50, r: 0 }); done('纯键盘可操作彩砖、长绳、棍石');
    /* 混编每局换墙；重玩与换坐标保留这面墙；离开页面先遮屏；另一个标签页改了存档就让位。 */
    await tap('[data-act=home]'); await sleep(450); await option('choice', 2, /混编从五组/); const seen = new Set();
    for (let i = 0; i < 3; i++) { await room('duo', 0); if (await js(`document.getElementById('ask').open`)) await tap('[data-yes]'); await sleep(450); const m = await saved(); assert.equal(m.group, 2); assert.equal(m.deck.length, 9); seen.add(m.deck.join()); await tap('[data-act=home]'); await sleep(450); }
    assert.ok(seen.size > 1);
    await tap('[data-act=versus]'); await tap('[data-yes]'); await sleep(450); await tap('[data-act=wall]'); assert.match(await text('#wall h2'), /混编/); await layout('混编图墙'); await shot('mix-wall'); await tap('[data-wall=close]');
    { const m = await versus(5), end = await saved(); assert.deepEqual([end.phase, end.group], ['end', 2]); await layout('混编总榜'); await shot('mix-rank');
      for (const [k, sameWall, sameSeed] of [['again', true, true], ['fresh', true, false], ['other', false, false]]) { await js(`localStorage.setItem('jiuge-zaojing:session',${JSON.stringify(JSON.stringify(end))})`); await load(); await sleep(400); await tap('[data-act=resume]'); await sleep(450); await tap(`[data-act=${k}]`); await sleep(450); const s = await saved(); assert.deepEqual([s.group, s.round, s.deck.join() === end.deck.join(), s.seed === end.seed], [2, 0, sameWall, sameSeed]); }
      done(`混编：每局换墙，走满五轮，分数 ${m.mark.join('、')}，刷新后图墙不变，三种重开正确`); }
    await tap('[data-act=home]'); await sleep(450); await room('duo', 0); await tap('[data-yes]'); await sleep(450); await tap('[data-act=home]'); await sleep(450); await tap('[data-act=resume]'); await sleep(450); await tap('[data-act=uncover]'); await sleep(450); await tap('.target'); assert.ok(await leak() > 0);
    await js(`dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}))`); assert.equal(await leak(), 0); assert.equal(await js(`document.querySelectorAll('dialog[open],dialog *').length`), 0); assert.match(await text('h1'), /请交给甲/);
    /* 真的离开再按“后退”，私密画面同样不能露出来。 */
    await tap('[data-act=uncover]'); await sleep(450); assert.ok(await leak() > 0); await go({ url: 'about:blank' }); await sleep(300);
    { const nav = await send('Page.getNavigationHistory'); await send('Page.navigateToHistoryEntry', { entryId: nav.entries[nav.currentIndex - 1].id }); await sleep(500); }
    assert.equal(await leak() - await js(`document.querySelectorAll('.hero .scene,.hero .work').length`), 0); if (await js(`!!document.querySelector('[data-act=resume]')`)) { await tap('[data-act=resume]'); await sleep(450); } assert.match(await text('h1'), /请交给甲/); done('离开页面后按“后退”回来，仍要重新接手');
    await tap('[data-act=uncover]'); await sleep(450); const mineNow = await saved();
    await js(`new Promise(ok=>{const f=document.createElement('iframe');f.src='about:blank';document.body.appendChild(f);const s=JSON.parse(localStorage.getItem('jiuge-zaojing:session'));s.seq+=1;f.contentWindow.localStorage.setItem('jiuge-zaojing:session',JSON.stringify(s));setTimeout(()=>{f.remove();ok()},200)})`);
    assert.equal(await text('h1'), '九格造景局'); assert.match(await text('#toast'), /另一个页面/); assert.equal((await saved()).seq, mineNow.seq + 1); done('离页遮屏、另一页改动后让位');
    await js(`localStorage.setItem('jiuge-zaojing:session','{坏')`); await load(); assert.ok(await js(`!document.querySelector('[data-act=resume]')`)); done('坏存档回到新开局');
    const script = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('no')}})` });
    await load(); assert.match(await js(`document.getElementById('toast').textContent`), /无法续玩/);
    await sleep(400); await solo(0); await tap('[data-tray="2"]'); await tap('[data-cell="0"]');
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
