// 深度走查：登录 → 触发开局教程战 → 编队 → 下令，验证虫潮战真的能玩。
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const HTML = pathToFileURL(join(ROOT, '白塔誓约.html')).href;
const PORT = 9500 + Math.floor(Math.random() * 300);
const PROFILE = join(ROOT, 'logs', '.cdp-play-' + PORT);
rmSync(PROFILE, { recursive: true, force: true });
const edge = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--window-size=1440,900',
    '--allow-file-access-from-files', 'about:blank',
], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws = null;
try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
        try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets.some(t => t.type === 'page')) break; } catch {}
        await sleep(250);
    }
    if (!targets?.some(t => t.type === 'page')) throw new Error('CDP 端口未就绪');
    ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0; const errors = []; const pending = new Map();
    ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
        if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG: ' + m.params.entry.text);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise(res => { const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const evalJs = async expr => { const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (m.result?.exceptionDetails) return 'ERR:' + m.result.exceptionDetails.text; return m.result?.result?.value; };
    const txt = async () => await evalJs('document.body.innerText');
    const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(ROOT, 'logs', name), Buffer.from(s.result.data, 'base64')); };

    await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
    await send('Page.navigate', { url: HTML });
    await sleep(3500);

    console.log('=== 1. 登录界面 ===');
    console.log('按钮列表:', await evalJs(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim())`));
    const login = await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('LINK START')||x.textContent.includes('建立精神链接'));if(!b)return false;b.click();return true;})()`);
    console.log('点击登录:', login);
    await sleep(3000);

    console.log('\n=== 2. 登录后界面 ===');
    const t2 = await txt();
    console.log('文本长度:', (t2 || '').length);
    console.log('含虫潮相关字样:', /虫潮|潮汐|编队|哨兵|失能|疏导/.test(t2 || ''));
    console.log('按钮列表:', await evalJs(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).slice(0,25)`));
    await shot('verify-tide-after-login.png');

    console.log('\n=== 3. 触发教程战（若未自动弹）===');
    // 找可能触发教程的按钮/地点行动
    const tideBtn = await evalJs(`(()=>{const bs=[...document.querySelectorAll('button')];const b=bs.find(x=>/虫潮|潮汐|夜|教程|训练/.test(x.textContent));if(!b)return null;b.click();return b.textContent.trim();})()`);
    console.log('点击疑似虫潮入口:', tideBtn);
    await sleep(2000);

    const t3 = await txt();
    console.log('含编队:', /编队|上场|可上场|不可上场/.test(t3 || ''));
    console.log('含强度/门槛:', /波数|好感下限|侵蚀上限|固执上限|服从度/.test(t3 || ''));
    console.log('当前按钮数:', await evalJs('document.querySelectorAll("button").length'));
    await shot('verify-tide-rosterview.png');

    console.log('\n=== 4. 若有确认编队按钮则点击 ===');
    const confirm = await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>/确认|出战|开始战斗|进入虫潮|下令/.test(x.textContent));if(!b)return null;b.click();return b.textContent.trim();})()`);
    console.log('点击:', confirm);
    await sleep(1500);
    await shot('verify-tide-battle.png');

    console.log('\n=== JS 错误 ===');
    console.log('错误数:', errors.length, errors.length ? JSON.stringify(errors.slice(0, 5)) : '');
} catch (e) {
    console.log('走查失败:', e.message);
} finally {
    if (ws) ws.close();
    edge.kill();
    await sleep(300);
    rmSync(PROFILE, { recursive: true, force: true });
}
