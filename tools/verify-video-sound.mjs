/**
 * 验证所有视频播放时都有声音：
 *  - 环境视频 / 第六状态 MV / 告别曲视频一律 muted=false，并按各自音量播放；
 *  - 浏览器自动播放策略拦下时保持暂停，不退回静音播放，等待用户点击解锁；
 *  - 真实点击解锁后自动以有声方式续播。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9451;
const URL = 'http://127.0.0.1:5177/';
// 故意不加 --autoplay-policy=no-user-gesture-required：要验证被拦下时不会静音播放
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-video-sound-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let ws;
try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await get('/json'); } catch { /* 等待浏览器启动 */ }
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
  // 等页面真正加载完、视频元素出现再采样；资源紧张时页面 JS 可能比 CDP target 晚几秒
  const waitFor = async (expression, timeoutMs = 25000) => {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      if (await evaluate(expression)) return true;
      await sleep(200);
    }
    return false;
  };
  const probe = (sel) => evaluate("(()=>{var v=document.querySelector('" + sel
    + "');var s=window.__SIGNAL_DEBUG.narrator();return {found:!!v,muted:v?.muted??null,volume:v?.volume??null,paused:v?.paused??null,t:v?.currentTime??0,loop:v?.loop??null,soundPending:s.soundPending}})()");
  const click = async () => {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 420, y: 320, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 420, y: 320, button: 'left', clickCount: 1 });
  };

  await send('Runtime.enable');
  await sleep(2500);

  // 1) 环境视频：未解锁时被拦下也不能静音播放
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('idle-unattended')");
  // 第一状态要从「等待无人条件」走到放映态，需要 10s 无人+人脸 0
  await waitFor("!!document.querySelector('.mac-screen #macVideo')");
  await sleep(400);
  const ambientBefore = await probe('.mac-screen #macVideo');
  await click();
  await sleep(900);
  const ambientAfter = await probe('.mac-screen #macVideo');

  // 2) 第六状态 MV：正常音量、不静音
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('state-06')");
  await waitFor("!!document.querySelector('.mac-screen #macMv')");
  await sleep(900);
  const mv = await probe('.mac-screen #macMv');
  await evaluate('window.__SIGNAL_DEBUG.narratorVideoFadeAt(2000)');
  await sleep(150);
  const mvFade = await probe('.mac-screen #macMv');

  // 3) 告别曲视频：正常音量、不静音
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('farewell-video')");
  await waitFor("!!document.querySelector('.mac-screen #macFarewellVideo')");
  await sleep(900);
  const farewellVideo = await probe('.mac-screen #macFarewellVideo');
  await evaluate('window.__SIGNAL_DEBUG.narratorVideoFadeAt(2000)');
  await sleep(150);
  const farewellFade = await probe('.mac-screen #macFarewellVideo');

  const checks = {
    ambientBefore: ambientBefore.found && ambientBefore.muted === false
      && Math.abs((ambientBefore.volume ?? 0) - 0.2) < 0.001
      && (ambientBefore.paused === false || ambientBefore.soundPending > 0),
    ambientAfter: ambientAfter.found && ambientAfter.muted === false && ambientAfter.paused === false
      && ambientAfter.t > 0 && Math.abs((ambientAfter.volume ?? 0) - 0.2) < 0.001
      && ambientAfter.soundPending === 0,
    mv: mv.found && mv.muted === false && Math.abs((mv.volume ?? 0) - 1) < 0.001
      && mv.paused === false && mv.t > 0 && mv.loop === false,
    farewell: farewellVideo.found && farewellVideo.muted === false
      && Math.abs((farewellVideo.volume ?? 0) - 1) < 0.001
      && farewellVideo.paused === false && farewellVideo.t > 0 && farewellVideo.loop === false,
    mvFade: mvFade.found && mvFade.muted === false && mvFade.volume > 0.5 && mvFade.volume < 0.8,
    farewellFade: farewellFade.found && farewellFade.muted === false
      && farewellFade.volume > 0.5 && farewellFade.volume < 0.8,
    exceptions: exceptions === 0,
  };
  console.log('AMBIENT BEFORE', JSON.stringify(ambientBefore));
  console.log('AMBIENT AFTER', JSON.stringify(ambientAfter));
  console.log('MV', JSON.stringify(mv));
  console.log('FAREWELL VIDEO', JSON.stringify(farewellVideo));
  console.log('FADES', JSON.stringify({ mv: mvFade.volume, farewell: farewellFade.volume }));
  console.log('CHECKS', JSON.stringify(checks));
  const ok = Object.values(checks).every(Boolean);
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
