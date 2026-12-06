/** 用浏览器解码两段旁白录音，报告时长/峰值/均方根，排除静音文件。 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9362;
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'diag-audio-level-profile');
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'http://127.0.0.1:5177/',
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
  await sleep(2000);
  const res = await evaluate(`(async () => {
    const out = {};
    for (const id of ['face-watch-01','face-watch-02']) {
      const buf = await (await fetch('/narration/'+id+'.mp3')).arrayBuffer();
      const ctx = new AudioContext();
      const audio = await ctx.decodeAudioData(buf);
      const ch = audio.getChannelData(0);
      let peak = 0, sum = 0, n = 0;
      for (let i=0;i<ch.length;i+=17) { const v=Math.abs(ch[i]); if(v>peak)peak=v; sum+=ch[i]*ch[i]; n++; }
      out[id] = { duration: audio.duration, peak: +peak.toFixed(4), rms: +Math.sqrt(sum/n).toFixed(4) };
      await ctx.close();
    }
    return out;
  })()`);
  console.log(JSON.stringify(res, null, 2));
} catch (e) {
  console.error('诊断失败:', e);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
