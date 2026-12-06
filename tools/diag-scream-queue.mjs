/**
 * 诊断：无人状态多次按键 + 人脸出现时，怪叫音频是否排队、状态切换时队列是否非空。
 * 打印每步的 state.id / pending / audio.src / lastScreamId。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9387;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'diag-scream-queue-profile-' + process.pid);
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, URL,
], { stdio: 'ignore' });

try {
  const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();
  let ws;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* wait */ }
    await sleep(300);
  }
  if (!ws) throw new Error('no debug target');
  const cdp = new globalThis.WebSocket(ws);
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
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  const snap = async (tag) => {
    const s = await ev("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,armed:s.armed,pending:s.pending,scream:s.lastScreamId,judge:s.screamJudgePending,src:a.src,ap:a.pending,time:a.time,fallback:a.fallbackUsed}})()");
    console.log(tag.padEnd(22), JSON.stringify(s));
    return s;
  };
  const fresh = async () => {
    await ev('window.__SIGNAL_DEBUG.narratorGlobalReset()');
    await ev('window.__SIGNAL_DEBUG.injectFaces(0)');
    await ev('window.__SIGNAL_DEBUG.narratorIdle()');
    await sleep(200);
  };
  await send('Runtime.enable');
  await sleep(2200);

  console.log('\n=== 场景 A：怪叫播放中再按键 ===');
  await fresh();
  await ev('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(650);
  await snap('第1次按键后');
  await ev('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(120);
  await snap('怪叫中再按1次');
  await sleep(1500);
  await snap('再等1.5s');

  console.log('\n=== 场景 B：间隔 700ms 连按 4 次 ===');
  await fresh();
  for (let i = 1; i <= 4; i++) {
    await ev('window.__SIGNAL_DEBUG.narratorPress()');
    await sleep(700);
    await snap('第' + i + '次按键+700ms');
  }

  console.log('\n=== 场景 C：按键出怪叫后人脸出现，观察进状态二时队列 ===');
  await fresh();
  await ev('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(650);
  await snap('怪叫触发');
  await ev('window.__SIGNAL_DEBUG.injectFaces(1)');
  await snap('人脸出现');
  // 等待注视达标（10s），中途每秒采样
  for (let i = 1; i <= 12; i++) {
    await sleep(1000);
    const s = await snap('人脸出现+' + i + 's');
    if (s.id !== 'idle-unattended' && s.id !== 'idle-scream') break;
  }

  cdp.close();
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* ignore */ }
}
