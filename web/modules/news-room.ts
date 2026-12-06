/**
 * 黄仁勋新闻模块（共用房间场景，只有 Mac 屏幕内容变化）。
 * 每次打开强制抓最新：抓到实时报道就只用实时源并一直追新；抓不到才用 50 条离线保底。
 * 默认每 3 秒切换；手动操作（点击屏幕 / 键盘 / ESP32 / 列表）后暂停 15 秒再恢复。
 */
import { subscribeSignals } from './client';
import { mountRoomScene } from './roomScene';
import { SEED_NEWS } from './seedNews';

type NewsItem = {
  title: string;
  source: string;
  date: string;
  summary: string;
  domain: string;
  url: string;
};

/** 50 条离线保底快照，仅实时源抓不到时使用；实时可用时完全由实时源接管。 */

// 共用房间只注入一次，屏幕内容来自本页模板。
const screenTemplate = document.getElementById('screenTemplate') as HTMLTemplateElement | null;
if (!screenTemplate) throw new Error('missing element #screenTemplate');
mountRoomScene(screenTemplate.innerHTML);

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing element #' + id);
  return el;
};

/** 自动翻阅间隔、手动让位时长、实时搜索间隔（可用调试接口临时改写以便验证） */
const AUTO_INTERVAL_MS = 3000;
const IDLE_MS = 15000;
const SEARCH_INTERVAL_MS = 3000;
const MAX_POOL = 100;

let pool: NewsItem[] = SEED_NEWS.slice();
/** 尚未上屏的新消息：优先逐条播报，空了才回头循环 pool。 */
let fresh: NewsItem[] = SEED_NEWS.slice(1);
let current: NewsItem = SEED_NEWS[0];
let seen = new Set(SEED_NEWS.map((n) => n.url));
/** true = 实时源已接管（不再混入保底）；false = 正在用 50 条保底。 */
let liveMode = false;
let firstFetch = true;

let lastBtnCount: number | null = null;
let autoIntervalMs = AUTO_INTERVAL_MS;
let idleMs = IDLE_MS;
let autoTimer = 0;
let idleTimer = 0;
let paused = false;
let autoOff = false;
let searching = false;
let searchTimer = 0;
let lastSearchAt = 0;
let lastSearchError = '';
let liveUntil = 0;

function clipSummary(s: string, max = 56): string {
  const clean = String(s || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/[，。、；：,.!?…]+$/, '') + '…';
}

function normalize(raw: unknown): NewsItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.title !== 'string' || typeof r.url !== 'string' || !/^https?:\/\//i.test(r.url)) return null;
  let domain = typeof r.domain === 'string' ? r.domain : '';
  if (!domain) {
    try { domain = new URL(r.url).hostname.replace(/^www\./, ''); } catch { domain = 'news'; }
  }
  return {
    title: r.title.slice(0, 90),
    source: typeof r.source === 'string' && r.source ? r.source : domain,
    date: typeof r.date === 'string' && r.date ? r.date : '最新',
    summary: clipSummary(typeof r.summary === 'string' ? r.summary : r.title),
    domain,
    url: r.url,
  };
}

function paintMode(): void {
  const el = document.getElementById('newsMode');
  if (!el) return;
  if (Date.now() < liveUntil) {
    el.textContent = 'LIVE';
    el.classList.add('live');
    el.classList.remove('manual');
    return;
  }
  el.classList.remove('live');
  el.textContent = paused ? 'MANUAL' : 'AUTO';
  el.classList.toggle('manual', paused);
}

function flashLive(): void {
  liveUntil = Date.now() + 1200;
  paintMode();
  window.setTimeout(paintMode, 1250);
}

function currentIndex(): number {
  const i = pool.findIndex((n) => n.url === current.url);
  return i < 0 ? 0 : i;
}

/** 下一条：先给没看过的新消息；没有新消息时才回头循环。 */
function takeNext(): NewsItem {
  if (fresh.length) return fresh.shift() as NewsItem;
  return pool[(currentIndex() + 1) % pool.length] || current;
}

/** 安排下一次自动翻阅；自动翻页本身不触发手动让位。 */
function armAuto(delay = autoIntervalMs): void {
  window.clearTimeout(autoTimer);
  if (autoOff) return;
  autoTimer = window.setTimeout(() => {
    show(takeNext());
    armAuto();
  }, delay);
}

/** 手动操作：暂停自动翻阅，空闲 idleMs 后恢复。连续操作会重新计时。 */
function holdAuto(): void {
  if (autoOff) return;
  paused = true;
  paintMode();
  window.clearTimeout(autoTimer);
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    paused = false;
    paintMode();
    armAuto();
  }, idleMs);
}

function renderList(): void {
  // 侧栏最多列 8 条，避免实时新闻越攒越多时挤到底部
  const shown = pool.slice(0, 8);
  let html = shown.map((n, i) => {
    const title = n.title.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c] as string));
    return '<button class="news-item" type="button" data-i="' + i + '">'
      + title + '<span>' + n.source + ' · ' + n.date + '</span></button>';
  }).join('');
  if (pool.length > shown.length) {
    html += '<div class="news-list-more">… 还有 ' + (pool.length - shown.length) + ' 条</div>';
  }
  $('newsList').innerHTML = html;
}

function render(): void {
  const n = current;
  const pos = (currentIndex() + 1) + '/' + pool.length;

  $('newsKicker').textContent = pos + ' · ' + n.source + ' · ' + n.date;
  $('newsTitle').textContent = n.title;
  $('newsSummary').textContent = n.summary;
  $('newsUrl').textContent = n.domain;
  $('newsNav').textContent = '◀ 上一条　' + pos + '　下一条 ▶';

  $('currentKicker').textContent = n.source + ' · ' + n.date + ' · ' + pos;
  $('currentTitle').textContent = n.title;
  $('currentSummary').textContent = n.summary;
  const link = $('currentLink') as HTMLAnchorElement;
  link.href = n.url;
  link.textContent = '阅读原文 ↗ ' + n.domain;

  document.querySelectorAll('.news-item').forEach((el, i) => {
    el.classList.toggle('active', pool[i]?.url === n.url);
  });

  // 每次换页重新播放轻微滚入，视觉上像在翻阅
  const page = document.querySelector('.news-page') as HTMLElement | null;
  if (page) {
    page.classList.remove('turn');
    void page.offsetWidth;
    page.classList.add('turn');
  }
}

function show(n: NewsItem, live = false): void {
  current = n;
  fresh = fresh.filter((x) => x.url !== n.url);
  render();
  if (live) flashLive();
}

/** 手动跳到列表中的某一条 */
function select(i: number): void {
  holdAuto();
  const n = pool[(i + pool.length) % pool.length];
  if (n) show(n);
}

function go(delta: number): void {
  holdAuto();
  if (delta > 0) {
    show(takeNext());
  } else {
    const i = currentIndex();
    show(pool[(i - 1 + pool.length) % pool.length] || current);
  }
}

/** 合并实时搜索结果：新条目插到队首并立刻上屏，不做人工筛选。 */
function acceptFresh(items: unknown[]): number {
  const incoming: NewsItem[] = [];
  for (const raw of items) {
    const n = normalize(raw);
    if (!n || seen.has(n.url)) continue;
    seen.add(n.url);
    incoming.push(n);
  }
  if (!incoming.length) return 0;
  pool = [...incoming, ...pool].slice(0, MAX_POOL);
  fresh = [...incoming, ...fresh];
  renderList();
  show(incoming[0], true);
  armAuto();
  return incoming.length;
}

async function refreshNews(): Promise<number> {
  if (searching) return 0;
  searching = true;
  // 每次打开的第一请求强制绕过服务端缓存，抓最新；后续轮询走短缓存防限流。
  const force = firstFetch;
  firstFetch = false;
  try {
    const res = await fetch(force ? '/news-search?fresh=1' : '/news-search', { cache: 'no-store' });
    const data = await res.json() as {
      ok?: boolean; fallback?: boolean; items?: unknown[]; error?: string;
    };
    lastSearchAt = Date.now();
    if (!data.ok || !Array.isArray(data.items)) {
      lastSearchError = data.error || 'bad response';
      return 0;
    }
    if (data.fallback === true || !data.items.length) {
      // 抓不到：保持当前内容继续播放（首次打开时就是 50 条保底）
      lastSearchError = '';
      return 0;
    }
    lastSearchError = '';
    if (!liveMode) {
      // 首次抓到实时报道：实时源完全接管，不再混入任何保底条目
      const incoming = data.items.map(normalize).filter((n): n is NewsItem => !!n);
      if (!incoming.length) return 0;
      liveMode = true;
      seen = new Set(incoming.map((n) => n.url));
      pool = incoming.slice(0, MAX_POOL);
      fresh = pool.slice();
      current = pool[0];
      renderList();
      show(current, true);
      armAuto();
      return pool.length;
    }
    return acceptFresh(data.items);
  } catch (err) {
    lastSearchAt = Date.now();
    lastSearchError = (err as Error).message;
    return 0;
  } finally {
    searching = false;
  }
}

function initList(): void {
  $('newsList').addEventListener('click', (e: MouseEvent) => {
    const btn = (e.target as HTMLElement).closest('.news-item') as HTMLElement | null;
    if (btn) select(Number(btn.dataset.i));
  });
  renderList();
}

function initInput(): void {
  const screen = document.querySelector('.mac-screen') as HTMLElement | null;
  if (screen) screen.addEventListener('pointerdown', () => go(1));

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    }
  });

  // 只读订阅 ESP32 按键：每次按下翻到下一条，不发布任何信号。
  subscribeSignals((s) => {
    const c = s.button.count;
    if (lastBtnCount === null) {
      lastBtnCount = c;
      return;
    }
    if (c > lastBtnCount) {
      lastBtnCount = c;
      go(1);
    } else if (c < lastBtnCount) {
      lastBtnCount = c;
    }
  });
}

/** 消防箱门仍是共用的纯装饰交互 */
(function initFireBox(): void {
  const door = document.getElementById('fireBoxDoor');
  if (door) door.addEventListener('click', () => door.classList.toggle('open'));
})();

initList();
initInput();
render();
paintMode();
armAuto();
void refreshNews();
searchTimer = window.setInterval(() => { void refreshNews(); }, SEARCH_INTERVAL_MS);

(window as unknown as Record<string, unknown>).__NEWS_ROOM = {
  count: () => pool.length,
  index: () => currentIndex(),
  next: () => go(1),
  prev: () => go(-1),
  select: (i: number) => select(i),
  auto: () => ({ paused, off: autoOff, intervalMs: autoIntervalMs, idleMs }),
  /** 调试用：setAuto(false) 完全停掉自动翻阅；setAuto(true) 恢复。 */
  setAuto: (on: boolean) => {
    autoOff = !on;
    window.clearTimeout(autoTimer);
    window.clearTimeout(idleTimer);
    paused = !on;
    paintMode();
    if (on) armAuto();
  },
  /** 调试用：缩短间隔与空闲时长，便于验证自动循环与恢复。 */
  setTimings: (interval: number, idle = idleMs) => {
    autoIntervalMs = Math.max(50, interval);
    idleMs = Math.max(50, idle);
    if (!autoOff) armAuto();
  },
  /** 调试用：立即触发一次实时搜索，返回新增条数。 */
  refresh: () => refreshNews(),
  /** 调试用：模拟实时源送来新消息，验证「一到就上屏」。 */
  inject: (items: unknown[]) => acceptFresh(Array.isArray(items) ? items : []),
  state: () => ({
    index: currentIndex(),
    title: current.title,
    source: current.source,
    url: current.url,
    screenTitle: $('newsTitle').textContent,
    mode: Date.now() < liveUntil ? 'LIVE' : (paused ? 'MANUAL' : 'AUTO'),
    liveMode,
    pending: fresh.length,
    lastSearchAt,
    lastSearchError,
  }),
  stopSearch: () => window.clearInterval(searchTimer),
};
