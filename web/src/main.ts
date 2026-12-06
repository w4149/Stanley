import './style.css';
import { ButtonAdapter } from './buttonAdapter';
import { FaceCounter } from './faceCount';
import { TimeSignal } from './timeSignal';
import { SignalPublisher } from './signalBus';
import { MODULES } from './modules.config';
import { Narrator } from './narrator';
import type { NarratorCue } from './narratorScript';

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing element #' + id);
  return el;
};
// 走 Vite 同源反向代理，避免 Chrome 私有网络策略拦截跨网段 ws://
const DEFAULT_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/button-ws';

const button = new ButtonAdapter(DEFAULT_URL);
const faces = new FaceCounter($('video') as HTMLVideoElement);
// 诊断面板预览复用人脸检测同一路流，不额外打开摄像头
faces.attachPreview($('camPreview') as HTMLVideoElement);
const clock = new TimeSignal();
// 扩展模块只读订阅的快照总线；发布是主页面的唯一职责
const publisher = new SignalPublisher();
// 旁白：嵌在主页面，只读消费三路信号，不改采集与呈现
const narrator = new Narrator();

let pressCount = 0;
let held = false;
let firstAt: number | null = null;

// 全局重置时同步清掉采集层的按钮数据：诊断面板累计次数、首次/末次时间、快照里的 count。
// 旁白只发通知，不直接改主页面的采集状态。
function resetButtonData(): void {
  pressCount = 0;
  firstAt = null;
  $('count').textContent = '0';
  $('last').textContent = '--:--:--';
  setHeld(false);
  publisher.updateButton({ state: 'up', count: 0, last: null });
}
narrator.onGlobalReset = resetButtonData;

function stamp(ts: number): string {
  const d = new Date(ts);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
}

function setStatus(kind: string, msg: string): void {
  $('dot').className = 'dot ' + kind;
  $('status').textContent = msg;
  ($('connect') as HTMLButtonElement).disabled = kind === 'connecting' || kind === 'online';
  ($('disconnect') as HTMLButtonElement).disabled = kind === 'offline' || kind === 'connecting' || kind === 'retry';
  $('btnDot').className = 'mini-dot ' + (kind === 'online' || kind === 'retry' || kind === 'connecting' ? 'on' : kind === 'error' || kind === 'timeout' ? 'err' : '');
  publisher.updateButton({ connected: kind === 'online' || kind === 'retry' || kind === 'connecting' });
}

function setHeld(v: boolean): void {
  held = v;
  $('state').textContent = v ? '按下' : '松开';
  $('state').className = 'state' + (v ? ' down' : '');
}

function addLog(text: string, kind: string, ts?: number): void {
  const li = document.createElement('li');
  const time = document.createElement('time');
  const tag = document.createElement('span');
  const msg = document.createElement('span');
  time.textContent = stamp(ts || Date.now());
  tag.className = 'tag ' + kind;
  tag.textContent = kind === 'down' ? '按下' : kind === 'up' ? '松开' : kind === 'face' ? '人数' : '信息';
  msg.textContent = text;
  li.append(time, tag, msg);
  $('log').insertBefore(li, $('log').firstChild);
  while ($('log').children.length > 80) $('log').removeChild($('log').lastChild as ChildNode);
}

// 按键事件
button.onEvent = (ev) => {
  const tag = ev.source === 'simulated' ? '模拟 ' : '';
  if (ev.t === 'down') {
    pressCount++;
    setHeld(true);
    addLog(tag + '通道 ' + ev.id + ' 按下（第 ' + pressCount + ' 次）', 'down', ev.ts);
  } else {
    setHeld(false);
    addLog(tag + '通道 ' + ev.id + ' 松开', 'up', ev.ts);
  }
  if (firstAt === null) firstAt = ev.ts;
  $('count').textContent = String(pressCount);
  $('last').textContent = stamp(ev.ts);
  publisher.updateButton({ state: ev.t, count: pressCount, last: ev.ts });
  if (ev.t === 'down') narrator.onButton();
};
button.onLine = (line) => {
  if (line === 'HB' || line === 'WS READY') return;
  if (line === 'SYNC') addLog('状态已同步', 'info');
  else if (line === 'RESET OK') addLog('设备已复位', 'info');
  else addLog(line, 'info');
};
button.onStatus = setStatus;

let cameraRunning = false;

// 人脸事件
faces.bind(
  (n) => {
    $('faceCount').textContent = String(n);
    addLog('检测到 ' + n + ' 人', 'face');
    publisher.updateFace({ count: n });
    narrator.onFace(n);
  },
  (s) => {
    cameraRunning = s.state === 'ready';
    $('faceStatus').textContent = s.message;
    const tag = $('camPreviewTag');
    tag.textContent = cameraRunning ? '诊断预览 · 本机画面' : '预览未开启';
    tag.className = 'cam-preview-tag' + (cameraRunning ? ' on' : '');
    $('faceDot').className = 'mini-dot ' + (s.state === 'ready' ? 'on' : s.state === 'loading' ? 'warn' : s.state === 'error' ? 'err' : '');
    ($('camStart') as HTMLButtonElement).disabled = s.state === 'loading' || s.state === 'ready';
    ($('camStop') as HTMLButtonElement).disabled = s.state !== 'ready';
    publisher.updateFace({ state: s.state, message: s.message });
    if (cameraRunning) void refreshCamDevices();
  },
);

// 摄像头设备选择：默认自动优先外接（USB/罗技等），拿到权限后可手动切换并记住选择。
const camSelect = $('camDevice') as HTMLSelectElement;
async function refreshCamDevices(): Promise<void> {
  let list: Awaited<ReturnType<typeof faces.cameraDevices>> = [];
  try { list = await faces.cameraDevices(); } catch { /* 未授权时保持空列表 */ }
  const info = faces.cameraInfo();
  camSelect.replaceChildren();
  const auto = document.createElement('option');
  auto.value = '';
  auto.textContent = '自动（优先外接摄像头）';
  camSelect.appendChild(auto);
  for (const d of list) {
    const opt = document.createElement('option');
    opt.value = d.deviceId;
    opt.textContent = d.label || '未命名摄像头 ' + d.deviceId.slice(-4);
    camSelect.appendChild(opt);
  }
  camSelect.value = (info.selected as string | null) ?? '';
  const inUse = (info.active as string) || (info.selected as string) || '';
  const active = list.find((d) => d.deviceId === inUse);
  $('camDeviceLabel').textContent = '摄像头设备：'
    + (active?.label || (info.selected ? '已选设备' : '默认（优先外接）'));
}
void refreshCamDevices();
camSelect.onchange = () => {
  faces.selectCamera(camSelect.value || null);
  if (cameraRunning) {
    faces.stop();
    void faces.start().catch(() => undefined).then(() => refreshCamDevices());
  } else void refreshCamDevices();
};
($('camRefresh') as HTMLButtonElement).onclick = () => void refreshCamDevices();

// 本机时间信号：纯显示，不写日志
clock.bind((s) => {
  $('clock').textContent = s.time;
  $('clockDate').textContent = s.date;
  $('clockDot').className = 'mini-dot on';
  publisher.updateTime({ time: s.time, date: s.date, ts: s.ts });
  narrator.onTime(s.time);
});
clock.start();
narrator.start();

// 扩展模块入口：按清单渲染；删掉 web/modules/ 目录不影响这里
const moduleList = $('moduleList');
for (const m of MODULES) {
  if (!m.enabled) continue;
  const item = document.createElement(m.status === 'ready' ? 'a' : 'div');
  item.className = 'module-item' + (m.status === 'coming-soon' ? ' soon' : '');
  if (m.status === 'ready') (item as HTMLAnchorElement).href = m.path;
  const name = document.createElement('b');
  name.textContent = m.name;
  const desc = document.createElement('span');
  desc.textContent = m.desc;
  const badge = document.createElement('em');
  badge.textContent = m.status === 'ready' ? '打开 →' : '敬请期待';
  item.append(name, desc, badge);
  moduleList.appendChild(item);
}
if (!moduleList.children.length) {
  const p = document.createElement('div');
  p.className = 'privacy';
  p.textContent = '当前没有启用的扩展模块。';
  moduleList.appendChild(p);
}

// 控件
($('connect') as HTMLButtonElement).onclick = () => {
  const v = ($('url') as HTMLInputElement).value.trim();
  button.url = v || DEFAULT_URL;
  void button.connect();
};
($('disconnect') as HTMLButtonElement).onclick = () => button.close();
($('selftest') as HTMLButtonElement).onclick = () => button.write('T\n');
($('reset') as HTMLButtonElement).onclick = () => button.write('R\n');
($('btnSim') as HTMLButtonElement).onclick = () => button.injectPress();
($('clear') as HTMLButtonElement).onclick = () => { $('log').innerHTML = ''; };
($('camStart') as HTMLButtonElement).onclick = () => { void faces.start(); };
($('camStop') as HTMLButtonElement).onclick = () => faces.stop();

// 人脸模拟按钮（调试旁白状态机用）：± 改人数，注入会暂停真实检测；恢复真实回到摄像头。
// inject() 内部会触发 onCount 回调，faceCount 显示与 publisher/旁白都会同步更新。
let simFaceCount = faces.count;
function setSimFace(n: number): void {
  simFaceCount = Math.max(0, Math.min(9, n));
  faces.inject(simFaceCount);
  $('faceStatus').textContent = '模拟注入 ' + simFaceCount + ' 人（真实检测已暂停）';
  $('faceDot').className = 'mini-dot warn';
}
($('faceMinus') as HTMLButtonElement).onclick = () => setSimFace(simFaceCount - 1);
($('facePlus') as HTMLButtonElement).onclick = () => setSimFace(simFaceCount + 1);
($('faceReal') as HTMLButtonElement).onclick = () => {
  faces.inject(null);
  simFaceCount = faces.count;
  $('faceStatus').textContent = '已恢复真实检测';
  $('faceDot').className = 'mini-dot';
};

// 游客模式（G 键）：只留房间与 Mac 屏，隐藏控制条、章节状态提示与诊断面板并全屏。
// 再按 G 或 Esc 恢复；浏览器拒绝全屏时仍隐藏 UI（房间本身已铺满视口），不打断叙事。
let guestMode = false;
function setGuestMode(on: boolean): void {
  if (guestMode === on) return;
  guestMode = on;
  document.body.classList.toggle('guest-mode', on);
  if (on) {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  } else if (document.fullscreenElement) {
    void document.exitFullscreen?.().catch(() => undefined);
  }
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && guestMode && !document.fullscreenElement) {
    setGuestMode(false);
    return;
  }
  if (e.key !== 'g' && e.key !== 'G') return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  e.preventDefault();
  setGuestMode(!guestMode);
});

// 线上版没有 ESP32 硬件：用空格键模拟一次按钮按下+松开，复用与真实按键完全相同的事件通路。
// 本地版（127.0.0.1 / localhost）保持原样，仍用硬件按钮或「模拟按下」调试按钮。
const IS_ONLINE = !/^(127\.0\.0\.1|localhost|\[::1\])$/i.test(location.hostname);
if (IS_ONLINE) {
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
    e.preventDefault();
    button.injectPress();
  });
  const hint = document.getElementById('btnSimHint');
  if (hint) hint.textContent = '线上版：按空格键模拟按下（含旁白触发），等同真实按键。';
}
// 浏览器用 Esc 退出全屏时也恢复 UI，避免留下「无控制条但非全屏」的状态。
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && guestMode) setGuestMode(false);
});
($('guestModeBtn') as HTMLButtonElement).onclick = () => setGuestMode(!guestMode);

$('envinfo').textContent = '环境诊断: 协议=' + location.protocol
  + ' · 主机=' + (location.host || '(本地文件)')
  + ' · iframe=' + (window.self !== window.top)
  + ' · WebSocket=' + (typeof WebSocket);

// 内部验证入口（仅开发排障用）
(window as unknown as Record<string, unknown>).__SIGNAL_DEBUG = {
  injectFaces: (n: number | null) => faces.inject(n),
  faces: () => faces.count,
  cameraDevices: () => faces.cameraDevices(),
  cameraInfo: () => faces.cameraInfo(),
  cameraSelect: (id: string | null) => { faces.selectCamera(id); return refreshCamDevices(); },
  cameraPickExternal: (devices: { deviceId: string; label: string }[]) => faces.pickExternal(devices),
  write: (s: string) => button.write(s),
  buttonSim: () => button.injectPress(),
  pressCount: () => pressCount,
  resetButtonData,
  held: () => held,
  clock: () => $('clock').textContent,
  snapshot: () => publisher.current,
  guestMode: (on?: boolean) => { if (typeof on === 'boolean') setGuestMode(on); return guestMode; },
  narrator: () => narrator.state(),
  narratorAudio: () => narrator.audioState(),
  narratorFire: (cue: NarratorCue) => narrator.fire(cue),
  narratorPress: () => narrator.onButton(),
  narratorTime: (t: string) => narrator.onTime(t),
  narratorIdle: () => narrator.debugFastIdle(),
  narratorFaceHold: () => narrator.debugFastFaceHold(),
  narratorExitIdle: () => narrator.debugFastExitIdle(),
  narratorGlobalReset: () => narrator.debugGlobalReset(),
  narratorFastGlobalReset: () => narrator.debugFastGlobalReset(),
  narratorMashCount: (n?: number) => narrator.debugMashCount(n),
  narratorFreeze: () => narrator.debugFreezeAutoExit(),
  narratorUnfreeze: () => narrator.debugUnfreezeAutoExit(),
  narratorGoto: (id: string) => narrator.debugGoto(id),
  narratorPascal: () => narrator.pascalState(),
  narratorPascalHello: () => narrator.debugPascalHello(),
  narratorLucky: () => narrator.luckyState(),
  narratorLuckySwap: () => narrator.debugLuckySwap(),
  narratorMv: () => narrator.mvState(),
  narratorMvEnd: () => narrator.debugMvEnd(),
  narratorShutdown: () => narrator.shutdownState(),
  narratorShutdownSticker: () => narrator.debugShutdownSticker(),
  narratorShutdownReset: () => narrator.debugShutdownReset(),
  narratorButton: () => narrator.buttonState(),
  narratorButtonUnlock: () => narrator.debugButtonUnlock(),
  narratorSeekAudioTail: (ms: number) => narrator.debugSeekAudioTail(ms),
  narratorButtonDone: () => narrator.debugButtonDone(),
  narratorFarewellWait: () => narrator.farewellWaitState(),
  narratorFarewellWaitNow: () => narrator.debugFarewellWaitNow(),
  narratorFarewellVideo: () => narrator.farewellVideoState(),
  narratorFarewellVideoEnd: () => narrator.debugFarewellVideoEnd(),
  narratorFastHistory: () => narrator.fastHistoryState(),
  narratorFastHistoryAt: (ms: number) => narrator.debugFastHistoryAt(ms),
  narratorFastHistoryEnd: () => narrator.debugFastHistoryEnd(),
  narratorLikeHumans: () => narrator.likeHumansState(),
  narratorLikeHumansEnd: () => narrator.debugLikeHumansVideoEnd(),
  narratorVideoFadeAt: (ms: number) => narrator.debugVideoFadeAt(ms),
  narratorCountdownNow: () => narrator.debugCountdownNow(),
  narratorClockTech: () => narrator.clockTechState(),
  narratorHuang: () => narrator.huangState(),
  narratorHuangNewsNow: () => narrator.debugHuangNewsNow(),
  narratorHuangNewsSeek: (i: number) => narrator.debugHuangNewsSeek(i),
  narratorPresence: () => narrator.presenceState(),
  narratorPresenceZeroNow: () => narrator.debugFastPresenceZero(),
  narratorPresenceWindowNow: () => narrator.debugFastPresenceWindow(),
  narratorPresenceFaceNow: () => narrator.debugFastPresenceFace(),
  narratorGotoPresence: (origin: string) => narrator.debugGotoPresence(origin),
  narratorDrain: () => narrator.debugAudioDrained(),
  narratorDrainLine: (lineId: string) => narrator.debugAudioDrainedLine(lineId),
  narratorPickLines: (cue: NarratorCue, n: number) => narrator.debugPickLines(cue, n),
  narratorPickScreams: (n: number) => narrator.debugPickScreams(n),
  narratorPickMash: (n: number) => narrator.debugPickMash(n),
  narratorSkip: () => narrator.skip(),
  narratorUnlock: () => void narrator.unlock(),
};
