/**
 * 验证游客模式（2026-12-04）：
 *  - 初始控制条与诊断面板可见；
 *  - G 键进入：body.guest-mode、控制条（含章节状态提示）与诊断面板全部不可见、房间与 Mac 屏仍在；
 *  - 再按 G 退出，控制条与诊断面板恢复；
 *  - 控制条上的「游客模式 G」按钮同样能进入；
 *  - 调试入口 __SIGNAL_DEBUG.guestMode(on?) 可切换并读回状态；
 *  - 浏览器退出全屏（fullscreenchange）时自动恢复 UI；
 *  - 在输入框里按 G 不触发游客模式。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9421;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-guest-mode-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let cdp;
try {
  let ws;
  let tabs = [];
  for (let i = 0; i < 30; i++) {
    try { tabs = await get('/json'); } catch { /* 等待浏览器起来 */ }
    const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
    if (page) { ws = page.webSocketDebuggerUrl; break; }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到页面调试目标');

  const { WebSocket } = globalThis;
  cdp = new WebSocket(ws);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  let id = 0;
  const pending = new Map();
  let exceptions = 0;
  const errors = [];
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') {
      exceptions++;
      errors.push(String(m.params?.exceptionDetails?.exception?.description
        || m.params?.exceptionDetails?.text || ''));
    }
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
  const pressKey = async (key, code, vk) => {
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', {
        type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
      });
    }
  };
  const pressG = () => pressKey('g', 'KeyG', 71);
  const ui = () => evaluate(`(()=>{
    const vis = (id) => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
    return {
      guest: document.body.classList.contains('guest-mode'),
      debug: window.__SIGNAL_DEBUG.guestMode(),
      bar: vis('roomBar'), diag: vis('diagWrap'), chapter: vis('narratorChapter'),
      btn: !!document.getElementById('guestModeBtn'),
      room: !!document.querySelector('#roomMount .back-wall'),
      mac: !!document.querySelector('.mac-screen'),
      fullscreen: !!document.fullscreenElement,
      api: typeof document.documentElement.requestFullscreen === 'function',
    };
  })()`);

  await send('Runtime.enable');
  await sleep(2400);

  const initial = await ui();
  await pressG();
  await sleep(350);
  const afterG = await ui();
  await pressG();
  await sleep(350);
  const afterSecondG = await ui();

  await evaluate('document.getElementById("guestModeBtn").click()');
  await sleep(300);
  const afterBtn = await ui();
  // 按钮此时已被隐藏，用调试入口退出
  const offByDebug = await evaluate('window.__SIGNAL_DEBUG.guestMode(false)');
  await sleep(300);
  const afterDebugOff = await ui();
  const onByDebug = await evaluate('window.__SIGNAL_DEBUG.guestMode(true)');
  await sleep(300);
  const beforeEsc = await ui();
  // 模拟浏览器 Esc 退出全屏：先真正退出（若在真全屏），再派发 fullscreenchange
  await evaluate('(document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()).then(()=>document.dispatchEvent(new Event("fullscreenchange")))');
  await sleep(350);
  const afterEsc = await ui();

  // 诊断面板 <details> 默认收起，必须先展开，否则 focus() 落在 body 上
  const focused = await evaluate('(()=>{document.getElementById("diagDetails").open=true;document.getElementById("url").focus();return document.activeElement?.id})()');
  await pressG();
  await sleep(250);
  const inInput = await ui();
  await evaluate('document.getElementById("url").blur();document.getElementById("diagDetails").open=false;');

  const checks = {
    initial: initial.guest === false && initial.debug === false
      && initial.bar && initial.diag && initial.chapter && initial.btn && initial.room && initial.mac,
    keyOn: afterG.guest === true && afterG.debug === true
      && !afterG.bar && !afterG.diag && !afterG.chapter
      && afterG.room && afterG.mac && afterG.api,
    keyOff: afterSecondG.guest === false && afterSecondG.debug === false
      && afterSecondG.bar && afterSecondG.diag && afterSecondG.chapter,
    buttonOn: afterBtn.guest === true && !afterBtn.bar && !afterBtn.diag,
    debugToggle: offByDebug === false && afterDebugOff.guest === false
      && afterDebugOff.bar && onByDebug === true && beforeEsc.guest === true
      && !beforeEsc.bar && !beforeEsc.diag,
    escRecovery: afterEsc.guest === false && afterEsc.debug === false
      && afterEsc.bar && afterEsc.diag && afterEsc.chapter,
    inputIgnored: focused === 'url' && inInput.guest === false && inInput.bar && inInput.diag,
    exceptions: exceptions === 0,
  };
  const ok = Object.values(checks).every(Boolean);

  console.log('INITIAL', JSON.stringify(initial));
  console.log('G_ON', JSON.stringify(afterG));
  console.log('G_OFF', JSON.stringify({ guest: afterSecondG.guest, bar: afterSecondG.bar, diag: afterSecondG.diag }));
  console.log('BUTTON', JSON.stringify({ guest: afterBtn.guest, bar: afterBtn.bar, diag: afterBtn.diag }));
  console.log('DEBUG', JSON.stringify({ offByDebug, onByDebug, beforeEsc: beforeEsc.guest, afterEsc: afterEsc.guest }));
  console.log('INPUT_G', JSON.stringify({ focused, guest: inInput.guest, bar: inInput.bar, diag: inInput.diag }));
  console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 4)));
  console.log('CHECKS', JSON.stringify(checks));
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
} catch (err) {
  console.error('ERROR', err);
  console.log('RESULT FAIL');
} finally {
  try { cdp?.close(); } catch { /* 忽略 */ }
  chrome.kill();
}
