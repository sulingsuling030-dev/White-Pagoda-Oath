// v2.1 真机走查 v4：按教程 target 精确定位（含 tutorialSteps 数据驱动）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21d_profile';
const URL_ = 'file:///' + encodeURI(ROOT + '/白塔誓约.html');
const PORT = 9228;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (n, d) => fs.writeFileSync(`${ROOT}/logs/${n}`, Buffer.from(d, 'base64'));

const tut = JSON.parse(fs.readFileSync(ROOT + '/content/data/tides.json', 'utf8')).tides.find(t => t.tutorial);
const STEPS = tut.tutorialSteps;

let id = 0;
const makeSend = (ws) => (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id;
  const h = (e) => { const m = JSON.parse(e.data); if (m.id === mid) { ws.removeEventListener('message', h); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
  ws.addEventListener('message', h); ws.send(JSON.stringify({ id: mid, method, params }));
});
const ev = async (send, expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').slice(0, 120);
  return r.result?.value;
};
const state = (send) => ev(send, `(() => {
  const t = document.body.innerText || '';
  return {
    stepNo: parseInt((t.match(/教程\\s*(\\d+)\\//) || [])[1] || '0'),
    phase: (t.match(/(编队阶段|下令阶段)/) || [])[1] || '',
    sootheWin: /窗口回合|疏导预览|战斗暂停了/.test(t),
    counter: (t.match(/虫潮耐久[^\\n]{0,26}/) || [])[0] || '',
    logLines: (t.match(/\\[抗命\\][^\\n]{0,30}/) || [])[0] || '',
    snippet: t.slice(0,120).replace(/\\n/g,' / ')
  };
})()`);
const clickBtn = (send, texts) => ev(send, `(() => {
  const want = ${JSON.stringify(texts)};
  const els = [...document.querySelectorAll('button')].filter(e => e.offsetParent && want.some(w => (e.textContent||'').includes(w)));
  if (!els.length) return 'NOT_FOUND';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  els[0].click(); return 'OK:' + els[0].textContent.trim().slice(0,24);
})()`);
// 点带黄框（isStatTarget）的那个数值行
const clickHighlightedStat = (send) => ev(send, `(() => {
  const cards = [...document.querySelectorAll('div,span')].filter(e => {
    if (!e.offsetParent) return false;
    const cls = String(e.className || '');
    const s = getComputedStyle(e);
    const ring = /ring-/.test(cls) || /rgb\\(245, 158, 11\\)|rgb\\(234, 179, 8\\)|rgb\\(250, 204, 21\\)/.test(s.borderColor);
    const txt = (e.textContent||'').trim();
    return ring && /^./.test(txt) && txt.length < 30;
  });
  if (!cards.length) return 'NO_HIGHLIGHT';
  cards.sort((a,b)=>a.textContent.length-b.textContent.length);
  cards[0].click();
  return 'OK:' + cards[0].textContent.trim().slice(0,24);
})()`);

const errs = [];
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--disable-gpu', URL_], { stdio: 'ignore' });
try {
  let tg; for (let i = 0; i < 30; i++) { try { tg = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(400); } }
  const ws = new WebSocket(tg.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = makeSend(ws);
  await send('Runtime.enable'); await send('Page.enable');
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || '').slice(0, 140)); });
  await sleep(2600);

  console.log('登录:', await clickBtn(send, ['建立精神链接']));
  await sleep(1800);
  console.log('编队:', await clickBtn(send, ['确认编队', '开始下令', '进入教程']));
  await sleep(1600);

  let shotWin = false, shotHp = false, shotDefy = false;
  const visited = [];
  for (let i = 0; i < 34; i++) {
    const s = await state(send);
    const stepNo = s.stepNo;
    if (!visited.includes(stepNo)) { visited.push(stepNo); console.log(`  → 进入 教程 ${stepNo}/14 (${s.phase})`); }

    if (s.sootheWin && !shotWin) {
      await shot('v21-03-soothe-window.png', (await send('Page.captureScreenshot')).data);
      shotWin = true; console.log('  >>> 独立疏导窗口已捕获（战场暂停）');
      for (let k = 0; k < 4; k++) { const r = await clickBtn(send, ['疏导一轮']); if (r === 'NOT_FOUND') break; await sleep(750); console.log('     疏导一轮:', r); }
      await shot('v21-03b-soothe-inside.png', (await send('Page.captureScreenshot')).data);
      console.log('  >>> 返回战场:', await clickBtn(send, ['返回战场']));
      await sleep(1400); continue;
    }
    if (!shotHp && s.counter) { await shot('v21-02-battle-hp.png', (await send('Page.captureScreenshot')).data); shotHp = true; console.log('  >>> 总血条:', s.counter); }
    if (s.logLines && !shotDefy) { await shot('v21-05-defy-log.png', (await send('Page.captureScreenshot')).data); shotDefy = true; console.log('  >>> 抗命日志:', s.logLines); }

    const step = STEPS.find(x => STEPS.indexOf(x) + 1 === stepNo) || STEPS[stepNo - 1];
    let act = 'NONE';
    if (!step) break;
    const exp = step.expectedAction || '';
    if (exp === 'CLICK_HIGHLIGHT') act = await clickHighlightedStat(send);
    else if (exp === 'CONFIRM_ROSTER') act = await clickBtn(send, ['确认编队', '开始下令']);
    else if (exp.startsWith('SELECT_FORM:')) {
      const f = exp.split(':')[1];
      act = await clickBtn(send, [f === 'ASSAULT' ? '强攻阵' : f === 'AEGIS' ? '守护阵' : '游猎阵']);
    } else if (exp.startsWith('SOOTHE:')) {
      act = await clickBtn(send, ['疏导']);
      if (act !== 'NOT_FOUND') { await sleep(900); const p = await clickBtn(send, ['萨缪尔']); console.log('     选目标:', p); await sleep(800); }
    } else if (exp.startsWith('SYNERGY:')) act = await clickBtn(send, ['夹击']);
    else if (exp === 'ROUND_DONE' || exp === 'CONTINUE') act = await clickBtn(send, ['确认下令', '继续', '下令']);
    else if (exp === 'END_TUTORIAL') act = await clickBtn(send, ['结束教程', '返回']);
    console.log(`     ${step.stepId} [${exp}] -> ${act}`);
    if (act === 'NOT_FOUND' || act === 'NO_HIGHLIGHT') {
      const alt = await clickBtn(send, ['确认下令', '继续']);
      console.log('     alt:', alt);
      if (alt === 'NOT_FOUND') { await shot('v21-99-stuck.png', (await send('Page.captureScreenshot')).data); console.log('     >> 卡住，截图'); break; }
    }
    await sleep(1150);
  }
  await shot('v21-06-final.png', (await send('Page.captureScreenshot')).data);
  console.log('\n最终:', JSON.stringify(await state(send)));
  console.log('到达步骤:', visited.join(','));
  console.log('JS 异常:', errs.length ? errs.join(' | ') : '无');
  ws.close();
} catch (e) { console.error('FAIL:', e.message); }
finally { edge.kill(); await sleep(700); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
