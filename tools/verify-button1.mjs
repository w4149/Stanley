/**
 * 验证「按钮1」状态：
 *  - 状态二/三/四期间按一次按钮 → 直接中断当前录音，进入按钮1；
 *  - 按钮1 播 voice/第一次按按钮.mp3，Mac 屏是持续循环的心电图；
 *  - 前 10s 按键被吞掉（不打断、不进按钮2），10s 后按键进按钮2；
 *  - 按钮1 录音播完只把 Mac 屏换成状态一的环境视频循环，状态仍停在按钮1（不进入状态一）。
 * 用调试入口免等 10s / 模拟录音播完，仍走真实状态切换与屏幕驱动。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9397;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-button1-profile');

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
  const snapshot = () => evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var b=window.__SIGNAL_DEBUG.narratorButton();var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,count:s.count,screen:s.screen,scene:s.scene,ended:s.ended,pending:s.pending,locked:s.buttonLocked,elapsedMs:s.buttonElapsedMs,needLockMs:s.needButtonLockMs,looped:s.buttonLooped,btn:b,audioSrc:a.src,audioPending:a.pending,ecg:!!document.querySelector('.mac-screen .ecg-win'),trace:!!document.querySelector('.mac-screen .ecg-scroll path'),anim:document.querySelector('.mac-screen .ecg-scroll')?getComputedStyle(document.querySelector('.mac-screen .ecg-scroll')).animationName:'',video:!!document.querySelector('.mac-screen #macVideo'),iframe:!!document.querySelector('.mac-screen iframe'),narrWin:!!document.querySelector('.mac-screen .narr-win'),room:!!document.querySelector('.back-wall')}})()");

  await send('Runtime.enable');
  await sleep(2600);

  const mp3 = await fetch(URL + 'narration/button-01-enter-01.mp3');
  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');

  // 1) 状态二/三/四各自按一次按钮，都应中断当前音频进入按钮1 + 心电图画面
  const interrupts = [];
  for (const from of ['face-watch', 'state-03', 'state-04']) {
    await evaluate(`window.__SIGNAL_DEBUG.narratorGoto('${from}')`);
    await sleep(650);
    const before = await snapshot();
    await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
    await sleep(400);
    const after = await snapshot();
    interrupts.push({ from, beforeId: before.id, beforeSrc: before.audioSrc,
      id: after.id, screen: after.screen, scene: after.scene, audioSrc: after.audioSrc,
      ecg: after.ecg, trace: after.trace, anim: after.anim, locked: after.locked, room: after.room });
  }

  // 2) 前 10s 连按也不打断、不进按钮2
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(350);
  const blocked = await snapshot();

  // 3) 免等 10s 后再按 → 按钮2（规则待定义，屏幕仍是心电图）
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonUnlock()');
  await sleep(120);
  const unlocked = await snapshot();
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(350);
  const button2 = await snapshot();

  // 4) 重新进入按钮1，模拟录音真正播完：状态不变，Mac 屏换成状态一的环境视频循环
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-1')");
  await sleep(500);
  const replay = await snapshot();
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(500);
  const done = await snapshot();

  const mp3ok = mp3.status === 200;
  const entering = interrupts.every((r) => r.beforeId === r.from
    && String(r.beforeSrc || '').includes('.mp3')
    && r.id === 'button-1' && r.screen === 'ecg' && r.scene === 'room-ecg'
    && String(r.audioSrc).includes('button-01-enter-01.mp3')
    && r.ecg === true && r.trace === true && r.locked === true && r.room === true
    && r.anim === 'ecg-scroll');
  const ok = s0.count === 39 && mp3ok && entering
    && blocked.id === 'button-1' && blocked.locked === true && blocked.needLockMs === 10000
    && String(blocked.audioSrc).includes('button-01-enter-01.mp3') && blocked.ecg === true
    && unlocked.id === 'button-1' && unlocked.locked === false
    && button2.id === 'button-2' && button2.screen === 'ecg' && button2.ecg === true
    && replay.id === 'button-1' && replay.looped === false && replay.ecg === true
    && done.id === 'button-1' && done.ended === false && done.screen === 'video'
    && done.looped === true && done.video === true && done.ecg === false
    && done.iframe === false && done.narrWin === false && done.room === true
    && done.audioPending === 0 && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP3', mp3.status);
  console.log('INTERRUPTS', JSON.stringify(interrupts));
  console.log('LOCKED PRESS', JSON.stringify({ id: blocked.id, locked: blocked.locked, src: blocked.audioSrc, ecg: blocked.ecg }));
  console.log('AFTER UNLOCK', JSON.stringify({ id: unlocked.id, locked: unlocked.locked }));
  console.log('BUTTON2', JSON.stringify({ id: button2.id, screen: button2.screen, ecg: button2.ecg }));
  console.log('REPLAY', JSON.stringify({ id: replay.id, looped: replay.looped, ecg: replay.ecg }));
  console.log('AUDIO DONE', JSON.stringify({ id: done.id, screen: done.screen, looped: done.looped, video: done.video, ecg: done.ecg, ended: done.ended }));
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
