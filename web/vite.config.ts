import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { handleNewsSearch } from './server/newsSearch';

const mainHtml = fileURLToPath(new URL('./index.html', import.meta.url));
const extraHtml: Record<string, string> = {
  module: fileURLToPath(new URL('./modules/coming-soon.html', import.meta.url)),
  pavlovA: fileURLToPath(new URL('./modules/pavlov-a.html', import.meta.url)),
  pavlovB: fileURLToPath(new URL('./modules/pavlov-b.html', import.meta.url)),
  videoRoom: fileURLToPath(new URL('./modules/video-room.html', import.meta.url)),
  newsRoom: fileURLToPath(new URL('./modules/news-room.html', import.meta.url)),
};

const input: Record<string, string> = { main: mainHtml };
// 删掉 web/modules/ 目录后仍能构建，主体不受影响
for (const [name, file] of Object.entries(extraHtml)) {
  if (existsSync(file)) input[name] = file;
}

// 同源实时新闻接口：浏览器请求 /news-search，Node 侧抓 360 新闻搜索并解析
const newsSearchPlugin = {
  name: 'live-news-search',
  configureServer(server: any) {
    server.middlewares.use('/news-search', handleNewsSearch);
  },
  configurePreviewServer(server: any) {
    server.middlewares.use('/news-search', handleNewsSearch);
  },
};

export default defineConfig({
  plugins: [newsSearchPlugin],
  server: {
    host: '127.0.0.1',
    port: 5177,
    // 便携包可能解压到带中文的目录：Windows 短路径名会让 Vite 默认的 fs.allow
    // 把 web/index.html 判成「目录外」，页面直接 403。服务只监听 127.0.0.1，
    // 关闭 strict 即可在任何本地目录启动。
    fs: { strict: false },
    // 浏览器只连同源的 ws://127.0.0.1:5177/button-ws，
    // 由 Node 转发到 ESP32 的 ws://192.168.8.50:81（家里 WiFi 的静态 IP），
    // 绕开 Chrome 私有网络策略(PNA)拦截。
    // 若 ESP32 连不上家里 WiFi、改走 BUTTON-S3CAM 热点回退，把 target 改成 ws://192.168.4.1:81。
    proxy: {
      '/button-ws': {
        target: 'ws://192.168.8.50:81',
        ws: true,
        changeOrigin: true,
        // ESP32 的 WebSocketsServer 只认根路径，必须把 /button-ws 重写成 /
        rewrite: () => '/',
      },
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: { input },
  },
});
