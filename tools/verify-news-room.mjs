// 验证「黄仁勋新闻」模块：共用房间、实时搜索、新消息直接上屏、未读优先/无新消息才循环、可读性与截图。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9354;
const URL = 'http://127.0.0.1:5177/modules/news-room.html';
const here = path.dirname(fileURLToPath(import.meta.url));
const profile = path.join(here, 'verify-news-room-profile-' + process.pid);
const shotPath = path.join(here, 'news-room-shot.png');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let cdpRef;
try {
  let ws = '';
  for (let i = 0; i < 40; i++) {
    let tabs = [];
    try { tabs = await get('/json'); } catch { /* 等待浏览器就绪 */ }
    ws = tabs.find((t) => t.type === 'page' && t.url.includes('news-room.html'))?.webSocketDebuggerUrl ?? '';
    if (ws) break;
    await sleep(300);
  }
  if (!ws) throw new Error('未找到新闻模块页面调试目标');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(ws);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  cdpRef = cdp;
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
  await send('Runtime.enable');

  for (let i = 0; i < 80; i++) {
    let ready = false;
    try { ready = await evaluate("typeof window.__NEWS_ROOM === 'object'"); } catch { /* 未就绪 */ }
    if (ready === true) break;
    await sleep(150);
  }
  // 等首次实时搜索完成，再停掉搜索/自动翻阅，避免断言期间内容被改写
  for (let i = 0; i < 80; i++) {
    let searched = false;
    try { searched = await evaluate('window.__NEWS_ROOM.state().lastSearchAt > 0'); } catch { /* 未就绪 */ }
    if (searched === true) break;
    await sleep(150);
  }

  const defaultInterval = await evaluate('window.__NEWS_ROOM.auto().intervalMs');
  await evaluate('window.__NEWS_ROOM.setAuto(false)');
  await evaluate('window.__NEWS_ROOM.stopSearch()');

  // 同源实时接口确实抓到了网络上的新报道
  const feed = await evaluate("fetch('/news-search').then(r=>r.json()).then(d=>({ok:d.ok,count:(d.items||[]).length,url:(d.items||[{}])[0].url,title:(d.items||[{}])[0].title}))");
  // 打开时的强制刷新请求：确实重新抓了网络，且没有回退到保底
  const freshFeed = await evaluate("fetch('/news-search?fresh=1').then(r=>r.json()).then(d=>({ok:d.ok,fallback:d.fallback,count:(d.items||[]).length}))");

  const sharedRoom = await evaluate("!!document.getElementById('fireBox') && !!document.querySelector('.mac-pedestal')");
  const count = await evaluate('window.__NEWS_ROOM.count()');
  const state0 = await evaluate('window.__NEWS_ROOM.state()');
  const titleFont = await evaluate("parseFloat(getComputedStyle(document.getElementById('newsTitle')).fontSize)");
  const titleClipped = await evaluate("(() => { const e = document.getElementById('newsTitle'); return e.scrollHeight > e.clientHeight + 1; })()");
  const summaryClipped = await evaluate("(() => { const e = document.getElementById('newsSummary'); return e.scrollHeight > e.clientHeight + 1; })()");
  const summaryLength = await evaluate("document.getElementById('newsSummary').textContent.length");
  const sourceHref = await evaluate("document.getElementById('currentLink').href");
  const listCount = await evaluate("document.querySelectorAll('.news-item').length");
  const noPublish = await evaluate("typeof window.__NEWS_ROOM.publish === 'undefined' && typeof window.__NEWS_ROOM.addSignal === 'undefined'");

  // 手动翻页：点击 Mac 屏幕 / 列表 / 方向键
  const beforeClick = await evaluate('window.__NEWS_ROOM.state()');
  await evaluate("document.querySelector('.mac-screen').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
  const state1 = await evaluate('window.__NEWS_ROOM.state()');

  await evaluate("document.querySelectorAll('.news-item')[3].click()");
  const stateList = await evaluate('window.__NEWS_ROOM.state()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  const stateKey = await evaluate('window.__NEWS_ROOM.state()');

  // 新消息一到就直接上屏
  const beforeInject = await evaluate('window.__NEWS_ROOM.count()');
  const injectedTitle = '实时快讯验证 · 黄仁勋最新消息';
  const added = await evaluate(`window.__NEWS_ROOM.inject([{title:${JSON.stringify(injectedTitle)},source:'测试源',date:'刚刚',summary:'这是一条用于验证实时上屏的新闻，摘要会被截断到可阅读长度。',domain:'example.com',url:'https://example.com/live-${Date.now()}'}])`);
  const stateInject = await evaluate('window.__NEWS_ROOM.state()');

  // 自动循环：缩短间隔后应自动前进，并绕回起点
  await evaluate('window.__NEWS_ROOM.setTimings(120, 500)');
  await evaluate('window.__NEWS_ROOM.setAuto(true)');
  const autoStart = await evaluate('window.__NEWS_ROOM.index()');
  await sleep(300);
  const autoNext = await evaluate('window.__NEWS_ROOM.index()');
  let autoWrapped = false;
  for (let i = 0; i < 80; i++) {
    if (await evaluate('window.__NEWS_ROOM.index()') === autoStart) { autoWrapped = true; break; }
    await sleep(100);
  }
  const autoMode = await evaluate('window.__NEWS_ROOM.state().mode');

  // 手动操作暂停自动，空闲后恢复
  await evaluate("document.querySelector('.mac-screen').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
  const pausedMode = await evaluate('window.__NEWS_ROOM.state().mode');
  const pausedIndex = await evaluate('window.__NEWS_ROOM.index()');
  await sleep(300);
  const stillIndex = await evaluate('window.__NEWS_ROOM.index()');
  await sleep(400);
  const resumedMode = await evaluate('window.__NEWS_ROOM.state().mode');

  // 抓不到实时新闻时必须退回 50 条保底：注入 fetch 拦截后重载页面
  const blockScript = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "const _realFetch=window.fetch;window.fetch=function(u,o){if(String(u).indexOf('/news-search')>=0){return Promise.resolve({ok:false,json:()=>Promise.resolve({ok:false,error:'blocked for fallback test'})});}return _realFetch(u,o);};",
  });
  await send('Page.enable');
  await send('Page.reload', { ignoreCache: true });
  for (let i = 0; i < 80; i++) {
    let ready = false;
    try { ready = await evaluate("typeof window.__NEWS_ROOM === 'object' && window.__NEWS_ROOM.state().lastSearchAt > 0"); } catch { /* 重载中 */ }
    if (ready === true) break;
    await sleep(150);
  }
  const fallbackCount = await evaluate('window.__NEWS_ROOM.count()');
  const fallbackState = await evaluate('window.__NEWS_ROOM.state()');
  const fallbackTitle = fallbackState.title;
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: blockScript.result?.identifier });

  // 截图前重新加载：丢掉注入的测试条目，展示纯净的实时页面
  await send('Page.reload', { ignoreCache: true });
  for (let i = 0; i < 80; i++) {
    let ready = false;
    try { ready = await evaluate("typeof window.__NEWS_ROOM === 'object' && window.__NEWS_ROOM.state().lastSearchAt > 0"); } catch { /* 重载中 */ }
    if (ready === true) break;
    await sleep(150);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(shotPath, Buffer.from(shot.result.data, 'base64'));

  console.log('LIVE_FEED', feed.ok, feed.count, feed.url);
  console.log('FRESH_FETCH', freshFeed.ok, 'fallback=', freshFeed.fallback, 'count=', freshFeed.count);
  console.log('LIVE_MODE', state0.liveMode);
  console.log('FALLBACK_POOL', fallbackCount, 'liveMode=', fallbackState.liveMode, fallbackTitle);
  console.log('SHARED_ROOM', sharedRoom);
  console.log('DEFAULT_INTERVAL_MS', defaultInterval);
  console.log('POOL_COUNT', count, 'LIST_COUNT', listCount);
  console.log('FIRST_TITLE', state0.title);
  console.log('SCREEN_TITLE', state0.screenTitle);
  console.log('LAST_SEARCH_AT', state0.lastSearchAt, 'SEARCH_ERROR', state0.lastSearchError);
  console.log('TITLE_FONT_PX', titleFont);
  console.log('TITLE_CLIPPED', titleClipped);
  console.log('SUMMARY_CLIPPED', summaryClipped);
  console.log('SUMMARY_LENGTH', summaryLength);
  console.log('SOURCE_HREF', sourceHref);
  console.log('NO_PUBLISH_API', noPublish);
  console.log('BEFORE_CLICK', beforeClick.index, 'AFTER_SCREEN_CLICK', state1.index, state1.title);
  console.log('AFTER_LIST_CLICK', stateList.index);
  console.log('AFTER_ARROW_LEFT', stateKey.index);
  console.log('INJECT', added, beforeInject, '->', await evaluate('window.__NEWS_ROOM.count()'));
  console.log('INJECTED_TITLE', stateInject.title, 'MODE', stateInject.mode);
  console.log('AUTO_START', autoStart, 'AUTO_NEXT', autoNext);
  console.log('AUTO_WRAPPED', autoWrapped, 'AUTO_MODE', autoMode);
  console.log('MANUAL_PAUSED', pausedMode, pausedIndex, stillIndex);
  console.log('AUTO_RESUMED', resumedMode);
  console.log('SHOT', shotPath);

  const ok = feed.ok === true && feed.count >= 20 && /^https?:\/\//.test(String(feed.url))
    && freshFeed.ok === true && freshFeed.fallback === false && freshFeed.count >= 20
    && state0.liveMode === true
    && fallbackCount === 50 && fallbackState.liveMode === false
    && String(fallbackState.lastSearchError).length > 0 && String(fallbackTitle).length > 5
    && sharedRoom === true
    && defaultInterval === 3000
    && count >= 20 && listCount === Math.min(count, 8)
    && state0.title === state0.screenTitle && state0.lastSearchAt > 0
    && titleFont >= 11 && titleClipped === false && summaryClipped === false && summaryLength > 30
    && String(sourceHref).startsWith('http') && noPublish === true
    && state1.index !== beforeClick.index && state1.title !== beforeClick.title
    && stateList.index === 3 && stateKey.index === 2
    && added === 1 && stateInject.title === injectedTitle && stateInject.mode === 'LIVE'
    && autoNext !== autoStart && autoWrapped === true && autoMode === 'AUTO'
    && pausedMode === 'MANUAL' && stillIndex === pausedIndex && resumedMode === 'AUTO';
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { cdpRef?.close(); } catch { /* 忽略 */ }
  try { chrome.kill(); } catch { /* 忽略 */ }
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
}
