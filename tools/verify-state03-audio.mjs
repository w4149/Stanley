/**
 * 验证第三状态：进入后播放 hello world 录音（state03-enter-01.mp3，约 136s），
 * 录音播完（或手动 skip）后进入第四状态占位。
 * 用 autoplay 放行参数让真实 mp3 在 headless 里播放，避免走语音兜底。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9346;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state03-profile');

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
  const mp3 = await fetch('http://127.0.0.1:5177/narration/state03-enter-01.mp3');

  // 干净跳到第三状态：debugGoto 会停掉在播录音并冻结 audioDone 自动退出，
  // 直接断言状态三入场播的是 hello world（不受第二状态 37s 录音排队干扰）。
  const goto3 = await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-03')");
  await sleep(600);
  const s3 = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();var p=window.__SIGNAL_DEBUG.narratorPascal();return {id:s.id,currentId:s.currentId,title:s.title,screen:s.screen,pending:s.pending,duration:a.duration,src:a.src,paused:a.paused,fallback:a.fallbackUsed,time:a.time,pascalPhase:p.phase}})()");

  // 录音播完（drain 解冻并模拟 onDrained）→ 自动进入第四状态占位
  const s4 = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();var s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,title:s.title,screen:s.screen,ended:s.ended}})()");

  console.log('INITIAL', s0.id, 'count', s0.count, 'MP3', mp3.status, 'GOTO3', goto3);
  console.log('STATE3', JSON.stringify(s3));
  console.log('STATE4 (after audio done)', JSON.stringify(s4));
  console.log('EXCEPTIONS', exceptions);

  const ok = s0.count === 39 && mp3.status === 200 && goto3 === true
    && s3.id === 'state-03' && s3.currentId === 'state03-enter-01' && s3.screen === 'pascal' && s3.pascalPhase === 'fill'
    && String(s3.src).includes('state03-enter-01.mp3') && s3.paused === false
    && s3.fallback === false && s3.duration > 120 && s3.duration < 150
    && s4.id === 'state-04' && s4.screen === 'pascal' && s4.ended === false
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
