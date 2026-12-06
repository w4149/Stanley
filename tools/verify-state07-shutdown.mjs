/**
 * 验证第七状态「自闭中」：
 *  - 没有语音（入场不 enqueue，按键/人脸也不触发怪叫或乱按）；
 *  - Mac 屏是古早关机动画：进度条 → 黑屏「现在可以安全地关闭计算机了。」
 *    → 贴纸「自闭中，不用关心，一会就好。」；
 *  - 从进入起 60s 后重置回第一状态：其它计时/额度清零，Mac 屏直接恢复循环视频继续放映。
 * 用调试入口免等 3.6s / 60s，仍走真实 tick 与 globalReset。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9393;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state07-profile');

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

  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  const goto7 = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-07')");
  await sleep(300);
  const enter = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var d=window.__SIGNAL_DEBUG.narratorShutdown();var a=window.__SIGNAL_DEBUG.narratorAudio();var bar=document.getElementById('sdBar');return {id:s.id,title:s.title,screen:s.screen,scene:s.scene,pending:s.pending,needMs:s.needShutdownMs,phase:d.phase,need:d.needMs,stickerMs:d.stickerMs,bar:bar&&bar.style.width,step:(document.getElementById('sdStep')||{}).textContent||'',sticker:!!document.querySelector('.mac-screen #sdSticker.is-on'),audioSrc:a.src,audioPending:a.pending,win:!!document.querySelector('.mac-screen #sdWin'),dark:!!document.querySelector('.mac-screen #sdWin.is-dark'),iframe:!!document.querySelector('.mac-screen iframe'),narrWin:!!document.querySelector('.mac-screen .narr-win'),mv:!!document.querySelector('.mac-screen #macMv'),video:!!document.querySelector('.mac-screen #macVideo')}})()");

  // 按键/人脸都不该让第七状态出声或跳出：连按 8 次（超过乱按阈值）也必须无动于衷
  await evaluate("(()=>{for(var i=0;i<8;i++)window.__SIGNAL_DEBUG.buttonSim();window.__SIGNAL_DEBUG.injectFaces(2);return true})()");
  await sleep(800);
  const ignored = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,pending:s.pending,audioSrc:a.src,audioPending:a.pending,lastMash:s.lastMashId,lastScream:s.lastScreamId,mashCount:s.mashCount,mashPresses:s.mashPresses,pressCount:window.__SIGNAL_DEBUG.pressCount()}})()");

  // 免等 3.6s：进度条 → 黑屏 → 贴纸真正落下
  await evaluate('window.__SIGNAL_DEBUG.narratorShutdownSticker()');
  await sleep(600);
  const sticker = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var d=window.__SIGNAL_DEBUG.narratorShutdown();var el=document.querySelector('.mac-screen #sdSticker');var a=window.__SIGNAL_DEBUG.narratorAudio();return {id:s.id,screen:s.screen,phase:d.phase,sticker:d.sticker,dark:!!document.querySelector('.mac-screen #sdWin.is-dark'),text:el&&el.textContent.trim(),visible:el?getComputedStyle(el).opacity:'0',safe:(document.getElementById('sdSafe')||{}).textContent||'',status:(document.getElementById('sdStatus')||{}).textContent||'',pending:s.pending,audioSrc:a.src}})()");

  // 免等 60s：走真实 globalReset，回到初始第一状态（视频直接继续放映）
  await evaluate('window.__SIGNAL_DEBUG.narratorShutdownReset()');
  await sleep(500);
  const reset = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var d=window.__SIGNAL_DEBUG.narratorShutdown();var v=document.querySelector('.mac-screen #macVideo');return {id:s.id,armed:s.armed,screen:s.screen,phase:d.phase,mashCount:s.mashCount,mashPresses:s.mashPresses,lastMash:s.lastMashId,lastScream:s.lastScreamId,pending:s.pending,win:!!document.querySelector('.mac-screen #sdWin'),narrWin:!!document.querySelector('.mac-screen .narr-win'),room:!!document.querySelector('.back-wall'),video:!!v,paused:v?v.paused:null,pressCount:window.__SIGNAL_DEBUG.pressCount(),snapCount:window.__SIGNAL_DEBUG.snapshot().button.count,countText:(document.getElementById('count')||{}).textContent}})()");

  const ok = s0.count === 39 && goto7 === true
    && enter.id === 'state-07' && enter.screen === 'shutdown' && enter.scene === 'room-shutdown'
    && enter.phase === 'closing' && enter.needMs === 60000 && enter.stickerMs === 3600
    && enter.win === true && enter.dark === false && enter.sticker === false
    && Number(String(enter.bar).replace('%', '')) > 0 && String(enter.step).includes('正在')
    && enter.pending === 0 && enter.audioPending === 0 && enter.audioSrc === null
    && enter.iframe === false && enter.narrWin === false && enter.mv === false && enter.video === false
    && ignored.id === 'state-07' && ignored.pending === 0 && ignored.audioPending === 0
    && ignored.audioSrc === null && ignored.lastMash === '' && ignored.lastScream === ''
    && ignored.mashCount === 0 && ignored.mashPresses === 0 && ignored.pressCount === 8
    && sticker.id === 'state-07' && sticker.screen === 'shutdown' && sticker.phase === 'sticker'
    && sticker.sticker === true && sticker.dark === true && Number(sticker.visible) > 0.9
    && sticker.text === '自闭中，不用关心，一会就好。' && String(sticker.safe).includes('安全地关闭计算机')
    && /System halted\./.test(sticker.status) && sticker.pending === 0 && sticker.audioSrc === null
    && reset.id === 'idle-unattended' && reset.armed === true && reset.screen === 'video'
    && reset.phase === 'off' && reset.mashCount === 0 && reset.mashPresses === 0
    && reset.lastMash === '' && reset.lastScream === '' && reset.pending === 0
    && reset.win === false && reset.narrWin === false && reset.room === true
    && reset.video === true && reset.paused === false
    && reset.pressCount === 0 && reset.snapCount === 0 && reset.countText === '0'
    && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'GOTO7', goto7);
  console.log('ENTER', JSON.stringify(enter));
  console.log('SIGNALS IGNORED', JSON.stringify(ignored));
  console.log('STICKER', JSON.stringify(sticker));
  console.log('AFTER RESET', JSON.stringify(reset));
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
