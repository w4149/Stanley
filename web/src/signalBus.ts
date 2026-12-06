/**
 * 三路信号的只读快照总线。
 *
 * 主体：主页面是唯一发布方；扩展模块页面只能订阅（见 modules/client.ts）。
 * 跨页面方式：localStorage 保存最新快照（后打开的页面也能拿到当前值），
 * BroadcastChannel 负责实时更新；storage 事件作为 BroadcastChannel 不可用时的兜底。
 */

export const SIGNAL_CHANNEL = 's3cam-signals';
export const SNAPSHOT_KEY = 's3cam-signals:snapshot';
export const SNAPSHOT_VERSION = 1;

export type ButtonState = 'down' | 'up';
export type FaceState = 'idle' | 'loading' | 'ready' | 'error';

export interface SignalSnapshot {
  v: number;                    // 快照结构版本
  at: number;                   // 最近一次更新时刻 Date.now()
  button: {
    state: ButtonState;
    count: number;              // 按下次数
    last: number | null;        // 最近事件时间戳
    connected: boolean;         // WS 是否在线
  };
  face: {
    count: number;              // 稳定后的人数
    state: FaceState;
    message: string;
  };
  time: {
    time: string;               // HH:MM:SS
    date: string;               // YYYY-MM-DD 周X
    ts: number;
  };
}

export function emptySnapshot(): SignalSnapshot {
  return {
    v: SNAPSHOT_VERSION,
    at: 0,
    button: { state: 'up', count: 0, last: null, connected: false },
    face: { count: 0, state: 'idle', message: '摄像头未开启' },
    time: { time: '--:--:--', date: '读取本机时钟…', ts: 0 },
  };
}

/** 主页面专用发布器。扩展模块页面不得实例化。 */
export class SignalPublisher {
  private readonly snapshot = emptySnapshot();
  private readonly channel: BroadcastChannel | null;

  constructor() {
    let ch: BroadcastChannel | null = null;
    try { ch = new BroadcastChannel(SIGNAL_CHANNEL); } catch { /* 不支持则退化为 storage 事件 */ }
    this.channel = ch;
  }

  /** 返回当前快照的副本，供内部调试读取。 */
  get current(): SignalSnapshot {
    return JSON.parse(JSON.stringify(this.snapshot)) as SignalSnapshot;
  }

  updateButton(patch: Partial<SignalSnapshot['button']>): void {
    Object.assign(this.snapshot.button, patch);
    this.flush();
  }

  updateFace(patch: Partial<SignalSnapshot['face']>): void {
    Object.assign(this.snapshot.face, patch);
    this.flush();
  }

  updateTime(patch: Partial<SignalSnapshot['time']>): void {
    Object.assign(this.snapshot.time, patch);
    this.flush();
  }

  private flush(): void {
    this.snapshot.at = Date.now();
    try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(this.snapshot)); } catch { /* 隐私模式忽略 */ }
    try { this.channel?.postMessage(this.snapshot); } catch { /* 忽略 */ }
  }
}
