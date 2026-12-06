// 截图：诊断面板里「录音状态」行的实际显示（状态二播放中）
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 9371;
const profile = path.join(DIR, 'audio-status-shot-profile-' + process.pid);
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'http://127.0.0.1:5177/',
], { stdio: 'ignore' });

try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { /* wait */ }
    if (tabs.some((t) => t.type === 'page')) break;
    await sleep(300);
  }
  const tab = tabs.find((t) => t.type === 'page');
  const { WebSocket } = globalThis;
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res) => { ws.onopen = res; });
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(2200);

  // 展开诊断面板，滚到旁白卡片
  await evaluate(`(() => {
    const d = document.getElementById('diagDetails');
    if (d) d.open = true;
    const card = document.getElementById('narratorCard');
    if (card) card.scrollIntoView({block:'center'});
  })()`);

  // 推进到状态二播放中
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(300);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(1400);

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const out = path.join(DIR, 'audio-status-shot.png');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('SHOT', out);
} finally {
  chrome.kill();
}
