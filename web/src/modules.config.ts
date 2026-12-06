/** 扩展模块清单。enabled=false 或删掉条目即可下线入口，不影响三路主体信号。 */
export interface ModuleEntry {
  id: string;
  name: string;
  desc: string;
  path: string;
  enabled: boolean;
  status: 'coming-soon' | 'ready';
}

export const MODULES: ModuleEntry[] = [
  {
    id: 'games',
    name: '时间巴普洛夫',
    desc: '拍一下开始，凭时间感再拍一下；命中即解锁一个秘密。',
    path: '/modules/pavlov-a.html',
    enabled: true,
    status: 'ready',
  },
  {
    id: 'news-room',
    name: '黄仁勋新闻',
    desc: '在 Mac 屏幕上实时搜索黄仁勋最新报道，新消息直接上屏。',
    path: '/modules/news-room.html',
    enabled: true,
    status: 'ready',
  },
  {
    id: 'replay',
    name: '记录与回放',
    desc: '按时间轴回看三路信号。记录方案待提供。',
    path: '/modules/coming-soon.html?id=replay',
    enabled: true,
    status: 'coming-soon',
  },
];
