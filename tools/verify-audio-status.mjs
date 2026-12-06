/**
 * 验证：诊断面板「录音状态」行实时反映播放状态。
 * 检查初始空闲、进入状态二后播放中（文件/进度/音量）、进度随时间推进。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9369;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-audio-status-profile');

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
  for (let i = 0; i < 30; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* 等待 */ }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到页面调试目标');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(ws);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  let id = 0;
  const pending = new Map();
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id; pending.set(n, res); cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await sleep(1200);

  const read = () => evaluate(`(() => {
    const el = document.getElementById('narratorAudioStatus');
    return el ? { text: el.textContent, phase: el.dataset.phase } : null;
  })()`);

  // 1) 初始：空闲
  const init = await read();
  console.log('初始', JSON.stringify(init));
  if (!init || init.phase !== 'idle' || !String(init.text).includes('空闲')) {
    throw new Error('初始录音状态不是空闲');
  }

  // 2) 进状态二：冻结自动退出，快进无人 + 注视，触发随机录音
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(250);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(1100);
  const s2 = await read();
  console.log('状态二 t1', JSON.stringify(s2));
  if (!s2 || s2.phase !== 'playing') throw new Error('状态二录音状态不是播放中');
  if (!String(s2.text).includes('face-watch-0')) throw new Error('未显示录音文件名');
  if (!String(s2.text).includes('进度')) throw new Error('未显示播放进度');
  if (!String(s2.text).includes('音量')) throw new Error('未显示音量');

  // 3) 进度随时间推进
  await sleep(1500);
  const s3 = await read();
  console.log('状态二 t2', JSON.stringify(s3));
  if (!s3 || s3.phase !== 'playing') throw new Error('录音状态中途掉了');
  const t1 = Number(String(s2.text).match(/进度\s+([\d.]+)s/)?.[1] ?? 0);
  const t2 = Number(String(s3.text).match(/进度\s+([\d.]+)s/)?.[1] ?? 0);
  if (!(t2 > t1)) throw new Error('播放进度未随时间推进 (' + t1 + ' -> ' + t2 + ')');

  // 4) 显示与真实播放状态一致：drain 只推进状态机，录音未必播完（这段 37.5s）
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(600);
  const s4 = await read();
  const real = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  const st4 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  console.log('第三状态', st4.id, '显示', JSON.stringify(s4), '真实 paused', real.paused);
  const shouldPlay = real.paused === false && real.time > 0;
  const showsPlay = s4.phase === 'playing';
  if (showsPlay !== shouldPlay) throw new Error('显示状态与真实播放状态不一致');

  console.log('RESULT PASS：诊断面板录音状态实时显示正确');
} catch (e) {
  console.error('验证失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
