import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9333;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  URL,
], { stdio: 'ignore' });

const get = async (path) => {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return r.json();
};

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
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id;
    pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await sleep(2500);

  const title = await evaluate('document.title');
  const env = await evaluate("document.getElementById('envinfo').textContent");
  const hasSignals = await evaluate("!!document.querySelector('.signals') && document.querySelectorAll('.signal').length");
  const hasDebug = await evaluate('typeof window.__SIGNAL_DEBUG');
  const moduleCount = await evaluate("document.querySelectorAll('#moduleList .module-item').length");
  const moduleNames = await evaluate("Array.from(document.querySelectorAll('#moduleList .module-item b')).map(e=>e.textContent).join('|')");
  const moduleBadge = await evaluate("document.querySelector('#moduleList .module-item em')?.textContent");
  const snapshotOk = await evaluate("(()=>{const s=window.__SIGNAL_DEBUG.snapshot();return s && s.v===1 && s.face.count===0 && typeof s.time.time==='string' && s.button.connected===false})()");

  // 时钟检查放在人脸注入之前：此时日志应为空，可验证时钟纯显示不写日志
  const clock1 = await evaluate("document.getElementById('clock').textContent");
  const clockDate = await evaluate("document.getElementById('clockDate').textContent");
  const clockApi = await evaluate("window.__SIGNAL_DEBUG.clock()");
  await sleep(1200);
  const clock2 = await evaluate("document.getElementById('clock').textContent");
  const clockFmt = /^\d{2}:\d{2}:\d{2}$/.test(clock1) && /\d{4}-\d{2}-\d{2}/.test(clockDate);
  const clockTicking = clock1 !== clock2 && clockApi === clock1;
  const logLenAtClock = await evaluate("document.querySelectorAll('#log li').length");

  const inject3 = await evaluate("(()=>{window.__SIGNAL_DEBUG.injectFaces(3);return document.getElementById('faceCount').textContent})()");
  const log3 = await evaluate("document.querySelector('#log li .tag')?.textContent");
  const inject0 = await evaluate("(()=>{window.__SIGNAL_DEBUG.injectFaces(0);return document.getElementById('faceCount').textContent})()");
  const faceState = await evaluate("document.getElementById('faceDot').className");

  console.log('TITLE', title);
  console.log('ENV', env);
  console.log('SIGNAL_CARDS', hasSignals);
  console.log('DEBUG_API', hasDebug);
  console.log('MODULE_COUNT', moduleCount);
  console.log('MODULE_NAMES', moduleNames);
  console.log('MODULE_BADGE', moduleBadge);
  console.log('SNAPSHOT_SHAPE', snapshotOk);
  console.log('INJECT_3', inject3);
  console.log('LOG_TAG', log3);
  console.log('INJECT_0', inject0);
  console.log('FACE_DOT', faceState);
  console.log('CLOCK_1', clock1);
  console.log('CLOCK_2', clock2);
  console.log('CLOCK_DATE', clockDate);
  console.log('CLOCK_FMT', clockFmt);
  console.log('CLOCK_TICKING', clockTicking);
  console.log('LOG_LEN_AFTER_CLOCK', logLenAtClock);

  const ok = String(title).includes('三信号') && hasSignals === 3 && hasDebug === 'object'
    && inject3 === '3' && inject0 === '0' && log3 === '人数'
    && clockFmt && clockTicking && logLenAtClock === 0
    && moduleCount >= 3 && String(moduleNames).includes('黄仁勋新闻')
    && moduleBadge === '打开 →' && snapshotOk === true;
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
