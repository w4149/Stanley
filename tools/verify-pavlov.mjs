// 验证扩展模块「时间巴普洛夫 → 数秒小天才」：开场跳转、双页一致、拍击与命中奖励。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9341;
const A = 'http://127.0.0.1:5177/modules/pavlov-a.html';
const B = 'http://127.0.0.1:5177/modules/pavlov-b.html';
const profile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'verify-pavlov-profile-' + process.pid,
);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--use-fake-ui-for-media-stream',
  A,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

async function connect(wsUrl) {
  const { WebSocket } = globalThis;
  const cdp = new WebSocket(wsUrl);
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
  await send('Runtime.enable');
  return { cdp, send, evaluate };
}

let cdpRef;
try {
  // 源码层：两页除 title 外完全一致
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const aSrc = fs.readFileSync(path.join(root, 'web/modules/pavlov-a.html'), 'utf8');
  const bSrc = fs.readFileSync(path.join(root, 'web/modules/pavlov-b.html'), 'utf8');
  const stripTitle = (s) => s.replace(/<title>[\s\S]*?<\/title>/, '<title></title>');
  const pagesIdentical = stripTitle(aSrc) === stripTitle(bSrc);
  const aTitle = aSrc.match(/<title>(.*?)<\/title>/)?.[1];
  const bTitle = bSrc.match(/<title>(.*?)<\/title>/)?.[1];

  let ws = '';
  for (let i = 0; i < 40; i++) {
    let tabs = [];
    try { tabs = await get('/json'); } catch { /* 等待浏览器就绪 */ }
    ws = tabs.find((t) => t.type === 'page' && t.url.includes('pavlov-a.html'))?.webSocketDebuggerUrl ?? '';
    if (ws) break;
    await sleep(300);
  }
  if (!ws) throw new Error('未找到巴普洛夫页面调试目标');
  const cdp = await connect(ws);
  cdpRef = cdp.cdp;
  // 主动导航回 A 页：避免浏览器启动慢时连到已自动跳转的 B 页（开场断言失效）
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: A });
  for (let i = 0; i < 40; i++) {
    let ready = false;
    try {
      ready = await cdp.evaluate("document.readyState === 'complete' && typeof window.__PAVLOV_DEBUG === 'object'");
    } catch { /* 导航中上下文重建，重试 */ }
    if (ready === true) break;
    await sleep(120);
  }
  await sleep(120);

  const introShown = await cdp.evaluate("document.getElementById('intro').hidden === false");
  const introVoice = await cdp.evaluate("document.getElementById('introVoice').textContent");
  const firstMode = await cdp.evaluate('window.__PAVLOV_DEBUG.mode()');
  const stickerOnA = await cdp.evaluate("(() => { const s = document.getElementById('pavlovSticker'); return !!s && !s.classList.contains('stuck') && !s.classList.contains('sticking') && s.textContent.includes('数秒小天才'); })()");

  // A 页 2.5s 后贴上贴纸（0.55s 动画），再跳转到 B 页；轮询等待，避免慢启动误判
  for (let i = 0; i < 80; i++) {
    let ready = false;
    try {
      ready = await cdp.evaluate("document.title === '数秒小天才' && typeof window.__PAVLOV_DEBUG === 'object'");
    } catch { /* 导航中上下文重建，重试 */ }
    if (ready === true) break;
    await sleep(100);
  }
  let tabs = await get('/json');
  const onB = tabs.some((t) => t.type === 'page' && t.url.includes('pavlov-b.html'));
  const titleB = await cdp.evaluate('document.title');
  const voiceB = await cdp.evaluate("document.getElementById('voiceText').textContent");
  const modeB = await cdp.evaluate('window.__PAVLOV_DEBUG.mode()');
  const stickerOnB = await cdp.evaluate("(() => { const s = document.getElementById('pavlovSticker'); return !!s && s.classList.contains('stuck') && s.textContent.includes('数秒小天才'); })()");
  const winTitleText = await cdp.evaluate("document.querySelector('.mac-title-text').textContent");

  // 拍击：空格开始，再拍一次结束（用 debug.force 精确命中窗口）
  await cdp.evaluate("window.__PAVLOV_DEBUG.press('keyboard')");
  const phaseRunning = await cdp.evaluate('window.__PAVLOV_DEBUG.phase()');
  await cdp.evaluate("window.__PAVLOV_DEBUG.force(10.0, 'hit')");
  const state = await cdp.evaluate('window.__PAVLOV_DEBUG.state()');
  const rewardVisible = await cdp.evaluate("document.getElementById('reward').hidden === false");
  const judge = await cdp.evaluate("document.getElementById('rJudge').textContent");

  // Mac 屏幕上不显示按钮；点击屏幕本身拍击：重置后点一次应进入 running（避开 40ms 去抖窗口）
  const padVisible = await cdp.evaluate("!!document.querySelector('#pad, .pad, .ring')");
  const lapRows = await cdp.evaluate("document.querySelectorAll('.lap-row').length");
  const lapText = await cdp.evaluate("document.getElementById('lapList').textContent");
  await cdp.evaluate("document.getElementById('btnReset').click()");
  await sleep(120);
  await cdp.evaluate("document.querySelector('.mac-screen').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
  const phaseAfterClick = await cdp.evaluate('window.__PAVLOV_DEBUG.phase()');

  console.log('A_TITLE', aTitle);
  console.log('B_TITLE', bTitle);
  console.log('PAGES_IDENTICAL_EXCEPT_TITLE', pagesIdentical);
  console.log('INTRO_SHOWN', introShown);
  console.log('INTRO_VOICE', introVoice);
  console.log('FIRST_MODE', firstMode);
  console.log('STICKER_ON_A', stickerOnA);
  console.log('JUMPED_TO_B', onB);
  console.log('TITLE_B', titleB);
  console.log('VOICE_B', voiceB);
  console.log('MODE_B', modeB);
  console.log('STICKER_ON_B', stickerOnB);
  console.log('WIN_TITLE_TEXT', winTitleText);
  console.log('PHASE_RUNNING', phaseRunning);
  console.log('JUDGE', judge);
  console.log('HITS', state.hits);
  console.log('SECRET', state.secret);
  console.log('REWARD_VISIBLE', rewardVisible);
  console.log('PAD_VISIBLE', padVisible);
  console.log('LAP_ROWS', lapRows);
  console.log('LAP_TEXT', lapText);
  console.log('PHASE_AFTER_CLICK', phaseAfterClick);

  const ok = pagesIdentical
    && aTitle === '时间巴普洛夫' && bTitle === '数秒小天才'
    && introShown === true && String(introVoice).includes('搞错了') && firstMode === 'intro'
    && stickerOnA === true
    && onB === true && titleB === '数秒小天才' && modeB === 'game'
    && stickerOnB === true && winTitleText === 'Time Pavlov · 时间巴普洛夫'
    && String(voiceB).includes('语音') && phaseRunning === 'running'
    && judge === '命中 · 秘密 ×1' && state.hits === 1
    && String(state.secret).length > 4 && rewardVisible === true
    && padVisible === false && lapRows >= 1 && String(lapText).includes('10.00')
    && phaseAfterClick === 'running';
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { cdpRef?.close(); } catch { /* 忽略 */ }
  try { chrome.kill(); } catch { /* 忽略 */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
}
