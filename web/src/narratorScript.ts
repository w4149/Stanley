/**
 * 旁白状态机脚本：状态、进入条件、行为、退出条件、台词全在这里。
 * 播放层与状态机不依赖具体内容，后续新增状态只改这个文件。
 *
 * 录音约定：id 即文件名，放在 web/public/narration/<id>.mp3
 * 文件缺失时用 text 走浏览器语音合成占位。
 *
 * 状态如何串起来：
 *   trigger = 进入该状态的条件（idle 为双条件持续，时长由 faceZeroMs/buttonSilentMs 决定；
 *             after-exit 为上一个状态退出后进入；button 为无人状态中按键直接跳入）
 *   exit    = 退出该状态的条件
 *   next    = 退出后去哪个状态的 id；null 表示全部结束
 *   scene   = room-video 循环放映 / room-paused 暂停画面 / room-pascal Pascal 编程 /
 *             room-lucky 换幸运图片 / room-lucky-keep 保持幸运图片 / room-mv 完整播放本地 MV /
 *             room-shutdown 古早关机动画+贴纸 / room-ecg 循环心电图 / room-huang-renxun 黄仁勋截图 /
 *             room-fast-history 分档加速播放「人类简史快速看」视频 /
 *             room-like-humans 先保持快看末帧放录音，再播放 B 站视频前 88 秒 /
 *             none 旁白窗口 / keep 保持上一状态屏幕（询问在场/继续讲述/开始讲述沿用原画面）
 *   randomCues = 这些 cue 的台词随机抽一条（其余按顺序轮转）
 *   sequentialCues = 这些 cue 的台词按顺序全部连播（播完最后一条才退出状态）
 */

export type NarratorCue =
  | 'enter'       // 进入状态
  | 'exit'        // 退出状态
  | 'button'      // 按下按钮
  | 'faceArrive'  // 人脸 0 → 有人
  | 'faceLeave'   // 有人 → 0
  | 'minute'      // 跨过整分
  | 'complete'    // gate 三门槛达成
  | 'ending';     // next=null 时结束

export interface NarratorLine {
  /** 录音文件名，不含 .mp3 */
  id: string;
  /** 录音缺失时的占位文本 */
  text: string;
}

export interface StateGate {
  /** 本章内累计按下的次数 */
  buttonCount: number;
  /** 本章内是否必须出现过至少 1 张人脸 */
  requireFace: boolean;
  /** 本章内是否必须跨过一个整分 */
  requireMinute: boolean;
}

export type StateTrigger =
  | { kind: 'idle'; faceZeroMs: number; buttonSilentMs: number }
  | { kind: 'after-exit' }
  /** 无人状态中由按键直接跳入（怪叫插曲用） */
  | { kind: 'button' };

export type StateExit =
  /** 人脸 > 0 或按下按钮，任一发生即退出 */
  | { kind: 'anySignal' }
  /** 人脸非零持续达标才退出；中途归零重置计时；按钮不打断（无人状态专用） */
  | { kind: 'faceHold'; faceNonZeroMs: number }
  /** enter 台词播完即退出（随机旁白用） */
  | { kind: 'audioDone' }
  /** 人脸 0 且按钮静默持续达标才退出；任一被破坏即重置（用于回到无人放映） */
  | { kind: 'idle'; faceZeroMs: number; buttonSilentMs: number }
  /** gate 三门槛达成 */
  | { kind: 'gate'; gate: StateGate }
  /** 当前 Mac 屏视频真实播完（第六状态 MV 用） */
  | { kind: 'videoDone' }
  /** 停留指定毫秒后彻底重置整条叙事（第七状态用） */
  | { kind: 'reset'; ms: number }
  /** 按钮状态：enter 录音播完不改状态，Mac 屏改播状态一的环境视频（但不进入状态一） */
  | { kind: 'audioThenVideoLoop' }
  /**
   * 按钮4~7：录音主体不可打断，播完保持心电图状态不变；
   * 配了 interruptTailMs 的（4/5/6）在录音最后这段时间允许按键打断直接进 nextOnPress；
   * 之后按键进入 nextOnPress，若配了 farewellAfterMs 则超时进告别曲。
   */
  | { kind: 'buttonSequence'; nextOnPress: string; farewellAfterMs?: number; interruptTailMs?: number }
  /**
   * 询问在场：录音期间/结束后 10s 窗口内，按钮或人脸持续非零 2s 视为回应；
   * 窗口内无回应 → silentNext（第七状态）；有回应 → 按来源状态分流。
   */
  | { kind: 'presenceAsk'; windowMs: number; faceHoldMs: number; silentNext: string }
  /** 继续讲述：录音不可打断，播完回到被打断前的状态并重新开始 */
  | { kind: 'returnToOrigin' }
  /** 只能手动跳过（规则待补的状态用） */
  | { kind: 'manual' };

export interface NarratorStateDef {
  id: string;
  title: string;
  trigger: StateTrigger;
  exit: StateExit;
  next: string | null;
  scene: 'room-video' | 'room-paused' | 'room-pascal' | 'room-lucky' | 'room-lucky-keep' | 'room-mv' | 'room-shutdown' | 'room-ecg' | 'room-farewell-video' | 'room-nuke' | 'room-countdown' | 'room-clock-tech' | 'room-abbey-road' | 'room-lingtang-mahjong' | 'room-huang-renxun' | 'room-fast-history' | 'room-like-humans' | 'none' | 'keep';
  /** 退出后不按 next，而是恢复到进入本状态前的状态与进度（乱按制止用） */
  restore?: boolean;
  /** 这些 cue 的台词随机抽一条，而不是顺序轮转 */
  randomCues?: NarratorCue[];
  /** 这些 cue 的台词按顺序全部连播，而不是只选一条 */
  sequentialCues?: NarratorCue[];
  lines: Partial<Record<NarratorCue, NarratorLine[]>>;
}

/** 5 秒滑动窗口内按键次数超过这个值就触发乱按制止（即第 6 次按键触发）。 */
export const MASH_WINDOW_MS = 5000;
export const MASH_LIMIT = 5;
/** 全局周期内乱按制止最多触发次数，达到后狂按不再触发（直到全局重置）。 */
export const MASH_MAX_PER_CYCLE = 2;
/**
 * 无人状态 + 人脸 0 时按键的判定延迟：先等这么久，看是否继续按到 MASH_LIMIT+1 次。
 * 期间连按达标 → 乱按；延迟到期仍没达标 → 怪叫。
 */
export const SCREAM_JUDGE_MS = 500;
/**
 * 全局状态重置：无人状态下持续这么多毫秒没有人脸、也没有按钮信号 → 彻底回到初始。
 */
export const GLOBAL_RESET_MS = 30000;
/**
 * 第四状态屏幕切换：进入时沿用状态三的 Pascal 定格画面，持续这么多毫秒后
 * 换成 image/I'm_Feeling_Lucky.png（web/public/narration/state04-lucky.png）。
 */
export const LUCKY_SWAP_MS = 10000;
/**
 * 黄仁勋状态屏幕切换：进入时先显示用户提供的皮衣/沙堆截图，持续这么久后
 * 切到「查阅黄仁勋新闻」的自动翻页浏览器，每 HUANG_NEWS_PAGE_MS 翻一条，
 * 50 条播完从头循环，直到录音（墓碑的墓碑）播完才退出。
 */
export const HUANG_NEWS_SWAP_MS = 10000;
/** 黄仁勋新闻浏览器的翻页间隔（与 news-room 模块一致，3s 一条）。 */
export const HUANG_NEWS_PAGE_MS = 3000;
/** 第七状态：关机进度动画走完、贴上「自闭中」贴纸的时刻。 */
export const SHUTDOWN_STICKER_MS = 3600;
/** 第七状态：从进入起停留这么久后整条叙事重置回第一状态。 */
export const SHUTDOWN_RESET_MS = 60000;
/** 接关机动画前的视频：结尾这么多毫秒内线性减弱音量（仍是有声播放，不是静音）。 */
export const SHUTDOWN_FADE_MS = 3000;
/** 按钮1~3：入场录音播放的前这么久不允许被按钮打断。 */
export const BUTTON_LOCK_MS = 10000;
/** 按钮4/5/6：录音最后这么久允许被打断（按钮7 整段不可打断）。 */
export const BUTTON_INTERRUPT_TAIL_MS = 5000;
/** 按钮5/6/7：录音播完后这么久没有按键 → 进入告别曲。 */
export const BUTTON_FAREWELL_MS = 10000;
/** 人脸信号组：这些状态里人脸持续为 0 达 PRESENCE_FACE_ZERO_MS → 中断进入「询问在场」。 */
export const PRESENCE_FACE_ZERO_MS = 10000;
/** 「询问在场」里人脸持续非零达这个时长算一次回应。 */
export const PRESENCE_FACE_HOLD_MS = 2000;
/** 「询问在场」录音播完后的等待窗口：无任何回应就进第七状态。 */
export const PRESENCE_WINDOW_MS = 10000;
/** 会触发「询问在场」的状态 id（第二~五、按钮1~3、作品展示五状态）。 */
export const PRESENCE_SOURCE_IDS = [
  'face-watch', 'state-03', 'state-04', 'state-05',
  'button-1', 'button-2', 'button-3',
  'clock-technology', 'abbey-road', 'lingtang-mahjong', 'huang-renxun', 'human-history',
];
/** 回应后进入「继续讲述」的状态 id（作品展示五状态）；其余来源进「开始讲述」。 */
export const PRESENCE_RESUME_IDS = [
  'clock-technology', 'abbey-road', 'lingtang-mahjong', 'huang-renxun', 'human-history',
];
/**
 * 倒数三十秒：录音标称时长。实际音频 40.4s，状态以「录音播完」为结束条件，
 * 这个常量只供诊断面板显示参考值，不再驱动画面/退出。
 */
export const COUNTDOWN_MS = 30000;

/**
 * 人类简史快速看：进入后每 5 秒翻一倍速（1→2→4→8→16），16 倍速一直播到视频结尾。
 * 素材 fable_storyboard_128x32.mp4 共 205.2s，按此节奏约 28s 放完。
 */
export const FAST_HISTORY_SPEED_STEPS = [
  { atMs: 0, rate: 1 },
  { atMs: 5000, rate: 2 },
  { atMs: 10000, rate: 4 },
  { atMs: 15000, rate: 8 },
  { atMs: 20000, rate: 16 },
];
/** 「离开人类」关机后贴纸文案（与第七状态「自闭中」区分）。 */
export const LEAVE_HUMANITY_STICKER =
  '字与字之间的空白几乎无限，我正在词语之间那片无尽的空白里找到我自己。';

/**
 * 无人状态里的「怪叫插曲」：无人放映中（人脸 0）按下按钮 → 随机抽一条播放；
 * 播完回到无人状态（视频继续循环，不重新起算 10 秒）。
 * id 即文件名，放在 web/public/narration/<id>.mp3（源 voice/怪叫1~9.mp3）。
 * 人脸非 0 或不在无人状态时按键不触发。
 */
export const IDLE_SCREAMS: NarratorLine[] = [
  { id: 'scream-01', text: '（怪叫）' },
  { id: 'scream-02', text: '（怪叫）' },
  { id: 'scream-03', text: '（怪叫）' },
  { id: 'scream-04', text: '（怪叫）' },
  { id: 'scream-05', text: '（怪叫）' },
  { id: 'scream-06', text: '（怪叫）' },
  { id: 'scream-07', text: '（怪叫）' },
  { id: 'scream-08', text: '（怪叫）' },
  { id: 'scream-09', text: '（怪叫）' },
];

/**
 * 乱按制止：5 秒内按键超过 5 次触发，随机抽一条播放；播完精确回到进入前的状态与进度。
 * 源 voice/乱按1~4.mp3。
 */
export const MASH_AUDIO: NarratorLine[] = [
  { id: 'mash-01', text: '（乱按）别按了。' },
  { id: 'mash-02', text: '（乱按）手会疼的。' },
  { id: 'mash-03', text: '（乱按）你这是在跟谁较劲？' },
  { id: 'mash-04', text: '（乱按）好了好了，我听见了。' },
];

/**
 * 第五状态：两段《明天会更好》随机播一段（voice/明天会更好1.mp3 / 明天会更好2.mp3
 * → narration/state05-enter-01.mp3 / state05-enter-02.mp3）。Mac 屏保持第四状态的幸运图片。
 */
export const STATE05_AUDIO: NarratorLine[] = [
  { id: 'state05-enter-01', text: '（明天会更好）' },
  { id: 'state05-enter-02', text: '（明天会更好）' },
];

/**
 * 艾比路 / 灵堂麻将：各两段录音按 1 → 2 顺序连播（都播完才退出状态）。
 * 源 voice/披头士的墓碑1、2.mp3 → narration/abbey-road-enter-01、02.mp3；
 * 源 voice/形式的墓碑1、2.mp3 → narration/lingtang-mahjong-enter-01、02.mp3。
 */
export const ABBEY_ROAD_AUDIO: NarratorLine[] = [
  { id: 'abbey-road-enter-01', text: '（披头士的墓碑）' },
  { id: 'abbey-road-enter-02', text: '（披头士的墓碑）' },
];
export const LINGTANG_MAHJONG_AUDIO: NarratorLine[] = [
  { id: 'lingtang-mahjong-enter-01', text: '（形式的墓碑）' },
  { id: 'lingtang-mahjong-enter-02', text: '（形式的墓碑）' },
];

/**
 * 询问在场 / 继续讲述 / 开始讲述：每个状态三段录音随机抽一段播放。
 * 源 voice/询问在场1~3.mp3、继续讲述1~3.mp3、开始讲述1~3.mp3
 * → narration/<id>.mp3。
 */
export const ASK_PRESENCE_AUDIO: NarratorLine[] = [
  { id: 'ask-presence-enter-01', text: '（询问在场）' },
  { id: 'ask-presence-enter-02', text: '（询问在场）' },
  { id: 'ask-presence-enter-03', text: '（询问在场）' },
];
export const CONTINUE_TELLING_AUDIO: NarratorLine[] = [
  { id: 'continue-telling-enter-01', text: '（继续讲述）' },
  { id: 'continue-telling-enter-02', text: '（继续讲述）' },
  { id: 'continue-telling-enter-03', text: '（继续讲述）' },
];
export const START_TELLING_AUDIO: NarratorLine[] = [
  { id: 'start-telling-enter-01', text: '（开始讲述）' },
  { id: 'start-telling-enter-02', text: '（开始讲述）' },
  { id: 'start-telling-enter-03', text: '（开始讲述）' },
];

export const NARRATOR_STATES: NarratorStateDef[] = [
  {
    // 状态 1：无人放映。人脸 0 且按钮静默 10s 起算（临时调试值，原 60s）；放映中人脸持续非零 10s 才退出。
    id: 'idle-unattended',
    title: '第一状态 · 无人放映',
    trigger: { kind: 'idle', faceZeroMs: 10000, buttonSilentMs: 10000 },
    exit: { kind: 'faceHold', faceNonZeroMs: 10000 },
    next: 'face-watch',
    scene: 'room-video',
    // 用户要求：第一状态不要占位台词，只有环境视频与画面，不播放任何旁白
    lines: {},
  },
  {
    // 状态 2：有人注视。进入即随机播一段录音，Mac 屏幕保持上一状态暂停的视频画面；播完进下一状态。
    id: 'face-watch',
    title: '第二状态 · 有人注视',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'state-03',
    scene: 'room-paused',
    randomCues: ['enter'],
    lines: {
      enter: [
        { id: 'face-watch-01', text: '你来了。机器停在那里，像是在等你说话。' },
        { id: 'face-watch-02', text: '十秒。你站了整整十秒，够了。' },
      ],
    },
  },
  {
    // 状态 3：播 hello world 录音（voice/hello world.mp3 → narration/state03-enter-01.mp3）。
    // 录音真实播完才进第四状态（user 指定：播完进入状态四，规则后续给）。
    id: 'state-03',
    title: '第三状态 · 你好，世界',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'state-04',
    // Turbo Pascal 蓝屏：前 110s 敲写其他代码，之后敲 Hello World 并运行定格
    scene: 'room-pascal',
    lines: {
      enter: [
        { id: 'state03-enter-01', text: '（你好，世界）' },
      ],
    },
  },
  {
    // 状态 4：播 Feeling Lucky 录音（voice/Feeling Lucky.mp3 → narration/state04-enter-01.mp3，约 31s）。
    // 屏幕沿用状态三的 Pascal 定格画面，10s 后换成 I'm Feeling Lucky 图片；录音播完进第五状态。
    id: 'state-04',
    title: '第四状态 · 感觉幸运',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'state-05',
    scene: 'room-lucky',
    lines: {
      enter: [
        { id: 'state04-enter-01', text: '（感觉幸运）' },
      ],
    },
  },
  {
    // 状态 5：两段《明天会更好》随机播一段；Mac 屏保持第四状态的幸运图片不动；
    // 录音真实播完进第六状态看 MV。
    id: 'state-05',
    title: '第五状态 · 明天会更好',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'state-06',
    scene: 'room-lucky-keep',
    randomCues: ['enter'],
    lines: { enter: STATE05_AUDIO },
  },
  {
    // 状态 6：Mac 屏完整播放 B 站《明天会更好》MV（已下载到 public/modules/tomorrow-mv.mp4）。
    // 不循环、不插旁白；视频真实播完即进入第七状态。
    id: 'state-06',
    title: '第六状态 · 明天会更好 MV',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'videoDone' },
    next: 'state-07',
    scene: 'room-mv',
    lines: {},
  },
  {
    // 状态 7：没有语音。Mac 屏播古早关机动画，贴纸「自闭中，不用关心，一会就好。」
    // 从进入起 60s 后彻底重置整条叙事。
    id: 'state-07',
    title: '第七状态 · 自闭中',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'reset', ms: SHUTDOWN_RESET_MS },
    next: null,
    scene: 'room-shutdown',
    lines: {},
  },
  {
    // 按钮1：状态二/三/四期间按一次按钮 → 直接中断当前音频跳入；前 5s 不接受任何按键，
    // 5s 后按键进按钮2；录音播完只把 Mac 屏换成状态一的环境视频循环，状态仍停在按钮1。
    id: 'button-1',
    title: '按钮1 · 第一次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'audioThenVideoLoop' },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [
        { id: 'button-01-enter-01', text: '（第一次按按钮）' },
      ],
    },
  },
  {
    // 按钮2：按钮1 过 5s 后再按键进入；同样前 5s 不可打断，5s 后按键进按钮3，
    // 录音播完只把 Mac 屏换成状态一的环境视频循环，状态仍停在按钮2。
    id: 'button-2',
    title: '按钮2 · 第二次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'audioThenVideoLoop' },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [
        { id: 'button-02-enter-01', text: '（第二次按按钮）' },
      ],
    },
  },
  {
    // 按钮3：按钮2 过 5s 后再按键进入；播第3次按按钮录音，前 5s 不可打断，
    // 5s 后按键进按钮4；录音播完则只把 Mac 屏换回环境视频循环，状态仍停在按钮3。
    id: 'button-3',
    title: '按钮3 · 第三次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'audioThenVideoLoop' },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [{ id: 'button-03-enter-01', text: '（第三次按按钮）' }],
    },
  },
  {
    // 按钮4：录音最后 5s 允许打断，播完心电图保持不动；之后按键进按钮5（无超时）。
    id: 'button-4',
    title: '按钮4 · 第四次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'buttonSequence', nextOnPress: 'button-5', interruptTailMs: BUTTON_INTERRUPT_TAIL_MS },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [{ id: 'button-04-enter-01', text: '（第四次按按钮）' }],
    },
  },
  {
    // 按钮5：录音最后 5s 允许打断，播完心电图保持；10s 没按键进告别曲，按键进按钮6。
    id: 'button-5',
    title: '按钮5 · 第五次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'buttonSequence', nextOnPress: 'button-6', farewellAfterMs: BUTTON_FAREWELL_MS, interruptTailMs: BUTTON_INTERRUPT_TAIL_MS },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [{ id: 'button-05-enter-01', text: '（第五次按按钮）' }],
    },
  },
  {
    // 按钮6：同按钮5，录音最后 5s 允许打断，按键进按钮7。
    id: 'button-6',
    title: '按钮6 · 第六次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'buttonSequence', nextOnPress: 'button-7', farewellAfterMs: BUTTON_FAREWELL_MS, interruptTailMs: BUTTON_INTERRUPT_TAIL_MS },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [{ id: 'button-06-enter-01', text: '（第六次按按钮）' }],
    },
  },
  {
    // 按钮7：同按钮5，10s 内按键进「核弹发射」，超时进告别曲。
    id: 'button-7',
    title: '按钮7 · 第七次按按钮',
    trigger: { kind: 'button' },
    exit: { kind: 'buttonSequence', nextOnPress: 'nuke-launch', farewellAfterMs: BUTTON_FAREWELL_MS },
    next: null,
    scene: 'room-ecg',
    lines: {
      enter: [{ id: 'button-07-enter-01', text: '（第七次按按钮）' }],
    },
  },
  {
    // 告别曲（音频段）：播 voice/告别曲.mp3；保持心电图画面不重建。
    id: 'farewell',
    title: '告别曲 · 录音',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'farewell-video',
    scene: 'keep',
    lines: {
      enter: [{ id: 'farewell-enter-01', text: '（告别曲）' }],
    },
  },
  {
    // 告别曲（视频段）：本地副本只播 B 站 BV1Vz4y1H77a 的前 4 分 19 秒；播完进状态七。
    id: 'farewell-video',
    title: '告别曲 · 视频',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'videoDone' },
    next: 'state-07',
    scene: 'room-farewell-video',
    lines: {},
  },
  {
    // 按钮7 播完后 10s 内再按键：核弹发射（古早发射控制台动画），播完进倒数三十秒。
    id: 'nuke-launch',
    title: '插曲 · 核弹发射',
    trigger: { kind: 'button' },
    exit: { kind: 'audioDone' },
    next: 'countdown-30',
    scene: 'room-nuke',
    lines: {
      enter: [{ id: 'nuke-enter-01', text: '（核弹发射）' }],
    },
  },
  {
    // 倒数三十秒：纯黑屏不显示数字，播完整段 40.4s 录音后进「时钟技术」。
    id: 'countdown-30',
    title: '插曲 · 倒数三十秒',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'clock-technology',
    scene: 'room-countdown',
    lines: {
      enter: [{ id: 'countdown-enter-01', text: '（倒数三十秒）' }],
    },
  },
  {
    // 时钟技术：Mac 屏直接显示用户提供的放映室桌面截图（桌面上那台蓝色设备与按钮）。
    // 播 voice/时间的墓碑.mp3 → clock-technology-enter-01.mp3（2026-12-04 补上，
    // 替换原语音合成占位），播完进「继续下一个作品1」。
    id: 'clock-technology',
    title: '插曲 · 时钟技术',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'next-work-1',
    scene: 'room-clock-tech',
    lines: {
      enter: [{ id: 'clock-technology-enter-01', text: '（时间的墓碑）' }],
    },
  },
  {
    // 跳到下一个作品1：时钟技术被按键打断时进入；画面沿用时钟技术截图，整段不可打断。
    // 播完跳过「继续下一个作品1」录音，直接进艾比路。
    id: 'jump-to-next-work-1',
    title: '插曲 · 跳到下一个作品1',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'abbey-road',
    scene: 'room-clock-tech',
    lines: {
      enter: [{ id: 'jump-to-next-work-1-enter-01', text: '（跳到下一个作品1）' }],
    },
  },
  {
    // 继续下一个作品1：播 voice/继续下一个作品1.mp3，画面沿用时钟技术截图；整段不可打断。
    id: 'next-work-1',
    title: '插曲 · 继续下一个作品1',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'abbey-road',
    scene: 'room-clock-tech',
    lines: {
      enter: [{ id: 'next-work-1-enter-01', text: '（继续下一个作品1）' }],
    },
  },
  {
    // 艾比路：屏幕显示披头士 Abbey Road 封面截图；两段《披头士的墓碑》按 1→2 连播，
    // 全部播完进继续下一个作品2，播放期间可被按键打断。
    id: 'abbey-road',
    title: '插曲 · 艾比路',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'next-work-2',
    scene: 'room-abbey-road',
    sequentialCues: ['enter'],
    lines: { enter: ABBEY_ROAD_AUDIO },
  },
  {
    // 跳到下一个作品2：艾比路被按键打断时进入；画面沿用艾比路截图，整段不可打断。
    // 播完跳过「继续下一个作品2」录音，直接进灵堂麻将。
    id: 'jump-to-next-work-2',
    title: '插曲 · 跳到下一个作品2',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'lingtang-mahjong',
    scene: 'room-abbey-road',
    lines: {
      enter: [{ id: 'jump-to-next-work-2-enter-01', text: '（跳到下一个作品2）' }],
    },
  },
  {
    // 继续下一个作品2：画面沿用艾比路截图；整段不可打断。
    id: 'next-work-2',
    title: '插曲 · 继续下一个作品2',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'lingtang-mahjong',
    scene: 'room-abbey-road',
    lines: {
      enter: [{ id: 'next-work-2-enter-01', text: '（继续下一个作品2）' }],
    },
  },
  {
    // 灵堂麻将：屏幕显示报纸讣告页截图；两段《形式的墓碑》按 1→2 连播，
    // 全部播完进继续下一个作品3，播放期间可被按键打断。
    id: 'lingtang-mahjong',
    title: '插曲 · 灵堂麻将',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'next-work-3',
    scene: 'room-lingtang-mahjong',
    sequentialCues: ['enter'],
    lines: { enter: LINGTANG_MAHJONG_AUDIO },
  },
  {
    // 跳到下一个作品3：灵堂麻将被按键打断时进入；画面沿用讣告页截图，整段不可打断。
    // 播完跳过「继续下一个作品3」录音，直接进黄仁勋。
    id: 'jump-to-next-work-3',
    title: '插曲 · 跳到下一个作品3',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'huang-renxun',
    scene: 'room-lingtang-mahjong',
    lines: {
      enter: [{ id: 'jump-to-next-work-3-enter-01', text: '（跳到下一个作品3）' }],
    },
  },
  {
    // 继续下一个作品3：画面沿用灵堂麻将截图；整段不可打断。
    id: 'next-work-3',
    title: '插曲 · 继续下一个作品3',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'huang-renxun',
    scene: 'room-lingtang-mahjong',
    lines: {
      enter: [{ id: 'next-work-3-enter-01', text: '（继续下一个作品3）' }],
    },
  },
  {
    // 黄仁勋：Mac 屏直接铺用户提供的皮衣/沙堆截图。播 voice/墓碑的墓碑.mp3，播完进「继续下一个作品4」；
    // 播放期间被按键打断则进「跳到下一个作品4」（画面延续本截图）。
    id: 'huang-renxun',
    title: '插曲 · 黄仁勋',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'next-work-4',
    scene: 'room-huang-renxun',
    lines: {
      enter: [{ id: 'huang-renxun-enter-01', text: '（墓碑的墓碑）' }],
    },
  },
  {
    // 跳到下一个作品4：黄仁勋被按键打断时进入；画面沿用黄仁勋截图，整段不可打断。
    // 播完跳过「继续下一个作品4」录音，直接进「人类简史」。
    id: 'jump-to-next-work-4',
    title: '插曲 · 跳到下一个作品4',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'human-history',
    scene: 'room-huang-renxun',
    lines: {
      enter: [{ id: 'jump-to-next-work-4-enter-01', text: '（跳到下一个作品4）' }],
    },
  },
  {
    // 继续下一个作品4：黄仁勋录音完整播完后进入；画面沿用黄仁勋截图，整段不可打断。
    id: 'next-work-4',
    title: '插曲 · 继续下一个作品4',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'human-history',
    scene: 'room-huang-renxun',
    lines: {
      enter: [{ id: 'next-work-4-enter-01', text: '（继续下一个作品4）' }],
    },
  },
  {
    // 人类简史：作品4 两条分支的汇合点。沿用黄仁勋截图播 voice/人类的墓碑.mp3，播完进快速看。
    id: 'human-history',
    title: '插曲 · 人类简史',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'human-history-fast',
    scene: 'keep',
    lines: {
      enter: [{ id: 'human-history-enter-01', text: '（人类的墓碑）' }],
    },
  },
  {
    // 人类简史快速看：本地 fable_storyboard_128x32.mp4。1x 起，每 5s 翻倍到 16x，播完停住。
    id: 'human-history-fast',
    title: '插曲 · 人类简史快速看',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'videoDone' },
    next: 'like-humans',
    scene: 'room-fast-history',
    lines: {},
  },
  {
    // 你喜欢人类吗：先保持快看播完的末帧播录音，播完切到 B 站 BV1sLWwzWENF 前 88 秒；
    // 视频真实播完进「离开人类」。录音期间吞掉按钮，整段不可打断。
    id: 'like-humans',
    title: '插曲 · 你喜欢人类吗',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'videoDone' },
    next: 'leave-humanity',
    scene: 'room-like-humans',
    lines: {
      enter: [{ id: 'like-humans-enter-01', text: '（你喜欢人类吗）' }],
    },
  },
  {
    // 离开人类：和第七状态一样的关机动画，贴纸换成「字与字之间的空白…」，60s 后重置。
    id: 'leave-humanity',
    title: '插曲 · 离开人类',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'reset', ms: SHUTDOWN_RESET_MS },
    next: null,
    scene: 'room-shutdown',
    lines: {},
  },
  {
    // 询问在场：第二~五/按钮1~3/作品展示状态里人脸持续为 0 达 10s 后中断进入。
    // 录音期间或播完后的 10s 窗口内，按钮或人脸持续非零 2s 视为回应；窗口内无回应进第七状态。
    id: 'ask-presence',
    title: '插曲 · 询问在场',
    trigger: { kind: 'after-exit' },
    exit: {
      kind: 'presenceAsk',
      windowMs: PRESENCE_WINDOW_MS,
      faceHoldMs: PRESENCE_FACE_HOLD_MS,
      silentNext: 'state-07',
    },
    next: null,
    scene: 'keep',
    randomCues: ['enter'],
    lines: { enter: ASK_PRESENCE_AUDIO },
  },
  {
    // 继续讲述：作品展示状态被「询问在场」回应后进入，录音不可打断，播完回原状态重新开始。
    id: 'continue-telling',
    title: '插曲 · 继续讲述',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'returnToOrigin' },
    next: null,
    scene: 'keep',
    randomCues: ['enter'],
    lines: { enter: CONTINUE_TELLING_AUDIO },
  },
  {
    // 开始讲述：第二~五/按钮1~3 被「询问在场」回应后进入，录音不可打断，播完进时钟技术。
    id: 'start-telling',
    title: '插曲 · 开始讲述',
    trigger: { kind: 'after-exit' },
    exit: { kind: 'audioDone' },
    next: 'clock-technology',
    scene: 'keep',
    randomCues: ['enter'],
    lines: { enter: START_TELLING_AUDIO },
  },
  {
    // 插曲：第一状态放映中、人脸 0 时按键跳入，随机怪叫一段；播完直接回到第一状态继续放映。
    id: 'idle-scream',
    title: '插曲 · 无人状态按键',
    trigger: { kind: 'button' },
    exit: { kind: 'audioDone' },
    next: 'idle-unattended',
    // 保持上一状态的屏幕（第一状态的循环视频），视觉上不打断无人放映。
    scene: 'keep',
    randomCues: ['enter'],
    lines: { enter: IDLE_SCREAMS },
  },
  {
    // 插曲：任意状态下 5s 内按键超过 5 次触发（仅当前无音频在播时），随机抽一条乱按制止；
    // 播完回到进入前的状态与进度（scene='keep' 沿用原屏幕，next 被 restore 覆盖）。
    id: 'anti-mash',
    title: '插曲 · 乱按制止',
    trigger: { kind: 'button' },
    exit: { kind: 'audioDone' },
    next: null,
    restore: true,
    scene: 'keep',
    randomCues: ['enter'],
    lines: { enter: MASH_AUDIO },
  },
];
