import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

/* 后端上游地址：默认 127.0.0.1 而不是 localhost。
   Node 17+ 默认按 DNS 返回顺序解析，`localhost` 常先命中 ::1；本机若还有
   别的进程监听 ::1:8000（隧道/转发壳/容器映射），请求会被劫持过去并间歇
   性返回 502（实测 e2e 清理步骤偶发 502）。可用 VITE_API_TARGET 覆盖。 */
const API_TARGET = process.env.VITE_API_TARGET ?? 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      /* ⚠️ 前缀必须**带尾斜杠**，与生产 nginx 的 `location /api/` 保持一致。
         写成 `'/api'` 时 Vite 会按前缀匹配，把 `/api-docs` 也转发给后端，
         于是页脚「API 参考」在 localhost 上打开的是 FastAPI 的
         `{"detail":"Not Found"}`（实测 HTTP 404 + application/json）——
         而生产环境因为 nginx 写的是 `/api/`，该路由是正常的。
         即这是一个**只在开发环境出现**的死链，根因是 dev/prod 语义不一致。
         `/uploads/` 同理（nginx: `location /uploads/`）。
         `/health` 保持无斜杠（nginx: `location /health`）。 */
      '/api/': {
        target: API_TARGET,
        changeOrigin: true,
      },
      '/uploads/': {
        target: API_TARGET,
        changeOrigin: true,
      },
      '/health': {
        target: API_TARGET,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: ['@/utils/safeLogger', '@/components/ui/ToastContainer'],
    include: ['react', 'react-dom', 'axios', 'zustand'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // 将所有 react / react-dom 相关模块放入单一共享 chunk，
          // 彻底消除 feature-* chunk 内联独立 React 副本的双实例缺陷。
          if (
            id.includes('node_modules') &&
            /node_modules[\\/](react|react-dom|react-router|scheduler|use-sync-external-store)[\\/]/.test(id.replace(/\\/g, '/'))
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules')) {
            const p = id.replace(/\\/g, '/');
            // 阶段 1-6：不再「一个库一个 chunk」。
            //
            // 旧规则（vendor-<库名>）看起来整洁，实则有害：按库强制分包会让
            // 整库进入引用它的 chunk，哪怕首屏只用到其中一个导出。实测 three
            // （≈600 KB）因此被塞进 vendor-@monogrid-gainmap-js，而
            // @react-three/drei + gainmap 合计 296 KB gzip 长期挂在首屏的
            // modulepreload 上 —— 而首页有 0 个 canvas。
            //
            // 现在只保留少数必须显式共享的基础库（见上），其余交还 rolldown
            // 自动切分，让 tree-shaking 真正生效。
            if (/node_modules\/i18next\//.test(p)) return 'vendor-i18next';
            if (/node_modules\/axios\//.test(p)) return 'vendor-axios';
            if (/node_modules\/lucide-react\//.test(p)) return 'vendor-icons';
          }
          return undefined;
        },
      },
    },
  },
});
