/**
 * 验证独立 HTML 状态机工具（tools/state-machine.html）：
 *  - 源码快照 39 个状态全部渲染，转移边存在；
 *  - 点击节点能查看触发/退出/台词/入边出边；
 *  - 设计模式可编辑字段，结果落到 localStorage 并反映到图上；
 *  - 搜索高亮、主题切换、适应画布可用；
 *  - 无 JS 异常。
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { findBrowser } from './browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CHROME = findBrowser();
const PORT = 9455;
const URL = pathToFileURL(path.join(DIR, 'state-machine.html')).href;
const profile = path.join(DIR, 'verify-state-machine-profile');
const shot = path.join(DIR, 'state-machine-check.png');

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, URL,
], { stdio: 'ignore' });
const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

let ws;
try {
  let tabs = [];
  for (let i = 0; i < 40; i++) {
    try { tabs = await get('/json'); } catch { /* 等待浏览器启动 */ }
    const page = tabs.find((t) => t.type === 'page' && t.url.includes('state-machine.html'));
    if (page) { ws = page.webSocketDebuggerUrl; break; }
    await sleep(300);
  }
  if (!ws) throw new Error('未找到状态机页面调试目标');

  const { WebSocket } = globalThis;
  const cdp = new WebSocket(ws);
  await new Promise((res, rej) => { cdp.onopen = res; cdp.onerror = rej; });
  let id = 0;
  const pending = new Map();
  let exceptions = 0;
  cdp.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions++;
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const n = ++id; pending.set(n, res);
    cdp.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result?.result?.value;
  };

  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 960, deviceScaleFactor: 1, mobile: false });
  await sleep(900);

  const loaded = await evaluate("({nodes:document.querySelectorAll('.node').length,edges:document.querySelectorAll('.edge').length,meta:document.getElementById('meta').textContent,data:window.STATE_MACHINE_DATA?.states.length})");

  // 真实鼠标点击（CDP）：pointer capture 下 click 目标会变成 svg，必须仍能选中节点
  const pt = await evaluate("(()=>{const r=document.querySelector('.node[data-id=\"state-03\"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(200);
  const realClick = await evaluate("({id:document.querySelector('#inspector .detail-head code')?.textContent,title:document.querySelector('#inspector h2')?.textContent,selected:document.querySelectorAll('.node.selected').length})");
  realClick.inView = pt.y > 60 && pt.y < 950; // 初始布局不能被顶部工具栏遮住

  // 点击「黄仁勋」节点，查看模式详情
  await evaluate("document.querySelector('.node[data-id=\"huang-renxun\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  await sleep(150);
  const detail = await evaluate("({title:document.querySelector('#inspector h2')?.textContent, id:document.querySelector('#inspector .detail-head code')?.textContent, hasExit:document.querySelector('#inspector .kv')?.textContent.includes('录音播完'), lines:document.querySelectorAll('#inspector .line-card').length, refs:document.querySelectorAll('#inspector .edge-ref').length})");
  const detail2 = await evaluate("({cards:document.querySelectorAll('#inspector .desc-card').length,groups:[...document.querySelectorAll('#inspector .trans-title b')].map(b=>b.textContent),jump:[...document.querySelectorAll('#inspector .trans-item a[data-goto=\"jump-to-next-work-4\"]')].length,visual:document.querySelector('#inspector .desc-card p')?.textContent})");

  // 搜索高亮
  await evaluate("(()=>{const s=document.getElementById('search');s.value='黄仁勋';s.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await sleep(120);
  const searched = await evaluate("({matches:document.querySelectorAll('.node.match').length,dim:document.querySelectorAll('.node.dim').length})");
  await evaluate("(()=>{const s=document.getElementById('search');s.value='';s.dispatchEvent(new Event('input',{bubbles:true}))})()");

  // 状态一：核对四类转移的真实目标（人脸归零=重置自身，人脸非零=进第二状态）
  await evaluate("document.querySelector('.node[data-id=\"idle-unattended\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  await sleep(120);
  const idleTrans = await evaluate("[...document.querySelectorAll('#inspector .trans-group')].map(x=>({label:x.querySelector('b').textContent,links:[...x.querySelectorAll('a[data-goto]')].map(a=>a.dataset.goto),none:!!x.querySelector('.trans-none')}))");
  await evaluate("document.querySelector('.node[data-id=\"huang-renxun\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  await sleep(100);

  // 设计模式：改标题，验证图上同步 + localStorage 持久化
  await evaluate("document.getElementById('modeDesign').click()");
  await sleep(120);
  const design = await evaluate("({fields:document.querySelectorAll('#inspector [data-path]').length,lineInputs:document.querySelectorAll('#inspector [data-line]').length})");
  await evaluate("(()=>{const i=document.querySelector('#inspector [data-path=\"title\"]');i.value='插曲 · 黄仁勋（已编辑）';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await sleep(150);
  const edited = await evaluate("({title:document.querySelector('.node[data-id=\"huang-renxun\"] .title').textContent,saved:JSON.parse(localStorage.getItem('narrator-state-machine-editor-v1')).states.find(s=>s.id==='huang-renxun').title})");
  // 还原标题，让截图显示干净的源码状态
  await evaluate("(()=>{const i=document.querySelector('#inspector [data-path=\"title\"]');i.value='插曲 · 黄仁勋';i.dispatchEvent(new Event('input',{bubbles:true}))})()");

  // 主题切换 + 适应画布
  await evaluate("document.getElementById('themeBtn').click();document.getElementById('fitBtn').click()");
  await sleep(150);
  const themed = await evaluate("document.documentElement.classList.contains('light')");

  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(shot, Buffer.from(image.result.data, 'base64'));
  // 再拍一张默认深色布局，便于检查节点文字与泳道排布
  await evaluate("document.getElementById('themeBtn').click();document.getElementById('fitBtn').click()");
  await sleep(180);
  const darkImage = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(DIR, 'state-machine-check-dark.png'), Buffer.from(darkImage.result.data, 'base64'));

  const checks = {
    nodes: loaded.nodes === 39 && loaded.data === 39,
    edges: loaded.edges >= 30,
    realClick: realClick.id === 'state-03' && realClick.selected === 1 && realClick.title?.includes('第三状态') && realClick.inView,
    detail: detail.title?.includes('黄仁勋') && detail.id === 'huang-renxun' && detail.hasExit && detail.lines === 1 && detail.refs >= 4,
    description: detail2.cards === 2 && detail2.groups.join('|') === '正常结束|按钮打断|人脸数量为零|人脸数量非零' && detail2.jump >= 1 && detail2.visual.includes('皮衣'),
    faceTransitions: idleTrans[0]?.links.includes('face-watch') === true && idleTrans[1]?.links.includes('idle-scream') === true && idleTrans[2]?.links.includes('idle-unattended') === true && idleTrans[3]?.links.includes('face-watch') === true,
    search: searched.matches >= 1 && searched.dim > 0,
    design: design.fields >= 4 && design.lineInputs >= 2,
    edited: edited.title.includes('已编辑') && edited.saved === edited.title,
    theme: themed === true,
    noExceptions: exceptions === 0,
  };
  console.log('CHECKS', JSON.stringify(checks));
  console.log('LOADED', JSON.stringify(loaded));
  console.log('REAL_CLICK', JSON.stringify(realClick));
  console.log('DETAIL', JSON.stringify(detail));
  console.log('DESC', JSON.stringify(detail2));
  console.log('IDLE_TRANS', JSON.stringify(idleTrans));
  console.log('RESULT', Object.values(checks).every(Boolean) && exceptions === 0 ? 'PASS' : 'FAIL');

  // 清理本次编辑，避免污染下一次验证
  await evaluate("(()=>{localStorage.removeItem('narrator-state-machine-editor-v1');return true})()");
} catch (err) {
  console.error('ERROR', err.message);
  console.log('RESULT FAIL');
} finally {
  chrome.kill();
}
