/**
 * 扩展模块侧：只读信号客户端。
 * 这里只暴露读取与订阅，不提供任何发布/修改接口——模块无权影响主体。
 */
import { SNAPSHOT_KEY, SIGNAL_CHANNEL, type SignalSnapshot } from '../src/signalBus';

export type { SignalSnapshot } from '../src/signalBus';

/** 读取 localStorage 里的最新快照，后打开的页面也能拿到当前值。 */
export function readSnapshot(): SignalSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SignalSnapshot;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** 订阅三路信号快照；返回取消订阅函数。 */
export function subscribeSignals(onSnapshot: (s: SignalSnapshot) => void): () => void {
  const initial = readSnapshot();
  if (initial) onSnapshot(initial);

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(SIGNAL_CHANNEL);
    channel.onmessage = (e: MessageEvent) => {
      const data = e.data as SignalSnapshot | null;
      if (data && typeof data.at === 'number') onSnapshot(data);
    };
  } catch { /* BroadcastChannel 不可用时依靠 storage 事件 */ }

  const onStorage = (e: StorageEvent): void => {
    if (e.key !== SNAPSHOT_KEY || !e.newValue) return;
    try {
      const data = JSON.parse(e.newValue) as SignalSnapshot;
      if (data && typeof data.at === 'number') onSnapshot(data);
    } catch { /* 忽略坏数据 */ }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    try { channel?.close(); } catch { /* 忽略 */ }
    window.removeEventListener('storage', onStorage);
  };
}
