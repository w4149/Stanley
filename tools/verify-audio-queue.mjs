/**
 * 验证三项：
 *  A) 状态三 Turbo Pascal 编辑器随输入向下滚动跟随光标（scrollTop≈scrollMax），
 *     行号槽与代码区 line-height 一致；
 *  B) 怪叫去重：同一时刻只保留一条怪叫在播/排队，多次触发不叠加；
 *  C) 状态切换等音频清空：怪叫仍在播时注视达标 → 切换挂起（deferredExit），
 *     怪叫播完后才真正切进状态二。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9391;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-audio-queue-profile-' + process.pid);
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
  let exceptions = 0;
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions++;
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
  const st = () => ev('window.__SIGNAL_DEBUG.narrator()');
  const fresh = async () => {
    await ev('window.__SIGNAL_DEBUG.narratorGlobalReset()');
    await ev('window.__SIGNAL_DEBUG.injectFaces(0)');
    await ev('window.__SIGNAL_DEBUG.narratorIdle()');
    await sleep(200);
  };
  await send('Runtime.enable');
  await sleep(2200);

  // A) Pascal 滚动跟随
  await ev("window.__SIGNAL_DEBUG.narratorGoto('state-03')");
  await sleep(1800);
  const pascal = await ev("(()=>{var p=window.__SIGNAL_DEBUG.narratorPascal();var g=document.getElementById('tpGutter');var e=document.getElementById('tpEditor');return {...p,gLh:g?getComputedStyle(g).lineHeight:'',eLh:e?getComputedStyle(e).lineHeight:''}})()");
  console.log('A Pascal', JSON.stringify(pascal));
  const aPascal = pascal.phase === 'fill' && pascal.chars > 30
    && pascal.scrollMax > 0 && pascal.scrollTop >= pascal.scrollMax - 2
    && pascal.gLh === pascal.eLh && pascal.gLh !== '';

  // B) 怪叫去重：进 idle-scream 后连发 4 次 enter，pending 始终 1
  await fresh();
  await ev('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(650);
  const b0 = await st();
  const src0 = await ev('window.__SIGNAL_DEBUG.narratorAudio().src');
  for (let i = 0; i < 4; i++) {
    await ev("window.__SIGNAL_DEBUG.narratorFire('enter')");
    await sleep(60);
  }
  const b1 = await st();
  const src1 = await ev('window.__SIGNAL_DEBUG.narratorAudio().src');
  console.log('B 怪叫去重', b0.id, 'before', b0.pending, src0, '| after', b1.pending, src1);
  const bDedupe = b0.id === 'idle-scream' && b0.pending === 1
    && b1.pending === 1 && src1 === src0;

  // C) 状态切换等音频清空
  await fresh();
  await ev('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(650);
  const c0 = await st();
  console.log('C 怪叫在播', c0.id, 'pending', c0.pending);
  // 人脸出现（idle-scream 下不切），强制退出插曲回无人放映但怪叫继续播
  await ev('window.__SIGNAL_DEBUG.injectFaces(1)');
  await ev('window.__SIGNAL_DEBUG.narratorSkip()');
  await sleep(80);
  const c1 = await st();
  console.log('C 插曲退出后', c1.id, 'pending', c1.pending, 'armed', c1.armed);
  // 注视立即达标 → exitState 应因 pending>0 挂起
  await ev('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(120);
  const c2 = await st();
  console.log('C 注视达标(怪叫在播)', c2.id, 'deferred', c2.deferredExit, 'pending', c2.pending);
  const cHang = c2.id === 'idle-unattended' && c2.deferredExit === true && c2.pending > 0;
  // 等怪叫播完 → onAudioDrained 里执行挂起的切换
  let c3 = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    c3 = await st();
    if (c3.id === 'face-watch') break;
  }
  console.log('C 播完后', c3.id, 'deferred', c3.deferredExit, 'pending', c3.pending);
  // 切进状态二后它会立刻入队自己的 enter 录音，所以 pending=1 属正常；
  // 关键是：挂起期间没提前切（c2 仍是 idle-unattended），播完后才切。
  const cSwitched = c3.id === 'face-watch' && c3.deferredExit === false;

  const ok = aPascal && bDedupe && cHang && cSwitched && exceptions === 0;
  console.log('EXCEPTIONS', exceptions);
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* ignore */ }
}
