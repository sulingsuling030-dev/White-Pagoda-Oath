// v2.1 真机走查 v2：按教程高亮元素精确点击，走完教程 + 独立疏导窗口
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21b_profile';
const URL_ = 'file:///' + encodeURI(ROOT + '/白塔誓约.html');
const PORT = 9226;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (name, data) => fs.writeFileSync(`${ROOT}/logs/${name}`, Buffer.from(data, 'base64'));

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
const evalJs = async (send, expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'EVAL_ERR: ' + JSON.stringify(r.exceptionDetails).slice(0, 150);
  return r.result && r.result.value;
};

// 教程步：点被判定的目标元素（黄框高亮 ring/amber border 的那个）
async function clickTutorialTarget(send) {
  return evalJs(send, `(() => {
    const cands = [...document.querySelectorAll('*')].filter(e => {
      const s = getComputedStyle(e);
      const cls = e.className && String(e.className) || '';
      const highlighted = /ring|border-amber/.test(cls) || s.outlineStyle !== 'none' || /rgb\\(245, 158, 11\\)|rgb\\(186, 117, 23\\)/.test(s.borderColor + s.outlineColor);
      return highlighted && e.offsetParent && (e.textContent||'').trim().length > 0 && (e.textContent||'').trim().length < 40;
    });
    // 取最内层（文本最短）
    cands.sort((a,b) => a.textContent.trim().length - b.textContent.trim().length);
    if (cands.length) { const el = cands[0]; el.click(); return 'TARGET: ' + el.textContent.trim().slice(0,30); }
    // 退化：找常见的教程推进按钮
    const btns = [...document.querySelectorAll('button')].filter(b=>b.offsetParent && /继续|确认|下一步/.test(b.textContent));
    if (btns.length) { btns[0].click(); return 'BTN: ' + btns[0].textContent.trim(); }
    return 'NO_TARGET';
  })()`);
}

async function clickText(send, texts) {
  return evalJs(send, `(() => {
    const want = ${JSON.stringify(texts)};
    const els = [...document.querySelectorAll('button, [role=button]')].filter(e => {
      if (!e.offsetParent) return false;
      const t = (e.textContent || '').trim();
      return t && want.some(w => t.includes(w));
    });
    if (!els.length) return 'NOT_FOUND';
    els.sort((a,b)=>a.textContent.length-b.textContent.length);
    els[0].click();
    return 'OK: ' + els[0].textContent.trim().slice(0,30);
  })()`);
}

async function state(send) {
  return evalJs(send, `(() => {
    const t = document.body.innerText || '';
    const step = (t.match(/教程\\s*(\\d+)\\/(\\d+)/) || [])[0] || 'no-step';
    const phase = (t.match(/(编队阶段|下令阶段|疏导|结算)/) || [])[0] || '';
    const hint = (t.match(/【教程·步骤[^】]*】\\s*\\n([^\\n]+)/) || [])[1] || (t.match(/【[^】]*教程[^】]*】\\s*\\n([^\\n]+)/) || [])[1] || '';
    const wave = (t.match(/本波[^\\n]{0,24}/) || [])[0] || '';
    const windowR = (t.match(/窗口回合[^\\n]{0,10}/) || [])[0] || '';
    const hasSootheWin = /战前|精神域|窗口回合/.test(t);
    return { step, phase, hint: hint.slice(0,50), wave, windowR, hasSootheWin, snippet: t.slice(0,150) };
  })()`);
}

const errors = [];
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--disable-gpu', URL_], { stdio: 'ignore' });
try {
  let targets;
  for (let i = 0; i < 30; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(400); } }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const send = makeSend(ws);
  await send('Runtime.enable'); await send('Page.enable');
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails).slice(0, 160)); });
  await sleep(2500);

  console.log('[登录]', await clickText(send, ['建立精神链接']));
  await sleep(1800);
  let s = await state(send); console.log('  初始:', JSON.stringify(s));
  await shot('v21-01-login.png', (await send('Page.captureScreenshot')).data);

  // 编队阶段：确认编队
  console.log('[编队]', await clickText(send, ['确认编队', '开始下令', '进入教程']));
  await sleep(1500);

  // 逐步推进教程（最多 30 步）
  let shotSoothe = false, shotBattle = false, shotTier = false;
  for (let i = 1; i <= 30; i++) {
    s = await state(send);
    console.log(`  步${i}: ${s.step} | ${s.phase} | hint="${s.hint}" | ${s.wave} ${s.windowR}`);
    if (i === 1 && !shotBattle) { await shot('v21-02-first-order.png', (await send('Page.captureScreenshot')).data); shotBattle = true; }

    // 独立疏导窗口检测
    if (s.hasSootheWin && !shotSoothe) {
      await shot('v21-03-soothe-window.png', (await send('Page.captureScreenshot')).data);
      shotSoothe = true;
      console.log('  >> 独立疏导窗口已捕获');
      // 窗内操作：点疏导按钮若干轮，然后返回
      for (let k = 0; k < 3; k++) {
        const r = await clickText(send, ['督导', '疏导']);
        if (r === 'NOT_FOUND') break;
        await sleep(900);
        const r2 = await clickText(send, ['返回战场', '返回']);
        if (r2 !== 'NOT_FOUND') { console.log('  >> 返回战场:', r2); await sleep(1200); break; }
      }
      continue;
    }
    // 抗命步骤截图
    if (/抗命/.test(s.hint) && !shotTier) { await shot('v21-05-defy.png', (await send('Page.captureScreenshot')).data); shotTier = true; }

    const act = await clickTutorialTarget(send);
    if (act === 'NO_TARGET') {
      // 试战术阵/指令按钮
      const alt = await clickText(send, ['强攻阵', '守护阵', '游猎阵', '强攻', '结阵', '夹击', '继续', '确认']);
      console.log('    alt:', alt);
      if (alt === 'NOT_FOUND') break;
    } else console.log('    click:', act);
    await sleep(1100);
  }

  s = await state(send);
  console.log('\n[结束状态]', JSON.stringify(s));
  await shot('v21-06-final.png', (await send('Page.captureScreenshot')).data);
  console.log('=== JS 异常 ===', errors.length ? errors.join('\n') : '无');
  ws.close();
} catch (e) {
  console.error('FAIL:', e.message);
} finally {
  edge.kill(); await sleep(700);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}
