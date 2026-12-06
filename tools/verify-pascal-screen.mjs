/**
 * 验证第三状态的 Turbo Pascal 编程动画：
 *  1) 入场 Mac 屏是 Pascal 蓝屏（.tp-win），不是旁白窗口/视频
 *  2) 铺垫阶段逐字敲「其他代码」（字符数增长、不是 Hello World）
 *  3) 快进到 Hello World 阶段 → 敲的是 Hello World 源码
 *  4) 敲完 → 编译 → 运行输出「Hello, World!」→ 定格
 *  5) 离开状态后动画定时器被清理（字符数不再增长）
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9347;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-pascal-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let ws;
try {
  let tabs = [];
  for (let i = 0; i < 30; i++) {
    try { tabs = await get('/json'); } catch { /* 等待 */ }
    const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
    if (page) { ws = page.webSocketDebuggerUrl; break; }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到页面调试目标');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(ws);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  let id = 0;
  const pending = new Map();
  let exceptions = 0;
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions++;
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id;
    pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await sleep(2600);

  // 干净跳到第三状态；debugGoto 冻结 audioDone 自动退出，便于观察动画
  const goto = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-03')");
  await sleep(250);
  const dom0 = await evaluate("(()=>({tp:!!document.querySelector('.mac-screen .tp-win'),narr:!!document.getElementById('narrLine'),video:!!document.querySelector('.mac-screen #macVideo'),menu:document.querySelector('.tp-menubar')?.textContent||'',keys:document.querySelector('.tp-keys')?.textContent||''}))()");
  const st0 = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var p=window.__SIGNAL_DEBUG.narratorPascal();return {id:s.id,screen:s.screen,phase:p.phase,chars:p.chars,code:p.code,output:p.output}})()");

  // 铺垫代码逐字增长
  await sleep(700);
  const st1 = await evaluate("window.__SIGNAL_DEBUG.narratorPascal()");
  const growing = st1.chars > st0.chars && st1.phase === 'fill' && !st1.code.includes('Hello');

  // 快进到 Hello World 阶段
  await evaluate("window.__SIGNAL_DEBUG.narratorPascalHello()");
  await sleep(150);
  const hello0 = await evaluate("window.__SIGNAL_DEBUG.narratorPascal()");

  // 等敲完 + 编译 + 运行输出（Hello World 源码约 50 字符 × 55ms ≈ 2.8s + 900ms 编译）
  let helloRun = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    helloRun = await evaluate("(()=>{var p=window.__SIGNAL_DEBUG.narratorPascal();var o=document.getElementById('tpOutput');return {...p,outputText:o&&!o.hidden?o.textContent:''}})()");
    if (helloRun.phase === 'run') break;
  }
  const codeDone = helloRun.chars >= hello0.code.length;
  const ran = helloRun.phase === 'run' && helloRun.output === true
    && String(helloRun.outputText).includes('Hello, World!');

  // 定格：字符数不再变化
  const charsAtRun = helloRun.chars;
  await sleep(700);
  const frozen = await evaluate("window.__SIGNAL_DEBUG.narratorPascal()");
  const isFrozen = frozen.phase === 'run' && frozen.chars === charsAtRun;

  // 离开状态三 → 第一状态：动画清理（再等一段时间字符数也不变，phase=off，DOM 移除）
  // 注意状态四会沿用 Pascal 定格画面 10s，所以这里跳到状态一验证清理。
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('idle-unattended')");
  await sleep(500);
  const after = await evaluate("(()=>{var p=window.__SIGNAL_DEBUG.narratorPascal();return {...p,tp:!!document.querySelector('.mac-screen .tp-win')}})()");
  const cleaned = after.phase === 'off' && after.tp === false;

  console.log('GOTO', goto, 'DOM', JSON.stringify(dom0));
  console.log('ENTER', JSON.stringify(st0));
  console.log('GROW', growing, 'chars', st0.chars, '->', st1.chars);
  console.log('HELLO', JSON.stringify(hello0));
  console.log('RUN', JSON.stringify(helloRun), 'codeDone', codeDone, 'ran', ran);
  console.log('FROZEN', isFrozen, 'CLEANED', cleaned, JSON.stringify(after));
  console.log('EXCEPTIONS', exceptions);

  const ok = goto === true && dom0.tp === true && dom0.narr === false && dom0.video === false
    && String(dom0.menu).includes('Compile') && String(dom0.keys).includes('F9 Compile')
    && st0.id === 'state-03' && st0.screen === 'pascal' && st0.phase === 'fill'
    && growing === true && hello0.phase === 'hello' && String(hello0.code).includes('Hello, World!')
    && codeDone === true && ran === true && isFrozen === true && cleaned === true
    && exceptions === 0;

  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
