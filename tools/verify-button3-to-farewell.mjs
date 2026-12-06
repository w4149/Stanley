/**
 * 验证按钮3～7 与后续分支：
 *  - 按钮3 前 10s 吞键、解锁后按键进按钮4；播完只把 Mac 屏换回环境视频循环；
 *  - 按钮4/5/6 录音最后 5s 允许打断，按钮7 整段不可打断；播完心电图保持，
 *    按钮4 按键进5，5/6/7 按键进下一状态，10s 无按键进告别曲；
 *  - 告别曲录音播完播本地视频前 4 分 19 秒，视频播完进状态七；
 *  - 按钮7 播完 10s 内按键进核弹发射 → 倒数三十秒纯黑屏（无数字）；
 *  - 倒数录音播完进「时钟技术」（截图），再播完进「继续下一个作品1」；
 *  - 艾比路/灵堂麻将两段录音按 1→2 连播（首段播完不退出、末段播完才推进）；
 *  - 时钟技术/艾比路/灵堂麻将/黄仁勋被按键打断 → 跳到下一个作品1/2/3/4（不可打断、沿用画面），
 *    录音播完跳过「继续」录音直达艾比路/灵堂麻将/黄仁勋/人类简史；
 *  - 黄仁勋截图铺满 Mac 屏，未被打断播完进「继续下一个作品4」，两条分支都进「人类简史」。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9411;
const URL = 'http://127.0.0.1:5177/';
const profile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-button3-profile');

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
  const snap = () => evaluate("(()=>{const s=window.__SIGNAL_DEBUG.narrator();const a=window.__SIGNAL_DEBUG.narratorAudio();const f=window.__SIGNAL_DEBUG.narratorFarewellWait();return {id:s.id,count:s.count,screen:s.screen,ended:s.ended,pending:s.pending,locked:s.buttonLocked,needLockMs:s.needButtonLockMs,needInterruptTailMs:s.needInterruptTailMs,audioRemainingMs:s.audioRemainingMs,buttonFinished:s.buttonFinished,looped:s.buttonLooped,farewellElapsedMs:s.farewellElapsedMs,needFarewellMs:s.needFarewellMs,countdownElapsedMs:s.countdownElapsedMs,farewellVideoEnded:s.farewellVideoEnded,audioSrc:a.src,wait:f,ecg:!!document.querySelector('.mac-screen .ecg-win'),video:!!document.querySelector('.mac-screen #macVideo'),farewellVideo:!!document.querySelector('.mac-screen #macFarewellVideo'),nuke:!!document.querySelector('.mac-screen .nuke-win'),cdwin:!!document.querySelector('.mac-screen .cd-win'),cdText:(document.querySelector('.mac-screen .cd-win')?.textContent||'').trim(),ctshot:!!document.querySelector('.mac-screen .ct-shot'),ctsrc:document.querySelector('.mac-screen .ct-shot')?.getAttribute('src')||'',ctloaded:(()=>{var i=document.querySelector('.mac-screen .ct-shot');return !!i&&i.complete&&i.naturalWidth>0})(),abbeyImg:(()=>{var i=document.querySelector('.mac-screen .still-shot[src*=abbey]');return !!i&&i.complete&&i.naturalWidth>0})(),mahjongImg:(()=>{var i=document.querySelector('.mac-screen .still-shot[src*=mahjong]');return !!i&&i.complete&&i.naturalWidth>0})(),huangImg:(()=>{var i=document.querySelector('.mac-screen .hr-shot');return !!i&&i.complete&&i.naturalWidth>0})(),huangShot:document.querySelector('.mac-screen .hr-shot')?.getAttribute('src')||'',shutdown:!!document.querySelector('.mac-screen #sdWin'),iframe:!!document.querySelector('.mac-screen iframe'),room:!!document.querySelector('.back-wall')}})()");
  const press = () => evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  const goto = (s) => evaluate("window.__SIGNAL_DEBUG.narratorGoto('" + s + "')");

  await send('Runtime.enable');
  await sleep(2600);

  const urls = [
    'narration/button-03-enter-01.mp3', 'narration/button-04-enter-01.mp3',
    'narration/button-05-enter-01.mp3', 'narration/button-06-enter-01.mp3',
    'narration/button-07-enter-01.mp3', 'narration/farewell-enter-01.mp3',
    'narration/nuke-enter-01.mp3', 'narration/countdown-enter-01.mp3',
    'narration/next-work-1-enter-01.mp3', 'narration/next-work-2-enter-01.mp3',
    'narration/next-work-3-enter-01.mp3', 'narration/next-work-4-enter-01.mp3',
    'narration/jump-to-next-work-1-enter-01.mp3',
    'narration/jump-to-next-work-2-enter-01.mp3', 'narration/jump-to-next-work-3-enter-01.mp3',
    'narration/jump-to-next-work-4-enter-01.mp3',
    'narration/abbey-road-enter-01.mp3', 'narration/abbey-road-enter-02.mp3',
    'narration/lingtang-mahjong-enter-01.mp3', 'narration/lingtang-mahjong-enter-02.mp3',
    'narration/abbey-road-screen.png', 'narration/lingtang-mahjong-screen.png',
    'narration/huang-renxun-screen.png', 'modules/farewell-video.mp4',
  ];
  const statuses = [];
  for (const u of urls) statuses.push((await fetch(URL + u)).status);
  const s0 = await evaluate('window.__SIGNAL_DEBUG.narrator()');

  // 1) 按钮3：锁定 10s，解锁后按键进按钮4
  await goto('button-3');
  await sleep(450);
  const b3 = await snap();
  await press();
  await sleep(250);
  const b3locked = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonUnlock()');
  await sleep(120);
  await press();
  await sleep(350);
  const b3to4 = await snap();

  // 1b) 按钮4/5/6 录音最后 5s 可打断；按钮7 仍整段不可打断
  const seekTail = (ms) => evaluate('window.__SIGNAL_DEBUG.narratorSeekAudioTail(' + ms + ')');
  await goto('button-4');
  await sleep(450);
  const b4tailEarly = await snap();
  await press();
  await sleep(180);
  const b4tailBlocked = await snap();
  const seek4 = await seekTail(3500);
  await sleep(120);
  await press();
  await sleep(350);
  const b4tail = await snap();

  await goto('button-5');
  await sleep(450);
  const seek5 = await seekTail(3000);
  await sleep(120);
  await press();
  await sleep(350);
  const b5tail = await snap();

  await goto('button-6');
  await sleep(450);
  const seek6 = await seekTail(3000);
  await sleep(120);
  await press();
  await sleep(350);
  const b6tail = await snap();

  await goto('button-7');
  await sleep(450);
  const seek7 = await seekTail(3000);
  await sleep(120);
  await press();
  await sleep(350);
  const b7tail = await snap();

  // 2) 按钮4：录音主体连按不可打断；播完心电图保持，按键进按钮5
  await goto('button-4');
  await sleep(450);
  await press();
  await press();
  await sleep(250);
  const b4playing = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(400);
  const b4done = await snap();
  await press();
  await sleep(350);
  const b4to5 = await snap();

  // 3) 按钮5：播完心电图保持，10s 内有按键进按钮6
  await goto('button-5');
  await sleep(450);
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(400);
  const b5done = await snap();
  await press();
  await sleep(350);
  const b5to6 = await snap();

  // 4) 按钮5 超时进告别曲 → 录音播完 → 本地视频 → 播完进状态七
  await goto('button-5');
  await sleep(450);
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(350);
  await evaluate('window.__SIGNAL_DEBUG.narratorFarewellWaitNow()');
  await evaluate("window.__SIGNAL_DEBUG.narratorTime('12:00:00')");
  await sleep(450);
  const farewell = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(550);
  const farewellVideo = await snap();
  const vInfo = await evaluate("(()=>{var v=document.querySelector('.mac-screen #macFarewellVideo');return v?{src:v.currentSrc,loop:v.loop,paused:v.paused,t:v.currentTime,duration:v.duration}:null})()");
  await evaluate('window.__SIGNAL_DEBUG.narratorFarewellVideoEnd()');
  await sleep(1600);
  const afterVideo = await snap();

  // 5) 按钮7 播完后 10s 内按键 → 核弹发射 → 倒数三十秒黑屏
  await goto('button-7');
  await sleep(450);
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(350);
  await press();
  await sleep(450);
  const nuke = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(550);
  const countdown = await snap();
  const cdSrc = await evaluate("window.__SIGNAL_DEBUG.narratorAudio().src");
  // 倒数录音播完应当离开倒数状态；随后两个状态都在同一次 evaluate 内跳入并取样画面。
  await evaluate('window.__SIGNAL_DEBUG.narratorCountdownNow()');
  await sleep(350);
  const afterCountdown = await snap();
  const clockTech = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('clock-technology');const s=window.__SIGNAL_DEBUG.narrator();const i=document.querySelector('.mac-screen .ct-shot');return {id:s.id,screen:s.screen,ctshot:!!i,ctsrc:i?.getAttribute('src')||'',ctloaded:!!i&&i.complete&&i.naturalWidth>0,room:!!document.querySelector('.back-wall')}})()");
  // 时钟技术已接入真实录音（voice/时间的墓碑.mp3，约 90.9s），确认不是语音兜底。
  await sleep(450);
  const clockAudio = await evaluate("(()=>{const a=window.__SIGNAL_DEBUG.narratorAudio();return {src:String(a.src||''),fallback:!!a.fallbackUsed,duration:a.duration,pending:a.pending}})()");
  const nextWork = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('next-work-1');const s=window.__SIGNAL_DEBUG.narrator();return {id:s.id,screen:s.screen,ctshot:!!document.querySelector('.mac-screen .ct-shot'),room:!!document.querySelector('.back-wall')}})()");

  // 6) 作品链：next-work-1 真实音频且不可打断 → 艾比路 → 作品2 → 灵堂麻将 → 作品3 → 黄仁勋。
  await sleep(400);
  const nw1 = await snap();
  const nw1Src = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');
  await press();
  await sleep(250);
  const nw1AfterPress = await snap();
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(250);
  const afterNw1 = await snap();
  // 后续状态的音频多为占位，TTS 兜底可能立刻结束，故每次跳入后在同一 evaluate 内取样
  const shotOf = (id) => evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('" + id + "');const s=window.__SIGNAL_DEBUG.narrator();const i=document.querySelector('.mac-screen .still-shot')||document.querySelector('.mac-screen .hr-shot');return {id:s.id,screen:s.screen,shot:i?.getAttribute('src')||'',room:!!document.querySelector('.back-wall')}})()");
  const abbey = await shotOf('abbey-road');
  const nw2 = await shotOf('next-work-2');
  const mahjong = await shotOf('lingtang-mahjong');
  const nw3 = await shotOf('next-work-3');
  const huang = await shotOf('huang-renxun');
  await sleep(350);
  const huangShot = await evaluate("(()=>{var i=document.querySelector('.mac-screen .hr-shot');return {src:i?.getAttribute('src')||'',loaded:!!i&&i.complete&&i.naturalWidth>0}})()");
  const huangSrc = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');

  // 6a) 艾比路 / 灵堂麻将：两段真实录音按 1→2 连播；第一段播完不退出，第二段播完才推进
  const workProbe = () => evaluate("(()=>{const d=window.__SIGNAL_DEBUG;const a=d.narratorAudio();return {id:d.narrator().id,src:String(a.src||''),pending:a.pending,fallback:!!a.fallbackUsed,error:a.error}})()");
  const workChain = async (id, first, second) => {
    // 先停掉上一段长录音，给浏览器媒体管线一点释放时间，避免快进式验证时 demuxer 竞态
    await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
    await sleep(400);
    await evaluate("(()=>{const d=window.__SIGNAL_DEBUG;d.narratorGoto('" + id + "');d.narratorUnfreeze()})()");
    await sleep(600);
    const start = await workProbe();
    const seek1 = await evaluate('window.__SIGNAL_DEBUG.narratorSeekAudioTail(150)');
    await sleep(900);
    const mid = await workProbe();
    const seek2 = await evaluate('window.__SIGNAL_DEBUG.narratorSeekAudioTail(150)');
    await sleep(900);
    const end = await workProbe();
    return {
      start, mid, end, seek1, seek2,
      ok: start.id === id && start.src.includes(first + '.mp3') && start.pending === 2
        && seek1 === true && mid.id === id && mid.src.includes(second + '.mp3') && mid.pending === 1 && mid.fallback === false
        && seek2 === true && end.id !== id,
    };
  };
  const workAbbey = await workChain('abbey-road', 'abbey-road-enter-01', 'abbey-road-enter-02');
  const workMahjong = await workChain('lingtang-mahjong', 'lingtang-mahjong-enter-01', 'lingtang-mahjong-enter-02');

  // 6b) 黄仁勋：未打断播完进「继续下一个作品4」；按键打断进「跳到下一个作品4」，
  //     两条分支的画面都延续黄仁勋截图，且「跳到」不可打断，播完进「人类简史」。
  const huangNormal = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('huang-renxun');window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();const s=window.__SIGNAL_DEBUG.narrator();const i=document.querySelector('.mac-screen .hr-shot');return {id:s.id,screen:s.screen,shot:i?.getAttribute('src')||'',loaded:!!i&&i.complete&&i.naturalWidth>0,room:!!document.querySelector('.back-wall')}})()");
  // 截图刚插入 DOM 时可能尚未解码完成，轮询等待（批量跑时曾因固定 300ms 偶发失败）
  const huangNormalLoaded = await evaluate("new Promise(function(res){var t=Date.now();function check(){var i=document.querySelector('.mac-screen .hr-shot');if(i&&i.complete&&i.naturalWidth>0)res(true);else if(Date.now()-t>2000)res(false);else setTimeout(check,100)}check()})");
  const nw4Audio = await evaluate("(()=>{const a=window.__SIGNAL_DEBUG.narratorAudio();return {src:String(a.src||''),fallback:!!a.fallbackUsed}})()");
  const huangJump = await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('huang-renxun');window.__SIGNAL_DEBUG.narratorPress();const s=window.__SIGNAL_DEBUG.narrator();const i=document.querySelector('.mac-screen .hr-shot');return {id:s.id,screen:s.screen,shot:i?.getAttribute('src')||'',room:!!document.querySelector('.back-wall')}})()");
  await sleep(280);
  await press();
  await sleep(220);
  const j4AfterPress = await snap();
  const j4Audio = await evaluate("(()=>{const a=window.__SIGNAL_DEBUG.narratorAudio();return {src:String(a.src||''),fallback:!!a.fallbackUsed}})()");
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();})()");
  await sleep(260);
  const afterJ4 = await snap();

  // 7) 三个作品展示状态可被按键打断；跳到状态自身不可打断、沿用画面，播完跳过「继续」录音
  const interruptOf = (id) => evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('" + id
    + "');window.__SIGNAL_DEBUG.narratorPress();const s=window.__SIGNAL_DEBUG.narrator();const i=document.querySelector('.mac-screen .ct-shot')||document.querySelector('.mac-screen .still-shot');return {id:s.id,screen:s.screen,shot:i?.getAttribute('src')||'',room:!!document.querySelector('.back-wall')}})()");
  const j1 = await interruptOf('clock-technology');
  await sleep(280);
  const j1Src = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');
  await press();
  await sleep(220);
  const j1AfterPress = await snap();
  // 占位台词的 TTS 兜底可能瞬间结束，推进后立即冻结，避免自动再进下一状态
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();})()");
  await sleep(260);
  const afterJ1 = await snap();
  const j2 = await interruptOf('abbey-road');
  await sleep(280);
  const j2Src = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');
  await press();
  await sleep(220);
  const j2AfterPress = await snap();
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();})()");
  await sleep(260);
  const afterJ2 = await snap();
  const j3 = await interruptOf('lingtang-mahjong');
  await sleep(280);
  const j3Src = await evaluate('window.__SIGNAL_DEBUG.narratorAudio().src');
  await press();
  await sleep(220);
  const j3AfterPress = await snap();
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorDrain();window.__SIGNAL_DEBUG.narratorFreeze();})()");
  await sleep(260);
  const afterJ3 = await snap();

  const ok = s0.count === 39 && statuses.every((s) => s === 200)
    && b3.id === 'button-3' && b3.screen === 'ecg' && b3.locked === true
    && b3.needLockMs === 10000
    && String(b3.audioSrc).includes('button-03-enter-01.mp3')
    && b3locked.id === 'button-3' && b3locked.screen === 'ecg'
    && b3to4.id === 'button-4' && b3to4.screen === 'ecg'
    && b4tailEarly.needInterruptTailMs === 5000 && b4tailEarly.audioRemainingMs > 5000
    && b4tailBlocked.id === 'button-4' && b4tailBlocked.screen === 'ecg'
    && seek4 === true && b4tail.id === 'button-5' && b4tail.screen === 'ecg'
    && seek5 === true && b5tail.id === 'button-6' && b5tail.screen === 'ecg'
    && seek6 === true && b6tail.id === 'button-7' && b6tail.screen === 'ecg'
    && seek7 === true && b7tail.id === 'button-7' && b7tail.screen === 'ecg'
    && b4playing.id === 'button-4' && b4playing.screen === 'ecg'
    && b4done.id === 'button-4' && b4done.buttonFinished === true && b4done.screen === 'ecg'
    && b4done.needFarewellMs === 0 && b4done.ecg === true
    && b4to5.id === 'button-5' && b4to5.screen === 'ecg'
    && b5done.id === 'button-5' && b5done.buttonFinished === true && b5done.screen === 'ecg'
    && b5done.needFarewellMs === 10000
    && b5to6.id === 'button-6' && b5to6.screen === 'ecg'
    && farewell.id === 'farewell' && farewell.screen === 'ecg'
    && String(farewell.audioSrc).includes('farewell-enter-01.mp3')
    && farewellVideo.id === 'farewell-video' && farewellVideo.screen === 'farewell'
    && farewellVideo.farewellVideo === true && farewellVideo.iframe === false
    && vInfo && String(vInfo.src).includes('farewell-video.mp4') && vInfo.loop === false
    && Math.abs((vInfo.duration || 0) - 259) < 3
    && afterVideo.id === 'state-07' && afterVideo.screen === 'shutdown' && afterVideo.shutdown === true
    && nuke.id === 'nuke-launch' && nuke.screen === 'nuke' && nuke.nuke === true
    && String(nuke.audioSrc).includes('nuke-enter-01.mp3')
    && countdown.id === 'countdown-30' && countdown.screen === 'countdown'
    && countdown.cdwin === true && countdown.cdText === '' && countdown.iframe === false
    && String(cdSrc).includes('countdown-enter-01.mp3')
    && afterCountdown.id !== 'countdown-30'
    && clockTech.id === 'clock-technology' && clockTech.screen === 'clocktech'
    && clockTech.ctshot === true && clockTech.ctloaded === true
    && clockTech.ctsrc === '/narration/clock-technology-screen.png'
    && clockAudio.src.includes('clock-technology-enter-01.mp3')
    && clockAudio.fallback === false && clockAudio.duration > 80
    && nextWork.id === 'next-work-1' && nextWork.screen === 'clocktech' && nextWork.ctshot === true
    && nw1.id === 'next-work-1' && nw1.screen === 'clocktech'
    && String(nw1Src).includes('next-work-1-enter-01.mp3')
    && nw1AfterPress.id === 'next-work-1' && nw1AfterPress.screen === 'clocktech'
    && afterNw1.id !== 'next-work-1'
    && abbey.id === 'abbey-road' && abbey.screen === 'abbey'
    && abbey.shot === '/narration/abbey-road-screen.png'
    && nw2.id === 'next-work-2' && nw2.screen === 'abbey'
    && nw2.shot === '/narration/abbey-road-screen.png'
    && mahjong.id === 'lingtang-mahjong' && mahjong.screen === 'mahjong'
    && mahjong.shot === '/narration/lingtang-mahjong-screen.png'
    && nw3.id === 'next-work-3' && nw3.screen === 'mahjong'
    && nw3.shot === '/narration/lingtang-mahjong-screen.png'
    && huang.id === 'huang-renxun' && huang.screen === 'huang'
    && huang.shot === '/narration/huang-renxun-screen.png'
    && huangShot.src === '/narration/huang-renxun-screen.png' && huangShot.loaded === true
    && String(huangSrc || '').includes('huang-renxun-enter-01.mp3')
    && workAbbey.ok && workAbbey.end.id === 'next-work-2'
    && workMahjong.ok && workMahjong.end.id === 'next-work-3'
    && huangNormal.id === 'next-work-4' && huangNormal.screen === 'huang'
    && huangNormal.shot === '/narration/huang-renxun-screen.png' && huangNormalLoaded === true
    && nw4Audio.src.includes('next-work-4-enter-01.mp3') && nw4Audio.fallback === false
    && huangJump.id === 'jump-to-next-work-4' && huangJump.screen === 'huang'
    && huangJump.shot === '/narration/huang-renxun-screen.png'
    && j4Audio.src.includes('jump-to-next-work-4-enter-01.mp3') && j4Audio.fallback === false
    && j4AfterPress.id === 'jump-to-next-work-4' && j4AfterPress.screen === 'huang'
    && afterJ4.id === 'human-history' && afterJ4.screen === 'huang'
    && j1.id === 'jump-to-next-work-1' && j1.screen === 'clocktech'
    && j1.shot === '/narration/clock-technology-screen.png'
    && String(j1Src).includes('jump-to-next-work-1-enter-01.mp3')
    && j1AfterPress.id === 'jump-to-next-work-1' && j1AfterPress.screen === 'clocktech'
    && afterJ1.id === 'abbey-road' && afterJ1.screen === 'abbey'
    && j2.id === 'jump-to-next-work-2' && j2.screen === 'abbey'
    && j2.shot === '/narration/abbey-road-screen.png'
    && String(j2Src).includes('jump-to-next-work-2-enter-01.mp3')
    && j2AfterPress.id === 'jump-to-next-work-2' && j2AfterPress.screen === 'abbey'
    && afterJ2.id === 'lingtang-mahjong' && afterJ2.screen === 'mahjong'
    && j3.id === 'jump-to-next-work-3' && j3.screen === 'mahjong'
    && j3.shot === '/narration/lingtang-mahjong-screen.png'
    && String(j3Src).includes('jump-to-next-work-3-enter-01.mp3')
    && j3AfterPress.id === 'jump-to-next-work-3' && j3AfterPress.screen === 'mahjong'
    && afterJ3.id === 'huang-renxun' && afterJ3.screen === 'huang'
    && [b3, b3locked, b3to4, b4tailEarly, b4tailBlocked, b4tail, b5tail, b6tail, b7tail,
      b4playing, b4done, b4to5, b5done, b5to6, farewell,
      farewellVideo, afterVideo, nuke, countdown, clockTech, nextWork,
      abbey, nw2, mahjong, nw3, huang, huangNormal, huangJump,
      j4AfterPress, afterJ4, j1, j1AfterPress, afterJ1, j2, j2AfterPress,
      afterJ2, j3, j3AfterPress, afterJ3].every((s) => s.room === true)
    && exceptions === 0;

  console.log('INITIAL', s0.id, 'count', s0.count, 'RESOURCES', statuses.join(','));
  console.log('BUTTON3', JSON.stringify({ id: b3.id, screen: b3.screen, locked: b3.locked }));
  console.log('BUTTON3 LOCKED PRESS', JSON.stringify({ id: b3locked.id, screen: b3locked.screen }));
  console.log('BUTTON3->4', JSON.stringify({ id: b3to4.id, screen: b3to4.screen, needLockMs: b3.needLockMs }));
  console.log('TAIL INTERRUPT', JSON.stringify({
    early: b4tailEarly.needInterruptTailMs, remaining: b4tailEarly.audioRemainingMs,
    blocked: b4tailBlocked.id, b4: b4tail.id, b5: b5tail.id, b6: b6tail.id, b7: b7tail.id,
  }));
  console.log('BUTTON4 PLAYING', JSON.stringify({ id: b4playing.id, screen: b4playing.screen, pending: b4playing.pending }));
  console.log('BUTTON4 DONE', JSON.stringify({ id: b4done.id, finished: b4done.buttonFinished, screen: b4done.screen }));
  console.log('BUTTON4->5', JSON.stringify({ id: b4to5.id, screen: b4to5.screen }));
  console.log('BUTTON5 DONE', JSON.stringify({ id: b5done.id, finished: b5done.buttonFinished, needMs: b5done.needFarewellMs }));
  console.log('BUTTON5->6', JSON.stringify({ id: b5to6.id, screen: b5to6.screen }));
  console.log('FAREWELL', JSON.stringify({ id: farewell.id, screen: farewell.screen, src: farewell.audioSrc }));
  console.log('FAREWELL VIDEO', JSON.stringify({ id: farewellVideo.id, screen: farewellVideo.screen, info: vInfo }));
  console.log('AFTER VIDEO', JSON.stringify({ id: afterVideo.id, screen: afterVideo.screen }));
  console.log('NUKE', JSON.stringify({ id: nuke.id, screen: nuke.screen, src: nuke.audioSrc }));
  console.log('COUNTDOWN', JSON.stringify({ id: countdown.id, screen: countdown.screen, text: countdown.cdText }));
  console.log('CLOCK TECH', JSON.stringify({ id: clockTech.id, screen: clockTech.screen, src: clockTech.ctsrc, loaded: clockTech.ctloaded }));
  console.log('NEXT WORK', JSON.stringify({ id: nextWork.id, screen: nextWork.screen, shot: nextWork.ctshot }));
  console.log('WORK CHAIN', JSON.stringify([nw1.id, nw1AfterPress.id, afterNw1.id, abbey.id, nw2.id, mahjong.id, nw3.id, huang.id]));
  console.log('IMAGES', JSON.stringify({ abbey: abbey.shot, mahjong: mahjong.shot, huang: huangShot }));
  console.log('WORK AUDIO', JSON.stringify({ abbey: workAbbey, mahjong: workMahjong }));
  console.log('HUANG BRANCH', JSON.stringify({
    normal: [huangNormal.id, huangNormal.screen, huangNormal.loaded, nw4Audio.src, nw4Audio.fallback],
    jump: [huangJump.id, huangJump.screen, j4AfterPress.id, afterJ4.id, afterJ4.screen, j4Audio.src, j4Audio.fallback],
  }));
  console.log('INTERRUPTS', JSON.stringify({
    j1: [j1.id, j1.screen, j1.shot, j1AfterPress.id, afterJ1.id],
    j2: [j2.id, j2.screen, j2.shot, j2AfterPress.id, afterJ2.id],
    j3: [j3.id, j3.screen, j3.shot, j3AfterPress.id, afterJ3.id],
  }));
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
