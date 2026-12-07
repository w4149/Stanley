/**
 * Vercel Serverless Function: GET /news-search[?fresh=1]
 * 与本地 Vite 中间件共用 web/server/newsSearch.ts 的抓取与解析逻辑。
 */
import { getNewsPayload, QUERY } from '../web/server/newsSearch.js';

export default async function handler(req: any, res: any): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    const url = new URL(String(req.url || '/'), 'http://localhost');
    const payload = await getNewsPayload(url.searchParams.get('fresh') === '1');
    res.statusCode = 200;
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.statusCode = 502;
    res.end(JSON.stringify({ ok: false, query: QUERY, error: (err as Error).message }));
  }
}
