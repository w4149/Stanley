import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9335;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-dual-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (path) => (await fetch(`http://127.0.0.1:${PORT}${path}`)).json();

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
    const n = ++id; pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await sleep(2000);

  await evaluate("document.getElementById('connect').click()");
  let status = '';
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    status = await evaluate("document.getElementById('status').textContent");
    if (status.includes('已连接')) break;
    if (status.includes('连接失败') || status.includes('重连已达上限')) break;
  }
  console.log('WS_STATUS', status);

  if (status.includes('已连接')) {
    await evaluate("document.getElementById('selftest').click()");
    await sleep(1800);
    await evaluate("window.__SIGNAL_DEBUG.injectFaces(2)");
    await sleep(200);
  }
  const count = await evaluate("document.getElementById('count').textContent");
  const faceNum = await evaluate("document.getElementById('faceCount').textContent");
  const tags = await evaluate("Array.from(document.querySelectorAll('#log li .tag')).map(e=>e.textContent).slice(0,6)");
  console.log('PRESS_COUNT', count);
  console.log('FACE_NUM', faceNum);
  console.log('LOG_TAGS', JSON.stringify(tags));

  const ok = status.includes('已连接') && Number(count) >= 1 && faceNum === '2'
    && tags.includes('按下') && tags.includes('松开') && tags.includes('人数');
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
