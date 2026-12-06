// 临时截图工具：无头浏览器打开房间页面并保存截图
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const PORT = 9348;
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'room-shot-profile-' + process.pid);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'room-shot.png');
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'http://127.0.0.1:5177/modules/pavlov-b.html',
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
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(1200);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('SHOT', out);
  ws.close();
} finally {
  chrome.kill();
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
