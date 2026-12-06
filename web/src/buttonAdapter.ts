export interface ButtonEvent {
  t: 'down' | 'up';
  id: number;
  ts: number;
  source: string;
}

const LINE_RE = /^P(\d{1,2})([DU])$/;

/** ESP32 WebSocket 按键接收。所有上行命令必须自带 \n；所有下行文本按 \n 拆帧。 */
export class ButtonAdapter {
  url: string;
  private ws: WebSocket | null = null;
  private buf = '';
  private lastSeen = 0;
  private readonly heartbeatMs = 3000;
  private retry = 0;
  private readonly maxRetry = 5;
  private manualClose = false;
  private hbTimer = 0;
  private retryTimer = 0;

  onEvent: (ev: ButtonEvent) => void = () => {};
  onLine: (line: string) => void = () => {};
  onStatus: (kind: string, msg: string) => void = () => {};

  constructor(url: string) {
    this.url = url;
  }

  private isSupported(): boolean {
    return typeof WebSocket !== 'undefined';
  }

  connect(): Promise<boolean> {
    if (!this.isSupported()) {
      this.onStatus('error', '浏览器不支持 WebSocket');
      return Promise.resolve(false);
    }
    this.manualClose = false;
    this.retry = 0;
    clearTimeout(this.retryTimer);
    return new Promise((resolve) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.url);
      } catch (e) {
        this.onStatus('error', '地址无效：' + (e as Error).message);
        resolve(false);
        return;
      }
      this.ws = ws;
      this.onStatus('connecting', '正在连接 ' + this.url);
      ws.onopen = () => {
        this.retry = 0;
        this.buf = '';
        this.lastSeen = Date.now();
        this.startHeartbeat();
        this.write('S\n'); // 连接后请求重报，防止丢失 U 事件
        this.onStatus('online', '已连接 · ' + this.url);
        resolve(true);
      };
      ws.onmessage = (e: MessageEvent) => {
        if (typeof e.data !== 'string') return;
        this.buf += e.data;
        if (this.buf.length > 4096) this.buf = '';
        this.drain();
      };
      ws.onerror = () => {
        const proto = (location.protocol || '').toLowerCase();
        const hint = proto === 'https:' || window.self !== window.top
          ? '当前页面运行在 https 或预览面板内，浏览器会拦截 ws:// 连接。请用系统浏览器打开 http://127.0.0.1:5177'
          : '请确认电脑与 ESP32 连同一个家里 WiFi（ESP32 静态 IP 192.168.8.50），且已用 npm run dev 启动本地服务（地址留空走代理）';
        this.onStatus('error', '连接失败：' + hint);
      };
      ws.onclose = () => {
        this.stopHeartbeat();
        if (!this.manualClose) {
          this.scheduleReconnect();
          resolve(false);
        }
      };
    });
  }

  close(): void {
    this.manualClose = true;
    clearTimeout(this.retryTimer);
    this.stopHeartbeat();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try { ws.close(); } catch { /* 忽略 */ }
    }
    this.onStatus('offline', '已断开');
  }

  write(s: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(s);
    else this.onStatus('error', '未连接，无法发送命令');
  }

  /** 调试用：模拟一次按下+松开，走与真实无线事件完全相同的 onEvent 路径。 */
  injectPress(id = 1): void {
    this.onEvent({ t: 'down', id, ts: Date.now(), source: 'simulated' });
    window.setTimeout(() => {
      this.onEvent({ t: 'up', id, ts: Date.now(), source: 'simulated' });
    }, 120);
  }

  private drain(): void {
    let nl: number;
    let line: string;
    let m: RegExpExecArray | null;
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      line = this.buf.slice(0, nl).replace(/\r$/, '').trim();
      this.buf = this.buf.slice(nl + 1);
      if (!line) continue;
      this.lastSeen = Date.now();
      m = LINE_RE.exec(line);
      if (m) {
        this.onEvent({ t: m[2] === 'D' ? 'down' : 'up', id: Number(m[1]), ts: Date.now(), source: 'wireless' });
      } else {
        this.onLine(line);
      }
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.hbTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastSeen > this.heartbeatMs) {
        this.onStatus('timeout', '心跳超时，已释放状态并重连');
        const ws = this.ws;
        this.manualClose = true;
        this.ws = null;
        if (ws) { ws.onclose = null; try { ws.close(); } catch { /* 忽略 */ } }
        this.stopHeartbeat();
        this.scheduleReconnect();
      }
    }, 500);
  }

  private stopHeartbeat(): void {
    if (this.hbTimer) { clearInterval(this.hbTimer); this.hbTimer = 0; }
  }

  private scheduleReconnect(): void {
    if (this.retry >= this.maxRetry) {
      this.onStatus('error', '重连已达上限：请确认板子通电、与电脑在同一 WiFi，并刷新页面');
      return;
    }
    const delays = [1000, 2000, 4000, 4000, 4000];
    const d = delays[Math.min(this.retry, delays.length - 1)];
    this.retry++;
    this.onStatus('retry', (d / 1000) + ' 秒后重连');
    this.retryTimer = window.setTimeout(() => void this.connect(), d);
  }
}
