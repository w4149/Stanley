import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import { Camera, pickExternalCamera, type CameraOption } from './camera';

interface LocalResult {
  detections: { boundingBox?: { width: number; height: number } }[];
}

const STABLE_MS = 900;
const WINDOW_MS = 900;
const MIN_BOX = 24;

/**
 * 精确人数的稳定化：短窗多数投票吃掉单帧漏检，再用持续时长门槛吃掉低头/侧身。
 * 移植自 TogetherToBeVoice 的 StableCounter，去掉 3+ 分桶，改为输出精确人数 0/1/2/3…
 */
export class StableCounter {
  private samples: { n: number; t: number }[] = [];
  private stable = 0;
  private candidate = 0;
  private candidateSince = 0;

  reset(stable: number): void {
    this.samples = [];
    this.stable = stable;
    this.candidate = stable;
    this.candidateSince = 0;
  }

  get value(): number {
    return this.stable;
  }

  push(n: number, t: number): number | null {
    this.samples.push({ n, t });
    while (this.samples.length > 0 && t - this.samples[0].t > WINDOW_MS) this.samples.shift();
    if (this.samples.length < 3) return null;

    const votes = new Map<number, number>();
    for (const s of this.samples) votes.set(s.n, (votes.get(s.n) ?? 0) + 1);
    let raw = 0;
    let best = -1;
    for (const [count, times] of votes) {
      if (times > best) {
        best = times;
        raw = count;
      }
    }

    if (raw === this.stable) {
      this.candidate = raw;
      this.candidateSince = t;
      return null;
    }
    if (raw !== this.candidate) {
      this.candidate = raw;
      this.candidateSince = t;
      return null;
    }
    if (t - this.candidateSince < STABLE_MS) return null;
    this.stable = raw;
    return raw;
  }
}

export interface FaceCountStatus {
  state: 'idle' | 'loading' | 'ready' | 'error';
  message: string;
}

/** 电脑摄像头人脸计数：本地 MediaPipe 检测，只上报稳定后的精确人数。 */
export class FaceCounter {
  private detector: FaceDetector | null = null;
  private lastTimestamp = -1;
  private timer = 0;
  private lastRaw = 0;
  private injected: number | null = null;
  private onCount: ((n: number) => void) | null = null;
  private onStatus: ((s: FaceCountStatus) => void) | null = null;
  private readonly counter = new StableCounter();
  private readonly camera: Camera;

  constructor(video: HTMLVideoElement) {
    this.camera = new Camera(video);
  }

  bind(onCount: (n: number) => void, onStatus: (s: FaceCountStatus) => void): void {
    this.onCount = onCount;
    this.onStatus = onStatus;
  }

  get count(): number {
    return this.counter.value;
  }

  /** 人脸检测用的是哪个摄像头：设备列表 / 手动选择 / 实际生效的设备。 */
  cameraDevices(): Promise<CameraOption[]> {
    return this.camera.devices();
  }

  selectCamera(deviceId: string | null): void {
    this.camera.select(deviceId);
  }

  /** 诊断面板预览：复用同一路流，attach 后开关摄像头都会自动同步。 */
  attachPreview(video: HTMLVideoElement): void {
    this.camera.attachPreview(video);
  }

  cameraInfo(): Record<string, unknown> {
    return {
      selected: this.camera.selected,
      active: this.camera.active,
      preview: !!this.camera.previewAttached,
    };
  }

  /** 纯函数：给定设备列表，挑出外接摄像头（供验证脚本断言）。 */
  pickExternal(devices: CameraOption[]): CameraOption | null {
    return pickExternalCamera(devices);
  }

  private status(state: FaceCountStatus['state'], message: string): void {
    this.onStatus?.({ state, message });
  }

  private async load(): Promise<void> {
    if (this.detector) return;
    this.status('loading', '正在加载本地人脸模型…');
    const vision = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}wasm`);
    const common = {
      runningMode: 'VIDEO' as const,
      minDetectionConfidence: 0.5,
      minSuppressionThreshold: 0.3,
    };
    const modelAssetPath = `${import.meta.env.BASE_URL}models/blaze_face_short_range.tflite`;
    try {
      this.detector = await FaceDetector.createFromOptions(vision, {
        ...common,
        baseOptions: { modelAssetPath, delegate: 'GPU' },
      });
    } catch {
      this.detector = await FaceDetector.createFromOptions(vision, {
        ...common,
        baseOptions: { modelAssetPath, delegate: 'CPU' },
      });
    }
  }

  async start(): Promise<void> {
    try {
      await this.load();
      await this.camera.start();
    } catch (e) {
      this.status('error', (e as Error)?.message || '人脸检测启动失败');
      throw e;
    }
    this.status('ready', '摄像头已开启 · 画面仅在本地处理');
    this.onCount?.(this.counter.value);
    this.schedule();
  }

  private schedule(): void {
    const interval = this.lastRaw <= 2 ? 55 : this.lastRaw <= 5 ? 75 : 100;
    this.timer = window.setTimeout(() => void this.detectFrame(), interval);
  }

  private async detectFrame(): Promise<void> {
    if (this.injected !== null) return;
    try {
      const video = this.camera.video;
      if (this.detector && video.videoWidth) {
        let ts = Math.round(performance.now());
        if (ts <= this.lastTimestamp) ts = this.lastTimestamp + 1;
        this.lastTimestamp = ts;
        const result = this.detector.detectForVideo(video, ts) as unknown as LocalResult;
        const n = result.detections.filter((d) => {
          const b = d.boundingBox;
          return b && b.width >= MIN_BOX && b.height >= MIN_BOX;
        }).length;
        this.lastRaw = n;
        const changed = this.counter.push(n, ts);
        if (changed !== null) this.onCount?.(changed);
      }
    } catch {
      // 单帧失败不影响整体，下一帧继续
    }
    this.schedule();
  }

  /** 内部验证：注入模拟人数，传 null 恢复真实检测。 */
  inject(n: number | null): void {
    this.injected = n;
    if (n === null) {
      this.counter.reset(this.counter.value);
      if (this.detector) this.schedule();
      return;
    }
    window.clearTimeout(this.timer);
    this.counter.reset(n);
    this.onCount?.(n);
  }

  stop(): void {
    window.clearTimeout(this.timer);
    this.camera.stop();
    this.detector?.close();
    this.detector = null;
    this.status('idle', '摄像头已关闭');
  }
}
