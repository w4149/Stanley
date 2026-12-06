// 旁白效果截图：自动推进到四个关键状态并截图
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 9350;
const profile = path.join(DIR, 'narrator-shot-profile-' + process.pid);
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'http://127.0.0.1:5177/',
], { stdio: 'ignore' });

try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { /* wait */ }
    if (tabs.some((t) => t.type === 'page')) break;
    await sleep(300);
  }
  const tab = tabs.find((t) => t.type === 'page');
  const { WebSocket } = globalThis;
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res) => { ws.onopen = res; });
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };
  const shot = async (name) => {
    await sleep(700);
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const out = path.join(DIR, name);
    fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
    console.log('SHOT', name);
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(2600);
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');

  // 1. 等待无人条件
  await shot('narrator-1-waiting.png');

  // 2. 无人放映（视频循环）
  await evaluate('window.__SIGNAL_DEBUG.narratorIdle()');
  await sleep(1200);
  await shot('narrator-2-idle-video.png');

  // 3. 有人注视（暂停视频 + 随机旁白）
  await evaluate('window.__SIGNAL_DEBUG.injectFaces(1)');
  await sleep(1150);
  await evaluate('window.__SIGNAL_DEBUG.narratorFaceHold()');
  await sleep(900);
  await shot('narrator-3-face-watch.png');

  // 4. 第三状态（Turbo Pascal 蓝屏：铺垫代码逐字敲，等够时间让编辑器滚动跟随到后面的行）
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(6000);
  await shot('narrator-4-state-03-pascal-fill.png');

  // 5. 第三状态 Hello World 运行成功定格
  await evaluate('window.__SIGNAL_DEBUG.narratorPascalHello()');
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    const p = await evaluate('window.__SIGNAL_DEBUG.narratorPascal()');
    if (p.phase === 'run') break;
  }
  await shot('narrator-5-state-03-pascal-run.png');

  // 6. 第四状态：播 Feeling Lucky，先用 Pascal 定格，10s 后换 I'm Feeling Lucky 图片
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(700);
  await shot('narrator-6-state-04-pascal-hold.png');
  await evaluate('window.__SIGNAL_DEBUG.narratorLuckySwap()');
  await sleep(300);
  await shot('narrator-7-state-04-lucky.png');

  // 8. 第五状态：两段《明天会更好》随机播一段，画面保持第四状态的幸运图片
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(500);
  await shot('narrator-8-state-05-lucky-keep.png');

  // 9. 第六状态：第五状态录音播完 → Mac 屏完整播放《明天会更好》MV
  await evaluate('window.__SIGNAL_DEBUG.narratorDrain()');
  await sleep(900);
  await shot('narrator-9-state-06-mv.png');

  // 10. 第七状态：MV 播完 → 古早关机动画（进度条/黑屏）
  await evaluate('window.__SIGNAL_DEBUG.narratorMvEnd()');
  await sleep(500);
  await shot('narrator-10-state-07-shutdown.png');

  // 11. 第七状态：贴纸「自闭中，不用关心，一会就好。」
  await evaluate('window.__SIGNAL_DEBUG.narratorShutdownSticker()');
  await sleep(500);
  await shot('narrator-11-state-07-sticker.png');

  // 12. 按钮1：录音播放中 Mac 屏是持续循环的心电图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-1')");
  await sleep(600);
  await shot('narrator-12-button-1-ecg.png');

  // 13. 按钮1 录音播完：状态不变，Mac 屏切到状态一的环境视频循环
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(600);
  await shot('narrator-13-button-1-video-loop.png');

  // 14. 按钮2：按钮1 解锁后按键进入，录音播放中 Mac 屏是持续循环的心电图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-1')");
  await sleep(400);
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonUnlock()');
  await evaluate('window.__SIGNAL_DEBUG.narratorPress()');
  await sleep(600);
  await shot('narrator-14-button-2-ecg.png');

  // 15. 按钮2 录音播完：状态不变，Mac 屏切到状态一的环境视频循环
  await evaluate('window.__SIGNAL_DEBUG.narratorButtonDone()');
  await sleep(600);
  await shot('narrator-15-button-2-video-loop.png');

  // 16. 按钮3：第三次按按钮，录音中心电图循环
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-3')");
  await sleep(600);
  await shot('narrator-16-button-3-ecg.png');

  // 17. 按钮4~7：整段不可打断，播完心电图保持
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('button-4')");
  await sleep(600);
  await shot('narrator-17-button-4-ecg.png');

  // 18. 告别曲后半段：本地视频前 4 分 19 秒
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('farewell-video')");
  await sleep(900);
  await shot('narrator-18-farewell-video.png');

  // 19. 核弹发射：古早发射控制台动画
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('nuke-launch')");
  await sleep(700);
  await shot('narrator-19-nuke-launch.png');

  // 20. 倒数三十秒：纯黑屏，不显示任何数字
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('countdown-30')");
  await sleep(700);
  await shot('narrator-20-countdown-black.png');

  // 21. 时钟技术：用户提供的放映室桌面截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('clock-technology')");
  await sleep(500);
  await shot('narrator-21-clock-technology.png');

  // 22. 继续下一个作品1：画面沿用时钟技术截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('next-work-1')");
  await sleep(500);
  await shot('narrator-22-next-work-1.png');

  // 23. 艾比路：披头士封面截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('abbey-road')");
  await sleep(500);
  await shot('narrator-23-abbey-road.png');

  // 24. 继续下一个作品2：画面沿用艾比路截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('next-work-2')");
  await sleep(500);
  await shot('narrator-24-next-work-2.png');

  // 25. 灵堂麻将：报纸讣告页截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('lingtang-mahjong')");
  await sleep(500);
  await shot('narrator-25-lingtang-mahjong.png');

  // 26. 继续下一个作品3：画面沿用灵堂麻将截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('next-work-3')");
  await sleep(500);
  await shot('narrator-26-next-work-3.png');

  // 27. 黄仁勋：用户提供的皮衣/沙堆截图（前 10s）
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('huang-renxun')");
  await sleep(500);
  await shot('narrator-27-huang-renxun.png');

  // 27b. 黄仁勋后段：查阅黄仁勋新闻的浏览器动画（10s 后内嵌自动翻页）
  await evaluate('window.__SIGNAL_DEBUG.narratorHuangNewsNow()');
  await sleep(500);
  await shot('narrator-27b-huang-news.png');

  // 28. 跳到下一个作品1：时钟技术被按键打断，画面沿用桌面截图
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('clock-technology');window.__SIGNAL_DEBUG.narratorPress();})()");
  await sleep(500);
  await shot('narrator-28-jump-to-next-work-1.png');

  // 29. 跳到下一个作品2：艾比路被打断，画面沿用封面截图
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('abbey-road');window.__SIGNAL_DEBUG.narratorPress();})()");
  await sleep(500);
  await shot('narrator-29-jump-to-next-work-2.png');

  // 30. 跳到下一个作品3：灵堂麻将被打断，画面沿用讣告页截图
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('lingtang-mahjong');window.__SIGNAL_DEBUG.narratorPress();})()");
  await sleep(500);
  await shot('narrator-30-jump-to-next-work-3.png');

  // 31. 继续下一个作品4：黄仁勋录音完整播完，画面沿用皮衣/沙堆截图
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('next-work-4')");
  await sleep(500);
  await shot('narrator-31-next-work-4.png');

  // 32. 跳到下一个作品4：黄仁勋被打断，画面沿用同一张截图
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('huang-renxun');window.__SIGNAL_DEBUG.narratorPress();})()");
  await sleep(500);
  await shot('narrator-32-jump-to-next-work-4.png');

  // 33. 人类简史：两条作品4 分支的汇合点，沿用黄仁勋截图，录音播完进快速看
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('human-history');window.__SIGNAL_DEBUG.narratorFreeze();})()");
  await sleep(500);
  await shot('narrator-33-human-history.png');

  // 34~36. 询问在场 / 继续讲述 / 开始讲述：沿用被打断前的画面
  await evaluate("window.__SIGNAL_DEBUG.narratorGotoPresence('huang-renxun')");
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await sleep(400);
  await shot('narrator-34-ask-presence.png');

  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('continue-telling')");
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await sleep(400);
  await shot('narrator-35-continue-telling.png');

  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('start-telling')");
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');
  await sleep(400);
  await shot('narrator-36-start-telling.png');

  // 37. 人类简史快速看：本地 fable_storyboard 视频，1x 起播
  await evaluate("window.__SIGNAL_DEBUG.narratorGoto('human-history-fast')");
  await sleep(700);
  await shot('narrator-37-human-history-fast.png');

  // 38. 你喜欢人类吗：录音播完后切到 B 站前 88 秒视频
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('like-humans');window.__SIGNAL_DEBUG.narratorDrainLine('like-humans-enter-01');})()");
  await sleep(700);
  await shot('narrator-38-like-humans.png');

  // 39. 离开人类：关机动画 + 长贴纸
  await evaluate("(()=>{window.__SIGNAL_DEBUG.narratorGoto('leave-humanity');window.__SIGNAL_DEBUG.narratorShutdownSticker();})()");
  await sleep(700);
  await shot('narrator-39-leave-humanity.png');

  const final = await evaluate('window.__SIGNAL_DEBUG.narrator()');
  console.log('FINAL', final.id, final.screen, final.currentId);
  ws.close();
} finally {
  chrome.kill();
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
