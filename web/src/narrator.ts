/**
 * 旁白状态机：按 narratorScript.ts 里的 NARRATOR_STATES 依次推进。
 *
 * 主页面本身就是放映厅房间（roomScene 常驻注入 #roomMount），Mac 屏幕由本状态机
 * 直接驱动十四种内容：video=循环放映、paused=暂停定格、text=旁白窗口、
 * pascal=Turbo Pascal 编程动画、lucky=幸运图片、mv=完整 MV、shutdown=关机动画+贴纸、
 * ecg=循环心电图（按钮状态）、farewell=告别曲视频、nuke=核弹发射、countdown=纯黑屏、
 * clocktech=时钟技术截图、abbey=艾比路封面、mahjong=灵堂麻将讣告页、huang=黄仁勋截图、
 * fasthistory=分档加速的人类简史视频、likehumans=你喜欢人类吗的 B 站视频。房间从不重载。
 *
 * 第一状态「无人放映」：人脸 0 且按钮静默 N 秒（脚本里配，当前临时 10s）起算，放映视频；
 *   放映中人脸持续非零 10s 才退出（中途归零重置计时，按钮不打断）；退出即暂停视频。
 * 第二状态「有人注视」：随机播一段录音，Mac 屏幕保持暂停的视频画面；播完进下一状态。
 *
 * 乱按制止：任意状态下 5s 内按键超过 5 次，且当前无音频在播 → 进入插曲随机播放一段，
 *   播完精确恢复到进入前的状态与进度；有音频在播时忽略这次狂按。
 *
 * 只读消费三路信号，不发布、不修改主体采集与呈现。
 */
import {
  NARRATOR_STATES, IDLE_SCREAMS, MASH_AUDIO, MASH_WINDOW_MS, MASH_LIMIT,
  MASH_MAX_PER_CYCLE, SCREAM_JUDGE_MS, GLOBAL_RESET_MS, LUCKY_SWAP_MS,
  HUANG_NEWS_SWAP_MS, HUANG_NEWS_PAGE_MS,
  SHUTDOWN_STICKER_MS, SHUTDOWN_RESET_MS, SHUTDOWN_FADE_MS, BUTTON_LOCK_MS,
  PRESENCE_FACE_ZERO_MS, PRESENCE_FACE_HOLD_MS, PRESENCE_WINDOW_MS,
  PRESENCE_SOURCE_IDS, PRESENCE_RESUME_IDS,
  FAST_HISTORY_SPEED_STEPS, LEAVE_HUMANITY_STICKER,
  type NarratorCue, type NarratorLine,
} from './narratorScript';
import { NarratorAudio } from './narratorAudio';
import { mountRoomScene } from '../modules/roomScene';
import { SEED_NEWS } from '../modules/seedNews';

/** 作品链里可被按键打断的三个状态 → 对应的「跳到下一个作品」状态。 */
const WORK_INTERRUPT_TARGETS: Record<string, string> = {
  'clock-technology': 'jump-to-next-work-1',
  'abbey-road': 'jump-to-next-work-2',
  'lingtang-mahjong': 'jump-to-next-work-3',
  'huang-renxun': 'jump-to-next-work-4',
};

export interface NarratorState {
  index: number;
  count: number;
  id: string;
  title: string;
  scene: string;
  /** Mac 屏幕当前内容：video=循环视频，paused=定格画面，text=旁白窗口，pascal=Turbo Pascal 编程动画，lucky=Feeling Lucky 图片，mv=完整播放的 MV，shutdown=关机动画+贴纸，ecg=循环心电图，farewell=告别曲视频，nuke=核弹发射，countdown=纯黑屏，clocktech=时钟技术截图，abbey=艾比路封面，mahjong=灵堂麻将讣告页 */
  screen: 'video' | 'paused' | 'text' | 'pascal' | 'lucky' | 'mv' | 'shutdown' | 'ecg' | 'farewell' | 'nuke' | 'countdown' | 'clocktech' | 'abbey' | 'mahjong' | 'huang' | 'fasthistory' | 'likehumans';
  /** 按钮1~3：入场后已经过去的时间 / 前 10s 是否禁止打断 */
  buttonElapsedMs: number;
  needButtonLockMs: number;
  buttonLocked: boolean;
  /** 按钮状态录音播完后已切到环境视频循环（状态未变） */
  buttonLooped: boolean;
  /** 按钮4~7：录音已播完，心电图保持不动；之后按键推进（5~7 还有超时） */
  buttonFinished: boolean;
  /** 按钮4/5/6：录音尾段允许打断的时长与当前剩余时长 */
  needInterruptTailMs: number;
  audioRemainingMs: number | null;
  /** 按钮5/6/7：录音播完后等待按键的倒计时进度 */
  farewellElapsedMs: number;
  needFarewellMs: number;
  /** 倒数三十秒：纯黑屏已播时长（结束由录音播完决定，不再按 30s 计时） */
  countdownElapsedMs: number;
  needCountdownMs: number;
  /** 告别曲视频是否真实播到结尾 */
  farewellVideoEnded: boolean;
  /** 人类简史快速看：当前倍速、播放进度、是否播完 */
  fastHistoryRate: number;
  fastHistoryEnded: boolean;
  fastHistoryTime: number;
  fastHistoryDuration: number;
  /** 你喜欢人类吗：录音是否已切到 B 站视频、视频是否播完 */
  likeHumansAudioDone: boolean;
  likeHumansEnded: boolean;
  likeHumansTime: number;
  likeHumansDuration: number;
  /** 第四状态：图片已经替换 Pascal 画面 */
  luckySwapped: boolean;
  luckyElapsedMs: number;
  needLuckyMs: number;
  /** 黄仁勋状态：新闻浏览器阶段 / 当前下标 / 前段皮衣照停留进度 */
  huangNewsSwapped: boolean;
  huangNewsIndex: number;
  huangNewsCount: number;
  huangElapsedMs: number;
  needHuangMs: number;
  /** 第六状态：本地 MV 是否从头播到了结尾 */
  mvEnded: boolean;
  mvTime: number;
  mvDuration: number;
  /** 第七状态：关机动画阶段 / 距重置进度 */
  shutdownPhase: 'off' | 'closing' | 'dark' | 'sticker';
  shutdownElapsedMs: number;
  needShutdownMs: number;
  armed: boolean;
  idleElapsedMs: number;
  needIdleMs: number;
  /** 当前状态 exit.idle 的进度（第三状态回状态一用） */
  exitIdleElapsedMs: number;
  needExitIdleMs: number;
  faceHoldElapsedMs: number;
  needFaceHoldMs: number;
  faceCount: number;
  ended: boolean;
  presses: number;
  needPresses: number;
  faceSeen: boolean;
  needFace: boolean;
  minuteSeen: boolean;
  needMinute: boolean;
  currentId: string;
  currentText: string;
  /** 最近一次无人状态按键触发的怪叫 id（调试用） */
  lastScreamId: string;
  /** 最近一次乱按制止播放的音频 id（调试用） */
  lastMashId: string;
  /** 5s 滑动窗口内的按键次数 */
  mashPresses: number;
  mashLimit: number;
  /** 本全局周期内已触发的乱按制止次数 */
  mashCount: number;
  mashMax: number;
  /** 无人状态下距上次人脸/按钮信号的时长（全局重置倒计时进度） */
  quietElapsedMs: number;
  needQuietMs: number;
  /** 是否挂着「无人+人脸0 按键」的短延迟判定（到期未达标则触发怪叫） */
  screamJudgePending: boolean;
  /** 状态切换因队列非空而挂起，等音频播完再切 */
  deferredExit: boolean;
  pending: number;
  unlocked: boolean;
  /** 被浏览器自动播放策略拦下、等待点击解锁的有声视频数量 */
  soundPending: number;
  /** 询问在场：触发来源 / 人脸归零计时 / 录音后等待窗口 / 回应进度 */
  presenceActive: boolean;
  presenceOrigin: string;
  presenceZeroElapsedMs: number;
  needPresenceZeroMs: number;
  presenceWindowElapsedMs: number;
  needPresenceWindowMs: number;
  presenceFaceElapsedMs: number;
  needPresenceFaceMs: number;
  presenceAudioDone: boolean;
  presenceTellingFrom: string;
}

const byId = (id: string): HTMLElement | null => document.getElementById(id);

const AMBIENT_VOLUME = 0.2;
/** 第六状态 MV 用正常音量播放（不像第一状态那样当环境背景）。 */
const MV_VOLUME = 1;

/** 第七状态关机动画时间轴：进度条 → 黑屏安全关机提示 → 贴上「自闭中」贴纸。 */
const SHUTDOWN_STEPS = [
  '正在保存桌面设置…',
  '正在关闭应用程序…',
  '正在关闭系统…',
];

/**
 * 第三状态 Turbo Pascal 动画时间轴（从进入状态三起算）：
 * 0 ~ PASCAL_FILL_MS 循环逐字敲「铺垫代码」，之后敲 Hello World → 编译 → 运行输出 → 定格。
 * 录音约 136s，铺垫 110s，余下 26s 演示 Hello World，播完进状态四。
 */
const PASCAL_FILL_MS = 110000;
const PASCAL_CODE_FILL = [
  'program FrameCount;\nuses Crt;\nvar\n  i, total : Integer;\nbegin\n  ClrScr;\n  total := 0;\n  for i := 1 to 10 do\n  begin\n    total := total + i * i;\n    WriteLn(i, \' -> \', total);\n  end;\n  WriteLn(\'sum=\', total);\n  ReadKey;\nend.',
  'program SortDemo;\nvar\n  a : array[1..8] of Integer;\n  i, j, t : Integer;\nbegin\n  Randomize;\n  for i := 1 to 8 do a[i] := Random(90) + 10;\n  for i := 1 to 7 do\n    for j := i + 1 to 8 do\n      if a[i] > a[j] then\n      begin\n        t := a[i]; a[i] := a[j]; a[j] := t;\n      end;\n  for i := 1 to 8 do Write(a[i], \' \');\nend.',
  'program Factorial;\nfunction Fac(n : Integer) : LongInt;\nbegin\n  if n <= 1 then Fac := 1\n  else Fac := n * Fac(n - 1);\nend;\nvar n : Integer;\nbegin\n  Write(\'n=\'); ReadLn(n);\n  WriteLn(n, \'! = \', Fac(n));\nend.',
];
const PASCAL_CODE_HELLO = 'program Hello;\nbegin\n  WriteLn(\'Hello, World!\');\nend.';
/** 每敲一个字符的间隔（毫秒） */
const PASCAL_CHAR_MS = 55;
/** 敲完 Hello World 到切到运行输出的编译停顿 */
const PASCAL_COMPILE_MS = 900;

/** 乱按制止前的现场快照，播完后按原样恢复（不重跑 enter、不重置计时）。 */
interface MashSnapshot {
  index: number;
  armed: boolean;
  idleSince: number | null;
  exitIdleSince: number | null;
  faceHoldSince: number | null;
  presses: number;
  faceSeen: boolean;
  minuteSeen: boolean;
  lastFace: number;
  lastMinute: number;
  currentId: string;
  currentText: string;
  audioExitPending: boolean;
  lastScreamId: string;
  presenceZeroSince: number | null;
  presenceOrigin: string;
}

export class Narrator {
  private readonly audio: NarratorAudio;
  private readonly videoTpl: HTMLTemplateElement | null;
  private readonly textTpl: HTMLTemplateElement | null;
  private readonly pascalTpl: HTMLTemplateElement | null;
  private readonly mvTpl: HTMLTemplateElement | null;
  private readonly shutdownTpl: HTMLTemplateElement | null;
  private readonly ecgTpl: HTMLTemplateElement | null;
  private readonly farewellTpl: HTMLTemplateElement | null;
  private readonly nukeTpl: HTMLTemplateElement | null;
  private readonly countdownTpl: HTMLTemplateElement | null;
  private readonly clockTechTpl: HTMLTemplateElement | null;
  private readonly abbeyTpl: HTMLTemplateElement | null;
  private readonly mahjongTpl: HTMLTemplateElement | null;
  private readonly huangTpl: HTMLTemplateElement | null;
  private readonly huangNewsTpl: HTMLTemplateElement | null;
  private readonly fastHistoryTpl: HTMLTemplateElement | null;
  private readonly likeHumansTpl: HTMLTemplateElement | null;
  private video: HTMLVideoElement | null = null;
  /** 第六状态完整播放的《明天会更好》MV（与状态一的环境视频分开，互不干扰） */
  private mvVideo: HTMLVideoElement | null = null;
  private mvEnded = false;
  /** 告别曲后半段的本地视频（前 4 分 19 秒），与状态一/状态六的视频各自独立 */
  private farewellVideo: HTMLVideoElement | null = null;
  private farewellVideoEnded = false;
  /** 人类简史快速看：分档变速的本地视频，播完停在末帧供下一状态沿用 */
  private fastHistoryVideo: HTMLVideoElement | null = null;
  private fastHistoryEnded = false;
  private fastHistorySince = 0;
  private fastHistoryRate = 1;
  private fastHistoryTimer = 0;
  /** 你喜欢人类吗：录音播完前沿用快看末帧，播完切到 B 站前 88 秒视频 */
  private likeHumansVideo: HTMLVideoElement | null = null;
  private likeHumansEnded = false;
  private likeHumansAudioDone = false;
  /** 被浏览器自动播放策略拦下的视频：等用户解锁后以有声方式重试，绝不静音播放 */
  private readonly soundPending = new Set<HTMLVideoElement>();
  private audioHint: HTMLElement | null = null;
  /** 当前 Mac 屏幕内容（scene='keep' 的插曲要沿用上一状态画面） */
  private screen: 'video' | 'paused' | 'text' | 'pascal' | 'lucky' | 'mv' | 'shutdown' | 'ecg' | 'farewell' | 'nuke' | 'countdown' | 'clocktech' | 'abbey' | 'mahjong' | 'huang' | 'fasthistory' | 'likehumans' = 'text';
  /** 视频被状态机故意暂停定格（第二状态）——此时禁止静音循环兜底/点击解锁把它播回来 */
  private frozen = false;
  private readonly cursors = new Map<string, number>();
  /** 全局重置时由主页面挂上：清诊断面板的按钮累计次数/快照（旁白不碰采集层）。 */
  onGlobalReset: (() => void) | null = null;
  private index = 0;
  private ended = false;
  private armed = false;
  private exiting = false;
  private audioExitPending = false;
  /** 状态切换因队列非空而挂起，等音频播完再执行 */
  private deferredExit = false;
  private autoExitFrozen = false;
  private idleSince: number | null = Date.now();
  private exitIdleSince: number | null = null;
  private faceHoldSince: number | null = null;
  /** 来源状态里人脸持续为 0 的计时起点；进入「询问在场」时清掉 */
  private presenceZeroSince: number | null = null;
  /** 中断进入「询问在场」前的状态 id，决定回应后回哪里 */
  private presenceOrigin = '';
  /** 「询问在场」录音已播完、10s 等待窗口开始的时间戳 */
  private presenceWindowSince: number | null = null;
  /** 「询问在场」里人脸持续非零的计时起点 */
  private presenceFaceSince: number | null = null;
  /** 「询问在场」录音是否已播完（窗口是否已开启） */
  private presenceAudioDone = false;
  /** 「继续讲述」播完后要回去重新开始的状态 id */
  private presenceTellingFrom = '';
  private faceCount = 0;
  private presses = 0;
  private faceSeen = false;
  private minuteSeen = false;
  private lastFace = 0;
  private lastMinute = -1;
  private currentId = '';
  private currentText = '';
  /** 无人状态 + 人脸 0 时按键，随机抽一条怪叫插曲播放；不换屏幕、不切状态。 */
  private lastScreamId = '';
  /** 最近一次乱按制止播放的音频 id（调试用） */
  private lastMashId = '';
  /** 5 秒滑动窗口内的按键时间戳 */
  private pressTimes: number[] = [];
  /** 乱按制止前的状态现场 */
  private mashSaved: MashSnapshot | null = null;
  /** 本全局周期内乱按制止已触发次数 */
  private mashCount = 0;
  /** 无人状态下最后一次人脸/按钮信号的时间戳（全局重置计时起点） */
  private lastSignalAt = Date.now();
  /** 无人+人脸0 按键的短延迟判定定时器 */
  private screamJudgeTimer = 0;
  /** 第三状态 Pascal 动画定时器（离开状态时清理） */
  private pascalTimer = 0;
  /** 第三状态进入时刻，动画时间轴起点 */
  private pascalSince = 0;
  /** 当前正在敲的 Pascal 源码 */
  private pascalCode = '';
  /** 已敲出的字符数 */
  private pascalChars = 0;
  /** 动画阶段：fill 铺垫代码 / hello 敲 HelloWorld / compile / run 输出定格 */
  private pascalPhase: 'off' | 'fill' | 'hello' | 'compile' | 'run' = 'off';
  /** 第四状态：进入时刻（Pascal 定格画面起点）与换图定时器 */
  private luckySince = 0;
  private luckyTimer = 0;
  private luckySwapped = false;
  /** 黄仁勋状态：进入时刻、10s 换新闻浏览器定时器、新闻翻页定时器、当前新闻下标与是否已切换 */
  private huangSince = 0;
  private huangNewsTimer = 0;
  private huangPageTimer = 0;
  private huangNewsIndex = 0;
  private huangNewsSwapped = false;
  /** 第七状态：关机动画进入时刻、推进定时器与当前阶段 */
  private shutdownSince = 0;
  private shutdownTimer = 0;
  private shutdownPhase: 'off' | 'closing' | 'dark' | 'sticker' = 'off';
  /** 按钮状态入场时刻（前 5s 锁定）与「录音已播完、画面改循环视频」标记 */
  private buttonSince = 0;
  private buttonLooped = false;
  /** 按钮4~7：整段录音播完（不换画面）与按钮5~7 的告别曲超时起点 */
  private buttonFinished = false;
  private farewellSince = 0;
  /** 倒数三十秒：纯黑屏起点（结束由录音播完决定，不启动倒计时定时器） */
  private countdownSince = 0;
  /** 核弹发射：控制台动画定时器 */
  private nukeTimer = 0;

  constructor() {
    this.audio = new NarratorAudio(() => this.render(), (line) => this.onAudioDrained(line));
    this.videoTpl = byId('videoScreen') as HTMLTemplateElement | null;
    this.textTpl = byId('textScreen') as HTMLTemplateElement | null;
    this.pascalTpl = byId('pascalScreen') as HTMLTemplateElement | null;
    this.mvTpl = byId('mvScreen') as HTMLTemplateElement | null;
    this.shutdownTpl = byId('shutdownScreen') as HTMLTemplateElement | null;
    this.ecgTpl = byId('ecgScreen') as HTMLTemplateElement | null;
    this.farewellTpl = byId('farewellScreen') as HTMLTemplateElement | null;
    this.nukeTpl = byId('nukeScreen') as HTMLTemplateElement | null;
    this.countdownTpl = byId('countdownScreen') as HTMLTemplateElement | null;
    this.clockTechTpl = byId('clockTechScreen') as HTMLTemplateElement | null;
    this.abbeyTpl = byId('abbeyScreen') as HTMLTemplateElement | null;
    this.mahjongTpl = byId('mahjongScreen') as HTMLTemplateElement | null;
    this.huangTpl = byId('huangScreen') as HTMLTemplateElement | null;
    this.huangNewsTpl = byId('huangNewsScreen') as HTMLTemplateElement | null;
    this.fastHistoryTpl = byId('fastHistoryScreen') as HTMLTemplateElement | null;
    this.likeHumansTpl = byId('likeHumansScreen') as HTMLTemplateElement | null;

    const soundBtn = byId('narratorSound') as HTMLButtonElement | null;
    if (soundBtn) soundBtn.onclick = () => { void this.unlock(); };
    // 任意一次真实点击都解锁声音；若视频因自动播放策略被拦下，解锁后自动有声续播。
    // 不能用 once：解锁发生在视频入场之前时，后续视频仍可能需要这次点击来放行。
    const tryUnlock = (): void => {
      if (this.audio.isUnlocked && this.soundPending.size === 0) return;
      void this.unlock();
    };
    window.addEventListener('pointerdown', tryUnlock);
    window.addEventListener('keydown', tryUnlock);

    // 房间只挂载一次（主页面即放映厅），默认屏幕是旁白窗口。
    if (this.textTpl) mountRoomScene(this.textTpl.innerHTML);

    // 声音解锁提示直接压在 Mac 画面上（诊断面板默认折叠，光靠底部文字看不到）
    const front = document.querySelector('.mac-front');
    if (front) {
      const hint = document.createElement('button');
      hint.type = 'button';
      hint.className = 'narrator-audio-hint';
      hint.textContent = '点击画面开启声音';
      hint.hidden = true;
      hint.onclick = () => { void this.unlock(); };
      front.appendChild(hint);
      this.audioHint = hint;
    }

    // 消防箱门点击开合（roomScene 注入的元素）
    const fireBox = byId('fireBox');
    fireBox?.addEventListener('click', () => byId('fireBoxDoor')?.classList.toggle('open'));

    // 诊断面板的录音状态实时刷新（currentTime 连续变化，render 不会每秒触发）
    this.renderAudioStatus();
    window.setInterval(() => this.renderAudioStatus(), 200);

    this.render();
  }

  start(): void {
    const first = NARRATOR_STATES[0];
    if (first && first.trigger.kind === 'idle') {
      // 第一个状态需要等双条件持续满足，期间只显示等待进度，不放场景、不念台词
      this.idleSince = Date.now();
      this.armed = false;
      this.applyScene();
      this.render();
    } else {
      this.enterState(0);
    }
  }

  async unlock(): Promise<void> {
    await this.audio.unlock();
    // 被自动播放策略拦下的视频在这里以有声方式重试；不采用静音播放兜底。
    // 第二状态是故意定格（frozen），点击不能把暂停画面播回来。
    for (const el of Array.from(this.soundPending)) {
      if (el === this.video && this.frozen) continue;
      this.playVideoWithSound(el);
    }
    // 兜底：任何在场的视频若被外部静音，解锁时一并恢复原声（用户手动暂停的不动）。
    for (const el of [this.video, this.mvVideo, this.farewellVideo, this.fastHistoryVideo, this.likeHumansVideo]) {
      if (!el || el.paused || (el === this.video && this.frozen)) continue;
      if (el.muted) this.playVideoWithSound(el);
    }
    this.render();
  }

  /**
   * 视频唯一播放入口：始终先取消静音再 play()。
   * 被浏览器拦下时保持暂停并等用户点击解锁，绝不退回静音播放。
   */
  private playVideoWithSound(el: HTMLVideoElement): void {
    el.volume = el === this.video ? AMBIENT_VOLUME : MV_VOLUME;
    el.muted = false;
    void el.play().then(() => {
      this.soundPending.delete(el);
      this.render();
    }).catch(() => {
      this.soundPending.add(el);
      this.render();
    });
  }

  /**
   * 关机动画前的视频：最后 SHUTDOWN_FADE_MS 内把音量线性降到 0。
   * 这是收尾的渐弱效果，全程仍是有声播放（muted 始终为 false）；
   * 每路视频各自挂监听，元素被替换后随元素一起回收。
   */
  private attachShutdownFade(el: HTMLVideoElement): void {
    const base = el === this.video ? AMBIENT_VOLUME : MV_VOLUME;
    const seconds = SHUTDOWN_FADE_MS / 1000;
    el.addEventListener('timeupdate', () => {
      if (!Number.isFinite(el.duration) || el.duration <= 0 || el.paused) return;
      const left = el.duration - el.currentTime;
      el.volume = left >= seconds ? base : base * Math.max(0, left) / seconds;
    });
  }

  onButton(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || this.ended) return;

    // 乱按制止插曲中：吞掉按键，避免重复触发或干扰恢复流程
    if (st.id === 'anti-mash') return;
    // 第七状态「自闭中」/「离开人类」没有语音，按键完全不介入（也不触发怪叫/乱按），等 60s 自动重置
    if (st.id === 'state-07' || st.id === 'leave-humanity') return;
    // 时钟技术 / 艾比路 / 灵堂麻将 / 黄仁勋：一次按键就打断当前录音，进入对应的「跳到下一个作品」。
    // 打断时停掉在播音频，避免旧录音播完的延迟回调误推进新状态。
    const jumpTarget = WORK_INTERRUPT_TARGETS[st.id];
    if (jumpTarget) {
      this.pressTimes = [];
      const target = NARRATOR_STATES.findIndex((s) => s.id === jumpTarget);
      if (target >= 0) {
        this.audio.stop();
        this.deferredExit = false;
        this.exitStateTo(target);
      }
      return;
    }
    // 询问在场：录音期间按键立即算回应，打断录音并按来源分流。
    if (st.id === 'ask-presence') {
      this.pressTimes = [];
      this.markSignal();
      this.answerPresence();
      return;
    }
    // 继续讲述 / 开始讲述：整段不可打断，按键全吞（也不触发怪叫/乱按）。
    if (st.id === 'continue-telling' || st.id === 'start-telling') return;
    // 告别曲、核弹发射、倒数三十秒与其余作品链都是叙事尾段，整段不可打断：
    // 播放期间按键一律吞掉（也不触发怪叫/乱按）。
    if (st.id === 'farewell' || st.id === 'farewell-video'
      || st.id === 'nuke-launch' || st.id === 'countdown-30'
      || st.id === 'human-history' || st.id === 'human-history-fast'
      || st.id === 'like-humans'
      || st.id.startsWith('next-work-') || st.id.startsWith('jump-to-next-work-')) return;

    const now = Date.now();
    // 按钮是信号：刷新无人静默计时（全局重置的起点）
    this.markSignal(now);

    // 按钮1~3：入场前 10s 完全吞掉按键（不打断录音、不触发怪叫/乱按）；
    // 10s 后再收到按键就推进到下一个按钮状态。播完录音只换屏幕，状态仍停在原处。
    if (st.id === 'button-1' || st.id === 'button-2' || st.id === 'button-3') {
      if (Date.now() - this.buttonSince < BUTTON_LOCK_MS) {
        this.pressTimes = [];
        this.render();
        return;
      }
      if (st.id === 'button-1') this.enterButtonState('button-2');
      else if (st.id === 'button-2') this.enterButtonState('button-3');
      else if (st.id === 'button-3') this.enterButtonState('button-4');
      return;
    }
    // 按钮4/5/6：录音最后 5s 允许打断；按钮7 整段不可打断。
    // 播完心电图保持不动后才接受普通推进按键（5/6/7 另有 10s 告别曲超时）。
    if (st.exit.kind === 'buttonSequence') {
      this.pressTimes = [];
      if (!this.buttonFinished || this.audio.pending > 0) {
        const tailMs = st.exit.interruptTailMs ?? 0;
        const remainingMs = tailMs > 0 ? this.audio.remainingMs : null;
        if (tailMs > 0 && remainingMs !== null && remainingMs > 0 && remainingMs <= tailMs) {
          this.farewellSince = 0;
          this.enterButtonState(st.exit.nextOnPress);
        }
        return;
      }
      this.farewellSince = 0;
      this.enterButtonState(st.exit.nextOnPress);
      return;
    }
    // 状态二/三/四：按一次按钮直接中断当前音频，进入按钮1。
    if (st.id === 'face-watch' || st.id === 'state-03' || st.id === 'state-04') {
      this.enterButtonState('button-1');
      return;
    }

    // 5 秒滑动窗口检测狂按：超过 5 次（第 6 次起）触发乱按制止。
    // 仅当前无音频在播、且未达本周期上限时才播放；否则忽略（不打断、不排队）。
    this.pressTimes.push(now);
    this.pressTimes = this.pressTimes.filter((t) => now - t <= MASH_WINDOW_MS);
    if (this.pressTimes.length > MASH_LIMIT
      && this.audio.pending === 0 && this.mashCount < MASH_MAX_PER_CYCLE) {
      this.cancelScreamJudge();
      this.enterAntiMash();
      return;
    }

    if (st.trigger.kind === 'idle' && !this.armed) {
      // 起算前按键仍重置无人条件（按键不算"无人状态里的信号"）
      this.idleSince = now;
      this.render();
      return;
    }
    if (st.exit.kind === 'faceHold') {
      // 无人放映中、人脸为 0 时按键：短延迟判定。
      // 停手 SCREAM_JUDGE_MS 且未达乱按阈值 → 怪叫；期间连按达标已被上面抢先触发乱按。
      if (this.armed && this.faceCount === 0) this.scheduleScreamJudge();
      // 人脸非 0 时按键不打断
      return;
    }
    if (st.exit.kind === 'idle') {
      // 第三状态的按键破坏"无人无按钮"计时，重新起算
      this.exitIdleSince = now;
      this.render();
      return;
    }
    if (st.exit.kind === 'anySignal') {
      this.exitState();
      return;
    }
    if (st.exit.kind === 'gate') {
      this.presses++;
      this.fire('button');
      this.checkGate();
      this.render();
    }
  }

  /** 状态二/三/四被按钮打断，或按钮1 播满 5s 后再次按键：停掉旧音频并干净跳入按钮状态。 */
  private enterButtonState(id: string): void {
    const target = NARRATOR_STATES.findIndex((s) => s.id === id);
    if (target < 0 || this.exiting) return;
    this.cancelScreamJudge();
    this.deferredExit = false;
    this.autoExitFrozen = false;
    this.audioExitPending = false;
    this.pressTimes = [];
    // 真正中断当前录音（状态三的长录音尤其明显），被打断的旧播放器稍后回调也不再算数
    this.audio.stop();
    this.exiting = true;
    this.fire('exit');
    this.exiting = false;
    this.enterState(target);
  }

  /** 按钮5/6/7 超时：干净跳入告别曲（音频段），不重跑按钮录音。 */
  private enterFarewell(): void {
    const target = NARRATOR_STATES.findIndex((s) => s.id === 'farewell');
    if (target < 0 || this.exiting) return;
    this.cancelScreamJudge();
    this.farewellSince = 0;
    this.pressTimes = [];
    this.enterButtonState('farewell');
  }

  /**
   * 人脸归零 10s 中断：从 12 个来源状态直接进「询问在场」，记住来源。
   * 立即停掉当前录音，避免旧回调在询问期间推进状态。
   */
  private enterPresence(originId: string): void {
    const target = NARRATOR_STATES.findIndex((s) => s.id === 'ask-presence');
    if (target < 0 || this.exiting) return;
    this.presenceOrigin = originId;
    this.presenceZeroSince = null;
    this.presenceWindowSince = null;
    this.presenceFaceSince = null;
    this.presenceAudioDone = false;
    this.presenceTellingFrom = '';
    this.pressTimes = [];
    this.enterViaInterrupt(target);
  }

  /** 干净中断当前状态并进入目标（停音频、清挂起回调、fire exit）。 */
  private enterViaInterrupt(target: number): void {
    if (target < 0 || this.exiting) return;
    this.cancelScreamJudge();
    this.deferredExit = false;
    this.autoExitFrozen = false;
    this.audioExitPending = false;
    this.pressTimes = [];
    this.audio.stop();
    this.exiting = true;
    this.fire('exit');
    this.exiting = false;
    this.enterState(target);
  }

  /** 来源状态里人脸持续为 0：计时达标就中断进「询问在场」。 */
  private checkPresenceZero(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || this.ended || this.exiting || this.armed === false) return;
    // 调试冻结自动退出时不触发（例如验证脚本等 10s 换图），真实运行不受影响
    if (this.autoExitFrozen) return;
    if (PRESENCE_SOURCE_IDS.indexOf(st.id) < 0) return;
    if (this.faceCount > 0) { this.presenceZeroSince = null; return; }
    if (this.presenceZeroSince === null) this.presenceZeroSince = Date.now();
    if (Date.now() - this.presenceZeroSince >= PRESENCE_FACE_ZERO_MS) {
      this.enterPresence(st.id);
    }
  }

  /** 「询问在场」收到回应：按来源分流到「继续讲述」或「开始讲述」，两者都不可打断。 */
  private answerPresence(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.id !== 'ask-presence' || this.ended || this.exiting) return;
    const origin = this.presenceOrigin;
    const resume = PRESENCE_RESUME_IDS.indexOf(origin) >= 0;
    const targetId = resume ? 'continue-telling' : 'start-telling';
    const target = NARRATOR_STATES.findIndex((s) => s.id === targetId);
    if (target < 0) return;
    this.presenceTellingFrom = resume ? origin : '';
    this.presenceWindowSince = null;
    this.presenceFaceSince = null;
    this.enterViaInterrupt(target);
  }

  /** 「询问在场」超时无回应：按 exit.silentNext 进第七状态。 */
  private presenceTimeout(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.exit.kind !== 'presenceAsk' || this.ended || this.exiting) return;
    const silentNext = st.exit.silentNext;
    const target = NARRATOR_STATES.findIndex((s) => s.id === silentNext);
    if (target < 0) return;
    this.presenceWindowSince = null;
    this.presenceFaceSince = null;
    this.enterViaInterrupt(target);
  }

  /** 人脸/按钮有信号：刷新无人静默起点。 */
  private markSignal(at = Date.now()): void {
    this.lastSignalAt = at;
  }

  /** 无人+人脸0 按键：挂短延迟判定，到期仍停在原地就触发怪叫；重复按键重置计时。 */
  private scheduleScreamJudge(): void {
    window.clearTimeout(this.screamJudgeTimer);
    this.screamJudgeTimer = window.setTimeout(() => {
      this.screamJudgeTimer = 0;
      const st = NARRATOR_STATES[this.index];
      if (!st || this.ended || st.id !== 'idle-unattended'
        || !this.armed || this.faceCount !== 0) return;
      // 到期时再核一次：若刚好达乱按阈值且还有额度，让位给乱按
      if (this.pressTimes.length > MASH_LIMIT
        && this.audio.pending === 0 && this.mashCount < MASH_MAX_PER_CYCLE) {
        this.enterAntiMash();
        return;
      }
      this.enterScream();
    }, SCREAM_JUDGE_MS);
  }

  private cancelScreamJudge(): void {
    if (this.screamJudgeTimer) {
      window.clearTimeout(this.screamJudgeTimer);
      this.screamJudgeTimer = 0;
    }
  }

  onFace(count: number): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || this.ended) return;
    this.faceCount = count;
    // 第七状态/「离开人类」不响应人脸：只更新人数供重置后的初始判断，不触发任何旁白/退出
    if (st.id === 'state-07' || st.id === 'leave-humanity') return;
    // 询问在场：人脸持续非零 2s 算回应；归零重置计时。录音期间也立即响应。
    if (st.id === 'ask-presence') {
      if (count > 0) {
        this.markSignal();
        if (this.presenceFaceSince === null) this.presenceFaceSince = Date.now();
        else if (Date.now() - this.presenceFaceSince >= PRESENCE_FACE_HOLD_MS) {
          this.answerPresence();
          return;
        }
      } else {
        this.presenceFaceSince = null;
      }
      this.render();
      return;
    }
    if (count > 0) this.markSignal();
    // 12 个来源状态：人脸归零起算 10s，达标直接中断进「询问在场」
    if (PRESENCE_SOURCE_IDS.indexOf(st.id) >= 0) this.checkPresenceZero();

    if (st.trigger.kind === 'idle' && !this.armed) {
      if (count > 0) this.idleSince = null;
      else if (this.idleSince === null) this.idleSince = Date.now();
      this.checkIdle();
      this.render();
      return;
    }
    if (st.exit.kind === 'faceHold') {
      // 人脸归零 → 重置注视计时；非零 → 由 checkFaceHold 累计并在 10s 后退出
      if (count <= 0) this.faceHoldSince = null;
      else this.checkFaceHold();
      this.render();
      return;
    }
    if (st.exit.kind === 'idle') {
      // 人脸出现即破坏计时；归零后从现在重新起算 10 秒
      if (count > 0) this.exitIdleSince = null;
      else if (this.exitIdleSince === null) this.exitIdleSince = Date.now();
      this.checkExitIdle();
      this.render();
      return;
    }
    if (st.exit.kind === 'anySignal' && count > 0) {
      this.exitState();
      return;
    }
    if (this.lastFace === 0 && count > 0) this.fire('faceArrive');
    if (this.lastFace > 0 && count === 0) this.fire('faceLeave');
    if (count > 0) this.faceSeen = true;
    this.lastFace = count;
    this.checkGate();
    this.render();
  }

  onTime(time: string): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || this.ended) return;

    // 全局重置：第一状态无人放映中、人脸 0 且按钮静默持续 GLOBAL_RESET_MS
    // → 回到初始的第一状态（视频继续播放、清零乱按次数与所有计时）
    if (st.id === 'idle-unattended' && this.armed && this.faceCount === 0
      && Date.now() - this.lastSignalAt >= GLOBAL_RESET_MS) {
      this.globalReset();
      return;
    }
    // 询问在场：每秒推进「人脸非零 2s」与「录音播完 10s 无回应」两个计时
    if (st.id === 'ask-presence') {
      if (this.faceCount > 0) {
        if (this.presenceFaceSince === null) this.presenceFaceSince = Date.now();
        else if (Date.now() - this.presenceFaceSince >= PRESENCE_FACE_HOLD_MS) {
          this.answerPresence();
          return;
        }
      } else {
        this.presenceFaceSince = null;
      }
      if (this.presenceAudioDone && this.presenceWindowSince !== null
        && Date.now() - this.presenceWindowSince >= PRESENCE_WINDOW_MS) {
        this.presenceTimeout();
        return;
      }
      this.render();
      return;
    }
    // 来源状态：人脸归零靠每秒时钟推进，满 10s 直接中断
    if (PRESENCE_SOURCE_IDS.indexOf(st.id) >= 0) {
      this.checkPresenceZero();
      if (NARRATOR_STATES[this.index]?.id !== st.id) return;
    }
    // 第七状态/「离开人类」：进入满 SHUTDOWN_RESET_MS 后整条叙事重置（关机定时器也会兜底）
    if ((st.id === 'state-07' || st.id === 'leave-humanity') && this.shutdownSince > 0
      && Date.now() - this.shutdownSince >= SHUTDOWN_RESET_MS) {
      this.globalReset();
      return;
    }
    // 按钮5/6/7：录音播完后 10s 没按键 → 告别曲（按键会在 onButton 里取消计时）
    if (st.exit.kind === 'buttonSequence' && st.exit.farewellAfterMs
      && this.buttonFinished && this.farewellSince > 0
      && Date.now() - this.farewellSince >= st.exit.farewellAfterMs) {
      this.enterFarewell();
      return;
    }
    // 倒数三十秒与时钟技术：画面是纯黑屏/静态截图，时钟信号只刷新诊断
    if (st.id === 'countdown-30') {
      this.render();
      return;
    }

    if (st.trigger.kind === 'idle' && !this.armed) {
      this.checkIdle();
      this.render();
      return;
    }
    if (st.exit.kind === 'faceHold') {
      // 人脸数只在变化时回调，持续注视的 10 秒靠每秒时钟推进
      this.checkFaceHold();
      this.render();
      return;
    }
    if (st.exit.kind === 'idle') {
      // 人脸数只在变化时回调，静默计时靠每秒时间信号推进
      this.checkExitIdle();
      this.render();
      return;
    }
    if (st.exit.kind !== 'gate') return;
    const minute = Number(time.slice(0, 5).replace(':', ''));
    if (!Number.isNaN(minute)) {
      if (this.lastMinute !== -1 && minute !== this.lastMinute) {
        this.minuteSeen = true;
        this.fire('minute');
      }
      this.lastMinute = minute;
    }
    this.checkGate();
  }

  /** 触发某个台词点：sequentialCues 的台词按 1→2 全部入队连播，其余沿用抽一条。 */
  fire(cue: NarratorCue): void {
    const st = NARRATOR_STATES[this.index];
    if (st?.sequentialCues?.includes(cue)) {
      const lines = st.lines[cue] ?? [];
      for (const line of lines) this.audio.enqueue(line);
      if (lines[0]) {
        this.currentId = lines[0].id;
        this.currentText = lines[0].text;
      }
      this.render();
      return;
    }
    const line = this.pickLine(cue);
    if (!line) return;
    this.currentId = line.id;
    this.currentText = line.text;
    if (line.id.startsWith('scream-')) this.lastScreamId = line.id;
    if (line.id.startsWith('mash-')) this.lastMashId = line.id;
    this.audio.enqueue(line);
    this.render();
  }

  /** 无人状态 + 人脸 0 时按键：跳到怪叫插曲状态，屏幕沿用当前视频（scene='keep'）。 */
  private enterScream(): void {
    const target = NARRATOR_STATES.findIndex((s) => s.id === 'idle-scream');
    if (target < 0 || !this.armed || this.faceCount !== 0) return;
    this.cancelScreamJudge();
    this.exitStateTo(target);
  }

  /** 全局状态重置：回到初始的第一状态；除环境视频外的计时/额度/状态全部清零。
   *  第一状态放映中触发时保留正在播放的 video 元素（不重建、不从头播）；
   *  从其它状态回来则直接以第一状态的循环视频作为初始画面。 */
  private globalReset(): void {
    // 必须在 stopMv/stopShutdown 之前记住状态一的视频是否还在放
    const keepVideo = this.screen === 'video' && !!this.video;
    const playingVideo = this.video;
    this.cancelScreamJudge();
    this.stopLucky();
    this.stopHuangNews();
    this.stopPascal();
    this.stopMv();
    this.stopFarewellVideo();
    this.stopFastHistory();
    this.stopLikeHumansVideo();
    this.stopNuke();
    this.stopShutdown();
    this.audio.stop();
    this.mashSaved = null;
    this.mashCount = 0;
    this.pressTimes = [];
    this.buttonSince = 0;
    this.buttonLooped = false;
    this.buttonFinished = false;
    this.fastHistoryEnded = false;
    this.fastHistorySince = 0;
    this.fastHistoryRate = 1;
    this.likeHumansEnded = false;
    this.likeHumansAudioDone = false;
    this.farewellSince = 0;
    this.exiting = false;
    this.ended = false;
    this.audioExitPending = false;
    this.deferredExit = false;
    this.autoExitFrozen = false;
    // 初始状态即第一状态的放映态：不再重等 10s，视频继续播放
    this.armed = true;
    this.index = 0;
    this.idleSince = null;
    this.exitIdleSince = null;
    this.faceHoldSince = null;
    this.presenceZeroSince = null;
    this.presenceOrigin = '';
    this.presenceWindowSince = null;
    this.presenceFaceSince = null;
    this.presenceAudioDone = false;
    this.presenceTellingFrom = '';
    this.presses = 0;
    this.faceSeen = this.faceCount > 0;
    this.minuteSeen = false;
    this.lastFace = this.faceCount;
    this.lastMinute = -1;
    this.currentId = '';
    this.currentText = '';
    this.lastScreamId = '';
    this.lastMashId = '';
    this.markSignal();
    // 通知主页面把按钮累计次数/快照也清零（pressCount 属于采集层，旁白不直接改 DOM）
    this.onGlobalReset?.();
    if (keepVideo && playingVideo) {
      // 不碰 .mac-screen DOM，避免重建 video 导致从头播放
      this.screen = 'video';
      this.frozen = false;
      if (playingVideo.paused) this.playVideoWithSound(playingVideo);
    } else {
      const screen = document.querySelector('.mac-screen');
      if (screen) this.setScreen('video');
      else this.screen = 'video';
    }
    this.render();
  }

  /** 乱按制止：保存当前状态现场，跳到插曲状态随机播一段；播完按现场恢复。 */
  private enterAntiMash(): void {
    // 第七状态「自闭中」完全不接受按钮：连插曲也不许触发
    if (NARRATOR_STATES[this.index]?.id === 'state-07') return;
    const target = NARRATOR_STATES.findIndex((s) => s.id === 'anti-mash');
    if (target < 0 || this.exiting) return;
    const st = NARRATOR_STATES[this.index];
    if (!st) return;
    this.mashSaved = {
      index: this.index,
      armed: this.armed,
      idleSince: this.idleSince,
      exitIdleSince: this.exitIdleSince,
      faceHoldSince: this.faceHoldSince,
      presses: this.presses,
      faceSeen: this.faceSeen,
      minuteSeen: this.minuteSeen,
      lastFace: this.lastFace,
      lastMinute: this.lastMinute,
      currentId: this.currentId,
      currentText: this.currentText,
      audioExitPending: this.audioExitPending,
      lastScreamId: this.lastScreamId,
      presenceZeroSince: this.presenceZeroSince,
      presenceOrigin: this.presenceOrigin,
    };
    // 触发后清空窗口，避免恢复后立刻又被旧时间戳重复触发；计数 +1，达上限后本周期不再触发
    this.pressTimes = [];
    this.mashCount++;
    this.cancelScreamJudge();
    this.exitStateTo(target);
  }

  /** 乱按制止播完：把进入前的状态与进度原样还原，屏幕沿用原画面不重建。 */
  private restoreMash(): void {
    const s = this.mashSaved;
    if (!s) return;
    this.mashSaved = null;
    this.index = s.index;
    this.armed = s.armed;
    this.idleSince = s.idleSince;
    this.exitIdleSince = s.exitIdleSince;
    this.faceHoldSince = s.faceHoldSince;
    this.presses = s.presses;
    this.faceSeen = s.faceSeen;
    this.minuteSeen = s.minuteSeen;
    this.lastFace = s.lastFace;
    this.lastMinute = s.lastMinute;
    this.currentId = s.currentId;
    this.currentText = s.currentText;
    this.audioExitPending = s.audioExitPending;
    this.lastScreamId = s.lastScreamId;
    this.presenceZeroSince = s.presenceZeroSince;
    this.presenceOrigin = s.presenceOrigin;
    this.pressTimes = [];
    // 插曲 scene='keep' 全程没碰屏幕，恢复时无需重建视频，只刷新文字
    this.render();
  }

  /** 调试/验证用：验证乱按随机选句能命中多段录音。 */
  debugPickMash(times: number): string[] {
    const out: string[] = [];
    for (let i = 0; i < times; i++) {
      const line = MASH_AUDIO[Math.floor(Math.random() * MASH_AUDIO.length)];
      if (line) out.push(line.id);
    }
    return out;
  }

  /** 调试/验证用：验证怪叫随机选句能命中多段录音。 */
  debugPickScreams(times: number): string[] {
    const out: string[] = [];
    for (let i = 0; i < times; i++) {
      const line = IDLE_SCREAMS[Math.floor(Math.random() * IDLE_SCREAMS.length)];
      if (line) out.push(line.id);
    }
    return out;
  }

  /** 调试/验证用：让无人状态的起算计时立即达标（时长读脚本配置）。 */
  debugFastIdle(): void {
    const st = NARRATOR_STATES[this.index];
    if (st?.trigger.kind === 'idle' && !this.armed) {
      this.idleSince = Date.now() - st.trigger.faceZeroMs - 1000;
      this.checkIdle();
    }
  }

  /** 调试/验证用：让当前 exit.idle 的"无人静默"计时立即达标。 */
  debugFastExitIdle(): void {
    const st = NARRATOR_STATES[this.index];
    if (st?.exit.kind === 'idle') {
      this.exitIdleSince = Date.now() - Math.max(st.exit.faceZeroMs, st.exit.buttonSilentMs) - 1000;
      this.checkExitIdle();
    }
  }

  /** 调试/验证用：手动触发全局状态重置。 */
  debugGlobalReset(): void {
    this.globalReset();
  }

  /** 调试/验证用：让无人静默立即达到全局重置阈值（下次 onTime 生效）。 */
  debugFastGlobalReset(): void {
    this.lastSignalAt = Date.now() - GLOBAL_RESET_MS - 1000;
  }

  /** 调试/验证用：读取/设置本周期乱按触发次数。 */
  debugMashCount(n?: number): number {
    if (typeof n === 'number') this.mashCount = Math.max(0, n);
    return this.mashCount;
  }

  /** 调试/验证用：让"人脸持续非零 10 秒"立即达标。 */
  debugFastFaceHold(): void {
    const st = NARRATOR_STATES[this.index];
    if (st?.exit.kind === 'faceHold' && this.armed && this.faceCount > 0) {
      this.faceHoldSince = Date.now() - st.exit.faceNonZeroMs - 1000;
      this.checkFaceHold();
    }
  }

  /** 调试/验证用：询问在场的来源/计时/窗口进度。 */
  presenceState(): Record<string, unknown> {
    const s = this.state();
    return {
      active: s.presenceActive, origin: s.presenceOrigin,
      zeroElapsedMs: s.presenceZeroElapsedMs, needZeroMs: s.needPresenceZeroMs,
      windowElapsedMs: s.presenceWindowElapsedMs, needWindowMs: s.needPresenceWindowMs,
      faceElapsedMs: s.presenceFaceElapsedMs, needFaceMs: s.needPresenceFaceMs,
      audioDone: s.presenceAudioDone, tellingFrom: s.presenceTellingFrom,
      faceCount: this.faceCount, pending: this.audio.pending,
    };
  }

  /** 调试/验证用：让来源状态的人脸归零计时立即达标（下次时钟推进生效）。 */
  debugFastPresenceZero(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || PRESENCE_SOURCE_IDS.indexOf(st.id) < 0 || this.faceCount > 0) return;
    this.presenceZeroSince = Date.now() - PRESENCE_FACE_ZERO_MS - 1000;
    this.autoExitFrozen = false;
    this.checkPresenceZero();
  }

  /** 调试/验证用：让「询问在场」的等待窗口立即到期（下次时钟推进生效）。 */
  debugFastPresenceWindow(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'ask-presence') return;
    this.presenceWindowSince = Date.now() - PRESENCE_WINDOW_MS - 1000;
    this.presenceAudioDone = true;
  }

  /** 调试/验证用：让「询问在场」里人脸非零 2s 立即达标（下次时钟推进生效）。 */
  debugFastPresenceFace(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'ask-presence' || this.faceCount <= 0) return;
    this.presenceFaceSince = Date.now() - PRESENCE_FACE_HOLD_MS - 1000;
  }

  /** 调试/验证用：直接以指定来源进入「询问在场」（跳过 10s 等待）。 */
  debugGotoPresence(origin: string): boolean {
    if (NARRATOR_STATES.findIndex((s) => s.id === origin) < 0) return false;
    this.ended = false;
    this.enterPresence(origin);
    return true;
  }

  /** 调试/验证用：冻结 audioDone 的自动退出，便于检查第二状态的稳定画面。 */
  debugFreezeAutoExit(): void {
    this.autoExitFrozen = true;
  }

  /** 调试/验证用：只解除冻结，不打扰当前音频队列。 */
  debugUnfreezeAutoExit(): void {
    this.autoExitFrozen = false;
  }

  /** 调试/验证用：解除冻结并模拟当前 audioDone 状态的台词已播完（真正停掉音频，使队列为空）。 */
  debugAudioDrained(): void {
    this.autoExitFrozen = false;
    this.audio.stop();
    this.onAudioDrained();
  }

  /** 调试/验证用：指定当前状态的一条 enter 台词模拟播完，验证随机抽中任一条都能推进分支。 */
  debugAudioDrainedLine(lineId: string): void {
    this.autoExitFrozen = false;
    this.audio.stop();
    const line = NARRATOR_STATES[this.index]?.lines.enter?.find((l) => l.id === lineId);
    if (line) this.onAudioDrained(line);
  }

  /** 调试/验证用：验证随机选句确实会命中不同录音。 */
  debugPickLines(cue: NarratorCue, times: number): string[] {
    const out: string[] = [];
    for (let i = 0; i < times; i++) {
      const line = this.pickLine(cue);
      if (line) out.push(line.id);
    }
    return out;
  }

  /** 调试/验证用：直接退出当前状态（强制，不等音频播完）。 */
  skip(): void {
    if (!this.ended) this.exitState(true);
  }

  /** 调试/验证用：读取第四状态画面切换进度。 */
  luckyState(): Record<string, unknown> {
    return {
      swapped: this.luckySwapped,
      elapsedMs: this.luckySince ? Date.now() - this.luckySince : 0,
      needMs: NARRATOR_STATES[this.index]?.scene === 'room-lucky' ? LUCKY_SWAP_MS : 0,
      img: !!document.querySelector('.mac-screen .lucky-img'),
      pascal: !!document.getElementById('tpEditor'),
      screen: this.screen,
    };
  }

  /** 调试/验证用：让第四状态立即换图（免等 10s）。 */
  debugLuckySwap(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'state-04') return;
    this.swapToLucky();
  }

  /** 调试/验证用：读取第七状态关机动画进度。 */
  shutdownState(): Record<string, unknown> {
    return {
      phase: this.shutdownPhase,
      elapsedMs: this.shutdownSince ? Date.now() - this.shutdownSince : 0,
      needMs: NARRATOR_STATES[this.index]?.scene === 'room-shutdown' ? SHUTDOWN_RESET_MS : 0,
      stickerMs: SHUTDOWN_STICKER_MS,
      sticker: !!document.querySelector('.mac-screen #sdSticker.is-on'),
      screen: this.screen,
    };
  }

  /** 调试/验证用：免等 3.6s 直接贴上「自闭中」贴纸。 */
  debugShutdownSticker(): void {
    const id = NARRATOR_STATES[this.index]?.id;
    if (id !== 'state-07' && id !== 'leave-humanity') return;
    this.shutdownSince = Date.now() - SHUTDOWN_STICKER_MS;
    this.tickShutdown();
  }

  /** 调试/验证用：免等 60s 直接触发状态重置。 */
  debugShutdownReset(): void {
    const id = NARRATOR_STATES[this.index]?.id;
    if (id !== 'state-07' && id !== 'leave-humanity') return;
    this.shutdownSince = Date.now() - SHUTDOWN_RESET_MS;
    this.tickShutdown();
  }

  /** 调试/验证用：读取按钮状态的锁定进度与 Mac 屏内容。 */
  buttonState(): Record<string, unknown> {
    const st = NARRATOR_STATES[this.index];
    const elapsed = this.buttonSince ? Date.now() - this.buttonSince : 0;
    return {
      id: st?.id ?? '',
      elapsedMs: elapsed,
      needLockMs: BUTTON_LOCK_MS,
      locked: this.buttonSince !== 0 && elapsed < BUTTON_LOCK_MS,
      looped: this.buttonLooped,
      ecg: !!document.querySelector('.mac-screen .ecg-win'),
      video: !!document.querySelector('.mac-screen #macVideo'),
      screen: this.screen,
    };
  }

  /** 调试/验证用：免等 10s，让按钮状态直接进入可打断阶段。 */
  debugButtonUnlock(): void {
    if (this.buttonSince) this.buttonSince = Date.now() - BUTTON_LOCK_MS;
    this.render();
  }

  /** 调试/验证用：把当前录音跳到距结尾 ms 毫秒处，验证按钮4/5/6 尾段可打断。 */
  debugSeekAudioTail(ms: number): boolean {
    return this.audio.seekToTail(ms);
  }

  /** 调试/验证用：模拟当前按钮状态的录音真正播完（真正停音频，使队列为空）。 */
  debugButtonDone(): void {
    this.autoExitFrozen = false;
    this.audio.stop();
    const st = NARRATOR_STATES[this.index];
    const line = st?.lines.enter?.[0] ?? { id: '', text: '' };
    this.onAudioDrained(line);
  }

  /** 调试/验证用：读取第三状态 Pascal 动画进度。 */
  pascalState(): Record<string, unknown> {
    const wrap = byId('tpEditorWrap');
    return {
      phase: this.pascalPhase,
      elapsedMs: this.pascalSince ? Date.now() - this.pascalSince : 0,
      chars: this.pascalChars,
      code: this.pascalCode,
      output: byId('tpOutput')?.hidden === false,
      screen: this.screen,
      scrollTop: wrap?.scrollTop ?? 0,
      scrollMax: wrap ? Math.max(0, (wrap.scrollHeight || 0) - (wrap.clientHeight || 0)) : 0,
    };
  }

  /** 调试/验证用：把动画时间轴快进到 Hello World 阶段（不真等 110s 铺垫）。 */
  debugPascalHello(): void {
    if (this.pascalPhase === 'off') return;
    this.pascalSince = Date.now() - PASCAL_FILL_MS;
    this.pascalCode = PASCAL_CODE_HELLO;
    this.pascalChars = 0;
    this.pascalPhase = 'hello';
    this.renderPascal();
  }

  /** 调试/验证用：干净地跳到指定状态（停掉在播录音、冻结自动退出，便于断言入场行为）。 */
  debugGoto(id: string): boolean {
    const target = NARRATOR_STATES.findIndex((s) => s.id === id);
    if (target < 0) return false;
    this.audio.stop();
    this.cancelScreamJudge();
    this.exiting = false;
    this.ended = false;
    this.deferredExit = false;
    this.autoExitFrozen = true;
    this.stopLucky();
    this.stopHuangNews();
    this.stopFarewellVideo();
    this.stopFastHistory();
    this.stopLikeHumansVideo();
    this.stopNuke();
    this.enterState(target);
    return true;
  }

  /** 调试/验证用：旁白录音当前的实际播放状态。 */
  audioState(): Record<string, unknown> {
    return this.audio.debugInfo();
  }

  state(): NarratorState {
    const st = NARRATOR_STATES[this.index];
    const gate = st?.exit.kind === 'gate' ? st.exit.gate : null;
    const needIdleMs = st?.trigger.kind === 'idle' ? st.trigger.faceZeroMs : 0;
    const elapsed = st?.trigger.kind === 'idle' && !this.armed && this.idleSince !== null
      ? Date.now() - this.idleSince
      : this.armed ? needIdleMs : 0;
    const needExitIdleMs = st?.exit.kind === 'idle' ? st.exit.faceZeroMs : 0;
    const exitIdleElapsedMs = st?.exit.kind === 'idle' && this.exitIdleSince !== null
      ? Date.now() - this.exitIdleSince : 0;
    const needFaceHoldMs = st?.exit.kind === 'faceHold' ? st.exit.faceNonZeroMs : 0;
    const faceHoldElapsedMs = st?.exit.kind === 'faceHold' && this.armed
      && this.faceCount > 0 && this.faceHoldSince !== null
      ? Date.now() - this.faceHoldSince : 0;
    return {
      index: this.index,
      count: NARRATOR_STATES.length,
      id: st?.id ?? '',
      title: st?.title ?? '',
      scene: st?.scene ?? 'none',
      screen: this.screenOf(st),
      armed: this.armed,
      idleElapsedMs: Math.max(0, elapsed),
      needIdleMs,
      exitIdleElapsedMs: Math.max(0, exitIdleElapsedMs),
      needExitIdleMs,
      faceHoldElapsedMs: Math.max(0, faceHoldElapsedMs),
      needFaceHoldMs,
      faceCount: this.faceCount,
      ended: this.ended,
      presses: this.presses,
      needPresses: gate?.buttonCount ?? 0,
      faceSeen: this.faceSeen,
      needFace: gate?.requireFace ?? false,
      minuteSeen: this.minuteSeen,
      needMinute: gate?.requireMinute ?? false,
      presenceActive: st?.id === 'ask-presence',
      presenceOrigin: this.presenceOrigin,
      presenceZeroElapsedMs: this.presenceZeroSince !== null
        ? Math.max(0, Date.now() - this.presenceZeroSince) : 0,
      needPresenceZeroMs: PRESENCE_FACE_ZERO_MS,
      presenceWindowElapsedMs: this.presenceWindowSince !== null
        ? Math.max(0, Date.now() - this.presenceWindowSince) : 0,
      needPresenceWindowMs: PRESENCE_WINDOW_MS,
      presenceFaceElapsedMs: this.presenceFaceSince !== null
        ? Math.max(0, Date.now() - this.presenceFaceSince) : 0,
      needPresenceFaceMs: PRESENCE_FACE_HOLD_MS,
      presenceAudioDone: this.presenceAudioDone,
      presenceTellingFrom: this.presenceTellingFrom,
      currentId: this.currentId,
      currentText: this.currentText,
      lastScreamId: this.lastScreamId,
      lastMashId: this.lastMashId,
      mashPresses: this.pressTimes.length,
      mashLimit: MASH_LIMIT,
      mashCount: this.mashCount,
      mashMax: MASH_MAX_PER_CYCLE,
      quietElapsedMs: st?.id === 'idle-unattended' ? Math.max(0, Date.now() - this.lastSignalAt) : 0,
      needQuietMs: GLOBAL_RESET_MS,
      screamJudgePending: this.screamJudgeTimer !== 0,
      deferredExit: this.deferredExit,
      luckySwapped: this.luckySwapped,
      luckyElapsedMs: this.luckySwapped ? LUCKY_SWAP_MS
        : (this.luckySince ? Date.now() - this.luckySince : 0),
      needLuckyMs: NARRATOR_STATES[this.index]?.scene === 'room-lucky' ? LUCKY_SWAP_MS : 0,
      huangNewsSwapped: this.huangNewsSwapped,
      huangNewsIndex: this.huangNewsIndex,
      huangNewsCount: SEED_NEWS.length,
      huangElapsedMs: this.huangNewsSwapped ? HUANG_NEWS_SWAP_MS
        : (this.huangSince ? Date.now() - this.huangSince : 0),
      needHuangMs: NARRATOR_STATES[this.index]?.id === 'huang-renxun' ? HUANG_NEWS_SWAP_MS : 0,
      mvEnded: this.mvEnded,
      mvTime: this.mvVideo ? this.mvVideo.currentTime : 0,
      mvDuration: this.mvVideo && Number.isFinite(this.mvVideo.duration) ? this.mvVideo.duration : 0,
      shutdownPhase: this.shutdownPhase,
      shutdownElapsedMs: this.shutdownSince ? Date.now() - this.shutdownSince : 0,
      needShutdownMs: st?.exit.kind === 'reset' ? st.exit.ms : 0,
      buttonElapsedMs: this.buttonSince ? Date.now() - this.buttonSince : 0,
      needButtonLockMs: st?.exit.kind === 'audioThenVideoLoop' ? BUTTON_LOCK_MS : 0,
      buttonLocked: st?.exit.kind === 'audioThenVideoLoop'
        && this.buttonSince !== 0 && Date.now() - this.buttonSince < BUTTON_LOCK_MS,
      buttonLooped: this.buttonLooped,
      buttonFinished: this.buttonFinished,
      needInterruptTailMs: st?.exit.kind === 'buttonSequence' ? (st.exit.interruptTailMs ?? 0) : 0,
      audioRemainingMs: this.audio.remainingMs,
      farewellElapsedMs: this.farewellSince ? Date.now() - this.farewellSince : 0,
      needFarewellMs: st?.exit.kind === 'buttonSequence' ? (st.exit.farewellAfterMs ?? 0) : 0,
      countdownElapsedMs: this.countdownSince ? Date.now() - this.countdownSince : 0,
      needCountdownMs: 0,
      farewellVideoEnded: this.farewellVideoEnded,
      fastHistoryRate: this.fastHistoryRate,
      fastHistoryEnded: this.fastHistoryEnded,
      fastHistoryTime: this.fastHistoryVideo ? this.fastHistoryVideo.currentTime : 0,
      fastHistoryDuration: this.fastHistoryVideo && Number.isFinite(this.fastHistoryVideo.duration)
        ? this.fastHistoryVideo.duration : 0,
      likeHumansAudioDone: this.likeHumansAudioDone,
      likeHumansEnded: this.likeHumansEnded,
      likeHumansTime: this.likeHumansVideo ? this.likeHumansVideo.currentTime : 0,
      likeHumansDuration: this.likeHumansVideo && Number.isFinite(this.likeHumansVideo.duration)
        ? this.likeHumansVideo.duration : 0,
      pending: this.audio.pending,
      unlocked: this.audio.isUnlocked,
      soundPending: this.soundPending.size,
    };
  }

  private screenOf(st: (typeof NARRATOR_STATES)[number] | undefined): 'video' | 'paused' | 'text' | 'pascal' | 'lucky' | 'mv' | 'shutdown' | 'ecg' | 'farewell' | 'nuke' | 'countdown' | 'clocktech' | 'abbey' | 'mahjong' | 'huang' | 'fasthistory' | 'likehumans' {
    if (!st || !this.armed) return 'text';
    // 怪叫插曲 scene='keep'：沿用进入前的屏幕（无人状态是循环视频），视觉上不打断
    if (st.scene === 'keep') return this.screen;
    if (st.scene === 'room-video') return 'video';
    if (st.scene === 'room-paused') return 'paused';
    if (st.scene === 'room-pascal') return 'pascal';
    // 第四状态：先沿用状态三的 Pascal 定格画面，10s 后换成幸运图片
    if (st.scene === 'room-lucky') return this.luckySwapped ? 'lucky' : 'pascal';
    // 第五状态：保持第四状态换好的幸运图片，不重建画面
    if (st.scene === 'room-lucky-keep') return this.luckySwapped ? 'lucky' : 'pascal';
    // 第六状态：本地《明天会更好》MV，完整播放一遍
    if (st.scene === 'room-mv') return 'mv';
    // 第七状态：古早关机动画 + 「自闭中」贴纸
    if (st.scene === 'room-shutdown') return 'shutdown';
    // 按钮1~3：播完换环境视频循环；按钮4~7：播完心电图保持不动
    if (st.scene === 'room-ecg') return this.buttonLooped ? 'video' : 'ecg';
    // 告别曲后半段：前 4 分 19 秒本地视频
    if (st.scene === 'room-farewell-video') return 'farewell';
    // 核弹发射控制台动画
    if (st.scene === 'room-nuke') return 'nuke';
    // 倒数三十秒：纯黑屏（不显示数字）
    if (st.scene === 'room-countdown') return 'countdown';
    // 时钟技术 / 继续下一个作品1：直接显示用户提供的放映室桌面截图
    if (st.scene === 'room-clock-tech') return 'clocktech';
    // 艾比路 / 继续下一个作品2：披头士 Abbey Road 封面截图
    if (st.scene === 'room-abbey-road') return 'abbey';
    // 灵堂麻将 / 继续下一个作品3：报纸讣告页截图
    if (st.scene === 'room-lingtang-mahjong') return 'mahjong';
    // 黄仁勋 / 跳到下一个作品4 / 继续下一个作品4：用户提供的皮衣沙堆截图
    if (st.scene === 'room-huang-renxun') return 'huang';
    // 人类简史快速看：分档加速播放本地视频
    if (st.scene === 'room-fast-history') return 'fasthistory';
    // 你喜欢人类吗：录音阶段沿用快看末帧，播完切到 B 站视频
    if (st.scene === 'room-like-humans') return this.likeHumansAudioDone ? 'likehumans' : 'fasthistory';
    return 'text';
  }

  private pickLine(cue: NarratorCue): NarratorLine | null {
    const st = NARRATOR_STATES[this.index];
    const lines = st?.lines[cue];
    if (!lines || !lines.length) return null;
    if (st?.randomCues?.includes(cue)) {
      return lines[Math.floor(Math.random() * lines.length)];
    }
    const key = this.index + ':' + cue;
    const cursor = this.cursors.get(key) ?? 0;
    this.cursors.set(key, cursor + 1);
    return lines[cursor % lines.length];
  }

  private checkIdle(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.trigger.kind !== 'idle' || this.armed) return;
    if (this.faceCount > 0) {
      this.idleSince = null;
      return;
    }
    if (this.idleSince === null) this.idleSince = Date.now();
    const need = Math.max(st.trigger.faceZeroMs, st.trigger.buttonSilentMs);
    if (Date.now() - this.idleSince >= need) {
      this.armed = true;
      this.fire('enter');
      this.applyScene();
      this.render();
    }
  }

  private checkFaceHold(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.exit.kind !== 'faceHold' || !this.armed || this.ended || this.exiting) return;
    if (this.faceCount <= 0) {
      this.faceHoldSince = null;
      return;
    }
    if (this.faceHoldSince === null) this.faceHoldSince = Date.now();
    if (Date.now() - this.faceHoldSince >= st.exit.faceNonZeroMs) {
      this.faceHoldSince = null;
      this.exitState();
    }
  }

  /** 第三状态：人脸 0 + 按钮静默持续达标 → 回到第一状态。 */
  private checkExitIdle(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.exit.kind !== 'idle' || this.ended || this.exiting) return;
    if (this.faceCount > 0) {
      this.exitIdleSince = null;
      return;
    }
    if (this.exitIdleSince === null) this.exitIdleSince = Date.now();
    const need = Math.max(st.exit.faceZeroMs, st.exit.buttonSilentMs);
    if (Date.now() - this.exitIdleSince >= need) {
      this.exitIdleSince = null;
      this.exitState();
    }
  }

  private checkGate(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st || st.exit.kind !== 'gate' || this.ended) return;
    const gate = st.exit.gate;
    if (this.presses < gate.buttonCount) return;
    if (gate.requireFace && !this.faceSeen) return;
    if (gate.requireMinute && !this.minuteSeen) return;
    this.fire('complete');
    this.exitState();
  }

  private onAudioDrained(line?: NarratorLine): void {
    const st = NARRATOR_STATES[this.index];
    if (this.autoExitFrozen) return;
    if (this.ended || this.exiting) return;
    // 之前因"还有音频在播/排队"而挂起的状态切换，现在队列空了，继续执行
    if (this.deferredExit) {
      this.deferredExit = false;
      this.exitState();
      return;
    }
    // 按钮1/2：只有自己的录音真正播完才把 Mac 屏换成状态一的环境视频循环；
    // 状态机仍停在原按钮状态（不进入状态一），按键也不因此恢复。
    if (st?.exit.kind === 'audioThenVideoLoop' && this.audioExitPending) {
      if (line?.id !== st.lines.enter?.[0]?.id) return;
      this.audioExitPending = false;
      this.buttonLooped = true;
      this.setScreen('video');
      this.render();
      return;
    }
    // 按钮4~7：录音播完，画面保持心电图不变；5/6/7 起算 10s 告别曲超时。
    if (st?.exit.kind === 'buttonSequence' && this.audioExitPending) {
      if (line?.id !== st.lines.enter?.[0]?.id) return;
      this.audioExitPending = false;
      this.buttonFinished = true;
      this.pressTimes = [];
      this.farewellSince = st.exit.farewellAfterMs ? Date.now() : 0;
      this.render();
      return;
    }
    // 询问在场：录音播完不开新状态，只开启 10s 等待窗口（窗口内无回应进第七状态）
    if (st?.exit.kind === 'presenceAsk' && this.audioExitPending) {
      // 三段录音随机播放，抽中任意一段播完都算完成（不能只认第一条）
      if (line && !st.lines.enter?.some((l) => l.id === line.id)) return;
      this.audioExitPending = false;
      this.presenceAudioDone = true;
      this.presenceWindowSince = Date.now();
      this.render();
      return;
    }
    // 继续讲述：录音播完回到被打断前的状态，从头重新进入（重播该状态入场台词）
    if (st?.exit.kind === 'returnToOrigin' && this.audioExitPending) {
      // 同上：三段录音随机播放，任意一段播完都要回到原状态
      if (line && !st.lines.enter?.some((l) => l.id === line.id)) return;
      this.audioExitPending = false;
      const origin = this.presenceTellingFrom;
      const target = NARRATOR_STATES.findIndex((s) => s.id === origin);
      if (target >= 0) {
        this.presenceTellingFrom = '';
        this.enterState(target);
      } else {
        this.exitState();
      }
      return;
    }
    // 「你喜欢人类吗」：录音播完时保持快看末帧 → 切 B 站前 88 秒视频；
    // 状态不退出，等视频真实播完再由 exit.videoDone 推进到「离开人类」。
    if (st?.id === 'like-humans' && this.audioExitPending) {
      if (line && line.id !== st.lines.enter?.[0]?.id) return;
      this.audioExitPending = false;
      this.likeHumansAudioDone = true;
      this.setScreen('likehumans');
      this.render();
      return;
    }
    if (!st || st.exit.kind !== 'audioDone' || !this.audioExitPending) return;
    this.audioExitPending = false;
    this.exitState();
  }

  /**
   * 退出当前状态。force=true 供 skip/调试用，忽略"等音频播完"规则。
   * 默认：若仍有音频在播或排队，先挂起切换，等 onAudioDrained 队列清空后再执行，
   * 避免刚检测到人脸就切进状态二、而怪叫录音还在后台排队播放。
   */
  private exitState(force = false): void {
    if (this.exiting || this.ended) return;
    const st = NARRATOR_STATES[this.index];
    if (!st) return;
    if (!force && this.audio.pending > 0) {
      this.deferredExit = true;
      this.render();
      return;
    }
    this.deferredExit = false;
    this.doExitState();
  }

  private doExitState(): void {
    const st = NARRATOR_STATES[this.index];
    if (!st) return;
    this.exiting = true;
    this.audioExitPending = false;
    this.faceHoldSince = null;
    this.fire('exit');
    // 乱按制止播完：精确恢复到进入前的状态与进度，不走 next
    if (st.restore && this.mashSaved) {
      this.exiting = false;
      this.restoreMash();
      return;
    }
    if (st.next === null) {
      if (st.id === 'state-06') this.stopMv();
      this.ended = true;
      this.fire('ending');
      this.exiting = false;
      this.render();
      return;
    }
    const target = NARRATOR_STATES.findIndex((s) => s.id === st.next);
    if (target < 0) {
      this.ended = true;
      this.exiting = false;
      this.render();
      return;
    }
    // 怪叫插曲播完 → 回到无人放映：保持已起算状态与正在循环的视频，不重等 10s、不重启画面
    if (st.id === 'idle-scream' && NARRATOR_STATES[target].id === 'idle-unattended') {
      this.index = target;
      this.armed = true;
      this.idleSince = Date.now();
      this.exitIdleSince = null;
      this.presses = 0;
      this.faceSeen = this.faceCount > 0;
      this.minuteSeen = false;
      this.lastFace = this.faceCount;
      this.lastMinute = -1;
      this.faceHoldSince = null;
      this.audioExitPending = false;
      this.exiting = false;
      this.render();
      return;
    }
    this.enterState(target);
    this.exiting = false;
  }

  /** 怪叫插曲进入：fire('exit') + 跳到目标状态，不重置无人放映的视频画面。 */
  private exitStateTo(index: number): void {
    if (this.exiting || this.ended) return;
    this.exiting = true;
    this.audioExitPending = false;
    this.fire('exit');
    this.exiting = false;
    this.enterState(index);
  }

  private enterState(index: number): void {
    this.cancelScreamJudge();
    this.index = index;
    const st = NARRATOR_STATES[index];
    this.armed = st.trigger.kind !== 'idle';
    // 重新进入状态时重置两种静默计时，避免用旧时间戳立即触发
    this.idleSince = st.trigger.kind === 'idle' ? Date.now() : null;
    this.exitIdleSince = null;
    this.presses = 0;
    this.faceSeen = this.faceCount > 0;
    this.minuteSeen = false;
    this.lastFace = this.faceCount;
    this.lastMinute = -1;
    this.faceHoldSince = null;
    // 按钮状态入场即开始 5s 防打断锁定，并重置「录音播完」相关标记
    this.buttonSince = st.id.startsWith('button-') ? Date.now() : 0;
    this.buttonLooped = false;
    this.buttonFinished = false;
    this.farewellSince = 0;
    this.countdownSince = st.id === 'countdown-30' ? Date.now() : 0;
    if (st.id === 'human-history-fast') {
      this.fastHistoryEnded = false;
      this.fastHistoryRate = 1;
    }
    if (st.id === 'like-humans') {
      this.likeHumansAudioDone = false;
      this.likeHumansEnded = false;
    }
    // 第七状态「自闭中」：按钮完全不介入，清掉进入前的按键窗口与残留的插曲 id，
    // 避免诊断面板仍显示上一次乱按/怪叫，也防止旧时间戳在恢复后误触发。
    if (st.id === 'state-07' || st.id === 'leave-humanity') {
      this.pressTimes = [];
      this.presses = 0;
      this.lastScreamId = '';
      this.lastMashId = '';
    }
    this.audioExitPending = st.exit.kind === 'audioDone'
      || st.exit.kind === 'audioThenVideoLoop' || st.exit.kind === 'buttonSequence'
      || st.exit.kind === 'presenceAsk' || st.exit.kind === 'returnToOrigin'
      || st.id === 'like-humans';
    // 来源状态重新进入时，人脸归零计时从头起算；询问/讲述状态清掉来源计时
    if (PRESENCE_SOURCE_IDS.indexOf(st.id) >= 0) {
      this.presenceZeroSince = this.faceCount <= 0 ? Date.now() : null;
    } else {
      this.presenceZeroSince = null;
    }
    if (st.id === 'ask-presence' || st.id === 'continue-telling' || st.id === 'start-telling') {
      this.presenceWindowSince = null;
      this.presenceFaceSince = null;
      this.presenceAudioDone = false;
    }
    if (st.id !== 'continue-telling') this.presenceTellingFrom = '';
    if (st.id !== 'ask-presence') this.presenceOrigin = '';
    this.applyScene();
    this.render();
    this.fire('enter');
  }

  /** 房间常驻主页面；状态变化时只切 Mac 屏幕内容，房间不重建。 */
  private applyScene(): void {
    const st = NARRATOR_STATES[this.index];
    // 怪叫插曲 scene='keep'：沿用上一状态画面，不碰 video DOM（否则视频会被重建、从头播）
    if (st?.scene === 'keep') return;
    // 「你喜欢人类吗」录音阶段：沿用快看视频播完的末帧，不重建 DOM；录音播完才切 B 站视频
    if (st?.id === 'like-humans' && !this.likeHumansAudioDone) {
      this.screen = 'fasthistory';
      if (!document.querySelector('.mac-screen #macFastHistory')) {
        const screen = document.querySelector('.mac-screen');
        if (screen) screen.innerHTML = '<img class="still-shot" src="/modules/human-history-fast-last.jpg" alt="人类简史快速看 · 末帧">';
      }
      return;
    }
    // 第四状态：沿用状态三的 Pascal 定格画面，不动 DOM；10s 后才换成幸运图片
    if (st?.scene === 'room-lucky') {
      this.startLucky();
      return;
    }
    // 第五状态：保持第四状态的幸运图片，不重建 DOM；直接从调试入口跳入时补一张图
    if (st?.scene === 'room-lucky-keep') {
      this.stopLucky();
      if (this.screen !== 'lucky' || !document.querySelector('.mac-screen .lucky-img')) {
        this.swapToLucky(true);
      }
      return;
    }
    // 黄仁勋：先铺皮衣/沙堆截图 10s，再切到「查阅黄仁勋新闻」浏览器自动翻页循环。
    // 只有本状态（不是「跳到/继续下一个作品4」）才启动后段动画；那两状态沿用皮衣截图。
    if (st?.id === 'huang-renxun') {
      this.startHuang();
      return;
    }
    // 离开黄仁勋后段动画（含跳到/继续作品4）统一停掉翻页定时器，避免后台继续翻页。
    if (st?.scene === 'room-huang-renxun') this.stopHuangNews();
    this.setScreen(this.screenOf(st));
    this.pushLine();
  }

  /** 直接替换 .mac-screen 里的 HTML；video/paused 视频，text 旁白窗，pascal 编程，lucky 图片，mv 完整 MV，shutdown 关机动画，ecg 心电图。 */
  private setScreen(next: 'video' | 'paused' | 'text' | 'pascal' | 'lucky' | 'mv' | 'shutdown' | 'ecg' | 'farewell' | 'nuke' | 'countdown' | 'clocktech' | 'abbey' | 'mahjong' | 'huang' | 'fasthistory' | 'likehumans'): void {
    // 离开第三状态时停掉 Pascal 动画定时器，避免后台继续敲字
    if (next !== 'pascal' && next !== 'lucky') this.stopPascal();
    // 离开第四状态时停掉换图定时器
    if (next !== 'lucky') this.stopLucky();
    // 离开黄仁勋状态时停掉新闻翻页定时器
    if (next !== 'huang') this.stopHuangNews();
    // 离开第七状态时停掉关机推进定时器
    if (next !== 'shutdown') this.stopShutdown();
    if (next !== 'nuke') this.stopNuke();
    // 三套视频互不串台：状态一的环境视频、状态六的 MV、告别曲视频各自清理
    if (next !== 'video' && next !== 'paused') this.stopVideo();
    if (next !== 'mv') this.stopMv();
    if (next !== 'farewell') this.stopFarewellVideo();
    if (next !== 'fasthistory') this.stopFastHistory();
    if (next !== 'likehumans') this.stopLikeHumansVideo();
    this.screen = next;
    const screen = document.querySelector('.mac-screen');
    if (!screen) return;
    if (next === 'video') {
      this.startVideo(screen);
      return;
    }
    if (next === 'paused') {
      this.frozen = true;
      if (this.video) { this.video.pause(); return; }
      // 直接跳到第二状态时补建视频元素再暂停定格
      this.startVideo(screen, true);
      return;
    }
    if (next === 'pascal') {
      this.startPascal(screen);
      return;
    }
    if (next === 'lucky') {
      this.swapToLucky();
      return;
    }
    if (next === 'mv') {
      this.startMv(screen);
      return;
    }
    if (next === 'shutdown') {
      this.startShutdown(screen);
      return;
    }
    if (next === 'ecg') {
      if (this.ecgTpl) screen.innerHTML = this.ecgTpl.innerHTML;
      return;
    }
    if (next === 'farewell') {
      this.startFarewellVideo(screen);
      return;
    }
    if (next === 'nuke') {
      this.startNuke(screen);
      return;
    }
    if (next === 'countdown') {
      this.startCountdown(screen);
      return;
    }
    if (next === 'clocktech') {
      this.startClockTech(screen);
      return;
    }
    if (next === 'abbey') {
      if (this.abbeyTpl) screen.innerHTML = this.abbeyTpl.innerHTML;
      return;
    }
    if (next === 'mahjong') {
      if (this.mahjongTpl) screen.innerHTML = this.mahjongTpl.innerHTML;
      return;
    }
    if (next === 'huang') {
      // 从「跳到/继续下一个作品4」返回时保持皮衣截图，不重启新闻动画
      this.stopHuangNews();
      if (this.huangTpl) screen.innerHTML = this.huangTpl.innerHTML;
      return;
    }
    if (next === 'fasthistory') {
      this.startFastHistory(screen);
      return;
    }
    if (next === 'likehumans') {
      this.startLikeHumansVideo(screen);
      return;
    }
    this.stopVideo();
    if (this.textTpl) screen.innerHTML = this.textTpl.innerHTML;
    this.pushLine();
  }

  /** 第四状态入场：沿用状态三的 Pascal 定格画面（不重建 DOM），10s 后换成幸运图片。 */
  private startLucky(): void {
    this.stopLucky();
    this.luckySince = Date.now();
    this.luckySwapped = false;
    // 直接调试跳入时屏幕可能不是 Pascal：补一个「Hello, World! 运行成功」的定格画面，
    // 正常从状态三过来则已经有定格 DOM，什么都不做。
    if (this.screen !== 'pascal' || !document.getElementById('tpEditor')) {
      const screen = document.querySelector('.mac-screen');
      if (screen && this.pascalTpl) {
        this.stopVideo();
        screen.innerHTML = this.pascalTpl.innerHTML;
        this.pascalCode = PASCAL_CODE_HELLO;
        this.pascalChars = this.pascalCode.length;
        this.pascalPhase = 'run';
        this.renderPascal();
      }
    }
    this.screen = 'pascal';
    this.luckyTimer = window.setTimeout(() => this.swapToLucky(), LUCKY_SWAP_MS);
    this.pushLine();
  }

  /** 第四状态 10s 到：把 Pascal 定格画面换成 I'm Feeling Lucky 图片；第五状态沿用/调试跳入时 force=true。 */
  private swapToLucky(force = false): void {
    const id = NARRATOR_STATES[this.index]?.id;
    if (!force && id !== 'state-04') return;
    if (this.luckyTimer) {
      window.clearTimeout(this.luckyTimer);
      this.luckyTimer = 0;
    }
    const screen = document.querySelector('.mac-screen');
    if (!screen) return;
    this.stopPascal(true); // 保留 run 阶段供诊断，只停定时器
    screen.innerHTML = '<img class="lucky-img" src="/narration/state04-lucky.png" alt="I am Feeling Lucky">';
    this.luckySwapped = true;
    this.screen = 'lucky';
    this.render();
  }

  /** 清理第四状态的换图定时器（不重置 swapped，供调试读状态）。 */
  private stopLucky(): void {
    if (this.luckyTimer) {
      window.clearTimeout(this.luckyTimer);
      this.luckyTimer = 0;
    }
  }

  /**
   * 黄仁勋状态入场：先铺皮衣/沙堆截图，10s 后切到「查阅黄仁勋新闻」浏览器。
   * 从调试入口跳入时屏幕可能不是皮衣图，补一张；正常从作品3过来时本来就是该图，仍重建以确保计时对齐。
   */
  private startHuang(): void {
    this.stopHuangNews();
    this.huangSince = Date.now();
    this.huangNewsIndex = 0;
    this.huangNewsSwapped = false;
    const screen = document.querySelector('.mac-screen');
    if (screen && this.huangTpl) {
      this.stopVideo();
      screen.innerHTML = this.huangTpl.innerHTML;
    }
    this.screen = 'huang';
    this.huangNewsTimer = window.setTimeout(() => this.swapToHuangNews(), HUANG_NEWS_SWAP_MS);
    this.pushLine();
  }

  /** 黄仁勋 10s 到：换成新闻浏览器（复用 news-room 的 DOM/样式），50 条离线新闻每 3s 翻页、循环到录音结束。 */
  private swapToHuangNews(): void {
    const id = NARRATOR_STATES[this.index]?.id;
    if (id !== 'huang-renxun') return;
    if (this.huangNewsTimer) {
      window.clearTimeout(this.huangNewsTimer);
      this.huangNewsTimer = 0;
    }
    // 重复快进时先清掉旧翻页定时器，避免两个 interval 叠加导致翻页速度翻倍
    if (this.huangPageTimer) {
      window.clearInterval(this.huangPageTimer);
      this.huangPageTimer = 0;
    }
    const screen = document.querySelector('.mac-screen');
    if (!screen || !this.huangNewsTpl) return;
    screen.innerHTML = this.huangNewsTpl.innerHTML;
    this.huangNewsSwapped = true;
    this.huangNewsIndex = 0;
    this.renderHuangNews();
    this.huangPageTimer = window.setInterval(() => {
      this.huangNewsIndex = (this.huangNewsIndex + 1) % SEED_NEWS.length;
      this.renderHuangNews();
    }, HUANG_NEWS_PAGE_MS);
    this.render();
  }

  /** 把当前下标的新闻渲染进 Mac 屏里的浏览器，换页时重播滚入动画。 */
  private renderHuangNews(): void {
    const n = SEED_NEWS[this.huangNewsIndex];
    if (!n) return;
    const set = (tid: string, text: string): void => {
      const el = byId(tid);
      if (el) el.textContent = text;
    };
    const pos = (this.huangNewsIndex + 1) + '/' + SEED_NEWS.length;
    set('huangNewsKicker', pos + ' · ' + n.source + ' · ' + n.date);
    set('huangNewsTitle', n.title);
    set('huangNewsSummary', n.summary);
    set('huangNewsUrl', n.domain);
    set('huangNewsNav', '◀ 上一条　' + pos + '　下一条 ▶');
    const page = document.querySelector('.mac-screen .news-page') as HTMLElement | null;
    if (page) {
      page.classList.remove('turn');
      void page.offsetWidth;
      page.classList.add('turn');
    }
  }

  /** 清理黄仁勋新闻的两个定时器（不重置 swapped/index，供调试读状态）。 */
  private stopHuangNews(): void {
    if (this.huangNewsTimer) {
      window.clearTimeout(this.huangNewsTimer);
      this.huangNewsTimer = 0;
    }
    if (this.huangPageTimer) {
      window.clearInterval(this.huangPageTimer);
      this.huangPageTimer = 0;
    }
  }

  /** 第三状态：装好 Turbo Pascal 界面，从时间轴 0 开始逐字敲代码。 */
  private startPascal(screen: Element): void {
    this.stopVideo();
    if (!this.pascalTpl) return;
    screen.innerHTML = this.pascalTpl.innerHTML;
    this.pascalSince = Date.now();
    this.pascalChars = 0;
    this.pascalPhase = 'fill';
    this.pascalCode = PASCAL_CODE_FILL[0];
    this.renderPascal();
    this.pascalTimer = window.setInterval(() => this.tickPascal(), PASCAL_CHAR_MS);
  }

  private stopPascal(keepPhase = false): void {
    if (this.pascalTimer) {
      window.clearInterval(this.pascalTimer);
      this.pascalTimer = 0;
    }
    if (!keepPhase) this.pascalPhase = 'off';
  }

  /**
   * 动画推进：铺垫阶段循环敲三段「其他代码」，累计到 110s 切到 Hello World；
   * 敲完 → 编译 → 运行输出窗口 → 定格（定时器停掉，画面保持成功）。
   */
  private tickPascal(): void {
    if (this.screen !== 'pascal') return;
    const elapsed = Date.now() - this.pascalSince;
    if (this.pascalPhase === 'fill' && elapsed >= PASCAL_FILL_MS) {
      this.pascalPhase = 'hello';
      this.pascalCode = PASCAL_CODE_HELLO;
      this.pascalChars = 0;
    }
    const done = this.pascalChars >= this.pascalCode.length;
    if (this.pascalPhase === 'fill' || this.pascalPhase === 'hello') {
      if (done) {
        if (this.pascalPhase === 'fill') {
          // 铺垫代码一段敲完，隔一小拍换下一段继续敲
          const idx = (PASCAL_CODE_FILL.indexOf(this.pascalCode) + 1) % PASCAL_CODE_FILL.length;
          this.pascalCode = PASCAL_CODE_FILL[idx] ?? PASCAL_CODE_FILL[0];
          this.pascalChars = 0;
        } else {
          this.pascalPhase = 'compile';
          this.renderPascal();
          window.setTimeout(() => {
            if (this.pascalPhase === 'compile') {
              this.pascalPhase = 'run';
              this.renderPascal();
              this.stopPascal(true); // 运行成功后定格：停定时器但保留 run 阶段供诊断
            }
          }, PASCAL_COMPILE_MS);
        }
      } else {
        this.pascalChars++;
      }
      this.renderPascal();
      return;
    }
    this.renderPascal();
  }

  /** 把当前敲出的字符写进 Pascal 编辑器（行号、光标、状态栏、运行输出）。 */
  private renderPascal(): void {
    const editor = byId('tpEditor');
    const gutter = byId('tpGutter');
    const status = byId('tpStatus');
    const output = byId('tpOutput');
    const typed = this.pascalCode.slice(0, this.pascalChars);
    if (editor) editor.innerHTML = this.escapeHtml(typed) + '<span class="tp-caret"></span>';
    if (gutter) {
      const lines = typed.split('\n').length;
      gutter.textContent = Array.from({ length: lines }, (_, i) => String(i + 1)).join('\n');
    }
    if (status) {
      const lastLine = typed.slice(typed.lastIndexOf('\n') + 1);
      status.textContent = this.pascalPhase === 'run'
        ? 'Hello                    L 4  C 2  Insert  RUN'
        : this.pascalPhase === 'compile'
          ? 'Compiling HELLO.PAS ...  Please wait'
          : 'Line ' + typed.split('\n').length + '  Col ' + (lastLine.length + 1)
            + '  Insert  ' + (this.pascalPhase === 'hello' ? 'HELLO.PAS' : 'SCRATCH.PAS');
    }
    if (output) {
      const show = this.pascalPhase === 'run';
      output.hidden = !show;
      if (show) {
        output.innerHTML = '<div class="tp-run-line">Hello, World!</div>'
          + '<div class="tp-run-hint">Process exited normally.</div>';
      }
    }
    // 行号槽 + 代码区作为整体滚动，光标始终跟随到最后一行（长代码不再固定在顶部看不见）
    const wrap = byId('tpEditorWrap');
    if (wrap) wrap.scrollTop = wrap.scrollHeight - wrap.clientHeight;
  }

  private escapeHtml(s: string): string {
    return s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
  }

  private stopVideo(): void {
    if (!this.video) return;
    const old = this.video;
    this.video = null;
    this.soundPending.delete(old);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  private stopMv(): void {
    const old = this.mvVideo;
    if (!old) return;
    this.mvVideo = null;
    this.soundPending.delete(old);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  /** 第七状态：装上古早关机动画，进度条走完 → 黑屏安全关机提示 → 贴纸，60s 后整条叙事重置。 */
  private startShutdown(screen: Element): void {
    this.stopShutdown();
    if (!this.shutdownTpl) return;
    screen.innerHTML = this.shutdownTpl.innerHTML;
    const sticker = byId('sdSticker');
    if (sticker) {
      const final = NARRATOR_STATES[this.index]?.id === 'leave-humanity';
      sticker.textContent = final ? LEAVE_HUMANITY_STICKER : '自闭中，不用关心，一会就好。';
      sticker.classList.toggle('is-long', final);
    }
    this.shutdownSince = Date.now();
    this.shutdownPhase = 'closing';
    this.renderShutdown();
    this.shutdownTimer = window.setInterval(() => this.tickShutdown(), 100);
  }

  private stopShutdown(): void {
    if (this.shutdownTimer) {
      window.clearInterval(this.shutdownTimer);
      this.shutdownTimer = 0;
    }
    this.shutdownSince = 0;
    this.shutdownPhase = 'off';
  }

  private tickShutdown(): void {
    const id = NARRATOR_STATES[this.index]?.id;
    if (id !== 'state-07' && id !== 'leave-humanity') return;
    if (!this.shutdownSince) return;
    const elapsed = Date.now() - this.shutdownSince;
    if (elapsed >= SHUTDOWN_RESET_MS) {
      this.globalReset();
      return;
    }
    const phase: 'closing' | 'dark' | 'sticker' = elapsed >= SHUTDOWN_STICKER_MS
      ? 'sticker' : elapsed >= SHUTDOWN_STICKER_MS - 900 ? 'dark' : 'closing';
    if (phase !== this.shutdownPhase) {
      this.shutdownPhase = phase;
      this.render();
    }
    this.renderShutdown();
  }

  /** 把关机进度写进 Mac 屏：进度条、步骤文字、黑屏提示与贴纸的显隐。 */
  private renderShutdown(): void {
    const win = byId('sdWin');
    const bar = byId('sdBar');
    const step = byId('sdStep');
    const status = byId('sdStatus');
    const sticker = byId('sdSticker');
    if (!win || !bar || !step || !status || !sticker) return;
    const elapsed = this.shutdownSince ? Date.now() - this.shutdownSince : 0;
    const pct = Math.min(100, Math.round((elapsed / SHUTDOWN_STICKER_MS) * 100));
    win.classList.toggle('is-dark', this.shutdownPhase === 'dark' || this.shutdownPhase === 'sticker');
    win.classList.toggle('is-sticker', this.shutdownPhase === 'sticker');
    sticker.classList.toggle('is-on', this.shutdownPhase === 'sticker');
    bar.style.width = pct + '%';
    const idx = Math.min(SHUTDOWN_STEPS.length - 1,
      Math.floor((elapsed / SHUTDOWN_STICKER_MS) * SHUTDOWN_STEPS.length));
    step.textContent = SHUTDOWN_STEPS[idx];
    status.textContent = this.shutdownPhase === 'sticker'
      ? 'System halted.  ' + Math.max(0, Math.ceil((SHUTDOWN_RESET_MS - elapsed) / 1000)) + 's'
      : this.shutdownPhase === 'dark' ? 'Powering off…' : 'Shutting down…  ' + pct + '%';
  }

  /** 第六状态：本地《明天会更好》MV，从头完整播放一遍，不循环、不当背景音乐。 */
  private startMv(screen: Element): void {
    this.stopMv();
    this.mvEnded = false;
    if (!this.mvTpl) return;
    screen.innerHTML = this.mvTpl.innerHTML;
    const el = byId('macMv') as HTMLVideoElement | null;
    if (!el) return;
    this.mvVideo = el;
    el.loop = false;
    // 显式 load()：从状态五的音频队列回调里切进来时，光靠 innerHTML 偶尔不会触发资源选择
    el.load();
    el.addEventListener('ended', () => {
      if (this.mvVideo !== el) return;
      this.mvEnded = true;
      // 第六状态视频真实播完 → 自动进入第七状态关机动画
      if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
      this.render();
    });
    this.attachShutdownFade(el);
    this.playVideoWithSound(el);
  }

  /** 调试/验证：直接跳到 MV 结尾触发 ended，免等 5 分钟。 */
  debugMvEnd(): void {
    const el = this.mvVideo;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = Math.max(0, el.duration - 0.2);
      this.playVideoWithSound(el);
    } else {
      this.mvEnded = true;
      this.render();
    }
  }

  /** 调试/验证：第六状态 MV 的播放进度。 */
  mvState(): Record<string, unknown> {
    const el = this.mvVideo;
    return {
      active: this.screen === 'mv',
      sameDom: !!el && document.querySelector('.mac-screen #macMv') === el,
      src: el?.currentSrc || null,
      paused: el?.paused ?? null,
      time: el?.currentTime ?? null,
      duration: el && Number.isFinite(el.duration) ? el.duration : null,
      loop: el?.loop ?? null,
      volume: el?.volume ?? null,
      muted: el?.muted ?? null,
      ended: this.mvEnded,
    };
  }

  /** 告别曲后半段：本地副本只播 BV1Vz4y1H77a 的前 4 分 19 秒，播完进状态七。 */
  private startFarewellVideo(screen: Element): void {
    this.stopFarewellVideo();
    this.farewellVideoEnded = false;
    if (!this.farewellTpl) return;
    screen.innerHTML = this.farewellTpl.innerHTML;
    const el = byId('macFarewellVideo') as HTMLVideoElement | null;
    if (!el) return;
    this.farewellVideo = el;
    el.loop = false;
    el.load();
    el.addEventListener('ended', () => {
      if (this.farewellVideo !== el) return;
      this.farewellVideoEnded = true;
      if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
      this.render();
    });
    this.attachShutdownFade(el);
    this.playVideoWithSound(el);
  }

  private stopFarewellVideo(): void {
    const old = this.farewellVideo;
    if (!old) return;
    this.farewellVideo = null;
    this.soundPending.delete(old);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  /** 调试/验证：直接跳到告别曲视频结尾触发 ended，免等 4 分 19 秒。 */
  debugFarewellVideoEnd(): void {
    const el = this.farewellVideo;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = Math.max(0, el.duration - 0.2);
      this.playVideoWithSound(el);
    } else {
      this.farewellVideoEnded = true;
      if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
      this.render();
    }
  }

  /** 调试/验证：告别曲视频的播放进度。 */
  farewellVideoState(): Record<string, unknown> {
    const el = this.farewellVideo;
    return {
      active: this.screen === 'farewell',
      sameDom: !!el && document.querySelector('.mac-screen #macFarewellVideo') === el,
      src: el?.currentSrc || null,
      time: el?.currentTime ?? null,
      duration: el && Number.isFinite(el.duration) ? el.duration : null,
      loop: el?.loop ?? null,
      ended: this.farewellVideoEnded,
    };
  }

  /**
   * 人类简史快速看：本地视频从 1x 起播，进入 5s/10s/15s/20s 依次升到 2/4/8/16x，
   * 16x 一直播到真实 ended；播完停住末帧供「你喜欢人类吗」沿用。
   */
  private startFastHistory(screen: Element): void {
    this.stopFastHistory();
    this.fastHistoryEnded = false;
    this.fastHistoryRate = FAST_HISTORY_SPEED_STEPS[0].rate;
    if (!this.fastHistoryTpl) return;
    screen.innerHTML = this.fastHistoryTpl.innerHTML;
    const el = byId('macFastHistory') as HTMLVideoElement | null;
    if (!el) return;
    this.fastHistoryVideo = el;
    el.loop = false;
    el.playbackRate = this.fastHistoryRate;
    el.load();
    el.addEventListener('ended', () => {
      if (this.fastHistoryVideo !== el) return;
      this.fastHistoryEnded = true;
      this.stopFastHistoryTimer();
      if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
      this.render();
    });
    this.fastHistorySince = Date.now();
    this.playVideoWithSound(el);
    this.fastHistoryTimer = window.setInterval(() => this.tickFastHistory(), 100);
  }

  private tickFastHistory(): void {
    const el = this.fastHistoryVideo;
    if (!el || this.fastHistoryEnded) return;
    const elapsed = Date.now() - this.fastHistorySince;
    let rate = FAST_HISTORY_SPEED_STEPS[0].rate;
    for (const step of FAST_HISTORY_SPEED_STEPS) {
      if (elapsed >= step.atMs) rate = step.rate;
    }
    if (rate !== this.fastHistoryRate) {
      this.fastHistoryRate = rate;
      el.playbackRate = rate;
      this.render();
    }
  }

  private stopFastHistoryTimer(): void {
    if (this.fastHistoryTimer) {
      window.clearInterval(this.fastHistoryTimer);
      this.fastHistoryTimer = 0;
    }
    this.fastHistorySince = 0;
  }

  private stopFastHistory(): void {
    this.stopFastHistoryTimer();
    const old = this.fastHistoryVideo;
    if (!old) return;
    this.fastHistoryVideo = null;
    this.soundPending.delete(old);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  /** 调试/验证：读取快看视频的倍速与播放进度。 */
  fastHistoryState(): Record<string, unknown> {
    const el = this.fastHistoryVideo;
    return {
      active: this.screen === 'fasthistory',
      sameDom: !!el && document.querySelector('.mac-screen #macFastHistory') === el,
      src: el?.currentSrc || null,
      paused: el?.paused ?? null,
      muted: el?.muted ?? null,
      volume: el?.volume ?? null,
      loop: el?.loop ?? null,
      time: el?.currentTime ?? null,
      duration: el && Number.isFinite(el.duration) ? el.duration : null,
      rate: el?.playbackRate ?? null,
      expectedRate: this.fastHistoryRate,
      elapsedMs: this.fastHistorySince ? Date.now() - this.fastHistorySince : 0,
      ended: this.fastHistoryEnded,
    };
  }

  /** 调试/验证：把倍速时间轴快进到指定毫秒（验证 2/4/8/16x 分档，不必真等 20s）。 */
  debugFastHistoryAt(ms: number): void {
    if (NARRATOR_STATES[this.index]?.id !== 'human-history-fast') return;
    this.fastHistorySince = Date.now() - ms;
    this.tickFastHistory();
  }

  /** 调试/验证：免等 28s，直接把快看视频视为播完（末帧保留在 DOM）。 */
  debugFastHistoryEnd(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'human-history-fast') return;
    this.fastHistoryEnded = true;
    this.stopFastHistoryTimer();
    if (this.fastHistoryVideo) this.fastHistoryVideo.pause();
    if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
    this.render();
  }

  /** 你喜欢人类吗：录音播完后切到 B 站 BV1sLWwzWENF 前 88 秒的本地副本。 */
  private startLikeHumansVideo(screen: Element): void {
    this.stopLikeHumansVideo();
    this.likeHumansEnded = false;
    if (!this.likeHumansTpl) return;
    screen.innerHTML = this.likeHumansTpl.innerHTML;
    const el = byId('macLikeHumans') as HTMLVideoElement | null;
    if (!el) return;
    this.likeHumansVideo = el;
    el.loop = false;
    el.load();
    el.addEventListener('ended', () => {
      if (this.likeHumansVideo !== el) return;
      this.likeHumansEnded = true;
      if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
      this.render();
    });
    this.attachShutdownFade(el);
    this.playVideoWithSound(el);
  }

  private stopLikeHumansVideo(): void {
    const old = this.likeHumansVideo;
    if (!old) return;
    this.likeHumansVideo = null;
    this.soundPending.delete(old);
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  /** 调试/验证：读取「你喜欢人类吗」的录音/视频阶段与进度。 */
  likeHumansState(): Record<string, unknown> {
    const el = this.likeHumansVideo;
    return {
      id: NARRATOR_STATES[this.index]?.id ?? '',
      screen: this.screen,
      audioDone: this.likeHumansAudioDone,
      active: this.screen === 'likehumans',
      sameDom: !!el && document.querySelector('.mac-screen #macLikeHumans') === el,
      src: el?.currentSrc || null,
      paused: el?.paused ?? null,
      muted: el?.muted ?? null,
      volume: el?.volume ?? null,
      time: el?.currentTime ?? null,
      duration: el && Number.isFinite(el.duration) ? el.duration : null,
      loop: el?.loop ?? null,
      ended: this.likeHumansEnded,
    };
  }

  /** 调试/验证：免等 88s，把 B 站视频视为播完，验证进入「离开人类」。 */
  debugLikeHumansVideoEnd(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'like-humans' || !this.likeHumansAudioDone) return;
    this.likeHumansEnded = true;
    if (NARRATOR_STATES[this.index]?.exit.kind === 'videoDone') this.exitState();
    this.render();
  }

  /** 调试/验证：把接关机动画的视频挪到结尾前 ms 毫秒，检查最后 3s 渐弱。 */
  debugVideoFadeAt(ms: number): void {
    const id = NARRATOR_STATES[this.index]?.id;
    const el = id === 'state-06' ? this.mvVideo
      : id === 'farewell-video' ? this.farewellVideo
        : id === 'like-humans' ? this.likeHumansVideo : null;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    el.currentTime = Math.max(0, el.duration - ms / 1000);
    el.dispatchEvent(new Event('timeupdate'));
  }

  /** 核弹发射：古早发射控制台动画（CSS 主视觉 + 时钟文字）。 */
  private startNuke(screen: Element): void {
    this.stopNuke();
    if (!this.nukeTpl) return;
    screen.innerHTML = this.nukeTpl.innerHTML;
    this.tickNuke();
    this.nukeTimer = window.setInterval(() => this.tickNuke(), 200);
  }

  private stopNuke(): void {
    if (this.nukeTimer) {
      window.clearInterval(this.nukeTimer);
      this.nukeTimer = 0;
    }
  }

  private tickNuke(): void {
    const clock = byId('nukeClock');
    if (clock) {
      const info = this.audio.debugInfo();
      const t = typeof info.time === 'number' ? info.time : 0;
      const elapsed = NARRATOR_STATES[this.index]?.id === 'nuke-launch' && this.audio.pending > 0
        ? Math.floor(t) : 0;
      clock.textContent = 'T+' + String(elapsed).padStart(2, '0') + 's';
    }
  }

  /** 倒数三十秒：纯黑屏，屏幕上不显示任何数字；结束由录音播完触发。 */
  private startCountdown(screen: Element): void {
    if (!this.countdownTpl) return;
    screen.innerHTML = this.countdownTpl.innerHTML;
  }

  /** 时钟技术：直接铺用户提供的放映室桌面截图，不做重绘。 */
  private startClockTech(screen: Element): void {
    if (!this.clockTechTpl) return;
    screen.innerHTML = this.clockTechTpl.innerHTML;
  }

  /** 调试/验证：把倒数三十秒录音当作播完，验证直接进入「时钟技术」。 */
  debugCountdownNow(): void {
    this.debugAudioDrained();
  }

  /** 调试/验证：读取「时钟技术」截图状态。 */
  clockTechState(): Record<string, unknown> {
    const img = document.querySelector('.mac-screen .ct-shot') as HTMLImageElement | null;
    return {
      id: NARRATOR_STATES[this.index]?.id ?? '',
      screen: this.screen,
      src: img?.getAttribute('src') ?? '',
      loaded: !!img && img.complete && img.naturalWidth > 0,
    };
  }

  /** 调试/验证：读取「黄仁勋」状态的前段截图 / 后段新闻动画。 */
  huangState(): Record<string, unknown> {
    const img = document.querySelector('.mac-screen .hr-shot') as HTMLImageElement | null;
    return {
      id: NARRATOR_STATES[this.index]?.id ?? '',
      screen: this.screen,
      src: img?.getAttribute('src') ?? '',
      loaded: !!img && img.complete && img.naturalWidth > 0,
      newsSwapped: this.huangNewsSwapped,
      newsIndex: this.huangNewsIndex,
      newsCount: SEED_NEWS.length,
      newsTitle: byId('huangNewsTitle')?.textContent ?? '',
      newsKicker: byId('huangNewsKicker')?.textContent ?? '',
      newsBrowser: !!document.querySelector('.mac-screen .news-browser'),
      pageTimer: this.huangPageTimer !== 0,
      elapsedMs: this.huangNewsSwapped ? HUANG_NEWS_SWAP_MS
        : (this.huangSince ? Date.now() - this.huangSince : 0),
      needMs: NARRATOR_STATES[this.index]?.id === 'huang-renxun' ? HUANG_NEWS_SWAP_MS : 0,
    };
  }

  /** 调试/验证：免等 10s，直接切到黄仁勋新闻动画阶段。 */
  debugHuangNewsNow(): void {
    if (NARRATOR_STATES[this.index]?.id !== 'huang-renxun') return;
    this.swapToHuangNews();
  }

  /** 调试/验证：把新闻翻到指定下标并渲染，用于验证末条后循环。 */
  debugHuangNewsSeek(index: number): void {
    if (!this.huangNewsSwapped || !this.huangPageTimer) return;
    this.huangNewsIndex = ((index % SEED_NEWS.length) + SEED_NEWS.length) % SEED_NEWS.length;
    this.renderHuangNews();
  }

  /** 调试/验证：读取按钮5~7 的告别曲等待倒计时。 */
  farewellWaitState(): Record<string, unknown> {
    const st = NARRATOR_STATES[this.index];
    const need = st?.exit.kind === 'buttonSequence' ? (st.exit.farewellAfterMs ?? 0) : 0;
    return {
      id: st?.id ?? '',
      finished: this.buttonFinished,
      elapsedMs: this.farewellSince ? Date.now() - this.farewellSince : 0,
      needMs: need,
      screen: this.screen,
    };
  }

  /** 调试/验证：让按钮5~7 的 10s 无按键等待立即到期（下次时钟信号生效）。 */
  debugFarewellWaitNow(): void {
    const st = NARRATOR_STATES[this.index];
    if (st?.exit.kind === 'buttonSequence' && st.exit.farewellAfterMs && this.farewellSince) {
      this.farewellSince = Date.now() - st.exit.farewellAfterMs - 1000;
    }
  }

  /** 循环放映本地 1984 视频：始终有声（20% 音量），被自动播放策略拦下则等点击解锁。 */
  private startVideo(screen: Element, paused = false): void {
    this.stopVideo();
    this.frozen = paused;
    if (!this.videoTpl) return;
    screen.innerHTML = this.videoTpl.innerHTML;
    const el = byId('macVideo') as HTMLVideoElement | null;
    if (!el) return;
    this.video = el;
    el.loop = true;
    if (paused) { el.volume = AMBIENT_VOLUME; el.muted = false; el.pause(); return; }
    this.playVideoWithSound(el);
  }

  /** 把当前台词与状态写进 Mac 屏内的旁白窗口（仅 text 模式）。 */
  private pushLine(): void {
    if (this.screenOf(NARRATOR_STATES[this.index]) !== 'text') return;
    const line = byId('narrLine');
    const status = byId('narrStatus');
    const title = byId('narrTitle');
    const st = NARRATOR_STATES[this.index];
    const label = this.ended
      ? 'END'
      : (st?.trigger.kind === 'idle' && !this.armed ? 'WAITING' : (st?.title ?? ''));
    if (line) line.textContent = this.displayText();
    if (status) status.textContent = label;
    if (title) title.textContent = label;
  }

  private displayText(): string {
    const st = NARRATOR_STATES[this.index];
    if (st?.trigger.kind === 'idle' && !this.armed) {
      const s = this.state();
      return '等待无人条件：人脸 0 且按钮静默 '
        + Math.floor(s.idleElapsedMs / 1000) + 's / ' + Math.floor(s.needIdleMs / 1000) + 's……';
    }
    return this.currentText || '……';
  }

  /** 诊断面板：实时显示当前录音的播放状态。 */
  private renderAudioStatus(): void {
    const el = byId('narratorAudioStatus');
    if (!el) return;
    const info = this.audio.debugInfo();
    const playing = info.paused === false && info.time !== null;
    const waiting = info.waitingUnlock === true;
    const errored = !!info.error && !waiting;
    const phase = waiting ? 'waiting' : errored ? 'error' : playing ? 'playing' : 'idle';
    const label = waiting ? '等待点击解锁'
      : errored ? '出错，已用语音兜底'
      : playing ? (info.muted ? '播放中（静音）' : '播放中')
      : '空闲';

    const file = info.src ? (String(info.src).split('/').pop() ?? '—') : '—';
    const t = typeof info.time === 'number' ? info.time : 0;
    const dur = typeof info.duration === 'number' ? info.duration : 0;
    const fmt = (n: number): string => n.toFixed(1) + 's';
    const progress = dur > 0
      ? fmt(t) + ' / ' + fmt(dur) + ' · ' + Math.round((t / dur) * 100) + '%'
      : fmt(t);

    const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => (
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'
    ));

    el.dataset.phase = phase;
    el.innerHTML =
      '录音状态：<b>' + esc(label) + '</b>\n'
      + '文件 ' + esc(file)
      + ' · 队列 ' + Number(info.pending || 0) + '\n'
      + '进度 ' + esc(progress)
      + ' · 音量 ' + (typeof info.volume === 'number' ? info.volume.toFixed(2) : '—')
      + (info.muted ? '（静音）' : '')
      + '\n解锁 ' + (info.unlocked ? '是' : '否')
      + (info.fallbackUsed ? ' · 语音兜底 是' : '')
      + (errored ? '\n错误 ' + esc(String(info.error ?? '')) : '');
  }

  private render(): void {
    const st = NARRATOR_STATES[this.index];
    const textEl = byId('narratorText');
    if (textEl) textEl.textContent = this.displayText();

    const chapterEl = byId('narratorChapter');
    if (chapterEl) {
      chapterEl.textContent = this.ended
        ? '旁白结束 · 全部状态已完成'
        : (st?.title ?? '无人状态');
    }

    const gateEl = byId('narratorGate');
    if (gateEl && st) {
      if (st.trigger.kind === 'idle' && !this.armed) {
        gateEl.textContent = '人脸 ' + this.faceCount + ' · 按钮静默 ' + Math.floor(this.state().idleElapsedMs / 1000) + 's · 任一条件破坏即重置';
      } else if (st.exit.kind === 'faceHold') {
        const s = this.state();
        gateEl.textContent = '注视 ' + Math.floor(s.faceHoldElapsedMs / 1000) + 's / '
          + Math.floor(st.exit.faceNonZeroMs / 1000) + 's · 归零重新计时 · 人脸0按键：停手出怪叫/连按6次出乱按（'
          + s.mashPresses + '/' + s.mashLimit + '，本轮 ' + s.mashCount + '/' + s.mashMax + '）'
          + ' · 无信号 ' + Math.floor(s.quietElapsedMs / 1000) + '/' + Math.floor(s.needQuietMs / 1000) + 's 后重置';
      } else if (st.exit.kind === 'audioDone') {
        gateEl.textContent = (st.id === 'anti-mash'
          ? '乱按制止播放中 · 播完回到进入前的状态与进度'
          : st.id === 'idle-scream'
            ? '怪叫插曲随机播放中 · 播完继续无人放映'
            : st.id === 'state-03'
              ? 'Turbo Pascal 编程动画 · ' + (this.pascalPhase === 'run' ? '已运行成功' :
                this.pascalPhase === 'compile' ? '编译中' :
                this.pascalPhase === 'hello' ? '正在敲 Hello World' : '正在敲铺垫代码')
                + ' · 录音播完进状态四'
              : st.id === 'state-05'
                ? '《明天会更好》播放中 · 播完进 MV'
                : st.id === 'countdown-30'
                  ? '倒数三十秒 · 纯黑屏不显示数字 · 录音已播 '
                    + Math.floor(this.state().countdownElapsedMs / 1000) + 's · 播完进时钟技术'
                  : st.id === 'clock-technology' || st.id === 'abbey-road'
                    || st.id === 'lingtang-mahjong' || st.id === 'huang-renxun'
                    ? st.title.replace('插曲 · ', '')
                      + (st.id === 'clock-technology' ? ' · 按键打断进「跳到下一个作品1」'
                        : st.id === 'abbey-road' ? ' · 按键打断进「跳到下一个作品2」'
                          : st.id === 'lingtang-mahjong' ? ' · 按键打断进「跳到下一个作品3」'
                            : ' · 按键打断进「跳到下一个作品4」')
                      + ' · 播完进「继续下一个作品'
                      + (st.id === 'clock-technology' ? '1' : st.id === 'abbey-road' ? '2'
                        : st.id === 'lingtang-mahjong' ? '3' : '4') + '」'
                    : st.id.startsWith('jump-to-next-work-')
                      ? st.title.replace('插曲 · ', '') + ' · 画面保持 · 录音不可打断 · 播完跳过「继续」进下一画面'
                      : st.id.startsWith('next-work-')
                        ? st.title.replace('插曲 · ', '') + ' · 画面保持 · 录音不可打断 · 播完进下一状态'
                        : '随机旁白播放中 · 播完进入下一状态') + ' · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'idle') {
        const s = this.state();
        gateEl.textContent = '无人 ' + Math.floor(s.exitIdleElapsedMs / 1000) + 's / '
          + Math.floor(s.needExitIdleMs / 1000) + 's · 人脸或按钮会重置 · 到期回状态一';
      } else if (st.exit.kind === 'videoDone') {
        gateEl.textContent = st.id === 'human-history-fast'
          ? (this.fastHistoryEnded
            ? '人类简史已播完 · 末帧保持 · 正在进入「你喜欢人类吗」'
            : '人类简史快速看 · 当前 ' + this.fastHistoryRate + 'x · 每 5s 翻倍到 16x · 播完进「你喜欢人类吗」')
          : st.id === 'like-humans'
            ? (this.likeHumansAudioDone
              ? (this.likeHumansEnded
                ? 'B 站视频已播完 · 正在进入「离开人类」'
                : 'B 站视频播放中 · 只播前 1 分 28 秒 · 播完进「离开人类」')
              : '「你喜欢人类吗」录音播放中 · 保持快看末帧 · 播完切 B 站视频')
            : st.id === 'farewell-video'
              ? (this.farewellVideoEnded
                ? '告别曲视频已播完 · 正在进入关机动画'
                : '告别曲视频播放中 · 只播前 4 分 19 秒 · 播完进第七状态')
              : (this.mvEnded
                ? '《明天会更好》MV 已播完 · 正在进入关机动画'
                : '《明天会更好》MV 完整播放中 · 不循环 · 播完进入第七状态');
      } else if (st.exit.kind === 'reset') {
        const s = this.state();
        gateEl.textContent = (st.id === 'leave-humanity' ? '离开人类 · 关机动画' : '关机动画')
          + ' · 无语音 · '
          + (s.shutdownPhase === 'sticker' ? '贴纸已贴上' : s.shutdownPhase === 'dark' ? '黑屏中' : '进度条中')
          + ' · ' + Math.floor(s.shutdownElapsedMs / 1000) + '/' + Math.floor(s.needShutdownMs / 1000)
          + 's 后重置 · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'audioThenVideoLoop') {
        const s = this.state();
        const label = st.id === 'button-1' ? '按钮1' : st.id === 'button-2' ? '按钮2' : '按钮3';
        const nextLabel = st.id === 'button-1' ? '按钮2' : st.id === 'button-2' ? '按钮3' : '按钮4';
        gateEl.textContent = (this.buttonLooped
          ? label + ' 录音已播完 · Mac 屏循环状态一视频（状态未变）'
          : s.buttonLocked
            ? label + ' 录音前 5s 不可打断 · ' + Math.floor(s.buttonElapsedMs / 1000)
              + '/' + Math.floor(s.needButtonLockMs / 1000) + 's'
            : label + ' 录音播放中 · 再按一次进入' + nextLabel)
          + ' · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'buttonSequence') {
        const s = this.state();
        const label = st.id.replace('button-', '按钮');
        gateEl.textContent = (this.buttonFinished
          ? (st.exit.farewellAfterMs
            ? label + ' 已播完 · 心电图保持 · ' + Math.floor(s.farewellElapsedMs / 1000)
              + '/' + Math.floor(s.needFarewellMs / 1000) + 's 没按键进告别曲'
            : label + ' 已播完 · 心电图保持 · 按键进下一状态')
          : (s.needInterruptTailMs > 0
            ? label + ' 录音仅最后 ' + Math.floor(s.needInterruptTailMs / 1000) + 's 可打断 · 剩 '
              + (s.audioRemainingMs === null ? '—' : Math.ceil(s.audioRemainingMs / 1000)) + 's'
            : label + ' 录音不可打断 · 必须播完整'))
          + ' · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'presenceAsk') {
        const s = this.state();
        gateEl.textContent = '来自「' + (this.presenceOrigin || '—') + '」· '
          + (this.presenceAudioDone
            ? '回应窗口 ' + Math.floor(s.presenceWindowElapsedMs / 1000) + '/'
              + Math.floor(s.needPresenceWindowMs / 1000) + 's'
            : '等待录音播完')
          + ' · 人脸非零 ' + Math.floor(s.presenceFaceElapsedMs / 1000) + '/'
          + Math.floor(s.needPresenceFaceMs / 1000) + 's'
          + ' · 队列 ' + this.audio.pending;
      } else if (st.id === 'continue-telling' || st.id === 'start-telling') {
        gateEl.textContent = (st.id === 'continue-telling'
          ? '继续讲述 · 播完回「' + (this.presenceTellingFrom || '—') + '」重新开始'
          : '开始讲述 · 播完进「时钟技术」')
          + ' · 录音不可打断 · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'manual') {
        gateEl.textContent = st.id === 'human-history'
          ? '人类简史 · 画面/音频/规则待补 · 队列 ' + this.audio.pending
          : '待定义 · 等待下一段规则 · 队列 ' + this.audio.pending;
      } else if (st.exit.kind === 'gate') {
        const gate = st.exit.gate;
        gateEl.textContent =
          '按钮 ' + Math.min(this.presses, gate.buttonCount) + '/' + gate.buttonCount +
          ' · 人脸 ' + (this.faceSeen ? '已' : '未') +
          ' · 整分 ' + (this.minuteSeen ? '已' : '未') +
          ' · 队列 ' + this.audio.pending;
      }
    }

    if (gateEl && this.deferredExit) {
      gateEl.textContent = '音频播完后切换状态 · ' + gateEl.textContent;
    }
    if (gateEl && this.audio.waitingForUnlock) {
      gateEl.textContent = '点击页面播放录音 · ' + gateEl.textContent;
    }
    if (this.audioHint) {
      this.audioHint.hidden = !this.audio.waitingForUnlock && this.soundPending.size === 0;
    }

    const soundBtn = byId('narratorSound') as HTMLButtonElement | null;
    if (soundBtn) {
      soundBtn.textContent = this.audio.isUnlocked ? '声音已开' : '开启声音';
      soundBtn.disabled = this.audio.isUnlocked;
    }
    this.pushLine();
  }
}
