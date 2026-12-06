import fs from 'node:fs';

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/** 优先用 CHROME_BIN 指定的浏览器，否则按 Chrome → Edge 顺序探测。 */
export function findBrowser() {
  const explicit = process.env.CHROME_BIN;
  if (explicit && fs.existsSync(explicit)) return explicit;
  const hit = CANDIDATES.find((p) => fs.existsSync(p));
  if (!hit) throw new Error('未找到 Chrome 或 Edge，请安装浏览器或设置环境变量 CHROME_BIN');
  return hit;
}
