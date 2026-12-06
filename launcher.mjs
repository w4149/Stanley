// 一键启动器：拉起 Vite 本地服务并打开浏览器。
// 由 启动接收页.bat 调用，也可 `node launcher.mjs` 直接运行。
import { spawn, execFileSync } from 'node:child_process';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBrowser } from './tools/browser.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(ROOT, 'web');
const VITE = path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js');
const PORT = 5177;
const URL = `http://127.0.0.1:${PORT}/`;

function portOpen() {
  return new Promise((resolve) => {
    const s = createConnection(PORT, '127.0.0.1');
    s.on('connect', () => { s.end(); resolve(true); });
    s.on('error', () => resolve(false));
    s.setTimeout(600, () => { s.destroy(); resolve(false); });
  });
}

async function waitPort(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await portOpen()) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function openBrowser() {
  const url = URL;
  // 旁白录音需要「无用户操作也能出声」。Chrome/Edge 默认拦截有声自动播放，
  // 只有带 --autoplay-policy=no-user-gesture-required 启动才真正自动播。
  // 用独立 profile 保证这是一个新进程（否则已开着的浏览器会吞掉参数）。
  try {
    const browser = findBrowser();
    const profile = path.join(ROOT, '.workbuddy', 'autoplay-profile');
    const child = spawn(browser, [
      '--autoplay-policy=no-user-gesture-required',
      '--no-first-run',
      '--no-default-browser-check',
      '--new-window',
      `--user-data-dir=${profile}`,
      url,
    ], { stdio: 'ignore', detached: true });
    // detached 让浏览器脱离父进程控制台；否则父 Node 退出时会把窗口一起关掉（表现为闪退）。
    child.unref();
    // 短暂等待，让浏览器完成进程启动后再让启动器收尾。
    await new Promise((r) => setTimeout(r, 1200));
    return;
  } catch { /* 没找到 Chrome/Edge 时退回系统默认浏览器 */ }

  if (process.platform === 'win32') {
    try { execFileSync('cmd', ['/c', 'start', '', url], { stdio: 'ignore' }); } catch { /* 忽略 */ }
  } else if (process.platform === 'darwin') {
    try { execFileSync('open', [url], { stdio: 'ignore' }); } catch { /* 忽略 */ }
  } else {
    try { execFileSync('xdg-open', [url], { stdio: 'ignore' }); } catch { /* 忽略 */ }
  }
}

async function main() {
  console.log('');
  console.log('  Button + Face receiver');
  console.log('  Local server: ' + URL);
  console.log('  Keep this window OPEN while using the page.');
  console.log('');

  let viteChild = null;
  if (await portOpen()) {
    // 服务已在跑：仍然要保持本脚本存活。若这里直接 return 退出，
    // 浏览器作为子进程会被一起带走（表现为窗口一闪就没）。
    console.log('  Server already running. Opening browser...');
  } else {
    console.log('  Starting Vite...');
    viteChild = spawn(process.execPath, [VITE, '--host', '127.0.0.1', '--port', String(PORT)], {
      cwd: WEB,
      stdio: 'inherit',
    });
    viteChild.on('error', (err) => {
      console.error('  Failed to start Vite:', err.message);
    });

    const up = await waitPort(20000);
    if (!up) {
      console.error('  ERROR: server did not start within 20s.');
      viteChild.kill();
      process.exitCode = 1;
      return;
    }
    console.log('  Server is up.');
  }

  await openBrowser();

  // 关键：启动器必须一直存活，否则刚打开的浏览器会被父进程退出一起关掉。
  console.log('  Receiver running. Close this window to stop.');
  const shutdown = () => {
    if (viteChild) { try { viteChild.kill(); } catch { /* 忽略 */ } }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  if (viteChild) viteChild.on('exit', () => process.exit(0));
  await new Promise(() => { /* 永久挂起，保持浏览器存活 */ });
}

main();
