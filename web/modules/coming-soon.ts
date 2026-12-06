import { MODULES } from '../src/modules.config';
import { subscribeSignals } from './client';
import type { SignalSnapshot } from './client';

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing element #' + id);
  return el;
};

const id = new URLSearchParams(location.search).get('id') ?? '';
const spec = MODULES.find((m) => m.id === id);
document.title = (spec?.name ?? '扩展模块') + ' · 敬请期待';
$('modName').textContent = spec?.name ?? '扩展模块';
$('modDesc').textContent = spec?.desc ?? '该模块尚未登记。';

let last: SignalSnapshot | null = null;
const render = (s: SignalSnapshot): void => {
  last = s;
  $('pvButton').textContent = (s.button.state === 'down' ? '按下' : '松开') + ' · 累计 ' + s.button.count + ' 次';
  $('pvFace').textContent = s.face.count + ' 人';
  $('pvTime').textContent = s.time.time;
  $('pvAt').textContent = '快照时间 ' + new Date(s.at).toLocaleTimeString('zh-CN');
};
subscribeSignals(render);

// 验证入口
(window as unknown as Record<string, unknown>).__MODULE_DEBUG = {
  id: () => id,
  snapshot: () => last,
};
