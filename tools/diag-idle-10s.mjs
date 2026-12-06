/**
 * 诊断：状态一「无人放映」的起算门槛是否真的从 60s 改成 10s。
 * 用真实路径——不调用 debugFastIdle，只等时钟推进，逐秒采样。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9357;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'diag-idle-10s-profile');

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
  await sleep(2500);

  const snap = () => evaluate(`(()=>{const s=window.__SIGNAL_DEBUG.narrator();return {
    id:s.id, armed:s.armed, face:s.faceCount,
    elapsed:(s.idleElapsedMs/1000).toFixed(1), need:(s.needIdleMs/1000).toFixed(0),
    video:!!document.getElementById('macVideo')
  }})()`);

  const need = (await snap()).need;
  console.log('门槛秒数 =', need);
  if (need !== '10') throw new Error('needIdleMs 不是 10 秒');

  let armedAt = null;
  let sawNearNine = false;
  for (let i = 1; i <= 16; i++) {
    await sleep(1000);
    const s = await snap();
    console.log(`t+${i}s`, JSON.stringify(s));
    if (!s.armed && Number(s.elapsed) >= 9) sawNearNine = true;
    if (s.armed && armedAt === null) armedAt = s.elapsed;
  }
  if (armedAt === null) throw new Error('16 秒内未进入无人放映');
  if (!sawNearNine) throw new Error('起算前没有接近 9s 的未起算采样');
  if (Number(armedAt) < 10 || Number(armedAt) > 11) throw new Error('起算累计秒数异常：' + armedAt);
  console.log('PASS：真实计时累计 ' + armedAt + 's 进入无人放映（门槛 10s）');
} catch (e) {
  console.error('诊断失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
