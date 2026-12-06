/** 电脑摄像头：本地人脸检测输入，同一路流可在诊断面板预览；不上传、不录制。 */
export interface CameraOption {
  deviceId: string;
  label: string;
}

const STORAGE_KEY = 'face-camera-device';
/** 标签里出现这些字样优先认为是外接摄像头。 */
const EXTERNAL_RE = /(usb|external|外接|logitech|罗技|sony|索尼|canon|佳能|nikon|尼康|dji|大疆|elgato|obs|aver|圆展|c920|c270|brio|webcam|hd pro|capture)/i;
/** 标签里出现这些字样认为是笔记本内置摄像头，不选。 */
const INTERNAL_RE = /(integrated|built[- ]?in|internal|facetime|isight|iris|前置)/i;

/** 从设备列表里挑外接摄像头；标签还没拿到（未授权）或只有内置设备时返回 null。 */
export function pickExternalCamera(devices: CameraOption[]): CameraOption | null {
  const real = devices.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  if (!real.some((d) => d.label.trim())) return null;
  const external = real.find((d) => EXTERNAL_RE.test(d.label) && !INTERNAL_RE.test(d.label));
  if (external) return external;
  const nonInternal = real.find((d) => d.label.trim() && !INTERNAL_RE.test(d.label));
  return nonInternal ?? null;
}

export class Camera {
  readonly video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private deviceId: string | null = null;
  private activeId = '';
  private preview: HTMLVideoElement | null = null;

  constructor(video: HTMLVideoElement) {
    this.video = video;
    try { this.deviceId = localStorage.getItem(STORAGE_KEY); } catch { /* 隐私模式下忽略 */ }
  }

  /**
   * 诊断面板预览：复用检测用的同一路 MediaStream，不额外打开摄像头。
   * 面板默认收起，预览元素始终在 DOM 中，开流后直接挂上去即可。
   */
  attachPreview(video: HTMLVideoElement): void {
    this.preview = video;
    if (this.stream) this.bindPreview();
    else video.srcObject = null;
  }

  private bindPreview(): void {
    if (!this.preview || !this.stream) return;
    this.preview.srcObject = this.stream;
    void this.preview.play().catch(() => undefined);
  }

  /** 当前手动选择的设备 id（null=自动优先外接）。 */
  get selected(): string | null {
    return this.deviceId;
  }

  /** 实际正在使用的设备 id。 */
  get active(): string {
    return this.activeId;
  }

  /** 诊断面板是否已挂上预览流。 */
  get previewAttached(): boolean {
    return !!this.preview?.srcObject;
  }

  /** 手动选择摄像头；传 null 恢复自动（优先外接）。 */
  select(deviceId: string | null): void {
    this.deviceId = deviceId || null;
    try {
      if (this.deviceId) localStorage.setItem(STORAGE_KEY, this.deviceId);
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* 隐私模式下忽略 */ }
  }

  /** 枚举视频输入设备；未授权时 label 为空，拿到权限后才有名字。 */
  async devices(): Promise<CameraOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'videoinput').map((d) => ({
      deviceId: d.deviceId,
      label: d.label || '',
    }));
  }

  private baseVideo(): MediaTrackConstraints {
    return { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  }

  private async open(constraints: MediaStreamConstraints): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia(constraints);
  }

  private describeError(e: unknown): Error {
    const name = (e as DOMException)?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return new Error('摄像头权限被拒绝：请在浏览器地址栏允许摄像头访问');
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return new Error('没有找到摄像头设备');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return new Error('摄像头被其他程序占用，请关闭后重试');
    }
    return new Error('摄像头启动失败：' + ((e as Error)?.message || name || '未知错误'));
  }

  async start(): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前环境不支持摄像头（需 localhost 或 HTTPS）');
    }
    try {
      let list = await this.devices();
      let chosenId = this.deviceId;
      if (!chosenId) {
        const external = pickExternalCamera(list);
        if (external) chosenId = external.deviceId;
        // 首次访问时标签还没暴露：先用默认设备换取权限，再识别外接摄像头。
        else if (list.length > 1 && list.every((d) => !d.label.trim())) {
          const probe = await this.open({ audio: false, video: this.baseVideo() });
          list = await this.devices();
          probe.getTracks().forEach((t) => t.stop());
          chosenId = pickExternalCamera(list)?.deviceId ?? null;
        }
      }
      const exact = chosenId
        ? { audio: false, video: { ...this.baseVideo(), deviceId: { exact: chosenId } } }
        : { audio: false, video: { ...this.baseVideo(), facingMode: 'user' as const } };
      try {
        this.stream = await this.open(exact);
      } catch (e) {
        // 外接设备被拔掉/占用时退回默认摄像头，不让人脸检测彻底失效。
        if (!chosenId) throw e;
        this.stream = await this.open({ audio: false, video: { ...this.baseVideo(), facingMode: 'user' as const } });
      }
    } catch (e) {
      throw this.describeError(e);
    }
    const track = this.stream.getVideoTracks()[0];
    this.activeId = track?.getSettings().deviceId || '';
    this.video.srcObject = this.stream;
    await this.video.play();
    this.bindPreview();
    if (!this.video.videoWidth) {
      await new Promise<void>((resolve) => {
        this.video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      });
    }
  }

  stop(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.activeId = '';
    this.video.srcObject = null;
    if (this.preview) this.preview.srcObject = null;
  }
}
