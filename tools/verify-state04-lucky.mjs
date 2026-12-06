/**
 * 验证第四状态：
 *  - 入场播 Feeling Lucky 录音（state04-enter-01.mp3，约 31s），Mac 屏沿用状态三的 Pascal 定格画面；
 *  - 进入约 10s 后自动换成 I'm Feeling Lucky 图片（narration/state04-lucky.png）；
 *  - 录音真实播完（drain）后进入第五状态，画面保持幸运图片。
 * 用 autoplay 放行参数让真实 mp3 在 headless 里播放，避免走语音兜底。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9348;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state04-profile');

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
  const mp3 = await fetch('http://127.0.0.1:5177/narration/state04-enter-01.mp3');
  const png = await fetch('http://127.0.0.1:5177/narration/state04-lucky.png');

  // 干净跳到第四状态：debugGoto 停掉在播录音并冻结 audioDone 自动退出。
  // 入场时屏幕应是状态三 Pascal 定格画面（tpEditor 存在、lucky-img 不存在）。
  const goto4 = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-04')");
  await sleep(600);
  const s4a = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();var l=window.__SIGNAL_DEBUG.narratorLucky();return {id:s.id,currentId:s.currentId,title:s.title,screen:s.screen,needLuckyMs:s.needLuckyMs,swapped:s.luckySwapped,duration:a.duration,src:a.src,paused:a.paused,fallback:a.fallbackUsed,time:a.time,lucky:l}})()");

  // 等 10s 自动换图（不手动触发）
  await sleep(10200);
  const s4b = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var l=window.__SIGNAL_DEBUG.narratorLucky();return {id:s.id,screen:s.screen,swapped:s.luckySwapped,lucky:l}})()");

  // 录音播完（drain 解冻并模拟 onDrained）→ 进入第五状态占位
  const s5 = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();var s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,title:s.title,screen:s.screen,ended:s.ended,img:!!document.querySelector('.mac-screen .lucky-img')}})()");

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP3', mp3.status, 'PNG', png.status, 'GOTO4', goto4);
  console.log('STATE4 enter', JSON.stringify(s4a));
  console.log('STATE4 after 10s', JSON.stringify(s4b));
  console.log('STATE5 (after audio done)', JSON.stringify(s5));
  console.log('EXCEPTIONS', exceptions);

  const ok = s0.count === 39 && mp3.status === 200 && png.status === 200 && goto4 === true
    && s4a.id === 'state-04' && s4a.currentId === 'state04-enter-01' && s4a.screen === 'pascal'
    && s4a.needLuckyMs === 10000 && s4a.swapped === false
    && String(s4a.src).includes('state04-enter-01.mp3') && s4a.paused === false
    && s4a.fallback === false && s4a.duration > 28 && s4a.duration < 36
    && s4a.lucky.pascal === true && s4a.lucky.img === false
    && s4b.id === 'state-04' && s4b.screen === 'lucky' && s4b.swapped === true
    && s4b.lucky.img === true && s4b.lucky.pascal === false
    && s5.id === 'state-05' && s5.screen === 'lucky' && s5.img === true && s5.ended === false
    && exceptions === 0;

  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
