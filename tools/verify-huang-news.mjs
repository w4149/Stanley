/**
 * 验证「黄仁勋」状态的前段皮衣照 + 后段「查阅黄仁勋新闻」动画：
 *  - 入场先铺皮衣/沙堆截图，10s 内不切新闻；
 *  - 10s 到（或调试快进）切成内嵌新闻浏览器，50 条离线新闻从第一条开始；
 *  - 每 3s 自动翻页一条，翻到末条后回到第一条循环；
 *  - 离开黄仁勋（跳到/继续下一个作品4）时翻页定时器清理、画面回到皮衣截图；
 *  - 全程房间常驻、无 iframe、无异常。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9414;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-huang-news-profile');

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
  await sleep(2400);

  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  const assets = await Promise.all([
    'narration/huang-renxun-screen.png',
    'narration/huang-renxun-enter-01.mp3',
  ].map(async (p) => (await fetch('http://127.0.0.1:5177/' + p)).status));

  // 1) 入场：皮衣照，10s 内不切新闻
  await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;d.narratorDrain();d.narratorGoto('huang-renxun')})()");
  await sleep(400);
  const front = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;const h=d.narratorHuang();const s=d.narrator();return {id:s.id,screen:s.screen,src:h.src,loaded:h.loaded,newsSwapped:h.newsSwapped,newsBrowser:h.newsBrowser,pageTimer:h.pageTimer,needMs:h.needMs,elapsedMs:h.elapsedMs,room:!!document.querySelector('.back-wall'),iframe:!!document.querySelector('.mac-screen iframe')}})()");

  // 2a) 真实等 10s：不靠快进，自动切到新闻阶段
  await sleep(10000);
  const auto = await evaluate('window.__SIGNAL_DEBUG.narratorHuang()');

  // 2b) 调试快进到新闻阶段：第一条、浏览器 DOM、翻页定时器在跑
  await evaluate('window.__SIGNAL_DEBUG.narratorHuangNewsNow()');
  await sleep(200);
  const news0 = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;const h=d.narratorHuang();return {id:d.narrator().id,screen:d.narrator().screen,newsSwapped:h.newsSwapped,newsBrowser:h.newsBrowser,pageTimer:h.pageTimer,index:h.newsIndex,count:h.newsCount,title:h.newsTitle,kicker:h.newsKicker,shot:!!document.querySelector('.mac-screen .hr-shot'),room:!!document.querySelector('.back-wall'),iframe:!!document.querySelector('.mac-screen iframe')}})()");

  // 3) 等一个翻页周期：下标 +1，标题跟着变
  await sleep(3300);
  const news1 = await evaluate("(()=>{const h=window.__SIGNAL_DEBUG.narratorHuang();return {index:h.newsIndex,title:h.newsTitle,kicker:h.newsKicker}})()");

  // 4) 循环：seek 到末条，再等一个翻页周期应回到第 0 条
  await evaluate('window.__SIGNAL_DEBUG.narratorHuangNewsSeek(49)');
  await sleep(150);
  const last = await evaluate('window.__SIGNAL_DEBUG.narratorHuang()');
  await sleep(3300);
  const loop = await evaluate('window.__SIGNAL_DEBUG.narratorHuang()');

  // 5) 按键打断：进「跳到下一个作品4」，翻页定时器清理、画面回皮衣截图
  await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;d.narratorGoto('huang-renxun');d.narratorHuangNewsNow()})()");
  await sleep(200);
  const beforeJump = await evaluate('window.__SIGNAL_DEBUG.narratorHuang()');
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(300);
  const afterJump = await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;const h=d.narratorHuang();return {id:d.narrator().id,screen:d.narrator().screen,newsBrowser:h.newsBrowser,pageTimer:h.pageTimer,shot:!!document.querySelector('.mac-screen .hr-shot'),src:h.src,room:!!document.querySelector('.back-wall')}})()");

  const checks = {
    initial: s0.count === 39 && assets.every((n) => n === 200),
    front: front.id === 'huang-renxun' && front.screen === 'huang'
      && front.src === '/narration/huang-renxun-screen.png' && front.loaded === true
      && front.newsSwapped === false && front.newsBrowser === false && front.pageTimer === false
      && front.needMs === 10000 && front.elapsedMs < 10000
      && front.room === true && front.iframe === false,
    auto: auto.newsSwapped === true && auto.newsBrowser === true && auto.pageTimer === true,
    news0: news0.id === 'huang-renxun' && news0.screen === 'huang'
      && news0.newsSwapped === true && news0.newsBrowser === true && news0.pageTimer === true
      && news0.index === 0 && news0.count === 50 && news0.title.length > 0
      && news0.kicker.indexOf('1/50') === 0 && news0.shot === false
      && news0.room === true && news0.iframe === false,
    paging: news1.index === 1 && news1.title.length > 0 && news1.kicker.indexOf('2/50') === 0,
    loop: last.newsIndex === 49 && last.newsKicker.indexOf('50/50') === 0
      && loop.pageTimer === true && loop.newsIndex === 0 && loop.newsKicker.indexOf('1/50') === 0,
    jumpCleanup: beforeJump.pageTimer === true && beforeJump.newsBrowser === true
      && afterJump.id === 'jump-to-next-work-4' && afterJump.screen === 'huang'
      && afterJump.newsBrowser === false && afterJump.pageTimer === false
      && afterJump.shot === true && afterJump.src === '/narration/huang-renxun-screen.png'
      && afterJump.room === true,
    exceptions: exceptions === 0,
  };
  const ok = Object.values(checks).every(Boolean);

  console.log('INITIAL', s0.count, 'ASSETS', assets.join(','));
  console.log('FRONT', JSON.stringify(front));
  console.log('AUTO_10S', JSON.stringify({ swapped: auto.newsSwapped, browser: auto.newsBrowser, timer: auto.pageTimer }));
  console.log('NEWS0', JSON.stringify(news0));
  console.log('NEWS1', JSON.stringify(news1));
  console.log('LOOP', JSON.stringify({ last: [last.newsIndex, last.newsKicker], loop: [loop.newsIndex, loop.newsKicker, loop.pageTimer] }));
  console.log('JUMP', JSON.stringify({ before: [beforeJump.newsBrowser, beforeJump.pageTimer], after: afterJump }));
  console.log('CHECKS', JSON.stringify(checks));
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
} catch (err) {
  console.error('ERROR', err);
  console.log('RESULT FAIL');
} finally {
  try { cdp?.close(); } catch { /* 忽略 */ }
  chrome.kill();
}
