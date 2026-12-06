/**
 * 验证第六状态：
 *  - 第五状态录音播完后进入 state-06（由 verify-state05-tomorrow.mjs 覆盖衔接）；
 *  - Mac 屏里是本地完整的《明天会更好》MV（B 站 BV1mj411y72b 的 480p 音视频合并副本），
 *    从 0 开始正常播放、不循环、不静音背景、无 iframe、不叠旁白窗口；
 *  - 快进到片尾触发 ended，自动进入第七状态：MV 画面退出、Mac 屏换成关机动画。
 * 用 autoplay 放行参数让视频在 headless 里带声音自动播。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9392;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state06-profile');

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

  await send('Runtime.enable');
  await sleep(2600);

  const s0 = await evaluate("window.__SIGNAL_DEBUG.narrator()");
  const mp4 = await fetch('http://127.0.0.1:5177/modules/tomorrow-mv.mp4');
  const poster = await fetch('http://127.0.0.1:5177/modules/tomorrow-mv-poster.jpg');

  // 干净跳到第六状态：停掉在播录音并冻结自动退出
  const goto6 = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-06')");
  await sleep(1600);
  const s6 = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var m=window.__SIGNAL_DEBUG.narratorMv();return {id:s.id,title:s.title,screen:s.screen,ended:s.ended,pending:s.pending,mvEnded:s.mvEnded,mvTime:s.mvTime,mvDuration:s.mvDuration,active:m.active,src:m.src,paused:m.paused,time:m.time,duration:m.duration,loop:m.loop,volume:m.volume,muted:m.muted,video:!!document.querySelector('.mac-screen #macMv'),iframe:!!document.querySelector('.mac-screen iframe'),narrWin:!!document.querySelector('.mac-screen .narr-win'),ambientVideo:!!document.querySelector('.mac-screen #macVideo')}})()");

  // 快进到片尾，确认 ended 真的落到状态机上并自动进入第七状态
  await evaluate('window.__SIGNAL_DEBUG.narratorMvEnd()');
  await sleep(1400);
  const fin = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var m=window.__SIGNAL_DEBUG.narratorMv();var d=window.__SIGNAL_DEBUG.narratorShutdown();return {id:s.id,screen:s.screen,mvEnded:s.mvEnded,ended:s.ended,active:m.active,paused:m.paused,videoEnded:document.querySelector('.mac-screen #macMv')?.ended,video:!!document.querySelector('.mac-screen #macMv'),shutdown:d.phase,sdWin:!!document.querySelector('.mac-screen #sdWin')}})()");

  const ok = s0.count === 39 && mp4.status === 200 && poster.status === 200 && goto6 === true
    && s6.id === 'state-06' && s6.screen === 'mv' && s6.ended === false && s6.pending === 0
    && s6.mvEnded === false && s6.active === true && s6.video === true && s6.iframe === false
    && s6.narrWin === false && s6.ambientVideo === false
    && String(s6.src).includes('tomorrow-mv.mp4') && s6.paused === false
    && s6.loop === false && s6.muted === false && s6.volume === 1
    && s6.duration > 315 && s6.duration < 325 && s6.time > 0.2
    && fin.id === 'state-07' && fin.screen === 'shutdown' && fin.mvEnded === true
    && fin.active === false && fin.video === false && fin.sdWin === true
    && ['closing', 'dark', 'sticker'].includes(fin.shutdown)
    && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP4', mp4.status, 'POSTER', poster.status, 'GOTO6', goto6);
  console.log('STATE6', JSON.stringify(s6));
  console.log('AFTER VIDEO ENDED', JSON.stringify(fin));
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
