/**
 * 验证「询问在场」链路：
 *  - 第一状态无占位台词（没有 idle-enter-01、屏幕只循环环境视频）；
 *  - 12 个来源状态人脸持续 10s 为零 → 中断录音进「询问在场」，记住来源；
 *  - 询问在场：按钮立即打断录音；人脸持续非零 2s 也算回应；
 *  - 来源属于作品展示五状态 → 「继续讲述」→ 播完回原状态重新开始；
 *  - 来源属于第二~五/按钮1~3 → 「开始讲述」→ 播完进时钟技术；
 *  - 讲述状态整段不可打断；询问录音播完 10s 无回应 → 第七状态；
 *  - 三个新状态各有三段录音随机播放，抽中任意一段播完都要正确推进分支。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9421;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-presence-ask-profile');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  URL,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();
let ws;
try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await get('/json'); } catch { /* 等待启动 */ }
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
    const n = ++id; pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };
  const snap = () => evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();var p=window.__SIGNAL_DEBUG.narratorPresence();return {id:s.id,count:s.count,screen:s.screen,currentId:s.currentId,text:s.currentText,ended:s.ended,pending:s.pending,room:!!document.querySelector('.back-wall'),presence:p}})()");
  const freeze = () => evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  // 占位音频在无头环境会瞬间播完，冻结自动退出以隔离每一步断言
  const drainFrozen = () => evaluate('(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze()})()');
  const goto = async (sid) => {
    await evaluate("window.__SIGNAL_DEBUG.injectFaces(0)");
    await evaluate("window.__SIGNAL_DEBUG.narratorGoto('" + sid + "')");
    await freeze();
    await sleep(120);
  };

  await send('Runtime.enable');
  await sleep(2600);

  const s0 = await snap();
  const idleNoLine = await evaluate("(()=>{var s=window.__SIGNAL_DEBUG.narrator();return {currentId:s.currentId,text:s.currentText,audio:window.__SIGNAL_DEBUG.narratorAudio().src}})()");

  // 1) 第三状态：人脸 0 满 10s → 询问在场，来源记为 state-03
  await goto('state-03');
  await evaluate('window.__SIGNAL_DEBUG.narratorPresenceZeroNow()');
  await freeze();
  const ask1 = await snap();
  // 按钮立即回应：进「开始讲述」
  await evaluate('(()=>{window.__SIGNAL_DEBUG.narratorPress();window.__SIGNAL_DEBUG.narratorFreeze()})()');
  const start1 = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  const start1Locked = await snap();
  await drainFrozen();
  const afterStart = await snap();

  // 2) 黄仁勋：人脸 0 满 10s → 询问在场，按钮回应 → 继续讲述 → 回黄仁勋重播
  await goto('huang-renxun');
  await evaluate('window.__SIGNAL_DEBUG.narratorPresenceZeroNow()');
  await freeze();
  const ask2 = await snap();
  await evaluate('(()=>{window.__SIGNAL_DEBUG.narratorPress();window.__SIGNAL_DEBUG.narratorFreeze()})()');
  const cont2 = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  const cont2Locked = await snap();
  await drainFrozen();
  const afterCont = await snap();

  // 3) 人脸持续非零 2s 也算回应
  await goto('abbey-road');
  await evaluate('window.__SIGNAL_DEBUG.narratorPresenceZeroNow()');
  await freeze();
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(2)');
  await evaluate('window.__SIGNAL_DEBUG.narratorPresenceFaceNow()');
  await evaluate('(()=>{window.__SIGNAL_DEBUG.narratorTime("12:00:00");window.__SIGNAL_DEBUG.narratorFreeze()})()');
  const faceAnswer = await snap();

  // 4) 录音播完 + 10s 无回应 → 第七状态
  await evaluate("window.__SIGNAL_DEBUG.narratorGotoPresence('state-05')");
  await freeze();
  await drainFrozen();
  const windowOpened = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorPresenceWindowNow()');
  await evaluate('window.__SIGNAL_DEBUG.narratorTime("12:00:01")');
  await sleep(100);
  const silent = await snap();

  // 5) 12 个来源状态逐一验证都能进询问在场
  const sources = [
    'face-watch', 'state-03', 'state-04', 'state-05',
    'button-1', 'button-2', 'button-3',
    'clock-technology', 'abbey-road', 'lingtang-mahjong', 'huang-renxun', 'human-history',
  ];
  const sourceResults = [];
  for (const sid of sources) {
    await goto(sid);
    await evaluate('window.__SIGNAL_DEBUG.narratorPresenceZeroNow()');
    const s = await snap();
    sourceResults.push({ sid, id: s.id, origin: s.presence.origin });
  }

  // 6) 三个新状态各三条录音：随机抽句命中 + 实际 src + 任意一条播完都能推进
  const lineSets = {
    ask: ['ask-presence-enter-01', 'ask-presence-enter-02', 'ask-presence-enter-03'],
    cont: ['continue-telling-enter-01', 'continue-telling-enter-02', 'continue-telling-enter-03'],
    start: ['start-telling-enter-01', 'start-telling-enter-02', 'start-telling-enter-03'],
  };
  const pickRandom = async (sid, ids) => {
    await evaluate("window.__SIGNAL_DEBUG.narratorGoto('" + sid + "')");
    await freeze();
    const picks = await evaluate("window.__SIGNAL_DEBUG.narratorPickLines('enter', 60)");
    const src = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');
    return {
      picks: [...new Set(picks)],
      hit: ids.every((id) => picks.includes(id)) && [...new Set(picks)].length === ids.length,
      srcOk: ids.some((id) => String(src || '').includes(id + '.mp3')),
      src: String(src || ''),
    };
  };
  const randomAsk = await pickRandom('ask-presence', lineSets.ask);
  const randomCont = await pickRandom('continue-telling', lineSets.cont);
  const randomStart = await pickRandom('start-telling', lineSets.start);

  const drainLine = async (lineId) => evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrainLine('" + lineId + "');window.__SIGNAL_DEBUG.narratorFreeze()})()");
  const askDrains = [];
  for (const lineId of lineSets.ask) {
    await evaluate("window.__SIGNAL_DEBUG.narratorGotoPresence('state-03')");
    await freeze();
    await drainLine(lineId);
    const s = await snap();
    askDrains.push({ lineId, id: s.id, audioDone: s.presence.audioDone });
  }
  const contDrains = [];
  for (const lineId of lineSets.cont) {
    await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGotoPresence('huang-renxun');window.__SIGNAL_DEBUG.narratorPress()})()");
    await freeze();
    const before = await snap();
    await drainLine(lineId);
    const after = await snap();
    contDrains.push({ lineId, from: before.id, to: after.id });
  }
  const startDrains = [];
  for (const lineId of lineSets.start) {
    await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGotoPresence('state-03');window.__SIGNAL_DEBUG.narratorPress()})()");
    await freeze();
    const before = await snap();
    await drainLine(lineId);
    const after = await snap();
    startDrains.push({ lineId, from: before.id, to: after.id });
  }

  const checks = {
    count: s0.count === 39,
    idleNoLine: idleNoLine.currentId === '' && String(idleNoLine.text).indexOf('占位') < 0
      && String(idleNoLine.audio || '').indexOf('idle-enter') < 0,
    zeroToAsk: ask1.id === 'ask-presence' && ask1.presence.origin === 'state-03' && ask1.presence.needZeroMs === 10000,
    answerToStart: start1.id === 'start-telling' && start1.presence.tellingFrom === '',
    startLocked: start1Locked.id === 'start-telling',
    startToClock: afterStart.id === 'clock-technology' && afterStart.room === true,
    workToAsk: ask2.id === 'ask-presence' && ask2.presence.origin === 'huang-renxun',
    answerToContinue: cont2.id === 'continue-telling' && cont2.presence.tellingFrom === 'huang-renxun',
    continueLocked: cont2Locked.id === 'continue-telling',
    continueReturns: afterCont.id === 'huang-renxun' && afterCont.room === true,
    faceAnswer: faceAnswer.id === 'continue-telling' && faceAnswer.presence.tellingFrom === 'abbey-road',
    windowOpened: windowOpened.id === 'ask-presence' && windowOpened.presence.audioDone === true
      && windowOpened.presence.needWindowMs === 10000,
    silentToState07: silent.id === 'state-07',
    sources: sourceResults.every((r) => r.id === 'ask-presence' && r.origin === r.sid),
    randomLines: randomAsk.hit && randomCont.hit && randomStart.hit,
    randomAudio: randomAsk.srcOk && randomCont.srcOk && randomStart.srcOk,
    askDrains: askDrains.every((r) => r.id === 'ask-presence' && r.audioDone === true),
    contDrains: contDrains.every((r) => r.from === 'continue-telling' && r.to === 'huang-renxun'),
    startDrains: startDrains.every((r) => r.from === 'start-telling' && r.to === 'clock-technology'),
    noExceptions: exceptions === 0,
  };
  console.log('DETAIL', JSON.stringify({
    idleNoLine, start1: { id: start1.id, tellingFrom: start1.presence.tellingFrom },
    start1Locked: { id: start1Locked.id }, afterStart: { id: afterStart.id },
    cont2: { id: cont2.id, tellingFrom: cont2.presence.tellingFrom },
    cont2Locked: { id: cont2Locked.id }, afterCont: { id: afterCont.id },
    faceAnswer: { id: faceAnswer.id, origin: faceAnswer.presence.origin, tellingFrom: faceAnswer.presence.tellingFrom, faceCount: faceAnswer.presence.faceCount, faceMs: faceAnswer.presence.faceElapsedMs },
    windowOpened: { id: windowOpened.id, audioDone: windowOpened.presence.audioDone },
    random: { ask: randomAsk, cont: randomCont, start: randomStart },
    askDrains, contDrains, startDrains,
  }));
  console.log('CHECKS', JSON.stringify(checks));
  console.log('SOURCES', JSON.stringify(sourceResults));
  console.log('RESULT', Object.values(checks).every(Boolean) ? 'PASS' : 'FAIL');
} catch (err) {
  console.error('ERROR', err.message);
  console.log('RESULT FAIL');
} finally {
  chrome.kill();
}
