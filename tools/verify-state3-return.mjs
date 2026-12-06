/** 验证第三状态在「人脸 0 + 按钮静默 10s」后回到第一状态，且人脸/按钮会重置计时。 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9364;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-state3-profile');
const chrome = spawn(CHROME, [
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
  let exceptions = 0;
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions++;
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
  await sleep(2500);
  const snap = () => evaluate(`(()=>{const s=window.__SIGNAL_DEBUG.narrator();return {
    id:s.id, armed:s.armed, screen:s.screen, face:s.faceCount,
    needExitIdle:s.needExitIdleMs, exitIdle:s.exitIdleElapsedMs
  }})()`);

  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(200);
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(200);
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(400);
  const s3 = await snap();
  console.log('第三状态', JSON.stringify(s3));
  if (s3.id !== 'state-03' || s3.needExitIdle !== 10000) throw new Error('第三状态退出规则不是 10s 无人静默');

  // 人脸出现会清零计时
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await sleep(1200);
  const withFace = await snap();
  console.log('有人脸', JSON.stringify(withFace));
  if (withFace.exitIdle !== 0) throw new Error('人脸出现没有重置第三状态计时');

  // 人脸归零后计时推进
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');
  await sleep(1200);
  const quiet = await snap();
  console.log('归零后', JSON.stringify(quiet));
  if (quiet.exitIdle < 800) throw new Error('无人静默计时没有推进');

  // 按钮也会重置
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(150);
  const afterPress = await snap();
  console.log('按键后', JSON.stringify(afterPress));
  if (afterPress.exitIdle > 300) throw new Error('按钮没有重置第三状态计时');

  // 10s 达标 → 回到第一状态，且未起算
  await evaluate('window.__SIGNAL_DEBUG.narratorExitIdle()');
  await sleep(300);
  const back = await snap();
  console.log('回退后', JSON.stringify(back));
  if (back.id !== 'idle-unattended' || back.armed !== false) throw new Error('未回到第一状态或未重新起算');

  // 回到第一状态后仍能正常起算放映
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(300);
  const replay = await snap();
  console.log('重新起算', JSON.stringify(replay));
  if (replay.armed !== true || replay.screen !== 'video') throw new Error('回到第一状态后无法再次放映');
  if (exceptions !== 0) throw new Error('页面异常数 ' + exceptions);
  console.log('RESULT PASS');
} catch (e) {
  console.error('验证失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
