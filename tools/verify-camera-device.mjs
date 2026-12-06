/**
 * 验证人脸检测的外接摄像头选择：
 *  - 设备列表枚举与「优先外接、排除内置」的纯函数判定；
 *  - 手动选择写入 localStorage，恢复自动时清除；
 *  - 诊断面板下拉框与状态文案同步。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9431;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-camera-device-profile');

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
  await sleep(2200);

  const initial = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;return {hasSelect:!!document.getElementById('camDevice'),info:d.cameraInfo(),opts:document.getElementById('camDevice')?.options.length||0}})()");

  // 模拟浏览器已授权后的设备列表：内置 + 外接 + 另一个外接。
  const mocked = await evaluate("(()=>{"
    + "const list=["
    + "{kind:'videoinput',deviceId:'builtin-1',label:'Integrated Camera (内置)'},"
    + "{kind:'videoinput',deviceId:'usb-2',label:'USB Camera (Logitech C920)'},"
    + "{kind:'audioinput',deviceId:'mic-1',label:'Microphone'}"
    + "];"
    + "Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{configurable:true,value:async()=>list});"
    + "return true;})()");

  const devices = await evaluate('window.__SIGNAL_DEBUG.cameraDevices()');
  const picked = await evaluate("window.__SIGNAL_DEBUG.cameraPickExternal([{deviceId:'builtin-1',label:'Integrated Camera'},{deviceId:'usb-2',label:'USB Camera (Logitech C920)'}])");
  const noLabel = await evaluate("window.__SIGNAL_DEBUG.cameraPickExternal([{deviceId:'a',label:''},{deviceId:'b',label:''}])");
  const builtinOnly = await evaluate("window.__SIGNAL_DEBUG.cameraPickExternal([{deviceId:'a',label:'Facetime HD Camera'}])");

  await evaluate("window.__SIGNAL_DEBUG.cameraSelect('usb-2')");
  await sleep(180);
  const afterSelect = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;return {info:d.cameraInfo(),stored:localStorage.getItem('face-camera-device'),sel:document.getElementById('camDevice').value,label:document.getElementById('camDeviceLabel').textContent,opts:document.getElementById('camDevice').options.length}})()");

  await evaluate('window.__SIGNAL_DEBUG.cameraSelect(null)');
  await sleep(180);
  const afterAuto = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;return {info:d.cameraInfo(),stored:localStorage.getItem('face-camera-device'),sel:document.getElementById('camDevice').value,label:document.getElementById('camDeviceLabel').textContent}})()");

  const ok = mocked === true
    && initial.hasSelect === true && initial.info.selected === null
    && devices.length === 2 && devices[1].deviceId === 'usb-2'
    && picked?.deviceId === 'usb-2'
    && noLabel === null && builtinOnly === null
    && afterSelect.info.selected === 'usb-2' && afterSelect.stored === 'usb-2'
    && afterSelect.sel === 'usb-2' && afterSelect.opts === 3
    && /USB Camera/.test(afterSelect.label)
    && afterAuto.info.selected === null && afterAuto.stored === null
    && afterAuto.sel === '' && /默认/.test(afterAuto.label)
    && exceptions === 0;

  console.log('INITIAL', JSON.stringify(initial));
  console.log('DEVICES', JSON.stringify(devices));
  console.log('PICK', JSON.stringify({ external: picked, noLabel, builtinOnly }));
  console.log('SELECTED', JSON.stringify(afterSelect));
  console.log('AUTO', JSON.stringify(afterAuto));
  console.log('EXCEPTIONS', exceptions);
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  cdp.close();
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
