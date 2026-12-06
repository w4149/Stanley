/**
 * 回归：第二状态必须等随机录音真正播完才进第三状态。
 *
 * 旧 bug：narratorAudio.ts 固定 20s 兜底超时，而两段录音 31s / 37.5s，
 * 音频还在播就被判为 audioDone，状态二提前退出。
 * 本脚本不冻结、不手动 drain，真实等录音结束，断言：
 *   1) 超过 22s 时仍在 face-watch，且 audio.currentTime > 20s；
 *   2) 状态切到 state-03 的时间 >= 录音 duration - 1s；
 *   3) 全程没有语音兜底。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9375;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-audio-done-profile-' + process.pid);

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

  // 不冻结 audioDone：真实进入状态二，让随机录音自然播完。
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(250);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(400);

  const s2 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  const a0 = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  const duration = Number(a0.duration || 0);
  console.log('进入状态二', s2.id, '录音', a0.src, '时长', duration + 's');
  if (s2.id !== 'face-watch') throw new Error('没有进入状态二');
  if (!(duration > 20)) throw new Error('录音时长不足 20s，本回归用例不适用');

  // 关键断言：旧实现会在 20s 准时 done；这里等到 22s 后仍应播放中、仍在状态二。
  await sleep(22000);
  const at22 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  const audio22 = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  console.log('22s 时', at22.id, 'currentTime', audio22.time, 'paused', audio22.paused,
    'fallback', audio22.fallbackUsed, 'error', audio22.error);
  if (at22.id !== 'face-watch') throw new Error('录音未播完就提前进入第三状态（22s 检查）');
  if (!(Number(audio22.time) > 20)) throw new Error('22s 时录音进度没有超过 20s');
  if (audio22.paused !== false) throw new Error('22s 时录音不在播放中');
  if (audio22.fallbackUsed) throw new Error('状态二录音加载失败，走了语音兜底');

  // 继续等到自然播完退出；切换时刻不能早于录音结束前 1s。
  const startedAt = Date.now();
  let switchedAt = null;
  let last = at22;
  while (Date.now() - startedAt < (duration + 10) * 1000) {
    await sleep(1000);
    last = await evaluate('window.__SIGNAL_DEBUG.narrator()');
    if (last.id === 'state-03') { switchedAt = (Date.now() - startedAt) / 1000; break; }
  }
  const audioEnd = await evaluate('window.__SIGNAL_DEBUG.narratorAudio()');
  console.log('切换时刻', switchedAt === null ? '未切换' : switchedAt + 's', '最终状态', last.id);
  console.log('第三状态录音（hello world 真实 mp3）', JSON.stringify(audioEnd), 'EXCEPTIONS', exceptions);

  // 注意：切到第三状态后会播 state03-enter-01.mp3（hello world，真实文件），
  // 它会在状态二录音结束后立即开始播，audioEnd 读到的是第三状态录音，
  // 不能拿这里的 fallbackUsed / time 判定状态二录音是否成功。
  const ok = switchedAt !== null
    && (switchedAt + 22) >= duration - 1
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
