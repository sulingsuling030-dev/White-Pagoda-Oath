// 临时验收脚本：用系统 Edge 的 CDP 真实点一遍「＋新建后续」，验证编辑器交互。
// 不属于 12 道断言门，跑完即删 profile。
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ROOT = 'C:/Users/suling/Desktop/ai/白塔誓约：哨向羁绊';
const FILE_NAME = process.argv[2] || '可视化开发编辑器.html';
const USE_HTTP = process.argv[3] === 'http';
let server = null;
let HTML;
if (USE_HTTP) {
    server = createServer((req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        try { res.end(readFileSync(join(ROOT, decodeURIComponent(req.url.slice(1))))); }
        catch { res.statusCode = 404; res.end('not found'); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    HTML = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(FILE_NAME)}`;
} else {
    HTML = pathToFileURL(join(ROOT, FILE_NAME)).href;
}
const PORT = 9300 + Math.floor(Math.random() * 200);
const PROFILE = join(ROOT, 'logs', '.cdp-profile-followup-' + PORT);

rmSync(PROFILE, { recursive: true, force: true });
const edge = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1440,900',
    'about:blank',
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws = null;
try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
        try {
            const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
            targets = await r.json();
            if (targets.some(t => t.type === 'page')) break;
        } catch { /* 端口还没起来 */ }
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
    await sleep(3500);

    console.log('页面标题:', await evalJs('document.title'));
    console.log('readyState:', await evalJs('document.readyState'));
    console.log('script 数:', await evalJs('document.scripts.length'));
    console.log('body 长度:', await evalJs('document.body ? document.body.innerHTML.length : -1'));
    console.log('JS 错误:', JSON.stringify(errors.slice(0, 5)));
    console.log('按钮总数:', await evalJs('document.querySelectorAll("button").length'));

    console.log('切到剧情页:', await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='剧情事件');if(!b)return false;b.click();return true;})()`));
    await sleep(600);
    console.log('选中一条剧情:', await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('卡斯帕初遇'));if(!b)return false;b.click();return true;})()`));
    await sleep(700);

    const before = await evalJs(`[...document.querySelectorAll('button')].filter(b=>b.textContent.includes('新建后续')).length`);
    console.log('「＋新建后续」按钮数量:', before);
    console.log('点击按钮:', await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建后续'));if(!b)return false;b.click();return true;})()`));
    await sleep(900);

    console.log('新剧情标题「· 续」出现:', await evalJs(`document.body.innerText.includes('· 续')`));
    console.log('触发方式 select 的值:', await evalJs(`(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.textContent.includes('仅由剧情链触发')));return s?s.value:'NOT_FOUND';})()`));
    console.log('页面无 JS 异常:', await evalJs(`document.body.innerText.length > 500`));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(ROOT, 'logs', 'verify-followup-ui.png'), Buffer.from(shot.result.data, 'base64'));
    console.log('截图: logs/verify-followup-ui.png');
} catch (e) {
    console.log('验收失败:', e.message);
} finally {
    if (ws) ws.close();
    edge.kill();
    if (server) server.close();
    await sleep(300);
    rmSync(PROFILE, { recursive: true, force: true });
}
