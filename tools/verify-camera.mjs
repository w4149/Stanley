import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9334;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-cam-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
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
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await sleep(2000);

  console.log('BEFORE_CLICK', await evaluate("document.getElementById('faceStatus').textContent"));
  await evaluate("document.getElementById('camStart').click()");
  console.log('CLICKED, waiting for model + camera...');

  let status = '';
  let faceCount = '';
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    status = await evaluate("document.getElementById('faceStatus').textContent");
    faceCount = await evaluate("document.getElementById('faceCount').textContent");
    if (status.includes('摄像头已开启')) break;
    if (status.startsWith('摄像头权限') || status.startsWith('没有找到') || status.startsWith('摄像头被') || status.startsWith('摄像头启动失败')) break;
  }
  console.log('STATUS', status);
  console.log('FACE_NUM', faceCount);
  console.log('CAM_START_DISABLED', await evaluate("document.getElementById('camStart').disabled"));
  console.log('CAM_STOP_DISABLED', await evaluate("document.getElementById('camStop').disabled"));

  const ok = status.includes('摄像头已开启') && faceCount !== '—';
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
