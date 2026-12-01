import { defineConfig } from 'vitest/config';

const base = process.env.GAME_BASE ?? '/';

export default defineConfig({
  base,
  server: {
    port: 5173,
    strictPort: false,
    // temp/ 存放日志、截图与浏览器 profile，素材原包体积大；都不参与构建，监听它们会触发 Windows 文件锁（EBUSY）。
    watch: { ignored: ['**/temp/**', '**/素材交付_v1/**'] },
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
  build: {
    target: 'ES2022',
    sourcemap: true,
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: false,
  },
});
