/**
 * 新闻实时搜索本地接口（供 Vite dev/preview 挂载在 /news-search）。
 * 直接从 360 新闻搜索页解析结果：标题、摘要、来源、时间、原文链接。
 * 不依赖 API key，不做人工筛选；服务端短缓存避免轮询限流。
 * ?fresh=1 强制跳过缓存（页面每次打开时抓最新）；抓取失败返回 50 条离线保底。
 */
import { SEED_NEWS } from '../modules/seedNews.js';

export type LiveNewsItem = {
  title: string;
  source: string;
  date: string;
  summary: string;
  domain: string;
  url: string;
  fetchedAt: number;
};

export const QUERY = '黄仁勋';
const UPSTREAM = 'https://news.so.com/ns?q=' + encodeURIComponent(QUERY);
const CACHE_MS = 8000;
/** 抓前 5 页（单页 10 条）；360 第 2 页起常见 data-from="wemedia"，同样是可读报道。 */
const PAGES = 5;
const MAX_ITEMS = 60;

type Cache = { at: number; items: LiveNewsItem[] } | null;
type LoadResult = { items: LiveNewsItem[]; fallback: boolean };
let cache: Cache = null;
let inflight: Promise<LoadResult> | null = null;

function decode(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&hellip;/g, '…')
    .replace(/&amp;/g, '&');
}

function clean(s: string): string {
  let text = decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  // 实时搜索摘要常把中文词用空格/半角逗号切开，做纯排版清理，不改动内容
  text = text.replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2');
  text = text.replace(/([\u4e00-\u9fa5]),([\u4e00-\u9fa5])/g, '$1，$2');
  return text;
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'news';
  }
}

/** 解析 360 新闻搜索的结果列表；每条 <li class="...res-list..." data-url="..."> */
export function parse360News(html: string): LiveNewsItem[] {
  const out: LiveNewsItem[] = [];
  const liRe = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
  let m: RegExpExecArray | null;

  while ((m = liRe.exec(html)) && out.length < MAX_ITEMS) {
    const attrs = m[1];
    const block = m[2];
    if (!/class="[^"]*res-list/i.test(attrs) || !/data-from="(news|wemedia)"/i.test(attrs)) continue;

    const urlM = attrs.match(/data-url="([^"]+)"/i);
    const titleM = block.match(/\btitle="([^"]+)"/i);
    const summaryM = block.match(/<p\b[^>]*class="[^"]*summary[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    const sourceM = block.match(/<cite\b[^>]*class="sitename"[^>]*>([\s\S]*?)<\/cite>/i);
    const timeM = block.match(/<span\b[^>]*class="[^"]*time[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    if (!urlM || !titleM) continue;

    const url = clean(urlM[1]);
    const title = clean(titleM[1]);
    if (!/^https?:\/\//i.test(url) || !title) continue;

    out.push({
      title,
      source: sourceM ? clean(sourceM[1]) : domainOf(url),
      date: timeM ? clean(timeM[1]) : '最新',
      summary: summaryM ? clean(summaryM[1]) : title,
      domain: domainOf(url),
      url,
      fetchedAt: Date.now(),
    });
  }
  return out;
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  Accept: 'text/html,application/xhtml+xml',
};

function pageUrl(pn: number): string {
  const u = new URL(UPSTREAM);
  u.searchParams.set('pn', String(pn));
  u.searchParams.set('rank', 'rank');
  u.searchParams.set('j', '0');
  u.searchParams.set('nso', '10');
  u.searchParams.set('tp', '44');
  u.searchParams.set('nc', '0');
  u.searchParams.set('src', 'page');
  return u.toString();
}

async function fetchPage(pn: number): Promise<LiveNewsItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(pageUrl(pn), { headers: HEADERS, signal: controller.signal });
    if (!res.ok) return []; // 某一页失败不影响其他页
    return parse360News(await res.text());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function load(force = false): Promise<{ items: LiveNewsItem[]; fallback: boolean }> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) {
    return { items: cache.items, fallback: false };
  }
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const pages = await Promise.all(
        Array.from({ length: PAGES }, (_, i) => fetchPage(i + 1)),
      );
      const seenUrls = new Set<string>();
      const items: LiveNewsItem[] = [];
      for (const page of pages) {
        for (const n of page) {
          if (seenUrls.has(n.url)) continue;
          seenUrls.add(n.url);
          items.push(n);
          if (items.length >= MAX_ITEMS) break;
        }
        if (items.length >= MAX_ITEMS) break;
      }
      if (!items.length) throw new Error('no news parsed');
      cache = { at: Date.now(), items };
      return { items, fallback: false };
    } catch (err) {
      if (cache) return { items: cache.items, fallback: false }; // 抖动时用上一批实时数据
      // 完全抓不到时才用 50 条离线保底，保证屏幕永远有内容
      return {
        items: SEED_NEWS.map((n) => ({ ...n, fetchedAt: 0 })),
        fallback: true,
      };
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** 统一的数据出口：本地 Vite 中间件与线上 Vercel 函数共用，避免两套解析逻辑。 */
export async function getNewsPayload(force = false): Promise<{
  ok: true;
  query: string;
  fetchedAt: number;
  fallback: boolean;
  items: LiveNewsItem[];
}> {
  const { items, fallback } = await load(force);
  return { ok: true, query: QUERY, fetchedAt: Date.now(), fallback, items };
}

/** Connect 中间件：GET /news-search[?fresh=1] -> { ok, query, fetchedAt, fallback, items } */
export async function handleNewsSearch(req: any, res: any, next?: () => void): Promise<void> {
  const url = new URL(String(req.url || '/'), 'http://localhost');
  const path = url.pathname;
  if (path !== '/' && path !== '/news-search') {
    next?.();
    return;
  }
  try {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(await getNewsPayload(url.searchParams.get('fresh') === '1')));
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ ok: false, query: QUERY, error: (err as Error).message }));
  }
}
