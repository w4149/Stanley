import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const PORT = 9340;
const PAGE_URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'camdiag-profile');

const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--use-fake-ui-for-media-stream',
  PAGE_URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let ws;
try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await get('/json'); } catch { /* 等待 */ }
    const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
    if (page) { ws = page.webSocketDebuggerUrl; break; }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到页面调试目标');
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
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) return 'EXCEPTION: ' + r.result.exceptionDetails.text;
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await sleep(1500);
  const devices = await ev("navigator.mediaDevices.enumerateDevices().then(ds=>ds.map(d=>({kind:d.kind,label:d.label,deviceId:d.deviceId})))");
  console.log('DEVICES', JSON.stringify(devices));
  await ev("document.getElementById('camStart').click()");
  let status = '';
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    status = await ev("document.getElementById('faceStatus').textContent");
    if (status && !status.includes('正在加载') && status !== '摄像头未开启') break;
  }
  console.log('STATUS', status);
  console.log('VIDEO', JSON.stringify(await ev("(()=>{const v=document.getElementById('video');return {w:v.videoWidth,h:v.videoHeight,src:!!v.srcObject,ready:v.readyState}})()")));

  const grab = () => ev(`(()=>{
    const v=document.getElementById('video');
    if(!v||!v.videoWidth) return {error:'no video'};
    const c=document.createElement('canvas'); c.width=64; c.height=36;
    const x=c.getContext('2d',{willReadFrequently:true});
    x.drawImage(v,0,0,64,36);
    const d=x.getImageData(0,0,64,36).data;
    let s=0,mn=255,mx=0,lit=0;
    for(let i=0;i<d.length;i+=4){const l=(d[i]+d[i+1]+d[i+2])/3;s+=l;if(l<mn)mn=l;if(l>mx)mx=l;if(l>12)lit++;}
    return {mean:Math.round(s/(d.length/4)),min:mn,max:mx,lit:+(lit/(d.length/4)).toFixed(3)};
  })()`);
  console.log('FRAME1', JSON.stringify(await grab()));
  await sleep(1200);
  console.log('FRAME2', JSON.stringify(await grab()));
  console.log('FACE_COUNT', await ev('window.__SIGNAL_DEBUG.faces()'));
  cdp.close();
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { chrome.kill(); } catch { /* 忽略 */ }
}
