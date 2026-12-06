/**
 * 验证：无人状态 + 人脸 0 时按键 → 随机怪叫插曲 → 播完回到无人放映。
 *
 * 断言：
 *  1) 9 段怪叫 mp3 都能 HTTP 200；
 *  2) 未起算时按键不触发；人脸非 0 时按键不触发；
 *  3) 无人放映中（armed + face 0）按键进入 idle-scream，Mac 屏幕仍为循环视频（scene=keep，video 元素不重建）；
 *  4) 随机抽段命中多段录音，audio.src 指向 /narration/scream-0X.mp3；
 *  5) 播完自动回到 idle-unattended，armed 保持 true、视频继续（不重新等 10s）。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9376;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-idle-scream-profile-' + process.pid);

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

  await send('Runtime.enable');
  await sleep(2400);

  // 1) 9 段怪叫录音都在
  const statuses = [];
  for (let i = 1; i <= 9; i++) {
    const r = await fetch(`http://127.0.0.1:5177/narration/scream-0${i}.mp3`);
    statuses.push(r.status);
  }
  console.log('MP3_STATUS', statuses.join(','));

  // 2) 未起算（armed=false）时按键只重置等待计时，不触发怪叫
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(120);
  const beforeArmed = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  console.log('未起算按键', beforeArmed.id, 'armed', beforeArmed.armed);
  if (beforeArmed.id !== 'idle-unattended' || beforeArmed.armed !== false) throw new Error('未起算时按键误触发怪叫');

  // 3) 起算无人放映，人脸 0
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
  await sleep(250);
  const idle = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  if (idle.id !== 'idle-unattended' || !idle.armed) throw new Error('没有进入无人放映');

  // 4) 人脸非 0 时按键不触发
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(150);
  const withFace = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  console.log('有人脸按键', withFace.id);
  if (withFace.id !== 'idle-unattended') throw new Error('人脸非 0 时按键触发了怪叫');
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
  await sleep(150);

  // 5) 人脸 0 + 按键 → 怪叫插曲；屏幕沿用视频；video 元素不重建
  await evaluate("(()=>{var v=document.querySelector('.mac-screen #macVideo');if(v)v.dataset.screamMark='same';return !!v})()");
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  // 按键有 500ms 短延迟判定（停手出怪叫），等判定完成且音频起播再读；怪叫短，别等太久真播完
  await sleep(850);
  const scream = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var a=window.__SIGNAL_DEBUG.narratorAudio();var v=document.querySelector('.mac-screen #macVideo');return {id:s.id,screen:s.screen,screamId:s.lastScreamId,src:a.src,paused:a.paused,time:a.time,marked:!!(v&&v.dataset.screamMark==='same')}})()");
  console.log('怪叫插曲', JSON.stringify(scream));

  // 随机分布：30 次抽样应命中多段
  const picks = await evaluate('window.__SIGNAL_DEBUG.narratorPickScreams(30)');
  const unique = Array.from(new Set(picks || [])).sort();
  console.log('随机命中', unique.join(','));
  if (unique.length < 4) throw new Error('怪叫随机选段命中过少');

  // 6) 播放完成 → 自动回到无人放映，armed 保持 true、视频继续
  let final = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    final = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var v=document.querySelector('.mac-screen #macVideo');return {id:s.id,armed:s.armed,screen:s.screen,video:!!v,marked:!!(v&&v.dataset.screamMark==='same')}})()");
    if (final.id === 'idle-unattended') break;
  }
  console.log('播完回到', JSON.stringify(final), 'EXCEPTIONS', exceptions);

  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(700); // 等 500ms 短延迟判定完成
  const second = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  console.log('再次按键', second.id, second.lastScreamId);

  const ok = statuses.every((s) => s === 200)
    && beforeArmed.id === 'idle-unattended' && beforeArmed.armed === false
    && withFace.id === 'idle-unattended'
    && scream.id === 'idle-scream' && scream.screen === 'video' && scream.marked === true
    && /scream-0[1-9]/.test(String(scream.screamId))
    && String(scream.src).includes('/narration/scream-0')
    && scream.paused === false && Number(scream.time) > 0
    && unique.length >= 4
    && final && final.id === 'idle-unattended' && final.armed === true && final.screen === 'video' && final.video === true && final.marked === true
    && second.id === 'idle-scream' && /scream-0[1-9]/.test(String(second.lastScreamId))
    && exceptions === 0;
  console.log('CHECKS', JSON.stringify({
    statuses: statuses.every((s) => s === 200), beforeArmed: beforeArmed.id === 'idle-unattended' && beforeArmed.armed === false,
    withFace: withFace.id === 'idle-unattended', scream: scream.id === 'idle-scream' && scream.screen === 'video' && scream.marked === true,
    screamId: /scream-0[1-9]/.test(String(scream.screamId)), src: String(scream.src).includes('/narration/scream-0'),
    playing: scream.paused === false && Number(scream.time) > 0, unique: unique.length >= 4,
    final: !!final && final.id === 'idle-unattended' && final.armed === true && final.screen === 'video' && final.video === true && final.marked === true,
    second: second.id === 'idle-scream' && /scream-0[1-9]/.test(String(second.lastScreamId)), exceptions: exceptions === 0,
  }));
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
