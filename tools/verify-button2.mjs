/**
 * 验证「按钮2」状态：
 *  - 按钮1 播满 10s 后按键 → 进入按钮2，中断旧录音、播 button-02-enter-01.mp3、Mac 屏心电图；
 *  - 前 10s 连按不打断、不进按钮3；
 *  - 10s 后再按 → 进入按钮3（占位、规则待给）；
 *  - 按钮2 录音真正播完：状态仍停在 button-2，Mac 屏换成状态一的环境视频循环。
 * 用调试入口免等 10s / 模拟录音播完，仍走真实状态切换与屏幕驱动。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9399;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-button2-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let ws;
try {
  let tabs = [];
  for (let i = 0; i < 30; i++) {
    try { tabs = await get('/json'); } catch { /* 等待 */ }
    const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
    if (page) { ws = page.webSocketDebuggerUrl; break; }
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
  const snapshot = () => evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var b=window.__SIGNAL_DEBUG.narratorButton();var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,count:s.count,screen:s.screen,ended:s.ended,pending:s.pending,locked:s.buttonLocked,elapsedMs:s.buttonElapsedMs,needLockMs:s.needButtonLockMs,looped:s.buttonLooped,btn:b,audioSrc:a.src,audioPending:a.pending,ecg:!!document.querySelector('.mac-screen .ecg-win'),video:!!document.querySelector('.mac-screen #macVideo'),iframe:!!document.querySelector('.mac-screen iframe'),narrWin:!!document.querySelector('.mac-screen .narr-win'),room:!!document.querySelector('.back-wall')}})()");

  await send('Runtime.enable');
  await sleep(2600);

  const mp3 = await fetch(URL + 'narration/button-02-enter-01.mp3');
  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');

  // 1) 按钮1 播满 10s 后按键 → 按钮2：中断旧音频、播第二次按按钮、心电图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-1')");
  await sleep(500);
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonUnlock()');
  await sleep(120);
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(500);
  const entered = await snapshot();

  // 2) 前 10s 连按不打断、不进按钮3
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(350);
  const blocked = await snapshot();

  // 3) 免等 10s 后再按 → 按钮3（占位）
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonUnlock()');
  await sleep(120);
  const unlocked = await snapshot();
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(350);
  const button3 = await snapshot();

  // 4) 重新进入按钮2，模拟录音真正播完：状态不变，Mac 屏换成状态一的环境视频循环
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-2')");
  await sleep(500);
  const replay = await snapshot();
  const replayAudio = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(600);
  const done = await snapshot();
  const videoInfo = await evaluate("(()=>{var v=document.querySelector('.mac-screen #macVideo');return v?{loop:v.loop,paused:v.paused,t:v.currentTime}:null})()");

  const mp3ok = mp3.status === 200;
  const ok = s0.count === 39 && mp3ok
    && entered.id === 'button-2' && entered.screen === 'ecg' && entered.ecg === true
    && String(entered.audioSrc).includes('button-02-enter-01.mp3') && entered.locked === true
    && entered.room === true
    && blocked.id === 'button-2' && blocked.locked === true && blocked.needLockMs === 10000
    && String(blocked.audioSrc).includes('button-02-enter-01.mp3') && blocked.ecg === true
    && unlocked.id === 'button-2' && unlocked.locked === false
    && button3.id === 'button-3' && button3.screen === 'ecg' && button3.ecg === true
    && replay.id === 'button-2' && replay.looped === false && replay.ecg === true
    && String(replayAudio.src).includes('button-02-enter-01.mp3')
    && done.id === 'button-2' && done.ended === false && done.screen === 'video'
    && done.looped === true && done.video === true && done.ecg === false
    && done.iframe === false && done.narrWin === false && done.room === true
    && done.audioPending === 0
    && videoInfo && videoInfo.loop === true && videoInfo.t > 0
    && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP3', mp3.status);
  console.log('ENTER BUTTON2', JSON.stringify({ id: entered.id, screen: entered.screen, src: entered.audioSrc, locked: entered.locked }));
  console.log('LOCKED PRESS', JSON.stringify({ id: blocked.id, locked: blocked.locked, src: blocked.audioSrc }));
  console.log('UNLOCKED', JSON.stringify({ id: unlocked.id, locked: unlocked.locked }));
  console.log('BUTTON3', JSON.stringify({ id: button3.id, screen: button3.screen, ecg: button3.ecg }));
  console.log('REPLAY', JSON.stringify({ id: replay.id, looped: replay.looped, src: replayAudio.src }));
  console.log('AUDIO DONE', JSON.stringify({ id: done.id, screen: done.screen, looped: done.looped, video: done.video, ended: done.ended }));
  console.log('VIDEO', JSON.stringify(videoInfo));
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
