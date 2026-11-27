import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 可视化开发编辑器的独立构建配置：产出单文件 dist-editor/editor.html
export default defineConfig({
    base: './',
    define: {
        // 打包时间戳：编辑器用它判断「磁盘文件的修改时间早于还是晚于打包时间」，
        // 作为「磁盘 vs 内置快照」弹窗里的辅助方向信息（拿不到就退化成方向不明）
        __BUILD_TS__: Date.now(),
    },
    plugins: [
        react(),
        tailwindcss(),
        viteSingleFile(),
    ],
    build: {
        outDir: 'dist-editor',
        rollupOptions: {
            input: path.resolve(__dirname, 'editor.html'),
        },
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, '.'),
            // React 单实例约束：见 vite.config.ts 同名注释。
            react: path.resolve(__dirname, 'node_modules/react'),
            'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        },
        dedupe: ['react', 'react-dom'],
    },
});
