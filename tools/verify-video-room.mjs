// 验证扩展模块「Mac 放映室」：本地视频、待机 20% 小音量循环、手动接管、页面装饰与主页面入口。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const PORT = 9349;
const URL_PAGE = 'http://127.0.0.1:5177/modules/video-room.html';
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const profile = path.join(dir, 'verify-video-room-profile-' + process.pid);
const shot = path.join(dir, 'video-room-shot.png');

const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  URL_PAGE,
], { stdio: 'ignore' });

let cdpRef;
try {
  const cfg = fs.readFileSync(path.join(root, 'web/src/modules.config.ts'), 'utf8');
  // 旧放映室入口已从模块清单移除（旁白改由主页面承载），这里断言入口确实已下线
  const entryRemoved = !cfg.includes("id: 'video-room'") && !cfg.includes("path: '/modules/video-room.html'");
  const videoFile = path.join(root, 'web/public/modules/1984-mac.mp4');
  const posterFile = path.join(root, 'web/public/modules/1984-mac-poster.jpg');
  const hasVideo = fs.existsSync(videoFile) && fs.statSync(videoFile).size > 100000;
  const hasPoster = fs.existsSync(posterFile);

  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { /* wait */ }
    if (tabs.some((t) => t.type === 'page')) break;
    await sleep(300);
  }
  const tab = tabs.find((t) => t.type === 'page');
  if (!tab) throw new Error('未找到浏览器页面');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(tab.webSocketDebuggerUrl);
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
    return r.result?.result?.value;
  };
  cdpRef = cdp;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: URL_PAGE });

  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      ready = await evaluate("document.readyState === 'complete' && !!document.getElementById('macVideo')");
    } catch { /* 导航中上下文重建 */ }
    if (ready === true) break;
    await sleep(200);
  }

  let videoReady = false;
  for (let i = 0; i < 50; i++) {
    try { videoReady = await evaluate("document.getElementById('macVideo').readyState >= 1"); } catch { /* ignore */ }
    if (videoReady === true) break;
    await sleep(200);
  }

  // 模拟真实用户点进页面后的首次点击：浏览器允许在此时恢复 20% 有声循环。
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 20, y: 20, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 20, y: 20, button: 'left', clickCount: 1 });

  await sleep(1200);
  const title = await evaluate('document.title');
  const src = await evaluate("document.getElementById('macVideo').currentSrc || document.querySelector('#macVideo source').getAttribute('src')");
  const controls = await evaluate("document.getElementById('macVideo').controls");
  const autoplay = await evaluate("document.getElementById('macVideo').autoplay");
  const muted = await evaluate("document.getElementById('macVideo').muted");
  const volume = await evaluate("document.getElementById('macVideo').volume");
  const loop = await evaluate("document.getElementById('macVideo').loop");
  const paused = await evaluate("document.getElementById('macVideo').paused");
  const currentTime = await evaluate("document.getElementById('macVideo').currentTime");
  const duration = await evaluate("document.getElementById('macVideo').duration");
  const metaText = await evaluate("document.getElementById('videoMeta').textContent");
  const modeText = await evaluate("document.getElementById('videoMode').textContent");
  const modeAttr = await evaluate('document.body.dataset.videoMode');

  // 用户操作视频 → 手动接管：循环关闭，且必须解除待机静音
  await evaluate("document.getElementById('macVideo').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
  const manualLoop = await evaluate("document.getElementById('macVideo').loop");
  const manualMuted = await evaluate("document.getElementById('macVideo').muted");
  const manualVolume = await evaluate("document.getElementById('macVideo').volume");
  const manualMode = await evaluate('document.body.dataset.videoMode');
  const manualModeText = await evaluate("document.getElementById('videoMode').textContent");

  // 调试接口直接回到待机，验证 15 秒空闲后的恢复逻辑（无需真的等待）
  await evaluate('window.__VIDEO_ROOM.enterIdle()');
  await sleep(500);
  const idleLoop = await evaluate("document.getElementById('macVideo').loop");
  const idleMuted = await evaluate("document.getElementById('macVideo').muted");
  const idleVolume = await evaluate("document.getElementById('macVideo').volume");
  const idlePaused = await evaluate("document.getElementById('macVideo').paused");
  const idleMode = await evaluate('document.body.dataset.videoMode');

  // 仅调节音量也应接管并解除静音（原生控件可能不派发 pointerdown）
  await evaluate(`
    (() => {
      const v = document.getElementById('macVideo');
      v.muted = true;
      v.volume = 0.9;
      v.dispatchEvent(new Event('volumechange'));
    })()
  `);
  const volumeMode = await evaluate('document.body.dataset.videoMode');
  const volumeMuted = await evaluate("document.getElementById('macVideo').muted");
  const volumeTakeoverVolume = await evaluate("document.getElementById('macVideo').volume");
  await evaluate('window.__VIDEO_ROOM.enterIdle()');
  await sleep(300);

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(shot, Buffer.from(image.result.data, 'base64'));

  const fireBefore = await evaluate("document.getElementById('fireBoxDoor').classList.contains('open')");
  await evaluate("document.getElementById('fireBox').click()");
  const fireAfter = await evaluate("document.getElementById('fireBoxDoor').classList.contains('open')");

  const ok = (
    entryRemoved && hasVideo && hasPoster &&
    title === 'Mac 放映室' &&
    src.endsWith('/modules/1984-mac.mp4') &&
    controls === true && autoplay === true && muted === false && loop === true &&
    Math.abs(volume - 0.2) < 0.001 &&
    paused === false && currentTime > 0 &&
    Number.isFinite(duration) && duration > 280 && duration < 300 &&
    metaText.includes('04:48') && modeText.includes('20%') && modeAttr === 'ambient' &&
    manualLoop === false && manualMuted === false && manualVolume > 0 && manualMode === 'manual' &&
    manualModeText.includes('音量由你控制') &&
    idleLoop === true && idleMuted === false && Math.abs(idleVolume - 0.2) < 0.001 &&
    idlePaused === false && idleMode === 'ambient' &&
    volumeMode === 'manual' && volumeMuted === false && Math.abs(volumeTakeoverVolume - 0.9) < 0.001 &&
    fireBefore === false && fireAfter === true
  );

  console.log('ENTRY_REMOVED', entryRemoved);
  console.log('VIDEO_FILE', hasVideo);
  console.log('POSTER', hasPoster);
  console.log('TITLE', title);
  console.log('SRC', src);
  console.log('DURATION', duration);
  console.log('META', metaText);
  console.log('MODE', modeAttr, modeText);
  console.log('AMBIENT', { autoplay, muted, volume, loop, paused, currentTime });
  console.log('MANUAL', { loop: manualLoop, muted: manualMuted, volume: manualVolume, mode: manualMode });
  console.log('RESTORED', { loop: idleLoop, muted: idleMuted, volume: idleVolume, paused: idlePaused, mode: idleMode });
  console.log('VOLUME_TAKEOVER', { mode: volumeMode, muted: volumeMuted, volume: volumeTakeoverVolume });
  console.log('FIREBOX_TOGGLE', fireBefore, '->', fireAfter);
  console.log('SHOT', shot);
  if (!ok) throw new Error('Mac 放映室验证失败');
  console.log('RESULT PASS');
} finally {
  if (cdpRef) cdpRef.close();
  chrome.kill();
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
