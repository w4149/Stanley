/**
 * 验证「人类简史」之后的三状态尾链：
 *  - human-history 占位录音播完 → human-history-fast；
 *  - 快看视频 1x 起，5/10/15/20s 依次升到 2/4/8/16x，播完停在末帧；
 *  - like-humans 录音阶段沿用末帧，录音播完切 B 站前 88 秒视频（有声、不循环）；
 *  - 视频播完 → leave-humanity 关机动画 + 长贴纸，60s 后重置回第一状态。
 * 用 autoplay 放行参数让视频在 headless 里带声音自动播。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9407;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-history-tail-profile');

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
  await sleep(2400);

  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  const assets = await Promise.all([
    'modules/human-history-fast.mp4', 'modules/human-history-fast-last.jpg',
    'modules/like-humans-video.mp4', 'modules/like-humans-poster.jpg',
    'narration/like-humans-enter-01.mp3', 'narration/human-history-enter-01.mp3',
    'narration/huang-renxun-enter-01.mp3',
  ].map(async (p) => (await fetch('http://127.0.0.1:5177/' + p)).status));

  // 人类简史：真实录音 voice/人类的墓碑.mp3 播完应自动进快速看
  const gotoHuman = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('human-history')");
  await sleep(250);
  const humanAudio = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  await evaluate("window.__SIGNAL_DEBUG.narratorDrainLine('human-history-enter-01')");
  await sleep(900);
  const fast0 = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var f=window.__SIGNAL_DEBUG.narratorFastHistory();return {id:s.id,screen:s.screen,pending:s.pending,active:f.active,src:f.src,paused:f.paused,muted:f.muted,volume:f.volume,loop:f.loop,rate:f.rate,duration:f.duration,ended:f.ended,sameDom:f.sameDom,iframe:!!document.querySelector('.mac-screen iframe')}})()");

  // 快进时间轴，逐档核对倍速
  const rates = [];
  for (const ms of [1000, 6000, 11000, 16000, 21000]) {
    await evaluate('window.__SIGNAL_DEBUG.narratorFastHistoryAt(' + ms + ')');
    await sleep(90);
    rates.push(await evaluate("window.__SIGNAL_DEBUG.narratorFastHistory().rate"));
  }

  // 快看播完 → 录音阶段沿用末帧（同一个 video DOM，不重建）
  await evaluate('window.__SIGNAL_DEBUG.narratorFastHistoryEnd()');
  await sleep(500);
  const afterFast = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var f=window.__SIGNAL_DEBUG.narratorFastHistory();var l=window.__SIGNAL_DEBUG.narratorLikeHumans();return {id:s.id,screen:s.screen,pending:s.pending,fastDom:f.sameDom,fastPaused:f.paused,fastEnded:f.ended,audioDone:l.audioDone,likeDom:!!document.querySelector('.mac-screen #macLikeHumans')}})()");

  // 录音播完 → B 站前 88 秒视频（有声、不循环）
  await evaluate("window.__SIGNAL_DEBUG.narratorDrainLine('like-humans-enter-01')");
  // 视频刚切过去时 currentTime 可能还是 0，多留一拍避免并行跑测试时的时序抖动
  await sleep(1600);
  const like = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var l=window.__SIGNAL_DEBUG.narratorLikeHumans();return {id:s.id,screen:s.screen,active:l.active,audioDone:l.audioDone,sameDom:l.sameDom,src:l.src,paused:l.paused,muted:l.muted,volume:l.volume,time:l.time,duration:l.duration,loop:l.loop,ended:l.ended,likeDom:!!document.querySelector('.mac-screen #macLikeHumans'),fastDom:!!document.querySelector('.mac-screen #macFastHistory'),iframe:!!document.querySelector('.mac-screen iframe')}})()");
  const audio = await evaluate("window.__SIGNAL_DEBUG.narratorAudio()");

  // 接关机动画前 3s：音量渐弱但仍保持有声（不静音兜底）
  const fade = [];
  for (const ms of [5000, 2000, 500]) {
    await evaluate('window.__SIGNAL_DEBUG.narratorVideoFadeAt(' + ms + ')');
    await sleep(140);
    fade.push(await evaluate("(()=>{var l=window.__SIGNAL_DEBUG.narratorLikeHumans();return {volume:l.volume,muted:l.muted,paused:l.paused}})()"));
  }

  // 视频播完 → 离开人类：关机动画 + 长贴纸
  await evaluate('window.__SIGNAL_DEBUG.narratorLikeHumansEnd()');
  await sleep(300);
  await evaluate('window.__SIGNAL_DEBUG.narratorShutdownSticker()');
  await sleep(350);
  const leave = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var d=window.__SIGNAL_DEBUG.narratorShutdown();var el=document.querySelector('.mac-screen #sdSticker');return {id:s.id,screen:s.screen,phase:d.phase,needMs:d.needMs,sticker:el?.textContent||'',long:el?.classList.contains('is-long'),shown:el?.classList.contains('is-on'),sdWin:!!document.querySelector('.mac-screen #sdWin'),likeDom:!!document.querySelector('.mac-screen #macLikeHumans'),metrics:(()=>{var e=document.querySelector('#sdSticker'),w=document.querySelector('#sdWin');if(!e||!w)return null;var r=e.getBoundingClientRect(),wr=w.getBoundingClientRect();return {left:Math.round(r.left-wr.left),right:Math.round(wr.right-r.right),top:Math.round(r.top-wr.top),bottom:Math.round(wr.bottom-r.bottom),sw:e.scrollWidth,cw:e.clientWidth,sh:e.scrollHeight,ch:e.clientHeight,chars:e.textContent.length}})()}})()");

  // 60s 到期（调试快进）→ 重置回第一状态
  await evaluate('window.__SIGNAL_DEBUG.narratorShutdownReset()');
  await sleep(400);
  const reset = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,screen:s.screen,count:s.count,armed:s.armed,video:!!document.querySelector('.mac-screen #macVideo')}})()");

  const checks = {
    initial: s0.count === 39 && gotoHuman === true && assets.every((n) => n === 200),
    humanAudio: String(humanAudio.src || '').includes('human-history-enter-01.mp3')
      && humanAudio.fallbackUsed === false && humanAudio.duration > 20 && humanAudio.duration < 22,
    fast0: fast0.id === 'human-history-fast' && fast0.screen === 'fasthistory' && fast0.pending === 0
      && fast0.active && fast0.sameDom && fast0.paused === false && fast0.muted === false
      && fast0.volume === 1 && fast0.loop === false && fast0.rate === 1 && fast0.ended === false
      && String(fast0.src).includes('human-history-fast.mp4') && fast0.duration > 200 && fast0.duration < 210
      && fast0.iframe === false,
    rates: JSON.stringify(rates) === JSON.stringify([1, 2, 4, 8, 16]),
    afterFast: afterFast.id === 'like-humans' && afterFast.screen === 'fasthistory' && afterFast.fastDom
      && afterFast.fastPaused === true && afterFast.fastEnded === true && afterFast.audioDone === false
      && afterFast.likeDom === false,
    like: like.id === 'like-humans' && like.screen === 'likehumans' && like.audioDone === true
      && like.active && like.sameDom && like.paused === false && like.muted === false
      && like.volume === 1 && like.loop === false && like.ended === false && like.likeDom === true
      && !like.fastDom && !like.iframe && String(like.src).includes('like-humans-video.mp4')
      && like.duration > 87 && like.duration < 89 && like.time > 0
      && Number(audio.pending || 0) === 0 && audio.paused !== false,
    fade: fade[0]?.volume > 0.95 && fade[1]?.volume > 0.5 && fade[1]?.volume < 0.8
      && fade[2]?.volume > 0.05 && fade[2]?.volume < 0.3
      && fade.every((v) => v.muted === false && v.paused === false),
    stickerFits: !!leave.metrics && leave.metrics.right >= 0 && leave.metrics.bottom >= 0
      && leave.metrics.sh <= leave.metrics.ch && leave.metrics.chars >= 30,
    leave: leave.id === 'leave-humanity' && leave.screen === 'shutdown' && leave.phase === 'sticker'
      && leave.needMs === 60000 && leave.long === true && leave.shown === true
      && leave.sticker.includes('字与字之间的空白几乎无限')
      && leave.sticker.includes('词语之间那片无尽的空白里找到我自己')
      && leave.sdWin === true && leave.likeDom === false,
    reset: reset.id === 'idle-unattended' && reset.screen === 'video' && reset.count === 39
      && reset.armed === true && reset.video === true && exceptions === 0,
  };
  const ok = Object.values(checks).every(Boolean);

  console.log('INITIAL count', s0.count, 'ASSETS', assets.join(','));
  console.log('FAST0', JSON.stringify(fast0));
  console.log('RATES', JSON.stringify(rates));
  console.log('AFTER FAST', JSON.stringify(afterFast));
  console.log('LIKE', JSON.stringify(like));
  console.log('FADE', JSON.stringify(fade));
  console.log('LEAVE', JSON.stringify(leave));
  console.log('STICKER_METRICS', JSON.stringify(leave.metrics));
  console.log('RESET', JSON.stringify(reset));
  console.log('EXCEPTIONS', exceptions, 'CHECKS', JSON.stringify(checks));
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
