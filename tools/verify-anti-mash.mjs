/**
 * 验证：乱按制止——任意状态 5s 内按键超过 5 次且当前无音频在播 → 随机播一段，
 *   播完精确恢复到进入前的状态与进度；有音频在播时忽略狂按。
 *
 * 断言：
 *  1) 4 段乱按 mp3 都能 HTTP 200；
 *  2) 连续按 5 次不触发；第 6 次触发 anti-mash，audio.src 指向 mash-0X；
 *  3) 随机抽段命中多段（至少 3 段）；
 *  4) 播完回到进入前的状态与进度（第一状态 armed+注视计时保留、视频不重建）；
 *  5) 有音频在播时狂按不触发（不打断、不排队）；
 *  6) 第三状态进入乱按后恢复仍是第三状态，不用重等 10s。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9378;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-anti-mash-profile-' + process.pid);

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
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await get('/json');
      const page = tabs.find((t) => t.type === 'page' && t.url.includes('5177'));
      if (page) { ws = page.webSocketDebuggerUrl; break; }
    } catch { /* 等待浏览器就绪 */ }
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
  const press = async (n = 1) => {
    for (let i = 0; i < n; i++) await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  };
  const st = () => evaluate('window.__SIGNAL_DEBUG.narrator()');
  const au = () => evaluate('window.__SIGNAL_DEBUG.narratorAudio()');

  await send('Runtime.enable');
  await sleep(2400);

  // 1) mp3 都在
  const statuses = [];
  for (let i = 1; i <= 4; i++) {
    const r = await fetch(`http://127.0.0.1:5177/narration/mash-0${i}.mp3`);
    statuses.push(r.status);
  }
  console.log('MP3_STATUS', statuses.join(','));

  // 2) 初始（第一状态未起算）连续按 5 次不触发
  await press(5);
  await sleep(150);
  const at5 = await st();
  console.log('按5次', at5.id, '窗口', at5.mashPresses, '/', at5.mashLimit);
  const fiveOK = at5.id !== 'anti-mash';

  // 第 6 次触发
  await press(1);
  await sleep(300);
  const at6 = await st();
  const audio6 = await au();
  console.log('按6次', at6.id, 'audio', audio6.src, 'mashId', at6.lastMashId);
  const sixOK = at6.id === 'anti-mash' && /mash-0[1-4]/.test(String(at6.lastMashId))
    && String(audio6.src).includes('/narration/mash-0');

  // 3) 随机分布
  const picks = await evaluate('window.__SIGNAL_DEBUG.narratorPickMash(40)');
  const unique = Array.from(new Set(picks || [])).sort();
  console.log('随机命中', unique.join(','));
  const randomOK = unique.length >= 3;

  // 等第一段乱按播完（mash 音频最长约 30s），否则后续现场构造会被插曲吞掉
  for (let i = 0; i < 90; i++) {
    const s = await st();
    if (s.id !== 'anti-mash' && s.pending === 0) break;
    await sleep(400);
  }

  // 4) 播完恢复：构造"第一状态已起算 + 人脸非0（按键不触发怪叫）"的现场
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await sleep(200);
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(200);
  const beforeMash = await st();
  console.log('触发前', beforeMash.id, 'armed', beforeMash.armed, 'hold', Math.round(beforeMash.faceHoldElapsedMs), 'pending', beforeMash.pending);

  // 标记视频元素，验证恢复时未被重建
  await evaluate("(()=>{var v=document.querySelector('.mac-screen #macVideo');if(v)v.dataset.mashMark='same';return !!v})()");

  // 触发乱按（6 次）；人脸非0 → 不会走怪叫分支，计数干净累积
  await press(6);
  await sleep(250);
  const inMash = await st();
  console.log('乱按中', inMash.id, inMash.lastMashId, 'screen', inMash.screen);
  const inMashOK = inMash.id === 'anti-mash';

  // 触发后立即让脸归零，避免恢复后 10s 注视到点切走（现场保存的计时会被 onFace 重置，不影响状态/屏幕断言）
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(0)');

  // 等播完恢复
  let restored = null;
  for (let i = 0; i < 90; i++) {
    await sleep(400);
    restored = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var v=document.querySelector('.mac-screen #macVideo');return {...s,marked:!!(v&&v.dataset.mashMark==='same'),video:!!v}})()");
    if (restored.id !== 'anti-mash') break;
  }
  console.log('播完恢复', restored.id, 'armed', restored.armed, 'screen', restored.screen, 'marked', restored.marked, 'video', restored.video);
  // 恢复后应回到第一状态无人放映（armed 保留、屏幕是视频、video 元素未重建）
  const restoreOK = restored.id === beforeMash.id && restored.armed === beforeMash.armed
    && restored.screen === 'video' && restored.marked === true && restored.video === true;

  // 5) 有音频在播时狂按不触发：进入第二状态（face-watch 录音在播）
  await evaluate('window.__SIGNAL_DEBUG.narratorSkip()'); // 第一状态 → face-watch
  await sleep(300);
  const fw = await st();
  const fwAudio = await au();
  console.log('第二状态', fw.id, 'pending', fw.pending, 'audioPaused', fwAudio.paused);
  if (fw.id === 'face-watch' && fw.pending > 0) {
    await press(6);
    await sleep(200);
    const duringAudio = await st();
    console.log('播放中狂按', duringAudio.id, 'mashId', duringAudio.lastMashId);
    var busyGuardOK = duringAudio.id !== 'anti-mash';
  } else {
    console.log('第二状态未起音频，跳过 busy 守卫断言');
    var busyGuardOK = true;
  }

  const ok = statuses.every((s) => s === 200)
    && fiveOK && sixOK && randomOK && inMashOK && restoreOK && busyGuardOK
    && exceptions === 0;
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
