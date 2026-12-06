/** 验证诊断面板的人脸模拟按钮：± 增减、注入暂停真实检测、恢复真实、旁白状态同步。 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const PORT = 9351;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-face-sim-profile-' + process.pid);
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();
try {
  let ws;
  for (let i = 0; i < 30; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* 等待 */ }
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
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await sleep(2600);

  const snap = () => evaluate(`(()=>({
    count: document.getElementById('faceCount').textContent,
    status: document.getElementById('faceStatus').textContent,
    dot: document.getElementById('faceDot').className,
    injected: window.__SIGNAL_DEBUG.faces(),
    narratorFace: window.__SIGNAL_DEBUG.narrator().faceCount
  }))()`);
  const click = (id) => evaluate(`document.getElementById('${id}').click()`);

  const before = await snap();
  await click('facePlus');
  const plus1 = await snap();
  await click('facePlus');
  const plus2 = await snap();
  await click('faceMinus');
  const minus1 = await snap();
  await click('faceReal');
  const restored = await snap();

  const ok =
    before.count === '—' &&
    plus1.count === '1' && plus2.count === '2' && minus1.count === '1' &&
    plus1.status.includes('模拟注入') && plus1.dot.includes('warn') &&
    plus1.narratorFace === 1 && plus2.narratorFace === 2 &&
    restored.status === '已恢复真实检测' && !restored.dot.includes('warn');

  console.log('BEFORE', JSON.stringify(before));
  console.log('PLUS1', JSON.stringify(plus1));
  console.log('PLUS2', JSON.stringify(plus2));
  console.log('MINUS1', JSON.stringify(minus1));
  console.log('RESTORED', JSON.stringify(restored));
  if (!ok) throw new Error('人脸模拟按钮验证失败');
  console.log('RESULT PASS');
} catch (e) {
  console.error('验证失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
