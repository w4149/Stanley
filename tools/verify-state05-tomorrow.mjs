/**
 * 验证第五状态：
 *  - 两段《明天会更好》录音均为真实 mp3（state05-enter-01/02.mp3），进入时随机播其中一段；
 *  - Mac 屏保持第四状态换好的 I'm Feeling Lucky 图片（不重建、不回旁白窗口）；
 *  - 录音真实播完（drain）后进入第六状态，Mac 屏换成完整 MV。
 * 用 autoplay 放行参数让真实 mp3 在 headless 里播放，避免走语音兜底。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9391;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state05-profile-fresh');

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
  const mp3a = await fetch('http://127.0.0.1:5177/narration/state05-enter-01.mp3');
  const mp3b = await fetch('http://127.0.0.1:5177/narration/state05-enter-02.mp3');
  // 干净跳到第五状态：停掉在播录音、冻结自动退出；直接跳入时也要补出幸运图片。
  const goto5 = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-05')");
  await sleep(700);
  const picks = await evaluate("window.__SIGNAL_DEBUG.narratorPickLines('enter', 60)");
  const s5 = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();var l=window.__SIGNAL_DEBUG.narratorLucky();return {id:s.id,title:s.title,currentId:s.currentId,screen:s.screen,ended:s.ended,pending:s.pending,src:a.src,time:a.time,duration:a.duration,paused:a.paused,fallback:a.fallbackUsed,img:l.img,needMs:l.needMs}})()");

  // 解冻并模拟当前录音播完 → 进入第六状态，Mac 屏换成完整 MV
  // 等视频元数据加载完再读 currentSrc，否则刚建元素时还是 null
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(1800);
  const after = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var m=window.__SIGNAL_DEBUG.narratorMv();return {id:s.id,screen:s.screen,ended:s.ended,pending:s.pending,mv:m}})()");

  const ids = ['state05-enter-01', 'state05-enter-02'];
  const ok = s0.count === 39 && mp3a.status === 200 && mp3b.status === 200 && goto5 === true
    && ids.every((x) => picks.includes(x)) && new Set(picks).size === 2
    && s5.id === 'state-05' && ids.includes(s5.currentId) && s5.ended === false
    && s5.screen === 'lucky' && s5.img === true && s5.needMs === 0
    && String(s5.src).includes(s5.currentId + '.mp3') && s5.paused === false
    && s5.fallback === false && s5.duration > 10 && s5.time > 0
    && after.id === 'state-06' && after.ended === false && after.screen === 'mv'
    && after.mv.active === true && String(after.mv.src).includes('tomorrow-mv.mp4') && after.pending === 0
    && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP3', mp3a.status, mp3b.status, 'GOTO5', goto5);
  console.log('RANDOM PICKS', JSON.stringify([...new Set(picks)].sort()));
  console.log('STATE5', JSON.stringify(s5));
  console.log('AFTER AUDIO DONE → STATE6', JSON.stringify(after));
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
