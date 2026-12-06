/**
 * 诊断：状态二到底有没有在播录音。
 * 场景 A：不点击页面（模拟未解锁自动播放）；场景 B：先真实点击一次再进状态二。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9361;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'diag-audio-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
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
  const click = async () => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 400, y: 300, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 400, y: 300, button: 'left', clickCount: 1 });
  };

  const run = async (label, doClick) => {
    await send('Page.reload', { ignoreCache: true });
    await sleep(2600);
    if (doClick) { await click(); await sleep(300); }
    const unlockedBefore = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().unlocked');
    await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
    await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
    await sleep(250);
    await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
    await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
    await sleep(250);
    const st = await evaluate('window.__SIGNAL_DEBUG.narrator()');
    console.log(`\n=== ${label} ===`);
    console.log('状态', st.id, '当前台词', st.currentId, 'pending', st.pending);
    console.log('点击前 unlocked =', unlockedBefore);
    for (let i = 0; i < 5; i++) {
      await sleep(500);
      const a = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
      console.log(`t+${((i + 1) * 0.5).toFixed(1)}s`, JSON.stringify(a));
    }
  };

  await run('场景 A：不点击页面', false);
  await run('场景 B：先真实点击一次', true);

  // 场景 C：进状态二时未点击，之后才点击 —— 录音应重试并真正播放
  await send('Page.reload', { ignoreCache: true });
  await sleep(2600);
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(250);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(350);
  const before = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  const hintVisible = await evaluate("(()=>{const h=document.querySelector('.narrator-audio-hint');return !!h && !h.hidden})()");
  console.log('画面提示可见 =', hintVisible);
  if (!hintVisible) throw new Error('等待解锁时 Mac 画面没有显示点击提示');
  await click();
  await sleep(1200);
  const after = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  console.log('\n=== 场景 C：进状态二后才点击 ===');
  console.log('点击前', JSON.stringify(before));
  console.log('点击后', JSON.stringify(after));
  if (!after.unlocked || !String(after.src || '').includes('/narration/face-watch-') || Number(after.time) <= 0) {
    throw new Error('点击后录音没有重试播放');
  }
  console.log('PASS：点击后录音重试并开始播放');
} catch (e) {
  console.error('诊断失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
