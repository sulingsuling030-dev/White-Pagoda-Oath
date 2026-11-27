// 走查：登录 → 进教程 → 连续下令若干回合，验证回合推进、疏导、失能解除、教程提示推进。
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const HTML = pathToFileURL(join(ROOT, '白塔誓约.html')).href;
const PORT = 9700 + Math.floor(Math.random() * 300);
const PROFILE = join(ROOT, 'logs', '.cdp-turns-' + PORT);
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
    const clickText = txt => evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(txt)}));if(!b)return false;b.click();return true;})()`);
    const wave = () => evalJs(`(()=>{const m=document.body.innerText.match(/波次\\s*(\\d+)\\s*\\/\\s*(\\d+)/);return m?m[1]+'/'+m[2]:'?';})()`);
    const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(ROOT, 'logs', name), Buffer.from(s.result.data, 'base64')); };

    await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
    await send('Page.navigate', { url: HTML });
    await sleep(3000);
    await clickText('LINK START');
    await sleep(2500);
    await clickText('进入教程');
    await sleep(1500);
    console.log('进教程后波次:', await wave());

    // R1: 选 SAMUEL（疏导目标）→ 疏导
    console.log('R1 选疏导目标 SAMUEL:', await clickText('SAMUEL'));
    await sleep(300);
    console.log('R1 点疏导:', await clickText('疏导'));
    await sleep(900);
    console.log('R1 后波次:', await wave());
    console.log('R1 后 SAMUEL 失能解除:', await evalJs(`!document.body.innerText.includes('SAMUEL失能')&&!document.body.innerText.includes('SAMUEL 失能')`));

    // R2-R5: 连续强攻
    for (let i = 2; i <= 5; i++) {
        const ok = await clickText('强攻');
        await sleep(700);
        console.log(`R${i} 强攻:`, ok, '波次:', await wave());
    }
    await shot('verify-tide-midbattle.png');

    console.log('\n=== 终态 ===');
    const t = await evalJs('document.body.innerText');
    console.log('含胜利/天亮/结算:', /胜利|天亮|塔还在|结算|WIN|战斗结束/.test(t || ''));
    console.log('日志尾部:', (t || '').split('\n').filter(x => x.trim()).slice(-8).join(' | '));
    console.log('JS 错误数:', errors.length, errors.length ? JSON.stringify(errors.slice(0, 5)) : '');
} catch (e) {
    console.log('走查失败:', e.message);
} finally {
    if (ws) ws.close();
    edge.kill();
    await sleep(300);
    rmSync(PROFILE, { recursive: true, force: true });
}
