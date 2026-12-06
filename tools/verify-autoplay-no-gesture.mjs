/** 验证：浏览器带 --autoplay-policy=no-user-gesture-required 时，状态二无需任何点击自动播录音。 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9366;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-autoplay-profile');
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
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
    const n = ++id; pending.set(n, res); cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await sleep(2500);

  // 全程不派发任何 Input 事件（不点击、不按键）
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(250);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(350);
  const state = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  await sleep(1200);
  const audio = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  console.log('状态', state.id, state.currentId);
  console.log('录音', JSON.stringify(audio));

  if (state.id !== 'face-watch') throw new Error('未进入第二状态');
  if (audio.unlocked !== false) throw new Error('不该被解锁（测试必须无任何用户操作）');
  if (audio.waitingUnlock !== false) throw new Error('录音仍在等待点击，自动播放未生效');
  if (!String(audio.src || '').includes('/narration/face-watch-')) throw new Error('没有播放录音');
  if (!(Number(audio.time) > 0)) throw new Error('录音未开始播放');
  console.log('RESULT PASS：无用户操作自动播放录音');
} catch (e) {
  console.error('验证失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
