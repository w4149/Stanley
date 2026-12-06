/**
 * Mac 放映室：在房间中央的 1984 Mac 屏幕里播放本地视频。
 * 待机（无人操作）时以固定 20% 小音量自动播放并循环；用户操作视频后手动接管，
 * 一段时间无操作再回到待机循环。不发布任何主体信号。
 */

import { mountRoomScene } from './roomScene';

// 共用房间场景只维护一份（roomScene.ts），这里把放映室的 Mac 屏幕内容注入进去。
const screenTemplate = document.getElementById('screenTemplate') as HTMLTemplateElement | null;
if (!screenTemplate) throw new Error('missing element #screenTemplate');
mountRoomScene(screenTemplate.innerHTML);

const IDLE_MS = 15000;
const AMBIENT_VOLUME = 0.2;
type Mode = 'ambient' | 'manual';

const video = document.getElementById('macVideo') as HTMLVideoElement | null;
const meta = document.getElementById('videoMeta');
const modeLabel = document.getElementById('videoMode');

let mode: Mode = 'ambient';
let idleTimer: number | undefined;
// 程序自己设置音量/静音也会触发 volumechange，短暂屏蔽以免误判为用户操作。
let suppressVolumeEvent = false;
let suppressTimer: number | undefined;

function suppressVolumeChanges(ms = 200): void {
  suppressVolumeEvent = true;
  window.clearTimeout(suppressTimer);
  suppressTimer = window.setTimeout(() => { suppressVolumeEvent = false; }, ms);
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function playAmbient(): void {
  if (!video || mode !== 'ambient') return;
  // 先静音启动以绕过浏览器自动播放限制，播放起来后再恢复到 20% 音量。
  void video.play().then(() => {
    if (mode !== 'ambient' || !video) return;
    suppressVolumeChanges();
    video.muted = false;
  }).catch(() => { /* 被浏览器拦截时等 canplay 再试 */ });
}

function startAmbient(): void {
  if (!video) return;
  mode = 'ambient';
  document.body.dataset.videoMode = 'ambient';
  suppressVolumeChanges();
  video.autoplay = true;
  video.loop = true;
  video.volume = AMBIENT_VOLUME;
  video.muted = true;
  if (modeLabel) {
    modeLabel.textContent = '无人操作 · 20% 小音量循环播放中（点击画面可调整音量）';
  }
  window.clearTimeout(idleTimer);
  playAmbient();
}

function takeOver(): void {
  if (!video) return;
  const wasAmbient = mode === 'ambient';
  mode = 'manual';
  document.body.dataset.videoMode = 'manual';
  video.loop = false;
  // 从待机进入手动时保持可听状态；若自动播放仍被拦截，这里解除静音。
  if (wasAmbient) {
    if (video.volume === 0) video.volume = AMBIENT_VOLUME;
    video.muted = false;
  }
  window.clearTimeout(idleTimer);
  if (modeLabel) {
    modeLabel.textContent = '手动接管 · 音量由你控制，15 秒无操作后恢复 20% 循环';
  }
  idleTimer = window.setTimeout(startAmbient, IDLE_MS);
}

if (video) {
  const updateMeta = () => {
    if (!meta || !Number.isFinite(video.duration)) return;
    const duration = formatDuration(video.duration);
    meta.textContent = `1984 年乔布斯展示第一台 Mac · 本地视频${duration ? ` · ${duration}` : ''}`;
  };
  video.addEventListener('loadedmetadata', updateMeta);
  // 模块脚本是 defer 加载，metadata 可能早于监听器就绪。
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) updateMeta();
  video.addEventListener('canplay', () => {
    if (mode === 'ambient') playAmbient();
  });
  // 部分浏览器会在有声自动播放被拦截时暂停；退回静音循环并等一次点击再恢复 20%。
  video.addEventListener('pause', () => {
    if (mode !== 'ambient' || !video || video.muted) return;
    suppressVolumeChanges();
    video.muted = true;
    void video.play().catch(() => { /* 静音循环兜底 */ });
    if (modeLabel) {
      modeLabel.textContent = '浏览器拦截有声自动播放 · 点击页面开启 20% 声音';
    }
  });
  video.addEventListener('error', () => {
    if (meta) meta.textContent = '视频加载失败，请检查 /modules/1984-mac.mp4。';
  });
  for (const eventName of ['pointerdown', 'click', 'keydown', 'wheel']) {
    video.addEventListener(eventName, takeOver, { passive: true });
  }
  // 只看待机状态下的音量变化；手动状态下用户主动点静音按钮要被尊重。
  video.addEventListener('volumechange', () => {
    if (suppressVolumeEvent) return;
    if (mode === 'ambient') takeOver();
  });
  // 真实点击（含从主页面点进来的后续交互）可恢复被浏览器拦截的 20% 小音量循环。
  document.addEventListener('click', () => {
    if (mode !== 'ambient' || !video || !video.muted) return;
    suppressVolumeChanges();
    video.volume = AMBIENT_VOLUME;
    video.muted = false;
    void video.play().catch(() => { /* 仍被拦截时保持静音循环 */ });
    if (modeLabel) {
      modeLabel.textContent = '无人操作 · 20% 小音量循环播放中（点击画面可调整音量）';
    }
  }, { passive: true });
  startAmbient();
}

// 供验证脚本切换/检查状态，避免测试等待 15 秒空闲计时。
(window as unknown as { __VIDEO_ROOM: unknown }).__VIDEO_ROOM = {
  get mode() { return mode; },
  enterIdle: startAmbient,
  takeOver,
};

const fireBox = document.getElementById('fireBox');
const door = document.getElementById('fireBoxDoor');
fireBox?.addEventListener('click', () => door?.classList.toggle('open'));
