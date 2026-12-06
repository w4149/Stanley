import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9341;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-narrator-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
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

  await send('Runtime.enable');
  await sleep(2600);

  // 冻结 audioDone 自动退出：headless 里 speechSynthesis 会立即结束，否则来不及检查第二状态
  await evaluate("window.__SIGNAL_DEBUG.narratorFreeze()");
  const noIframe = await evaluate("!document.getElementById('narratorSceneFrame')");
  const room0 = await evaluate("!!document.querySelector('.back-wall') && !!document.querySelector('.mac-screen')");
  const card = await evaluate("!!document.getElementById('narratorCard')");
  const s0 = await evaluate("window.__SIGNAL_DEBUG.narrator()");
  const t0 = await evaluate("document.getElementById('narratorText').textContent");
  const line0 = await evaluate("(document.getElementById('narrLine')||{}).textContent || ''");

  // 人脸 > 0 时，即便把计时推到 60s 也不能起算
  await evaluate("window.__SIGNAL_DEBUG.injectFaces(2)");
  await sleep(150);
  const blocked = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorIdle();return window.__SIGNAL_DEBUG.narrator().armed})()");
  await evaluate("window.__SIGNAL_DEBUG.injectFaces(0)");
  await sleep(150);

  // 双条件 60s 达标 → 房间不变，Mac 屏幕换成循环视频
  const s1 = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorIdle();return window.__SIGNAL_DEBUG.narrator()})()");
  await sleep(400);
  const videoIn = await evaluate("!!document.querySelector('.mac-screen #macVideo') && !document.getElementById('narrLine')");
  const room1 = await evaluate("!!document.querySelector('.back-wall')");

  // 无人放映中按键（人脸 0）→ 怪叫插曲；屏幕要保持视频循环（scene=keep 不重建 video）
  await evaluate("window.__SIGNAL_DEBUG.narratorPress()");
  // 无人+人脸0 按键现在有 SCREAM_JUDGE_MS(500ms) 短延迟判定，等判定完成再读
  await sleep(700);
  const scream = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,screen:s.screen,screamId:s.lastScreamId,src:a.src,video:!!document.querySelector('.mac-screen #macVideo')}})()");
  // 播完回到无人放映：armed 保持、视频继续（narratorDrain 会解冻，随后重新冻结便于检查第二状态）
  await evaluate("window.__SIGNAL_DEBUG.narratorDrain()");
  await evaluate("window.__SIGNAL_DEBUG.narratorFreeze()");
  await sleep(200);
  const backToIdle = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,armed:s.armed,screen:s.screen,video:!!document.querySelector('.mac-screen #macVideo')}})()");
  const pressNoExit = backToIdle.id === 'idle-unattended' && backToIdle.armed && backToIdle.video;

  // 人脸归零重置注视计时；持续非零 10s 才退出
  await evaluate("window.__SIGNAL_DEBUG.injectFaces(1)");
  await sleep(1150);
  const hold1 = await evaluate("window.__SIGNAL_DEBUG.narrator().faceHoldElapsedMs");
  const notYet = await evaluate("window.__SIGNAL_DEBUG.narrator().id");
  await evaluate("window.__SIGNAL_DEBUG.injectFaces(0)");
  await sleep(150);
  const holdReset = await evaluate("window.__SIGNAL_DEBUG.narrator().faceHoldElapsedMs");
  await evaluate("window.__SIGNAL_DEBUG.injectFaces(1)");
  await sleep(150);
  const s2 = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorFaceHold();return window.__SIGNAL_DEBUG.narrator()})()");
  await sleep(450);
  // 退出即暂停视频：视频元素仍在、处于 paused、Mac 屏幕无旁白窗口
  const pausedFrame = await evaluate("(()=>{var v=document.querySelector('.mac-screen #macVideo');return !!v&&v.paused&&!document.getElementById('narrLine')})()");
  const room2 = await evaluate("!!document.querySelector('.back-wall')");
  const randomTwo = await evaluate("(()=>{var a=window.__SIGNAL_DEBUG.narratorPickLines('enter',30);return Array.from(new Set(a)).sort().join(',')})()");

  // 随机旁白播完 → 自动进入第三状态。第三状态现在也有真实录音（136s），
  // headless 若走语音兜底会立刻结束并自动进第四状态，所以同一 tick 内冻结其自动退出。
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();return window.__SIGNAL_DEBUG.narrator().id})()");
  await sleep(400);
  const s3 = await evaluate("window.__SIGNAL_DEBUG.narrator()");
  // 第三状态现在是 Turbo Pascal 蓝屏（不是旁白窗口）
  const textIn = await evaluate("!!document.querySelector('.mac-screen .tp-win') && !document.querySelector('.mac-screen #macVideo')");
  const line3 = await evaluate("(document.getElementById('narrLine')||{}).textContent || ''");

  // 音频文件确实存在（两段录音）
  const mp3a = await fetch('http://127.0.0.1:5177/narration/face-watch-01.mp3');
  const mp3b = await fetch('http://127.0.0.1:5177/narration/face-watch-02.mp3');
  const mp3c = await fetch('http://127.0.0.1:5177/narration/state03-enter-01.mp3');

  // 第三状态播完（含手动 skip）进入第四状态（占位），不再直接回第一状态
  const skip1 = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorSkip();var s=window.__SIGNAL_DEBUG.narrator();return s.id+'|'+s.armed})()");
  const endLabel = await evaluate("document.getElementById('narratorChapter').textContent");
  const voiceOk = await evaluate("typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'");
  await sleep(300);
  const exceptionsAtEnd = exceptions;

  console.log('NO_IFRAME', noIframe, 'CARD', card);
  console.log('INITIAL', s0.id, 'armed', s0.armed, 'screen', s0.screen);
  console.log('INITIAL_TEXT', t0, 'ROOM', room0, 'MAC_LINE', line0);
  console.log('FACE_BLOCKS_IDLE', blocked);
  console.log('IDLE', s1.id, 'armed', s1.armed, 'screen', s1.screen, 'VIDEO_IN_SCREEN', videoIn, 'ROOM', room1);
  console.log('SCREAM', JSON.stringify(scream), 'BACK_TO_IDLE', JSON.stringify(backToIdle), 'PRESS_NO_EXIT', pressNoExit);
  console.log('HOLD_1S', Math.round(hold1) + 'ms', 'NOT_YET', notYet, 'AFTER_ZERO_RESET', Math.round(holdReset) + 'ms');
  console.log('AFTER_HOLD', s2.id, 'screen', s2.screen, 'PAUSED_FRAME', pausedFrame, 'ROOM', room2);
  console.log('RANDOM_PICKS', randomTwo);
  console.log('AFTER_AUDIO', s3.id, 'screen', s3.screen, 'TEXT_IN_SCREEN', textIn, 'MAC_LINE', line3);
  console.log('MP3', mp3a.status, mp3b.status, 'STATE03', mp3c.status);
  console.log('SKIP_ENDED', skip1, endLabel);
  console.log('VOICE_FALLBACK_API', voiceOk, 'EXCEPTIONS', exceptionsAtEnd);

  const ok = noIframe === true && card === true
    && s0.id === 'idle-unattended' && s0.armed === false && s0.count === 39 && s0.screen === 'text'
    && String(t0).includes('等待无人条件') && room0 === true && String(line0).includes('等待无人条件')
    && blocked === false
    && s1.armed === true && s1.scene === 'room-video' && s1.screen === 'video'
    && videoIn === true && room1 === true
    && scream.id === 'idle-scream' && scream.screen === 'video' && scream.video === true
    && /scream-0[1-9]/.test(String(scream.screamId))
    && pressNoExit === true
    && hold1 > 700 && hold1 < 2000 && notYet === 'idle-unattended' && holdReset < 200
    && s2.id === 'face-watch' && s2.screen === 'paused' && pausedFrame === true && room2 === true
    && randomTwo === 'face-watch-01,face-watch-02'
    && s3.id === 'state-03' && s3.screen === 'pascal' && textIn === true
    && mp3a.status === 200 && mp3b.status === 200 && mp3c.status === 200
    && skip1 === 'state-04|true' && String(endLabel).includes('第四状态')
    && voiceOk === true && exceptionsAtEnd === 0;

  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
