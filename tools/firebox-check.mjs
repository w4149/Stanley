// 验证墙上消防箱的门可以点击开合
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { findBrowser } from './browser.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 9344;
const PAGE_URL = 'http://127.0.0.1:5177/modules/pavlov-b.html';
const here = path.dirname(fileURLToPath(import.meta.url));
const profile = path.join(here, 'firebox-profile-' + process.pid);
const browser = findBrowser();

const child = spawn(browser, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--window-size=1200,800', PAGE_URL,
], { stdio: 'ignore' });

try {
  let targets = null;
  for (let i = 0; i < 50 && !targets; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await r.json();
    } catch { await sleep(200); }
  }
  const page = targets.find((t) => t.type === 'page' && t.url.includes('pavlov-b'));
  if (!page) throw new Error('未找到游戏页目标');

  const ws = new globalThis.WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.addEventListener('open', ok); ws.addEventListener('error', fail); });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };

  // 等待页面脚本完成绑定（Vite 首次编译可能慢于固定 sleep）
  for (let i = 0; i < 50; i++) {
    const ready = await evaluate("!!document.getElementById('fireBoxDoor') && !!window.__PAVLOV_DEBUG");
    if (ready) break;
    await sleep(200);
  }
  await sleep(300);
  const before = await evaluate("document.getElementById('fireBoxDoor').classList.contains('open')");
  await evaluate("document.getElementById('fireBoxDoor').click()");
  await sleep(700);
  const after = await evaluate("document.getElementById('fireBoxDoor').classList.contains('open')");
  const transform = await evaluate("getComputedStyle(document.getElementById('fireBoxDoor')).transform");
  await evaluate("document.getElementById('fireBoxDoor').click()");
  await sleep(700);
  const closed = await evaluate("document.getElementById('fireBoxDoor').classList.contains('open')");

  console.log('DOOR_BEFORE', before);
  console.log('DOOR_AFTER_CLICK', after);
  console.log('DOOR_TRANSFORM', transform);
  console.log('DOOR_AFTER_SECOND_CLICK', closed);
  const ok = before === false && after === true && closed === false && transform !== 'none';
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  ws.close();
  process.exitCode = ok ? 0 : 1;
} catch (err) {
  console.error('ERROR', err?.message ?? String(err), err?.stack ?? '');
  process.exitCode = 1;
} finally {
  child.kill('SIGKILL');
  const fs = await import('node:fs/promises');
  await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
}
