// v2.1 真机走查：登录 → 14 步教程 → 两层指令 → 独立疏导窗口 → 截图
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21_profile';
const URL_ = 'file:///' + encodeURI('C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊/白塔誓约.html');
const PORT = 9225;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (name, data) => fs.writeFileSync(`${ROOT}/logs/${name}`, Buffer.from(data, 'base64'));

async function cdpConnect() {
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json`); return await r.json(); } catch { await sleep(400); }
  }
  throw new Error('CDP not reachable');
}

let id = 0;
function makeSend(ws) {
  return (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === mid) { ws.removeEventListener('message', onMsg); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}

async function evalJs(send, expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  return r.result && r.result.value;
}

async function clickByText(send, texts) {
  return evalJs(send, `(() => {
    const want = ${JSON.stringify(texts)};
    const els = [...document.querySelectorAll('button, [role=button], .cursor-pointer, a, div, span')].filter(e => {
      if (!e.offsetParent) return false;
      const t = (e.textContent || '').trim();
      return t && t.length <= 30 && want.some(w => t.includes(w));
    });
    if (!els.length) return 'NOT_FOUND: ' + want.join('/');
    els.sort((a,b)=>a.textContent.length-b.textContent.length);
    els[0].click();
    return 'CLICKED: ' + els[0].textContent.trim().slice(0,40);
  })()`);
}

async function uiState(send) {
  return evalJs(send, `(() => {
    const body = document.body.innerText || '';
    const btns = [...document.querySelectorAll('button')].filter(b=>b.offsetParent && b.textContent.trim()).map(b=>b.textContent.trim().slice(0,20));
    return { text: body.slice(0, 900), buttons: btns.slice(0, 25) };
  })()`);
}

const errors = [];
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--disable-gpu', URL_], { stdio: 'ignore' });
try {
  const targets = await cdpConnect();
  const page = targets.find(t => t.type === 'page' && t.url.includes('%E7%99%BD%E5%A1%94') || t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const send = makeSend(ws);
  await send('Runtime.enable');
  await send('Page.enable');
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 200)); });
  await sleep(2500);

  const log = (...a) => console.log(...a);

  // 登录
  log('[1] 登录:', await clickByText(send, ['建立精神链接', 'LINK START']));
  await sleep(2000);
  let st = await uiState(send);
  log('[2] 登录后 buttons:', st.buttons.join(' | ').slice(0, 200));
  log('    教程相关文本:', /潮汐|编队|教程/.test(st.text) ? 'YES' : 'NO');
  await send('Page.captureScreenshot').then(r => shot('v21-01-after-login.png', r.data));

  // 教程 S1：确认编队
  log('[S1] 确认编队:', await clickByText(send, ['确认编队', '开始下令', '进入教程']));
  await sleep(1500);

  // S2-S4：点高亮数字标签（戾气/固执/侵蚀）
  for (const label of ['戾气', '固执', '侵蚀']) {
    log(`[${label}]`, await clickByText(send, [label]));
    await sleep(1200);
  }
  st = await uiState(send);
  log('[S5 前] buttons:', st.buttons.join(' | ').slice(0, 220));
  await send('Page.captureScreenshot').then(r => shot('v21-02-battle-or-roster.png', r.data));

  // S5：选强攻阵
  log('[S5] 强攻阵:', await clickByText(send, ['强攻阵', '强攻']));
  await sleep(1500);
  st = await uiState(send);
  log('    总血条文本(本波/波):', (st.text.match(/本波[^\\n]{0,20}/) || ['无'])[0]);

  // S6：疏导 → 独立窗口
  log('[S6] 疏导按钮:', await clickByText(send, ['疏导']));
  await sleep(1000);
  log('[S6] 选萨缪尔:', await clickByText(send, ['萨缪尔']));
  await sleep(1000);
  log('[S6] 确认疏导:', await clickByText(send, ['确认', '开始疏导']));
  await sleep(1500);
  st = await uiState(send);
  log('[疏导窗口] 文本特征:', /窗口回合|战前|精神域|返回战场/.test(st.text) ? '窗口已弹出' : st.text.slice(0, 200));
  await send('Page.captureScreenshot').then(r => shot('v21-03-soothe-window.png', r.data));

  // 窗口内：疏导一轮 + 返回战场
  log('[窗内] 疏导操作:', await clickByText(send, ['疏导', '继续疏导']));
  await sleep(1200);
  log('[窗内] 返回战场:', await clickByText(send, ['返回战场', '返回']));
  await sleep(1500);
  st = await uiState(send);
  log('[返回后] 中文显示名:', /亚历克斯|尤利安|萨缪尔/.test(st.text) ? 'YES' : 'NO');
  await send('Page.captureScreenshot').then(r => shot('v21-04-back-to-battle.png', r.data));

  log('\\n=== JS 异常 ===', errors.length ? errors.join('\\n') : '无');
  ws.close();
} catch (e) {
  console.error('FAIL:', e.message);
} finally {
  edge.kill();
  await sleep(800);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}
