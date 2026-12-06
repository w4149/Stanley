/**
 * 验证：无人状态按键判定 + 乱按上限 + 全局状态重置。
 *
 * 断言：
 *  A) 无人状态+人脸0，单次按键：先挂短延迟判定（screamJudgePending=true），
 *     停手约 500ms 后触发怪叫 idle-scream（不是立即）；
 *  B) 同样场景连按 6 次（5s 窗口内）：触发乱按 anti-mash，mashCount=1；
 *  C) 全局周期内乱按最多 2 次：第 2 次狂按 mashCount=2；第 3 次狂按不再触发乱按，
 *     退化为停手后出怪叫；
 *  D) 无人状态 30s 无信号 → 全局重置：回未起算初始（armed=false、屏幕 text、
 *     视频停止）、乱按次数清零。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9379;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-scream-judge-profile-' + process.pid);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

try {
  let ws;
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* 等待浏览器就绪 */ }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到页面调试目标');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(ws);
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
    const n = ++id;
    pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  const st = () => evaluate('window.__SIGNAL_DEBUG.narrator()');
  const pressBurst = (n) => evaluate(`(()=>{for(let i=0;i<${n};i++)window.__SIGNAL_DEBUG.narratorPress();return true})()`);
  const fresh = async () => {
    await evaluate('window.__SIGNAL_DEBUG.narratorGlobalReset()');
    await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
    await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
    await sleep(200);
  };
  const drain = async () => {
    await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      const s = await st();
      if (s.id === 'idle-unattended' && s.pending === 0) break;
    }
  };

  await send('Runtime.enable');
  await sleep(2400);

  // A) 单次按键 → 短延迟判定 → 怪叫
  await fresh();
  await pressBurst(1);
  await sleep(80);
  const pendingJudge = await st();
  console.log('A 单次按键后', pendingJudge.id, '判定挂起', pendingJudge.screamJudgePending);
  const aImmediate = pendingJudge.id === 'idle-unattended' && pendingJudge.screamJudgePending === true;
  await sleep(650);
  const afterJudge = await st();
  console.log('A 停手后', afterJudge.id, afterJudge.lastScreamId);
  const aScream = afterJudge.id === 'idle-scream' && /scream-0[1-9]/.test(String(afterJudge.lastScreamId));

  // B) 连按 6 次 → 乱按（第 1 次）
  await fresh();
  await pressBurst(6);
  await sleep(200);
  const b1 = await st();
  console.log('B 连按6次', b1.id, b1.lastMashId, '计数', b1.mashCount, '/', b1.mashMax);
  const bMash1 = b1.id === 'anti-mash' && /mash-0[1-4]/.test(String(b1.lastMashId)) && b1.mashCount === 1;

  // C) 第 2 次乱按后达到上限，第 3 次狂按退化为怪叫
  await drain();
  await pressBurst(6);
  await sleep(200);
  const b2 = await st();
  console.log('C 第2次乱按', b2.id, '计数', b2.mashCount, '/', b2.mashMax);
  const cSecond = b2.id === 'anti-mash' && b2.mashCount === 2;

  await drain();
  await pressBurst(6);
  await sleep(120);
  const thirdImmediate = await st();
  console.log('C 第3次狂按(立即)', thirdImmediate.id, '计数', thirdImmediate.mashCount, '判定挂起', thirdImmediate.screamJudgePending);
  const cNoThirdMash = thirdImmediate.id !== 'anti-mash' && thirdImmediate.mashCount === 2;
  await sleep(650);
  const thirdScream = await st();
  console.log('C 第3次狂按(停手后)', thirdScream.id, thirdScream.lastScreamId);
  const cFallbackScream = thirdScream.id === 'idle-scream' && /scream-0[1-9]/.test(String(thirdScream.lastScreamId));

  // D) 全局重置：无人 30s 无信号 → 回到初始第一状态，清计数/计时但视频继续播放
  await evaluate('window.__SIGNAL_DEBUG.narratorGlobalReset()');
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await evaluate('window.__SIGNAL_DEBUG.narratorMashCount(5)');
  await sleep(600);
  const beforeReset = await st();
  const beforeVideo = await evaluate("(()=>{var v=document.querySelector('.mac-screen #macVideo');return v?{t:v.currentTime,paused:v.paused}:null})()");
  console.log('D 重置前', beforeReset.id, 'armed', beforeReset.armed, '计数', beforeReset.mashCount, 'screen', beforeReset.screen, '视频', JSON.stringify(beforeVideo));
  const dPreArmed = beforeReset.armed === true && beforeReset.mashCount === 5 && beforeVideo && beforeVideo.t > 0.1;
  await evaluate('window.__SIGNAL_DEBUG.narratorFastGlobalReset()');
  await evaluate("window.__SIGNAL_DEBUG.narratorTime('23:59:58')");
  await sleep(250);
  const afterReset = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var v=document.querySelector('.mac-screen #macVideo');return {...s,video:!!v,videoTime:v?v.currentTime:0,paused:v?v.paused:null}})()");
  console.log('D 重置后', afterReset.id, 'armed', afterReset.armed, '计数', afterReset.mashCount,
    'screen', afterReset.screen, 'video', afterReset.video, '视频进度', afterReset.videoTime, '静默', Math.round(afterReset.quietElapsedMs));
  const dReset = afterReset.id === 'idle-unattended' && afterReset.armed === true
    && afterReset.mashCount === 0 && afterReset.screen === 'video' && afterReset.video === true
    && afterReset.paused === false && afterReset.videoTime >= beforeVideo.t - 0.3;

  // 重置后仍是已起算的无人放映态，不再重等 10s
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(200);
  const reArmed = await st();
  console.log('D 放映态', reArmed.id, 'armed', reArmed.armed, 'screen', reArmed.screen);
  const dRearm = reArmed.armed === true && reArmed.screen === 'video';

  const ok = aImmediate && aScream && bMash1 && cSecond && cNoThirdMash && cFallbackScream
    && dPreArmed && dReset && dRearm && exceptions === 0;
  console.log('EXCEPTIONS', exceptions);
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
