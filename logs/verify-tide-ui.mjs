// 临时验收：用系统 Edge 的 CDP 真开两个 file:// HTML，验证虫潮 UI 无白屏、无 JS 异常。
// 临时脚本，跑完删除 profile。临时产物截图落 logs/。
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function verify(fileName, tag, interactions) {
    const HTML = pathToFileURL(join(ROOT, fileName)).href;
    const PORT = 9400 + Math.floor(Math.random() * 300);
    const PROFILE = join(ROOT, 'logs', '.cdp-tide-' + tag + '-' + PORT);
    rmSync(PROFILE, { recursive: true, force: true });
    const edge = spawn(EDGE, [
        '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
        '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1440,900',
        '--allow-file-access-from-files', 'about:blank',
    ], { stdio: 'ignore' });
    let ws = null;
    try {
        let targets = null;
        for (let i = 0; i < 40; i++) {
            try {
                const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
                targets = await r.json();
                if (targets.some(t => t.type === 'page')) break;
            } catch {}
            await sleep(250);
        }
        if (!targets?.some(t => t.type === 'page')) throw new Error('CDP 端口未就绪');
        const page = targets.find(t => t.type === 'page');
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        let seq = 0;
        const errors = [];
        const pending = new Map();
        ws.onmessage = e => {
            const m = JSON.parse(e.data);
            if (m.method === 'Runtime.exceptionThrown') {
                errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
            }
            if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
                errors.push('LOG: ' + m.params.entry.text);
            }
            if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise(res => {
            const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
        });
        const evalJs = async expr => {
            const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            if (m.result?.exceptionDetails) return 'ERR:' + m.result.exceptionDetails.text;
            return m.result?.result?.value;
        };

        await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
        await send('Page.navigate', { url: HTML });
        await sleep(4000);

        console.log(`\n===== ${tag} · ${fileName} =====`);
        console.log('标题:', await evalJs('document.title'));
        console.log('readyState:', await evalJs('document.readyState'));
        const bodyLen = await evalJs('document.body ? document.body.innerText.length : -1');
        console.log('可见文本长度:', bodyLen);
        console.log('按钮总数:', await evalJs('document.querySelectorAll("button").length'));
        console.log('JS 错误数:', errors.length, errors.length ? JSON.stringify(errors.slice(0, 3)) : '');
        const ok = bodyLen > 200 && errors.length === 0;
        console.log('白屏检查:', ok ? 'PASS' : 'FAIL');

        if (ok && interactions) await interactions(evalJs, sleep);

        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const shotPath = join(ROOT, 'logs', `verify-tide-${tag}.png`);
        writeFileSync(shotPath, Buffer.from(shot.result.data, 'base64'));
        console.log('截图:', 'logs/verify-tide-' + tag + '.png');
        return ok && errors.length === 0;
    } catch (e) {
        console.log(`${tag} 验收失败:`, e.message);
        return false;
    } finally {
        if (ws) ws.close();
        edge.kill();
        await sleep(300);
        rmSync(PROFILE, { recursive: true, force: true });
    }
}

const editorOk = await verify('可视化开发编辑器.html', 'editor', async (evalJs, sleep) => {
    const clicked = await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('虫潮'));if(!b)return false;b.click();return true;})()`);
    console.log('切到虫潮配置页签:', clicked);
    await sleep(900);
    console.log('虫潮页签有内容:', await evalJs(`document.body.innerText.includes('本场配置') || document.body.innerText.includes('强度') || document.body.innerText.includes('上场条件')`));
    console.log('含「波数」:', await evalJs(`document.body.innerText.includes('波数')`));
    console.log('含「好感下限」:', await evalJs(`document.body.innerText.includes('好感下限')`));
});

const gameOk = await verify('白塔誓约.html', 'game', async (evalJs, sleep) => {
    console.log('含登录/开始按钮:', await evalJs(`(()=>{const b=[...document.querySelectorAll('button')];return b.some(x=>/登录|进入|开始|白塔/.test(x.textContent))})()`));
});

console.log('\n===== 总结 =====');
console.log('编辑器 HTML:', editorOk ? 'PASS' : 'FAIL');
console.log('游戏 HTML:', gameOk ? 'PASS' : 'FAIL');
console.log(editorOk && gameOk ? 'ALL PASS' : 'HAS FAILURE');
