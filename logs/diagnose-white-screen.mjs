// 临时诊断脚本：静态分析最终 HTML 的 script 结构与 React 打包痕迹，定位白屏根因。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:/Users/suling/Desktop/ai/白塔誓约：哨向羁绊';
const FILES = ['可视化开发编辑器.html', '白塔誓约.html'];

const count = (s, re) => (s.match(re) || []).length;

for (const f of FILES) {
    const html = readFileSync(join(ROOT, f), 'utf8');
    console.log('\n========================================');
    console.log('文件:', f, '大小(KB):', (Buffer.byteLength(html) / 1024).toFixed(1));
    console.log('----------------------------------------');

    // 1. script 标签
    const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map(m => m[0]);
    console.log('script 标签数:', scripts.length);
    scripts.forEach((s, i) => console.log(`  #${i}:`, s.slice(0, 180)));

    // 2. type=module ?
    console.log('type=module 数:', count(html, /<script[^>]*type=["']module["']/gi));

    // 3. React 内部标记
    const marks = [
        ['__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED', /__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED/g],
        ['ReactCurrentDispatcher', /ReactCurrentDispatcher/g],
        ['useState( 调用', /\buseState\s*\(/g],
        ['.useState( 调用', /\.useState\s*\(/g],
        ['createRoot', /\bcreateRoot\b/g],
        ['react-dom', /react-dom/gi],
        ['Invalid hook call', /Invalid hook call/g],
    ];
    for (const [name, re] of marks) console.log(`${name}:`, count(html, re));

    // 4. H.useState 上下文片段
    const hu = [...html.matchAll(/.{120}\.useState\s*\(.{120}/g)].slice(0, 3);
    hu.forEach((m, i) => console.log(`  .useState 片段#${i}:`, m[0].replace(/\s+/g, ' ').slice(0, 260)));

    // 5. 检查 script 是否被 </script> 提前截断：统计 </script> 数量
    console.log('</script> 数:', count(html, /<\/script\s*>/gi));

    // 6. 末尾片段（看 script 是否正常闭合）
    console.log('末尾 200 字符:', html.slice(-200).replace(/\s+/g, ' '));
}
