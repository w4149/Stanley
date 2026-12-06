// 验证扩展模块框架：主页面发布三路信号快照，独立模块页只读订阅。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from './browser.mjs';

const CHROME = findBrowser();
const PORT = 9336;
const MAIN = 'http://127.0.0.1:5177/';
const MODULE = 'http://127.0.0.1:5177/modules/coming-soon.html?id=games';
const profile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'verify-modules-profile-' + process.pid,
);

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  '--use-fake-ui-for-media-stream',
  MAIN,
], { stdio: 'ignore' });

const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

async function connect(wsUrl) {
  const { WebSocket } = globalThis;
  const cdp = new WebSocket(wsUrl);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  let id = 0;
  const pending = new Map();
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id;
    pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  return { cdp, send, evaluate };
}

let mainCdp;
let moduleCdp;
try {
  let mainWs = '';
  for (let i = 0; i < 40; i++) {
    let tabs = [];
    try { tabs = await get('/json'); } catch { /* 等待浏览器就绪 */ }
    mainWs = tabs.find((t) => t.type === 'page' && t.url === MAIN)?.webSocketDebuggerUrl ?? '';
    if (mainWs) break;
    await sleep(300);
  }
  if (!mainWs) throw new Error('未找到主页面调试目标');

  const main = await connect(mainWs);
  mainCdp = main.cdp;
  await sleep(1200);

  // 通过调试协议新建模块标签页（无头模式下多 URL 启动参数不可靠）
  await main.send('Target.createTarget', { url: MODULE });

  let moduleWs = '';
  for (let i = 0; i < 40; i++) {
    let tabs = [];
    try { tabs = await get('/json'); } catch { /* 等待 */ }
    moduleWs = tabs.find((t) => t.type === 'page' && t.url.includes('coming-soon.html'))?.webSocketDebuggerUrl ?? '';
    if (moduleWs) break;
    await sleep(300);
  }
  if (!moduleWs) throw new Error('未找到模块页调试目标');

  const mod = await connect(moduleWs);
  moduleCdp = mod.cdp;
  await sleep(1500);

  const moduleTitle = await mod.evaluate('document.title');
  const moduleName = await mod.evaluate("document.getElementById('modName').textContent");
  const moduleId = await mod.evaluate('window.__MODULE_DEBUG.id()');
  const apiKeys = await mod.evaluate("Object.keys(window.__MODULE_DEBUG).join('|')");

  // 主页面注入人脸数 3，模块页应只读收到
  await main.evaluate('window.__SIGNAL_DEBUG.injectFaces(3)');
  await sleep(600);
  const faceText = await mod.evaluate("document.getElementById('pvFace').textContent");
  const snapped = await mod.evaluate('window.__MODULE_DEBUG.snapshot().face.count');
  const mainFace = await main.evaluate("document.getElementById('faceCount').textContent");

  // 模块页没有发布接口：快照里的按键次数保持 0
  const pressInModule = await mod.evaluate('window.__MODULE_DEBUG.snapshot().button.count');
  const storageKey = await mod.evaluate("Object.keys(localStorage).filter(k=>k.includes('signals')).join('|')");

  console.log('MODULE_TITLE', moduleTitle);
  console.log('MODULE_NAME', moduleName);
  console.log('MODULE_ID', moduleId);
  console.log('MODULE_API', apiKeys);
  console.log('MAIN_FACE', mainFace);
  console.log('MODULE_FACE_TEXT', faceText);
  console.log('MODULE_SNAPSHOT_FACE', snapped);
  console.log('MODULE_SNAPSHOT_PRESS', pressInModule);
  console.log('STORAGE_KEY', storageKey);

  const ok = String(moduleTitle).includes('敬请期待')
    && moduleName === '时间巴普洛夫'
    && moduleId === 'games'
    && apiKeys === 'id|snapshot'
    && mainFace === '3' && faceText === '3 人' && snapped === 3
    && pressInModule === 0
    && storageKey.includes('snapshot');
  console.log('RESULT', ok ? 'PASS' : 'FAIL');
  process.exitCode = ok ? 0 : 1;
} catch (e) {
  console.error('ERROR', e.message);
  process.exitCode = 1;
} finally {
  try { mainCdp?.close(); } catch { /* 忽略 */ }
  try { moduleCdp?.close(); } catch { /* 忽略 */ }
  try { chrome.kill(); } catch { /* 忽略 */ }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* 忽略 */ }
}
