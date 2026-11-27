// 精细诊断：确认 React hook 读取点与 dispatcher 赋值点是否引用同一个 internals 对象。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:/Users/suling/Desktop/ai/白塔誓约：哨向羁绊';
for (const f of ['可视化开发编辑器.html', '白塔誓约.html']) {
    const html = readFileSync(join(ROOT, f), 'utf8');
    const m = html.match(/<script type="module"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) { console.log(f, '找不到 module script'); continue; }
    const js = m[1];
    console.log('\n=====', f, 'JS 长度', js.length);

    // dispatcher 赋值点：X.H = ...
    const setVars = [...js.matchAll(/([A-Za-z_$][\w$]*)\.H\s*=/g)].map(x => x[1]);
    // hook 读取点：X.H.useState / useReducer / useRef / useEffect ...
    const getVars = [...js.matchAll(/([A-Za-z_$][\w$]*)\.H\.(useState|useReducer|useRef|useEffect|useMemo|useCallback|useLayoutEffect|useSyncExternalStore|useTransition|useId|useImperativeHandle|useDebugValue|useDeferredValue|useInsertionEffect)\b/g)].map(x => x[1]);

    const uniq = a => [...new Set(a)];
    console.log('dispatcher 赋值变量(.H=):', JSON.stringify(uniq(setVars)), '共', setVars.length, '处');
    console.log('hook 读取变量(.H.useX):', JSON.stringify(uniq(getVars)), '共', getVars.length, '处');

    // 找 React 导出对象定义： xxx.useState=function(...) 里 xxx 的集合
    const exportVars = [...js.matchAll(/([A-Za-z_$][\w$]*)\.useState\s*=\s*function/g)].map(x => x[1]);
    console.log('包含 useState 导出的对象:', JSON.stringify(uniq(exportVars)));

    // 统计 react 包痕迹： H 的多种写法
    console.log('Internals 形如 xx.H=yy 的赋值片段:');
    [...js.matchAll(/.{40}[A-Za-z_$][\w$]*\.H\s*=[^;]{0,60}/g)].slice(0, 6).forEach((x, i) =>
        console.log(`  #${i}`, x[0].replace(/\s+/g, ' ')));
}
