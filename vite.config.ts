import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(() => {
    return {
      base: './',
      server: {
        port: 3000,
        host: '0.0.0.0',
        allowedHosts: true as const,
      },
      plugins: [
        react(),
        tailwindcss(),
        viteSingleFile()
      ],
      define: {
        // 打包时间戳：编辑器用它判断「磁盘文件的修改时间早于还是晚于打包时间」，
        // 作为「磁盘 vs 内置快照」弹窗里的辅助方向信息（拿不到就退化成方向不明）
        __BUILD_TS__: Date.now(),
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
          // React 单实例约束：react-dom 设置的 dispatcher 与业务代码 hook 读取的 internals
          // 必须是同一个对象。单文件打包下若解析路径分叉会打出两份 internals，
          // 运行时表现为 "Cannot read properties of null (reading 'useState')"。
          react: path.resolve(__dirname, 'node_modules/react'),
          'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        },
        dedupe: ['react', 'react-dom'],
      }
    };
});
