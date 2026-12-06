/**
 * 验证诊断面板的摄像头预览：
 *  - 预览元素默认存在但未挂流；
 *  - 点击「开摄像头」后，预览与人脸检测使用同一路 MediaStream（不是二次打开）；
 *  - 预览有实际画面尺寸、时间推进，面板文案同步；
 *  - 关闭摄像头后预览流被清空。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CHROME = findBrowser();
const PORT = 9441;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(DIR, 'verify-camera-preview-profile');
const shot = path.join(DIR, 'camera-preview-check.png');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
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

  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(2500);
  await evaluate("document.getElementById('diagDetails').open = true");

  const initial = await evaluate("(()=>{const v=document.getElementById('camPreview');return {exists:!!v,attached:!!v?.srcObject,height:v?.clientHeight||0,tag:document.getElementById('camPreviewTag').textContent,info:window.__SIGNAL_DEBUG.cameraInfo()}})()");

  await evaluate("document.getElementById('camStart').click()");
  let ready = false;
  for (let i = 0; i < 60; i++) {
    ready = await evaluate("/摄像头已开启/.test(document.getElementById('faceStatus').textContent)");
    if (ready) break;
    await sleep(300);
  }

  const probe = "(()=>{const d=document.getElementById('video'),p=document.getElementById('camPreview');return {status:document.getElementById('faceStatus').textContent,tag:document.getElementById('camPreviewTag').textContent,attached:!!p.srcObject,sameStream:!!p.srcObject&&p.srcObject.id===d.srcObject?.id,detectSize:[d.videoWidth,d.videoHeight],previewSize:[p.videoWidth,p.videoHeight],previewTime:p.currentTime,previewPaused:p.paused,info:window.__SIGNAL_DEBUG.cameraInfo(),privacy:document.querySelector('.signals .privacy')?.textContent||''}})()";
  const started = await evaluate(probe);
  await sleep(1200);
  const advanced = await evaluate("(async()=>{const p=document.getElementById('camPreview');const t=p.currentTime;await new Promise(r=>setTimeout(r,900));return {before:t,after:p.currentTime}})()");

  // 截图前把诊断面板滚到人脸卡，预览完整可见
  await evaluate("document.getElementById('camPreview').scrollIntoView({block:'center'})");
  await sleep(200);
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(shot, Buffer.from(image.result.data, 'base64'));

  await evaluate("document.getElementById('camStop').click()");
  await sleep(300);
  const stopped = await evaluate("(()=>{const p=document.getElementById('camPreview');return {attached:!!p.srcObject,tag:document.getElementById('camPreviewTag').textContent,info:window.__SIGNAL_DEBUG.cameraInfo()}})()");

  const checks = {
    initial: initial.exists && !initial.attached && initial.height > 0 && initial.tag === '预览未开启' && initial.info.preview === false,
    ready,
    started: started.attached && started.sameStream && started.previewSize[0] > 0 && started.previewSize[1] > 0
      && started.tag === '诊断预览 · 本机画面' && started.info.preview === true && started.previewPaused === false,
    moving: advanced.after > advanced.before,
    stopped: !stopped.attached && stopped.tag === '预览未开启' && stopped.info.preview === false,
    privacy: /本机预览/.test(started.privacy) && !/不显示/.test(started.privacy),
    exceptions: exceptions === 0,
  };
  console.log('INITIAL', JSON.stringify(initial));
  console.log('STARTED', JSON.stringify(started));
  console.log('MOVING', JSON.stringify(advanced));
  console.log('STOPPED', JSON.stringify(stopped));
  console.log('CHECKS', JSON.stringify(checks));
  console.log('SHOT', shot);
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
