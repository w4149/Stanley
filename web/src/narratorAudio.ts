/**
 * 旁白播放层：录音优先，缺失则退回浏览器语音合成。
 *
 * 录音约定：web/public/narration/<line.id>.mp3
 * 浏览器自动播放限制：需要一次真实点击解锁；主页面任意点击也会自动解锁。
 * 台词按队列串行播放，避免重叠；队列过长时丢掉最旧的，防止越积越多。
 * enqueue 可传 dedupeKey：同组音频（如怪叫/乱按）同时只保留一条，避免多次触发排队。
 * 兜底超时拿到音频真实时长后顺延（+3 秒），避免长录音还没播完就被判为结束。
 */
import type { NarratorLine } from './narratorScript';

const AUDIO_BASE = '/narration/';
const MAX_QUEUE = 6;
/** 元数据未就绪时的初始兜底；拿到 duration 后按真实时长顺延 */
const PLAY_TIMEOUT_MS = 20000;
const AUDIO_TAIL_MS = 3000;

type AudioCtxCtor = new () => AudioContext;
type WindowWithAudioCtx = Window & {
  AudioContext?: AudioCtxCtor;
  webkitAudioContext?: AudioCtxCtor;
};

export class NarratorAudio {
  private unlocked = false;
  private busy = false;
  private queue: NarratorLine[] = [];
  /** 排队中的去重组：同一组（如 scream / mash）当前只允许一条在播或排队 */
  private readonly queuedGroups = new Set<string>();
  private currentGroup = '';
  private current: HTMLAudioElement | null = null;
  private lastError = '';
  private fallbackUsed = false;
  private waitingUnlock = false;
  private readonly unlockWaiters: Array<() => void> = [];
  private readonly onState: () => void;
  /** 回调带上刚播完的台词 id，状态机可区分「被中断的旧录音」与「当前状态自己的录音」。 */
  private readonly onDrained: (line?: NarratorLine) => void;
  /** 最近一次真正进入播放的台词；stop() 会清空，避免被打断的旧音频稍后误报为播完。 */
  private lastFinished: NarratorLine | null = null;
  /** 播放代次：stop() 会让在播音频立即失效，其延迟回调不再清理新状态刚开始的队列。 */
  private playToken = 0;

  constructor(onState: () => void, onDrained: (line?: NarratorLine) => void = () => {}) {
    this.onState = onState;
    this.onDrained = onDrained;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  get pending(): number {
    return this.queue.length + (this.busy ? 1 : 0);
  }

  get waitingForUnlock(): boolean {
    return this.waitingUnlock;
  }

  /** 当前录音距结束的毫秒数；语音兜底或元数据未就绪时返回 null。 */
  get remainingMs(): number | null {
    const a = this.current;
    if (!a || !Number.isFinite(a.duration) || a.ended) return null;
    return Math.max(0, (a.duration - a.currentTime) * 1000);
  }

  /** 调试/验证：把当前录音跳到距结尾 ms 毫秒处。 */
  seekToTail(ms: number): boolean {
    const a = this.current;
    if (!a || !Number.isFinite(a.duration)) return false;
    a.currentTime = Math.max(0, a.duration - ms / 1000);
    return true;
  }

  /** 调试/验证用：当前这条录音的实际播放状态。 */
  debugInfo(): Record<string, unknown> {
    const a = this.current;
    return {
      unlocked: this.unlocked,
      pending: this.pending,
      src: a?.src ?? null,
      paused: a?.paused ?? null,
      time: a?.currentTime ?? null,
      duration: a && Number.isFinite(a.duration) ? a.duration : null,
      volume: a?.volume ?? null,
      muted: a?.muted ?? null,
      error: this.lastError || a?.error?.message || null,
      fallbackUsed: this.fallbackUsed,
      waitingUnlock: this.waitingUnlock,
    };
  }

  /** 用一次静音短音解除浏览器自动播放限制。 */
  async unlock(): Promise<void> {
    if (this.unlocked) return;
    const w = window as WindowWithAudioCtx;
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (Ctor) {
      try {
        const ctx = new Ctor();
        if (ctx.state === 'suspended') await ctx.resume();
        const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch { /* 不支持则仍允许后续尝试 */ }
    }
    this.unlocked = true;
    this.onState();
    // 之前因自动播放限制被拦下的录音，在这里真正重试。
    for (const retry of this.unlockWaiters.splice(0)) retry();
  }

  /**
   * 入队。dedupeKey 非空时，同组已有音频在播/排队则直接丢弃本次请求（不排队、不打断）。
   * 怪叫、乱按都用它保证"多次触发只保留一条"。
   */
  enqueue(line: NarratorLine, dedupeKey = this.groupOf(line)): void {
    if (dedupeKey && (this.currentGroup === dedupeKey || this.queuedGroups.has(dedupeKey))) return;
    if (this.queue.length >= MAX_QUEUE) {
      const dropped = this.queue.shift();
      if (dropped) this.queuedGroups.delete(this.groupOf(dropped));
    }
    if (dedupeKey) this.queuedGroups.add(dedupeKey);
    this.queue.push(line);
    this.onState();
    void this.drain();
  }

  private groupOf(line: NarratorLine): string {
    return line.id.startsWith('scream-') ? 'scream'
      : line.id.startsWith('mash-') ? 'mash' : '';
  }

  stop(): void {
    this.playToken++;
    this.queue = [];
    this.queuedGroups.clear();
    this.lastFinished = null;
    this.currentGroup = '';
    this.lastError = '';
    this.fallbackUsed = false;
    this.waitingUnlock = false;
    this.unlockWaiters.length = 0;
    try { this.current?.pause(); } catch { /* 忽略 */ }
    this.current = null;
    try { window.speechSynthesis?.cancel(); } catch { /* 忽略 */ }
    this.busy = false;
    this.onState();
  }

  private async drain(): Promise<void> {
    if (this.busy) return;
    const line = this.queue.shift();
    if (!line) {
      this.onState();
      // 队列真正清空（含播放/兜底语音结束）时通知状态机。
      // 用微任务延后，避免 enqueue → drain 同步链里误触发下一状态的退出。
      queueMicrotask(() => this.onDrained(this.lastFinished ?? undefined));
      return;
    }
    this.busy = true;
    const token = this.playToken;
    this.lastFinished = line;
    this.currentGroup = this.groupOf(line);
    this.queuedGroups.delete(this.currentGroup);
    this.onState();
    try {
      await this.play(line);
    } finally {
      // 被打断的旧录音其兜底定时器可能稍后才 resolve：代次已变就不再收尾，
      // 否则会把新状态刚开始的录音引用/队列状态清掉。
      if (token === this.playToken) {
        this.busy = false;
        this.currentGroup = '';
        this.current = null;
        this.onState();
        void this.drain();
      }
    }
  }

  private play(line: NarratorLine): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      let timer = 0;
      let deadlineMs = PLAY_TIMEOUT_MS;
      let audio: HTMLAudioElement | null = null;
      let waiter: (() => void) | null = null;
      const clearWaiter = (): void => {
        this.waitingUnlock = false;
        if (waiter) {
          const i = this.unlockWaiters.indexOf(waiter);
          if (i >= 0) this.unlockWaiters.splice(i, 1);
          waiter = null;
        }
      };
      // 每次真正开始播放都重新计时；等待用户解锁期间不消耗兜底时间。
      const armTimer = (): void => {
        window.clearTimeout(timer);
        timer = window.setTimeout(done, deadlineMs);
      };
      const done = (): void => {
        if (settled) return;
        settled = true;
        clearWaiter();
        window.clearTimeout(timer);
        resolve();
      };
      const fallback = (reason?: unknown): void => {
        if (settled) return;
        clearWaiter();
        this.fallbackUsed = true;
        this.lastError = reason instanceof Error ? reason.message : String(reason ?? 'audio failed');
        this.speak(line, done);
      };
      const attempt = (): void => {
        clearWaiter();
        deadlineMs = PLAY_TIMEOUT_MS;
        armTimer();
        audio = new Audio(AUDIO_BASE + line.id + '.mp3');
        audio.preload = 'auto';
        this.current = audio;
        const current = audio;
        current.onended = done;
        current.onerror = () => fallback(current.error?.message || 'audio error');
        // 关键：录音可能长达 30~40 秒，固定 20 秒兜底会误判为播完、
        // 导致第二状态提前进第三状态。拿到真实时长后把兜底顺延到末尾 +3 秒。
        current.onloadedmetadata = () => {
          if (settled || this.current !== current) return;
          const duration = current.duration;
          if (Number.isFinite(duration) && duration > 0) {
            deadlineMs = Math.max(PLAY_TIMEOUT_MS, Math.ceil(duration * 1000) + AUDIO_TAIL_MS);
            armTimer();
          }
        };
        const onReject = (err: unknown): void => {
          if (settled || this.current !== current) return;
          const msg = err instanceof Error ? err.message : String(err ?? '');
          // 浏览器自动播放限制：不丢掉这句录音，等用户真实点击后重试。
          if (!this.unlocked && /interact|autoplay|NotAllowedError|user gesture/i.test(msg)) {
            current.onended = null;
            current.onerror = null;
            current.onloadedmetadata = null;
            current.pause();
            this.current = null;
            window.clearTimeout(timer);
            this.waitingUnlock = true;
            this.lastError = '等待点击后播放录音';
            waiter = () => { if (!settled) attempt(); };
            this.unlockWaiters.push(waiter);
            this.onState();
            return;
          }
          fallback(err);
        };
        try {
          const result = current.play();
          if (result && typeof result.catch === 'function') void result.catch(onReject);
        } catch (err) {
          onReject(err);
        }
      };
      this.lastError = '';
      this.fallbackUsed = false;
      attempt();
    });
  }

  private speak(line: NarratorLine, done: () => void): void {
    if (typeof SpeechSynthesisUtterance === 'undefined' || !window.speechSynthesis) {
      done();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(line.text);
      utter.lang = 'zh-CN';
      utter.rate = 0.96;
      utter.pitch = 0.82;
      const voices = window.speechSynthesis.getVoices();
      const voice =
        voices.find((v) => /^zh[-_]?cn/i.test(v.lang)) ||
        voices.find((v) => /^zh/i.test(v.lang));
      if (voice) utter.voice = voice;
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    } catch {
      done();
    }
  }
}
