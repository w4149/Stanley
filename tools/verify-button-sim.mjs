/**
 * 验证：诊断面板「模拟按下」按钮走完整信号链路（等同真实按键）。
 *
 * 断言：
 *  1) #btnSim 存在；真实 DOM 点击后 pressCount +1、按下/松开状态翻转；
 *  2) 发布总线 snapshot.button.count 同步、事件日志标注「模拟」；
 *  3) 调试入口 buttonSim() 同样触发；
 *  4) 无人放映（armed + face 0）时点模拟按钮会触发怪叫插曲（旁白链路打通）。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9377;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-button-sim-profile-' + process.pid);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

try {
  let ws;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* 等待浏览器就绪 */ }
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
  await sleep(2400);

  // 1) 按钮存在
  const exists = await evaluate("!!document.getElementById('btnSim')");
  console.log('BTN_EXISTS', exists);
  if (!exists) throw new Error('诊断面板缺少 #btnSim');

  const before = await evaluate("(()=>{var d=window.__SIGNAL_DEBUG;return {count:d.pressCount(),held:d.held(),snap:d.snapshot().button}})()");
  console.log('BEFORE', JSON.stringify(before));

  // 2) 真实 DOM 点击模拟按钮
  await evaluate("document.getElementById('btnSim').click()");
  await sleep(40);
  const during = await evaluate("(()=>{var d=window.__SIGNAL_DEBUG;return {count:d.pressCount(),held:d.held(),snap:d.snapshot().button}})()");
  await sleep(180);
  const after = await evaluate("(()=>{var d=window.__SIGNAL_DEBUG;return {count:d.pressCount(),held:d.held(),snap:d.snapshot().button,log:document.getElementById('log').textContent}})()");
  console.log('DURING', JSON.stringify(during));
  console.log('AFTER', JSON.stringify({ count: after.count, held: after.held, snap: after.snap }));

  const countUp = after.count === before.count + 1;
  const heldFlip = during.held === true && after.held === false;
  const snapSync = after.snap?.count === after.count && after.snap?.state === 'up';
  const logMarked = String(after.log).includes('模拟');
  console.log('CHECK', JSON.stringify({ countUp, heldFlip, snapSync, logMarked }));

  // 3) 调试入口 buttonSim() 同样触发
  const c0 = await evaluate('window.__SIGNAL_DEBUG.pressCount()');
  await evaluate('window.__SIGNAL_DEBUG.buttonSim()');
  await sleep(200);
  const c1 = await evaluate('window.__SIGNAL_DEBUG.pressCount()');
  console.log('DEBUG_ENTRY', c0, '->', c1);
  const debugWorks = c1 === c0 + 1;

  // 4) 无人放映 + face 0 → 点模拟按钮触发怪叫（旁白链路）
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
  await sleep(220);
  const idle = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  await evaluate("document.getElementById('btnSim').click()");
  await sleep(700); // 等 500ms 短延迟判定完成
  const scream = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,screamId:s.lastScreamId,screen:s.screen}})()");
  console.log('IDLE', idle.id, idle.armed, '-> SCREAM', JSON.stringify(scream));
  const narrationWorks = idle.armed === true && scream.id === 'idle-scream' && /scream-0[1-9]/.test(String(scream.screamId));

  const ok = exists && countUp && heldFlip && snapSync && logMarked && debugWorks && narrationWorks && exceptions === 0;
  console.log('EXCEPTIONS', exceptions);
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
