// 临时效果预览：在皮衣敞开的内里贴上报纸剪报（仅运行时注入，不改正式代码）。
// 生成两张对照图：少量 / 密集。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 9358;
const profile = path.join(DIR, 'jacket-news-profile-' + process.pid);
const chrome = spawn(findBrowser(), [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  'http://127.0.0.1:5177/',
], { stdio: 'ignore' });

// 大张新闻纸：接近内部宽度，压在敞开处内里（黑色 T 恤区），不用看清内容只要质感
const sheet = (x, y, w, h, rot, seed) => {
  const body = Array.from({ length: 16 }, (_, i) => {
    const lw = w * 0.68 + ((seed * 11 + i * 7) % Math.floor(w * 0.28));
    return `<rect x="${x + w * 0.07}" y="${y + h * 0.40 + i * (h * 0.035)}" width="${lw}" height="${h * 0.010}" fill="#4c463b" opacity=".82"/>`;
  }).join('');
  const headLines = Array.from({ length: 3 }, (_, i) =>
    `<rect x="${x + w * 0.07}" y="${y + h * 0.05 + i * (h * 0.028)}" width="${w * (0.62 - i * 0.09)}" height="${h * 0.014}" fill="#d9cfb4" opacity=".9"/>`).join('');
  return `<g transform="rotate(${rot} ${x + w / 2} ${y + h / 2})">
    <rect x="${x + 1}" y="${y + 1.4}" width="${w}" height="${h}" fill="#000" opacity=".28"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ddd3b8" stroke="#9d9278" stroke-width=".45"/>
    <rect x="${x + w * 0.04}" y="${y + h * 0.025}" width="${w * 0.92}" height="${h * 0.115}" fill="#26221b"/>
    ${headLines}
    <rect x="${x + w * 0.04}" y="${y + h * 0.17}" width="${w * 0.42}" height="${h * 0.20}" fill="#5d574a"/>
    <rect x="${x + w * 0.06}" y="${y + h * 0.19}" width="${w * 0.38}" height="${h * 0.16}" fill="#827b69" opacity=".8"/>
    <rect x="${x + w * 0.50}" y="${y + h * 0.18}" width="${w * 0.42}" height="${h * 0.035}" fill="#332f27"/>
    <rect x="${x + w * 0.50}" y="${y + h * 0.235}" width="${w * 0.32}" height="${h * 0.025}" fill="#443f34"/>
    <rect x="${x + w * 0.50}" y="${y + h * 0.29}" width="${w * 0.40}" height="${h * 0.025}" fill="#443f34"/>
    ${body}
  </g>`;
};

// 严格裁切到敞开处内里（黑色 T 恤形的路径），报纸再大也不会贴到棕色外表面
const INNER = 'M70 58 L110 58 L108 200 L72 200 Z';
const wrap = (sheets) => `<defs><clipPath id="jacketInnerClip"><path d="${INNER}"/></clipPath></defs>`
  + `<g clip-path="url(#jacketInnerClip)">${sheets}<rect x="68" y="56" width="46" height="148" fill="#000" opacity=".12"/></g>`;

// A：三张大报竖向层叠，铺满整个内里
const few = wrap([
  sheet(62, 50, 54, 66, -2, 1),
  sheet(62, 108, 54, 66, 1.5, 2),
  sheet(62, 166, 54, 52, -1, 3),
].join(''));
// B：四张大报，接缝更明显
const dense = wrap([
  sheet(62, 48, 54, 58, -2.5, 1),
  sheet(62, 100, 54, 58, 2, 2),
  sheet(62, 150, 54, 58, -1.5, 3),
  sheet(62, 202, 54, 40, 1, 4),
].join(''));

try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { /* wait */ }
    if (tabs.some((t) => t.type === 'page')) break;
    await sleep(300);
  }
  const tab = tabs.find((t) => t.type === 'page');
  const { WebSocket } = globalThis;
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res) => { ws.onopen = res; });
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };
  const shot = async (name) => {
    await sleep(500);
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(DIR, name), Buffer.from(s.result.data, 'base64'));
    console.log('SHOT', name);
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(2200);
  await evaluate('window.__SIGNAL_DEBUG.narratorFreeze()');

  await shot('jacket-news-preview-full-before.png');

  const inject = (svg) => `(()=>{const s=document.querySelector('.leather-jacket svg');if(!s)return 'no-svg';s.querySelectorAll('.preview-news').forEach(n=>n.remove());const doc=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"><g class="preview-news">'+${JSON.stringify(svg)}+'</g></svg>','image/svg+xml');if(doc.querySelector('parsererror'))return 'parse-error '+doc.querySelector('parsererror').textContent.slice(0,120);const g=document.importNode(doc.documentElement.firstChild,true);s.appendChild(g);const c=g.firstChild;return 'children='+g.childNodes.length+' first='+(c?.getAttribute?.('transform')||'none')+' svgRoot='+s.getAttribute('viewBox')+' html='+g.outerHTML.slice(0,220);})()`;

  console.log('INJECT few', await evaluate(inject(few)));
  await shot('jacket-news-preview-few-full.png');

  console.log('INJECT dense', await evaluate(inject(dense)));
  await shot('jacket-news-preview-dense-full.png');

  ws.close();
} finally {
  chrome.kill();
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
