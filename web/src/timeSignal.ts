/** 本机时钟信号：每秒对齐刷新，纯显示，不产生事件日志。 */
export interface TimeSnapshot {
  time: string;   // HH:MM:SS
  date: string;   // YYYY-MM-DD 周X
  ts: number;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export class TimeSignal {
  private timer = 0;
  private onTick: ((s: TimeSnapshot) => void) | null = null;

  bind(onTick: (s: TimeSnapshot) => void): void {
    this.onTick = onTick;
  }

  start(): void {
    this.stop();
    this.emit();
    this.schedule();
  }

  stop(): void {
    if (this.timer) { window.clearTimeout(this.timer); this.timer = 0; }
  }

  /** 对齐到下一个整秒再刷新，避免显示跳秒漂移。 */
  private schedule(): void {
    const delay = 1000 - (Date.now() % 1000) + 8;
    this.timer = window.setTimeout(() => {
      this.emit();
      this.schedule();
    }, delay);
  }

  private emit(): void {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const time = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 周${WEEKDAYS[d.getDay()]}`;
    this.onTick?.({ time, date, ts: d.getTime() });
  }
}
