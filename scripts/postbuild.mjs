// 构建后处理：把两个单文件产物复制为中文名，放在项目根目录方便双击
import { copyFileSync } from 'fs';

copyFileSync('dist/index.html', '白塔誓约.html');
copyFileSync('dist-editor/editor.html', '可视化开发编辑器.html');
console.log('✔ 已生成：白塔誓约.html（游戏） / 可视化开发编辑器.html（开发工具）');
