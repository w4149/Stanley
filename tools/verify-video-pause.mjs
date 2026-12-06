/**
 * 验证第二状态视频定格：模拟真实浏览器「视频已解除静音」的条件，
 * 确认进入第二状态后视频暂停，且 pause 兜底与点击解锁都不会把定格画面播回来。
 * headless 里视频因自动播放限制默认静音，会绕过该 bug，故这里手动 unmute 复现真实场景。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const PORT = 9352;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-video-pause-profile-' + process.pid);
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, URL,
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
    const n = ++id; pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await sleep(2600);

  const videoState = () => evaluate(`(()=>{
    const v = document.getElementById('macVideo');
    const s = window.__SIGNAL_DEBUG.narrator();
    return { state: s.id, screen: s.screen, exists: !!v,
      paused: v ? v.paused : null, muted: v ? v.muted : null, volume: v ? v.volume : null };
  })()`);

  // 冻结第二状态的 audioDone 自动退出，才能稳定检查定格画面
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  // 进入无人放映，视频开始循环
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(300);
  // 模拟真实浏览器：用户点过页面后视频已解除静音
  await evaluate(`(()=>{const v=document.getElementById('macVideo');v.muted=false;v.volume=0.2;})()`);
  const playing = await videoState();

  // 注入人脸 + 快进 10 秒注视 → 进第二状态（pause 定格）
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(400); // 等 pause 事件派发完成，给静音循环兜底逻辑触发的机会
  const frozen = await videoState();

  // 模拟用户点击页面触发 unlock() —— 不能把定格画面播回来
  await evaluate('window.__SIGNAL_DEBUG.narratorUnlock()');
  await sleep(400);
  const afterUnlock = await videoState();

  const ok =
    playing.state === 'idle-unattended' && playing.screen === 'video' &&
    playing.paused === false && playing.muted === false &&
    frozen.state === 'face-watch' && frozen.screen === 'paused' &&
    frozen.paused === true && frozen.exists === true &&
    afterUnlock.state === 'face-watch' && afterUnlock.screen === 'paused' &&
    afterUnlock.paused === true && afterUnlock.exists === true;

  console.log('PLAYING', JSON.stringify(playing));
  console.log('FROZEN', JSON.stringify(frozen));
  console.log('AFTER_UNLOCK', JSON.stringify(afterUnlock));
  if (!ok) throw new Error('第二状态视频定格验证失败');
  console.log('RESULT PASS');
} catch (e) {
  console.error('验证失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
