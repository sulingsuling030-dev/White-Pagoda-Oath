// 编辑器 v2.1 验收：虫潮页签 + 新表（战术阵/定位阈值/协同/日志/教程步骤/窗口回合）+ 回读
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_ed_v21';
const URL_ = 'file:///' + encodeURI(ROOT + '/可视化开发编辑器.html');
const PORT = 9231;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (n, d) => fs.writeFileSync(`${ROOT}/logs/${n}`, Buffer.from(d, 'base64'));

let id = 0;
const makeSend = (ws) => (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id;
  const h = (e) => { const m = JSON.parse(e.data); if (m.id === mid) { ws.removeEventListener('message', h); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
  ws.addEventListener('message', h); ws.send(JSON.stringify({ id: mid, method, params }));
});
const ev = async (send, expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.exceptionDetails ? 'ERR' : r.result?.value;
};

const errs = [];
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--disable-gpu', '--window-size=1400,900', URL_], { stdio: 'ignore' });
try {
  let tg; for (let i = 0; i < 30; i++) { try { tg = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(400); } }
  const ws = new WebSocket(tg.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = makeSend(ws);
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || '').slice(0, 130)); });
  await sleep(3000);

  const tabs = await ev(send, `[...document.querySelectorAll('button,[role=tab],a')].filter(e=>e.offsetParent).map(e=>(e.textContent||'').trim()).filter(t=>t&&t.length<12).slice(0,20)`);
  console.log('可见按钮/页签:', JSON.stringify(tabs));

  const clicked = await ev(send, `(() => {
    const b=[...document.querySelectorAll('button,[role=tab],a')].filter(e=>e.offsetParent && /虫潮|潮/.test(e.textContent||''));
    if(!b.length) return 'NOT_FOUND';
    b[0].click(); return 'OK:'+b[0].textContent.trim().slice(0,12);
  })()`);
  console.log('点击虫潮页签:', clicked);
  await sleep(1800);
  await shot('v21-ed-tide-panel.png', (await send('Page.captureScreenshot')).data);

  const content = await ev(send, `(() => {
    const t = document.body.innerText || '';
    return {
      hasForm: /战术阵/.test(t),
      hasRole: /定位|输出位|护塔位|协同位/.test(t),
      hasSynergy: /协同战术|夹击|交替掩护/.test(t),
      hasWindow: /窗口回合/.test(t),
      hasSteps: /教程.*步骤|S1|S6e/.test(t),
      hasHp: /波数|每波耐久|攻击系数/.test(t),
      hasElig: /好感下限|侵蚀上限|固执上限|上场条件/.test(t),
      hasLabels: /亚历克斯|显示名|中文名/.test(t),
      hasLog: /日志/.test(t),
      snippet: t.slice(0, 400)
    };
  })()`);
  console.log('虫潮页签内容:', JSON.stringify(content, null, 1).slice(0, 900));
  console.log('JS异常:', errs.length ? errs.join(' | ') : '无');
  ws.close();
} catch (e) { console.error('FAIL:', e.message); }
finally { edge.kill(); await sleep(700); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
