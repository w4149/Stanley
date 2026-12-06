/**
 * 时间巴普洛夫 → 数秒小天才（独立模块游戏）
 * 首屏为「时间巴普洛夫」，文字语音说「搞错了」后自动切到「数秒小天才」。
 * 玩法：拍一下开始，凭时间感再拍一下；命中 9.5–10.5s 窗口即分享一个秘密作为奖励。
 * 输入：点击 Mac 屏幕 / 空格键；同时只读订阅 ESP32 按键（button.count 变化）。
 * Mac 屏幕上不显示按钮，只用古早 MacWrite 风格的窗口列出每一次的用时。
 */
import { subscribeSignals } from './client';
import { mountRoomScene } from './roomScene';

// 共用房间场景只维护一份（roomScene.ts），这里把本模块的 Mac 屏幕内容注入进去。
const screenTemplate = document.getElementById('screenTemplate') as HTMLTemplateElement | null;
if (!screenTemplate) throw new Error('missing element #screenTemplate');
mountRoomScene(screenTemplate.innerHTML);

const LO = 9.5;
const HI = 10.5;
const TARGET = 10;
const TIMEOUT = 30;
const COOLDOWN = 1200;
const DEBOUNCE = 40;
const LOCK = 200;

/** 占位秘密列表：替换这里即可换成正式文案。 */
const SECRETS: string[] = [
  '真正的时间感，不在秒表上，而在你屏住呼吸的那一瞬。',
  '你以为过了十秒，其实只过了七秒——紧张会让时间变慢。',
  '专注的时候，大脑会把无关的声音悄悄调低。',
  '每一次「差一点」，都在训练你对节奏的直觉。',
  '秘密不是被藏起来的，是没人愿意等它浮上来。',
  '能准确数出十秒的人，往往也擅长等待合适的时机。',
  '这个装置没有存储器，你的每一次命中只留在你自己的记忆里。',
  '下一次，试着不看任何东西，只听自己的呼吸数到十。',
];

type Phase = 'idle' | 'running' | 'cooldown';
type Result = 'hit' | 'early' | 'late' | 'timeout';
type Lap = { t: number; type: Result };

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing element #' + id);
  return el;
};

const title = document.title;
const isFirstPage = title.includes('巴普洛夫');
$('gameTitle').textContent = title;

/**
 * 首屏「时间巴普洛夫」：文字语音说搞错了，然后把黄色贴纸贴到 Mac 标题上，
 * 贴纸遮住「Time Pavlov · 时间巴普洛夫」并露出手写体「数秒小天才」，贴好后才换页。
 * B 页加载时贴纸已经贴好，所以切换看起来就是贴上了这张贴纸。
 */
const sticker = $('pavlovSticker');
if (isFirstPage) {
  $('intro').hidden = false;
  $('introVoice').textContent = '搞错了。其实这不是时间巴普洛夫——接下来才是真正要玩的：数秒小天才。';
  window.setTimeout(() => {
    $('intro').hidden = true;
    sticker.classList.add('sticking');
    window.setTimeout(() => {
      window.location.replace('./pavlov-b.html');
    }, 620);
  }, 2500);
} else {
  sticker.classList.add('stuck');
}

let phase: Phase = 'idle';
let t0 = 0;
let cooldownUntil = 0;
let lastEdge = -1e9;
let lockUntil = 0;
let attempts = 0;
let hits = 0;
let lastSecret = -1;
let lastBtnCount: number | null = null;
let lastSource = '';
let laps: Lap[] = [];

function voice(text: string): void {
  $('voiceText').textContent = '【语音】' + text;
}

function setStatus(text: string, kind: string): void {
  $('status').className = 'status' + (kind ? ' ' + kind : '');
  $('statusText').textContent = text;
}

function setHint(text: string): void {
  $('lapHint').textContent = text;
}

function renderStats(): void {
  $('mAttempts').textContent = String(attempts);
  $('mHits').textContent = String(hits);
  $('mRate').textContent = attempts ? (100 * hits / attempts).toFixed(1) + '%' : '—';
}

/** 古早程序里的计时记录：只列最近 5 次，每一行是「序号 / 用时 / 判定」。 */
function renderLaps(): void {
  const list = $('lapList');
  const shown = laps.slice(-5);
  const label: Record<Result, string> = { hit: 'HIT', early: 'EARLY', late: 'LATE', timeout: 'TIME OUT' };
  list.innerHTML = shown.map((lap, i) => {
    const no = String(laps.length - shown.length + i + 1).padStart(2, '0');
    const time = lap.type === 'timeout' ? '≥30.00s' : lap.t.toFixed(2) + 's';
    return '<div class="lap-row' + (lap.type === 'hit' ? ' hit' : '') + '">'
      + '<span>' + no + '</span><span>' + time + '</span><span>' + label[lap.type] + '</span></div>';
  }).join('');
  list.scrollTop = list.scrollHeight;
}

function setLive(text: string): void {
  $('lapLive').textContent = text;
}

function toIdle(): void {
  phase = 'idle';
  setStatus('待机 · 等待第一拍', '');
  setHint('READY · CLICK SCREEN / SPACE / ESP32');
  setLive('');
  voice('来，先拍一下，开始计时。');
}

function start(now: number): void {
  phase = 'running';
  t0 = now;
  lockUntil = now + LOCK;
  setStatus('计时中 · 随时可以拍第二下', 'run');
  setHint('RUNNING · WAIT ~10s');
  setLive('');
  $('result').className = 'result';
  $('rTime').textContent = '—';
  $('rErr').textContent = '—';
  $('rJudge').textContent = '计时中';
  $('reward').hidden = true;
  voice('计时开始。等你觉得大概十秒，再拍一下。');
}

function pickSecret(): string {
  if (SECRETS.length === 0) return '（暂无秘密文案）';
  let i = Math.floor(Math.random() * SECRETS.length);
  if (SECRETS.length > 1 && i === lastSecret) i = (i + 1) % SECRETS.length;
  lastSecret = i;
  return SECRETS[i];
}

function finish(t: number, type: Result): void {
  const now = performance.now();
  phase = 'cooldown';
  cooldownUntil = now + COOLDOWN;
  setHint('DONE · RECORD SAVED');
  setLive('');
  laps.push({ t, type });
  renderLaps();

  const win = type === 'hit';
  const statusText: Record<Result, string> = {
    hit: '命中 · 奖励已解锁',
    early: '太早 · 未命中',
    late: '太晚 · 未命中',
    timeout: '30 秒无第二拍 · 复位',
  };
  const judgeText: Record<Result, string> = {
    hit: '命中 · 秘密 ×1',
    early: '太早 · 未命中',
    late: '太晚 · 未命中',
    timeout: '超时 · 复位',
  };
  setStatus(statusText[type], win ? 'hit' : '');
  $('result').className = 'result ' + (win ? 'win' : 'fail');
  $('rTime').textContent = type === 'timeout' ? '≥ 30.00 s' : t.toFixed(2) + ' s';
  $('rErr').textContent = type === 'timeout' ? '—'
    : (t - TARGET >= 0 ? '+' : '') + (t - TARGET).toFixed(2);
  $('rJudge').textContent = judgeText[type];
  $('cueNote').textContent = '输入来源：' + (lastSource || '页面');

  attempts++;
  if (win) {
    hits++;
    const secret = pickSecret();
    $('secretText').textContent = secret;
    $('reward').hidden = false;
    voice('对了！这次很准。奖励你一个秘密：' + secret);
  } else {
    $('reward').hidden = true;
    const lines: Record<Result, string> = {
      hit: '',
      early: '太早了。别急，再在心里数一遍。',
      late: '太晚了。十秒其实没有想象中那么长。',
      timeout: '三十秒过去了，我们重新开始吧。',
    };
    voice(lines[type]);
  }
  renderStats();
}

function press(source: string): void {
  const now = performance.now();
  if (now - lastEdge < DEBOUNCE) return;
  lastEdge = now;
  lastSource = source;
  if (phase === 'cooldown') {
    if (now >= cooldownUntil) toIdle();
    return;
  }
  if (phase === 'idle') {
    start(now);
    return;
  }
  if (now < lockUntil) {
    voice('刚才那下是回弹，不算数。');
    return;
  }
  const t = (now - t0) / 1000;
  if (t > TIMEOUT) {
    finish(TIMEOUT, 'timeout');
    return;
  }
  finish(t, t >= LO && t <= HI ? 'hit' : t < LO ? 'early' : 'late');
}

function initGame(): void {
  // 点击 Mac 屏幕本身即可拍击；屏幕上没有可见按钮。
  const screen = document.querySelector('.mac-screen') as HTMLElement | null;
  if (screen) {
    screen.addEventListener('pointerdown', (e: PointerEvent) => {
      e.preventDefault();
      press('屏幕');
    });
  }
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      press('键盘');
    }
  });
  const guide = $('swGuide') as HTMLInputElement;
  guide.addEventListener('change', () => {
    if (!guide.checked) setLive('');
  });

  $('btnReset').addEventListener('click', () => {
    attempts = 0;
    hits = 0;
    lastSecret = -1;
    laps = [];
    renderLaps();
    $('reward').hidden = true;
    renderStats();
    toIdle();
  });

  // ESP32 按键：只读订阅三路信号快照，count 增加即为一次按下
  subscribeSignals((s) => {
    const c = s.button.count;
    if (lastBtnCount === null) {
      lastBtnCount = c;
      return;
    }
    if (c > lastBtnCount) {
      lastBtnCount = c;
      press('ESP32');
    } else if (c < lastBtnCount) {
      lastBtnCount = c; // 主页面刷新导致计数重置，只更新基线
    }
  });

  const loop = (now: number): void => {
    if (phase === 'running') {
      const e = (now - t0) / 1000;
      if (guide.checked) setLive(e.toFixed(2) + ' s');
      if (e > TIMEOUT) finish(TIMEOUT, 'timeout');
    } else if (phase === 'cooldown' && now >= cooldownUntil) {
      toIdle();
    }
    window.requestAnimationFrame(loop);
  };

  renderStats();
  renderLaps();
  toIdle();
  window.requestAnimationFrame(loop);
}

initGame();

/** 墙上的消防栓箱：点击门开合（纯装饰，不参与游戏信号） */
(function initFireBox(): void {
  const door = document.getElementById('fireBoxDoor');
  if (door) door.addEventListener('click', () => door.classList.toggle('open'));
})();

// 验证入口
(window as unknown as Record<string, unknown>).__PAVLOV_DEBUG = {
  mode: () => isFirstPage ? 'intro' : 'game',
  phase: () => phase,
  press: (source = 'debug') => press(source),
  force: (t: number, type: Result) => finish(t, type),
  state: () => ({
    attempts,
    hits,
    laps: laps.length,
    phase,
    secret: $('secretText').textContent,
    voice: $('voiceText').textContent,
  }),
};
