// vite.config.ts 仅用到以下 Node 能力，项目未安装 @types/node，故给出最小声明。
declare module 'node:fs' {
  export function existsSync(path: string): boolean;
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
