import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 剧情编辑器的独立构建配置：产出单文件 dist-editor/editor.html
export default defineConfig({
    base: './',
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
        },
    },
});
