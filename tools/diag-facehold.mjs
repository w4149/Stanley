/**
 * 诊断：无人状态下人脸出现后，10 秒注视计时是否真的推进并进入第二状态。
 * 用真实路径——不调用 debugFastFaceHold，只注入人脸 1，靠每秒时钟推进。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9350;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'diag-facehold-profile');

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
  await sleep(2500);

  const snap = () => evaluate(`(()=>{const s=window.__SIGNAL_DEBUG.narrator();return {
    id:s.id, armed:s.armed, face:s.faceCount, screen:s.screen,
    hold:(s.faceHoldElapsedMs/1000).toFixed(1), need:(s.needFaceHoldMs/1000).toFixed(0),
    gate:document.getElementById('narratorGate').textContent,
    video:!!document.getElementById('macVideo'),
    paused:(()=>{const v=document.getElementById('macVideo');return v?v.paused:null})()
  }})()`);

  console.log('== 初始 ==', JSON.stringify(await snap()));

  // 冻结第二状态的 audioDone 自动退出，便于观察"是否进入过"
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  // 快进到无人放映状态（armed=true，视频循环）
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(300);
  console.log('== 无人放映 ==', JSON.stringify(await snap()));

  // 注入人脸 1 —— 走真实 onFace 路径，不碰 debugFastFaceHold
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  console.log('== 刚注入人脸 ==', JSON.stringify(await snap()));

  for (let i = 1; i <= 13; i++) {
    await sleep(1000);
    const s = await snap();
    console.log(`t+${i}s`, JSON.stringify(s));
  }
} catch (e) {
  console.error('诊断失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
