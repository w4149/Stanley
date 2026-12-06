/**
 * 从真实源码生成独立 HTML 状态机工具所需的数据快照。
 *   - NARRATOR_STATES / 常量：直接 transpile narratorScript.ts 后 import，避免手抄失真。
 *   - WORK_INTERRUPT_TARGETS：从 narrator.ts 正则提取。
 *   - 隐式边：narrator.ts 里硬编码的按键/超时/重置逻辑，集中列在这里，改代码时同步本文件。
 *   - 资源清单：扫描 web/public/narration，供页面显示录音是否已就位。
 *
 * 用法：node tools/gen-state-machine.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from '../web/node_modules/typescript/lib/typescript.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = path.join(root, 'web/src/narratorScript.ts');
const narratorPath = path.join(root, 'web/src/narrator.ts');
const narrationDir = path.join(root, 'web/public/narration');
const outFile = path.join(root, 'tools/state-machine-data.js');

// 1) 真实状态与常量 -------------------------------------------------------
const source = fs.readFileSync(scriptPath, 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const { NARRATOR_STATES, ...constants } = mod;

// 2) 按键打断映射 ---------------------------------------------------------
const narratorSource = fs.readFileSync(narratorPath, 'utf8');
const block = narratorSource.match(/const WORK_INTERRUPT_TARGETS[^=]*=\s*\{([\s\S]*?)\n\};/);
const interrupts = {};
if (block) {
  for (const m of block[1].matchAll(/'([^']+)'\s*:\s*'([^']+)'/g)) interrupts[m[1]] = m[2];
}

// 3) narrator.ts 里没有写进 NARRATOR_STATES 的隐式转移 ---------------------
// kind=code 的边在图上用虚线，表示"由状态机代码分支驱动，不是脚本字段"。
const implicitEdges = [
  { from: 'face-watch', to: 'button-1', label: '按键打断', kind: 'code' },
  { from: 'state-03', to: 'button-1', label: '按键打断', kind: 'code' },
  { from: 'state-04', to: 'button-1', label: '按键打断', kind: 'code' },
  { from: 'button-1', to: 'button-2', label: '10s 后按键', kind: 'code' },
  { from: 'button-2', to: 'button-3', label: '10s 后按键', kind: 'code' },
  { from: 'button-3', to: 'button-4', label: '10s 后按键', kind: 'code' },
  { from: 'button-5', to: 'farewell', label: '10s 超时', kind: 'code' },
  { from: 'button-6', to: 'farewell', label: '10s 超时', kind: 'code' },
  { from: 'button-7', to: 'farewell', label: '10s 超时', kind: 'code' },
  { from: 'idle-unattended', to: 'idle-scream', label: '人脸 0 + 按键', kind: 'code' },
  { from: 'state-07', to: 'idle-unattended', label: '60s 重置', kind: 'code' },
  { from: 'leave-humanity', to: 'idle-unattended', label: '60s 重置', kind: 'code' },
  { from: 'like-humans', to: 'like-humans', label: '录音播完切 B 站视频（画面内分段）', kind: 'code' },
  { from: 'idle-unattended', to: 'idle-unattended', label: '30s 静默重置', kind: 'code' },
  { from: '*', to: 'anti-mash', label: '5s 内 >5 次按键', kind: 'code' },
  // 人脸归零 10s 中断 → 询问在场（12 个来源状态）
  ...constants.PRESENCE_SOURCE_IDS.map((id) => ({ from: id, to: 'ask-presence', label: '人脸 0 持续 10s → 中断', kind: 'code' })),
  { from: 'ask-presence', to: 'continue-telling', label: '作品来源·按钮/人脸 2s 回应', kind: 'code' },
  { from: 'ask-presence', to: 'start-telling', label: '主链/按钮来源·按钮/人脸 2s 回应', kind: 'code' },
  { from: 'ask-presence', to: 'state-07', label: '录音播完 10s 无回应', kind: 'code' },
  ...constants.PRESENCE_RESUME_IDS.map((id) => ({ from: 'continue-telling', to: id, label: '播完回原状态重新开始', kind: 'code' })),
];
for (const [from, to] of Object.entries(interrupts)) {
  implicitEdges.push({ from, to, label: '按键打断 → 跳过「继续」录音', kind: 'interrupt' });
}

// 4) 每个状态的画面/声音描述（按 scene + lines + narrator.ts 行为整理） ------
const stateInfo = {
  'idle-unattended': { visual: 'Mac 屏循环播放本地 1984 环境视频，房间场景常驻不变。', audio: '环境视频原声 20%；无占位台词，不播放任何旁白。' },
  'face-watch': { visual: '保持上一状态视频的定格画面（frozen，点击不会复活）。', audio: '随机播 face-watch-01 / face-watch-02 其中一段，播完即进第三状态。' },
  'state-03': { visual: 'Turbo Pascal 蓝屏逐字敲代码，110s 后敲 Hello World 并运行定格；#tpEditorWrap 整体向下滚动。', audio: 'state03-enter-01「你好，世界」，真实播完才进第四状态。' },
  'state-04': { visual: '先沿用状态三的 Pascal 定格画面，10s 后换成 I’m Feeling Lucky 图片。', audio: 'state04-enter-01「Feeling Lucky」（约 31s），播完进第五状态。' },
  'state-05': { visual: '保持第四状态的幸运图片不动。', audio: '随机播 state05-enter-01 / state05-enter-02（《明天会更好》1、2）其中一段。' },
  'state-06': { visual: 'Mac 屏完整播放本地 tomorrow-mv.mp4（B 站 BV1mj411y72b，5:20），不循环。', audio: 'MV 原声 100%，不叠旁白；视频真实播完进第七状态。' },
  'state-07': { visual: '古早关机动画 → 贴纸「自闭中，不用关心，一会就好。」（3.6s 贴纸）。', audio: '无语音；进入满 60s 后整条叙事重置，视频继续播放。' },
  'button-1': { visual: '心电图循环画面；录音播完只把 Mac 屏换成状态一的环境视频循环，状态仍停在按钮1。', audio: 'button-01-enter-01「第一次按按钮」；入场前 10s 吞键，之后按键进按钮2。' },
  'button-2': { visual: '心电图循环画面；录音播完换回环境视频循环，状态不变。', audio: 'button-02-enter-01「第二次按按钮」；入场前 10s 吞键，之后按键进按钮3。' },
  'button-3': { visual: '心电图循环画面；录音播完换回环境视频循环，状态不变。', audio: 'button-03-enter-01「第三次按按钮」；入场前 10s 吞键，之后按键进按钮4。' },
  'button-4': { visual: '心电图循环画面；录音播完画面保持心电图不动。', audio: 'button-04-enter-01「第四次按按钮」；最后 5s 允许按键打断，播完按键进按钮5。' },
  'button-5': { visual: '心电图循环画面；录音播完画面保持不动。', audio: 'button-05-enter-01「第五次按按钮」；最后 5s 可打断进按钮6，播完 10s 无按键进告别曲。' },
  'button-6': { visual: '心电图循环画面；录音播完画面保持不动。', audio: 'button-06-enter-01「第六次按按钮」；最后 5s 可打断进按钮7，播完 10s 无按键进告别曲。' },
  'button-7': { visual: '心电图循环画面；录音播完画面保持不动。', audio: 'button-07-enter-01「第七次按按钮」；整段不可打断，播完 10s 内按键进核弹发射，超时进告别曲。' },
  'farewell': { visual: '沿用进入前的心电图画面，不重建屏幕。', audio: 'farewell-enter-01「告别曲」录音，播完进告别曲视频。' },
  'farewell-video': { visual: '本地 farewell-video.mp4（BV1Vz4y1H77a 前 4:19），不循环。', audio: '视频原声 100%；视频真实播完进第七状态。' },
  'nuke-launch': { visual: '古早红黑发射控制台动画。', audio: 'nuke-enter-01「核弹发射」，播完进倒数三十秒。' },
  'countdown-30': { visual: '纯黑屏，不显示任何倒计时数字。', audio: 'countdown-enter-01 整段播完（实际约 40.4s）才进时钟技术；不按 30s 定时切场。' },
  'clock-technology': { visual: '用户提供的放映室桌面截图（clock-technology-screen.png）铺满 Mac 屏。', audio: 'clock-technology-enter-01（voice/时间的墓碑.mp3）；播完进「继续下一个作品1」。' },
  'jump-to-next-work-1': { visual: '沿用时钟技术截图。', audio: 'jump-to-next-work-1-enter-01；整段不可打断，播完跳过「继续」录音直达艾比路。' },
  'next-work-1': { visual: '沿用时钟技术截图。', audio: 'next-work-1-enter-01「继续下一个作品1」；整段不可打断。' },
  'abbey-road': { visual: '披头士 Abbey Road 封面截图（abbey-road-screen.png）铺满 Mac 屏。', audio: 'abbey-road-enter-01/02 ← voice/披头士的墓碑1/2.mp3，按 1→2 顺序连播；全部播完进「继续下一个作品2」。' },
  'jump-to-next-work-2': { visual: '沿用艾比路封面截图。', audio: 'jump-to-next-work-2-enter-01；整段不可打断，播完跳过「继续」录音直达灵堂麻将。' },
  'next-work-2': { visual: '沿用艾比路封面截图。', audio: 'next-work-2-enter-01「继续下一个作品2」；整段不可打断。' },
  'lingtang-mahjong': { visual: '报纸讣告页截图（lingtang-mahjong-screen.png）铺满 Mac 屏。', audio: 'lingtang-mahjong-enter-01/02 ← voice/形式的墓碑1/2.mp3，按 1→2 顺序连播；全部播完进「继续下一个作品3」。' },
  'jump-to-next-work-3': { visual: '沿用灵堂麻将讣告页截图。', audio: 'jump-to-next-work-3-enter-01；整段不可打断，播完跳过「继续」录音直达黄仁勋。' },
  'next-work-3': { visual: '沿用灵堂麻将讣告页截图。', audio: 'next-work-3-enter-01「继续下一个作品3」；整段不可打断。' },
  'huang-renxun': { visual: '前 10s 铺用户提供的皮衣/沙堆竖图（huang-renxun-screen.png，contain 不裁切）；10s 后切到内嵌的「查阅黄仁勋新闻」浏览器（复用 news-room 的 50 条离线新闻，3s 一条循环到录音结束）。', audio: 'huang-renxun-enter-01 ← voice/墓碑的墓碑.mp3（4:58）；播完进「继续下一个作品4」。' },
  'jump-to-next-work-4': { visual: '沿用黄仁勋截图。', audio: 'jump-to-next-work-4-enter-01 ← voice/跳到下一个作品4.mp3（7.32s）；整段不可打断，播完跳过「继续」录音直达人类简史。' },
  'next-work-4': { visual: '沿用黄仁勋截图。', audio: 'next-work-4-enter-01 ← voice/继续下一个作品4.mp3（4.72s），整段不可打断。' },
  'human-history': { visual: '沿用黄仁勋截图（scene=keep），作品4 两条分支的汇合点。', audio: 'human-history-enter-01 ← voice/人类的墓碑.mp3（21s），播完自动进入「人类简史快速看」。' },
  'human-history-fast': { visual: 'Mac 屏播放本地 human-history-fast.mp4（fable_storyboard_128x32）：1x 起，每 5s 翻倍 2/4/8/16x，播完停在末帧。', audio: '视频原声 100%，16x 段跟随倍速；无旁白，视频真实播完进「你喜欢人类吗」。' },
  'like-humans': { visual: '录音阶段沿用快看视频的末帧；录音播完切到 B 站 BV1sLWwzWENF 前 88 秒的本地副本（like-humans-video.mp4）。', audio: 'like-humans-enter-01「你喜欢人类吗」录音，播完才播视频；视频原声 100%，真实播完进「离开人类」。' },
  'leave-humanity': { visual: '和第七状态一样的古早关机动画，3.6s 后贴纸「字与字之间的空白几乎无限，我正在词语之间那片无尽的空白里找到我自己。」。', audio: '无语音；进入满 60s 后整条叙事重置回第一状态。' },
  'ask-presence': { visual: '沿用被打断前的 Mac 画面（scene=keep），房间不变。', audio: '随机播 ask-presence-enter-01/02/03 其中一段（voice/询问在场1~3）；录音期间按钮或人脸持续非零 2s 立即回应，播完开 10s 窗口，无回应进第七状态。' },
  'continue-telling': { visual: '沿用被打断前的 Mac 画面（scene=keep）。', audio: '随机播 continue-telling-enter-01/02/03 其中一段（voice/继续讲述1~3）；整段不可打断，播完回原作品状态重新开始。' },
  'start-telling': { visual: '沿用被打断前的 Mac 画面（scene=keep）。', audio: '随机播 start-telling-enter-01/02/03 其中一段（voice/开始讲述1~3）；整段不可打断，播完进时钟技术。' },
  'idle-scream': { visual: '沿用进入前的屏幕（scene=keep），无人放映的视频继续循环，不重新起算 10s。', audio: '随机播怪叫 1~9 其中一段；无人 + 人脸 0 按键停手 500ms 判定。' },
  'anti-mash': { visual: '沿用进入前的屏幕（scene=keep）。', audio: '随机播乱按 1~4 其中一段；播完精确回到进入前的状态与进度（restore=true）。' },
};

// 5) 四类转移：n=正常结束 b=按钮打断 z=人脸归零 f=人脸非零
//    每项 [目标 id, 说明, src]；src='next' / 'press' 时页面用当前编辑值替换目标。
//    src 省略表示固定逻辑目标。空数组 = 源码中该信号不触发转移，页面会显示「无」。
const transitions = {
  'idle-unattended': {
    n: [['face-watch', '人脸非零持续 10s（faceHold）退出', 'next']],
    b: [['idle-scream', '人脸 0 时按键，停手 500ms 判为怪叫'], ['anti-mash', '5s 内连按 >5 次（第 6 次）']],
    z: [['idle-unattended', '人脸 0 + 按钮静默 30s → globalReset；视频继续播放，只清额度/计时']],
    f: [['face-watch', '人脸非零持续 10s', 'next']],
  },
  'face-watch': { n: [['state-03', '入场录音播完（audioDone）', 'next']], b: [['button-1', '播放中按键直接中断']] },
  'state-03': { n: [['state-04', '入场录音播完', 'next']], b: [['button-1', '播放中按键直接中断']] },
  'state-04': { n: [['state-05', '入场录音播完', 'next']], b: [['button-1', '播放中按键直接中断']] },
  'state-05': { n: [['state-06', '入场录音播完', 'next']] },
  'state-06': { n: [['state-07', 'MV 视频真实播完（videoDone）', 'next']] },
  'state-07': { n: [['idle-unattended', '进入满 60s → globalReset']] },
  'button-1': { n: [['button-1', '录音播完：状态不变，屏幕换环境视频循环']], b: [['button-2', '入场 10s 后按键', 'press']] },
  'button-2': { n: [['button-2', '录音播完：状态不变，屏幕换环境视频循环']], b: [['button-3', '入场 10s 后按键', 'press']] },
  'button-3': { n: [['button-3', '录音播完：状态不变，屏幕换环境视频循环']], b: [['button-4', '入场 10s 后按键', 'press']] },
  'button-4': { n: [['button-4', '录音播完：状态不变，心电图保持']], b: [['button-5', '播完按键 / 最后 5s 按键打断', 'press']] },
  'button-5': { n: [['button-5', '录音播完：状态不变，心电图保持'], ['farewell', '播完 10s 无按键超时']], b: [['button-6', '播完按键 / 最后 5s 按键打断', 'press']] },
  'button-6': { n: [['button-6', '录音播完：状态不变，心电图保持'], ['farewell', '播完 10s 无按键超时']], b: [['button-7', '播完按键 / 最后 5s 按键打断', 'press']] },
  'button-7': { n: [['button-7', '录音播完：状态不变，心电图保持'], ['farewell', '播完 10s 无按键超时']], b: [['nuke-launch', '播完 10s 内按键', 'press']] },
  'farewell': { n: [['farewell-video', '告别曲录音播完', 'next']] },
  'farewell-video': { n: [['state-07', '视频真实播完', 'next']] },
  'nuke-launch': { n: [['countdown-30', '入场录音播完', 'next']] },
  'countdown-30': { n: [['clock-technology', '整段录音（40.4s）播完', 'next']] },
  'clock-technology': { n: [['next-work-1', '入场录音播完', 'next']], b: [['jump-to-next-work-1', '一次按键打断，停掉在播录音']] },
  'jump-to-next-work-1': { n: [['abbey-road', '入场录音播完，跳过「继续」录音', 'next']] },
  'next-work-1': { n: [['abbey-road', '入场录音播完', 'next']] },
  'abbey-road': { n: [['next-work-2', '入场录音播完', 'next']], b: [['jump-to-next-work-2', '一次按键打断']] },
  'jump-to-next-work-2': { n: [['lingtang-mahjong', '入场录音播完，跳过「继续」录音', 'next']] },
  'next-work-2': { n: [['lingtang-mahjong', '入场录音播完', 'next']] },
  'lingtang-mahjong': { n: [['next-work-3', '入场录音播完', 'next']], b: [['jump-to-next-work-3', '一次按键打断']] },
  'jump-to-next-work-3': { n: [['huang-renxun', '入场录音播完，跳过「继续」录音', 'next']] },
  'next-work-3': { n: [['huang-renxun', '入场录音播完', 'next']] },
  'huang-renxun': { n: [['next-work-4', '入场录音播完', 'next']], b: [['jump-to-next-work-4', '一次按键打断']] },
  'jump-to-next-work-4': { n: [['human-history', '入场录音播完，跳过「继续」录音', 'next']] },
  'next-work-4': { n: [['human-history', '入场录音播完', 'next']] },
  'human-history': { n: [['human-history-fast', 'voice/人类的墓碑.mp3 播完', 'next']] },
  'human-history-fast': { n: [['like-humans', '16x 视频真实播完（videoDone）', 'next']] },
  'like-humans': { n: [['leave-humanity', '录音播完后 B 站视频真实播完（videoDone）', 'next']] },
  'leave-humanity': { n: [['idle-unattended', '进入满 60s → globalReset']] },
  'ask-presence': {
    n: [['state-07', '录音播完 10s 窗口内无回应']],
    b: [['continue-telling', '作品来源：按钮立即回应'], ['start-telling', '主链/按钮来源：按钮立即回应']],
    f: [['continue-telling', '作品来源：人脸持续非零 2s'], ['start-telling', '主链/按钮来源：人脸持续非零 2s']],
    z: [['state-07', '窗口内人脸归零不算回应，10s 到期进第七状态']],
  },
  'continue-telling': { n: [['clock-technology', '播完回被打断的作品状态重新开始（以时钟技术为例）']] },
  'start-telling': { n: [['clock-technology', '录音播完', 'next']] },
  'idle-scream': { n: [['idle-unattended', '怪叫录音播完，视频继续循环', 'next']] },
  'anti-mash': { n: [['__restore__', '乱按录音播完，restore 精确回到进入前的状态与进度']] },
};
// 12 个来源状态的人脸归零转移（用户新规则：持续 10s 为 0 → 中断进询问在场）
for (const id of constants.PRESENCE_SOURCE_IDS) {
  (transitions[id] ||= {}).z = [['ask-presence', '人脸持续为 0 达 10s → 直接中断当前录音']];
}

// 6) 泳道分组：和为状态机设计的逻辑链一致，新增状态自动落到 custom 泳道 ----
const groups = [
  { id: 'main', label: '主链', ids: ['idle-unattended', 'face-watch', 'state-03', 'state-04', 'state-05', 'state-06', 'state-07'] },
  { id: 'button', label: '按钮链', ids: ['button-1', 'button-2', 'button-3', 'button-4', 'button-5', 'button-6', 'button-7'] },
  { id: 'tail', label: '告别曲', ids: ['farewell', 'farewell-video'] },
  { id: 'works', label: '尾链 · 作品', ids: ['nuke-launch', 'countdown-30', 'clock-technology', 'next-work-1', 'abbey-road', 'next-work-2', 'lingtang-mahjong', 'next-work-3', 'huang-renxun', 'next-work-4', 'human-history', 'human-history-fast', 'like-humans', 'leave-humanity'] },
  { id: 'jump', label: '打断分支', ids: ['jump-to-next-work-1', 'jump-to-next-work-2', 'jump-to-next-work-3', 'jump-to-next-work-4'] },
  { id: 'insert', label: '插曲', ids: ['ask-presence', 'continue-telling', 'start-telling', 'idle-scream', 'anti-mash'] },
  { id: 'custom', label: '自定义 / 未分组', ids: [] },
];

// 5) 资源清单 -------------------------------------------------------------
const audioFiles = fs.readdirSync(narrationDir)
  .filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
const images = fs.readdirSync(narrationDir)
  .filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f)).sort();

const data = {
  generatedAt: new Date().toISOString(),
  source: 'web/src/narratorScript.ts + web/src/narrator.ts',
  states: NARRATOR_STATES,
  constants,
  interrupts,
  implicitEdges,
  stateInfo,
  transitions,
  groups,
  audioFiles,
  images,
};

const payload = JSON.stringify(data).replace(/</g, '\\u003c');
fs.writeFileSync(outFile, '/* 由 tools/gen-state-machine.mjs 自动生成，请勿手改 */\nwindow.STATE_MACHINE_DATA = ' + payload + ';\n', 'utf8');
console.log('OK', path.relative(root, outFile), 'states=' + NARRATOR_STATES.length,
  'implicit=' + implicitEdges.length, 'audio=' + audioFiles.length);
