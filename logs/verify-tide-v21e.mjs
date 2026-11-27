// v2.1 走查 v5：直接按 <b> 元素定位高亮数值（isStatTarget 的实际落点）
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21e_profile';
const URL_ = 'file:///' + encodeURI(ROOT + '/白塔誓约.html');
const PORT = 9229;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (n, d) => fs.writeFileSync(`${ROOT}/logs/${n}`, Buffer.from(d, 'base64'));
const tut = JSON.parse(fs.readFileSync(ROOT + '/content/data/tides.json', 'utf8')).tides.find(t => t.tutorial);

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
  return { stepNo: parseInt((t.match(/教程\\s*(\\d+)\\//) || [])[1] || '0'),
    phase: (t.match(/(编队阶段|下令阶段)/) || [])[1] || '',
    sootheWin: /窗口回合|疏导预览|战斗暂停了/.test(t),
    counter: (t.match(/虫潮耐久[^\\n]{0,26}/) || [])[0] || '',
    defy: (t.match(/\\[抗命\\][^\\n]{0,28}/) || [])[0] || '' };
})()`);

// 高亮 <b> 或带 ring 的 span：直接找未禁用的、文本含数字的最内层元素
const clickHighlight = (send) => ev(send, `(() => {
  const all = [...document.querySelectorAll('b, span')].filter(e => {
    if (!e.offsetParent) return false;
    const cls = String(e.className || '');
    return /ring-2/.test(cls) && !/pointer-events-none/.test(String(e.parentElement?.className||'')) && !e.disabled;
  });
  if (!all.length) return 'NO_HL';
  all.sort((a,b)=>a.textContent.length-b.textContent.length);
  const el = all[0];
  el.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, view:window}));
  return 'OK:' + el.tagName + ':' + el.textContent.trim().slice(0,20);
})()`);
const clickBtn = (send, texts) => ev(send, `(() => {
  const want = ${JSON.stringify(texts)};
  const els = [...document.querySelectorAll('button')].filter(e => e.offsetParent && want.some(w => (e.textContent||'').includes(w)));
  if (!els.length) return 'NOT_FOUND';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  els[0].click(); return 'OK:' + els[0].textContent.trim().slice(0,24);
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

  console.log('登录:', await clickBtn(send, ['建立精神链接'])); await sleep(1800);
  console.log('编队:', await clickBtn(send, ['确认编队', '开始下令', '进入教程'])); await sleep(1600);

  const seen = []; let shotWin = false, shotHp = false, shotDefy = false;
  for (let i = 0; i < 40; i++) {
    const s = await state(send);
    if (!seen.includes(s.stepNo)) { seen.push(s.stepNo); console.log(`  → 教程 ${s.stepNo}/14 (${s.phase})`); }
    if (s.sootheWin && !shotWin) {
      await shot('v21-03-soothe-window.png', (await send('Page.captureScreenshot')).data);
      shotWin = true; console.log('  >>> 独立疏导窗口捕获');
      for (let k = 0; k < 4; k++) { const r = await clickBtn(send, ['疏导一轮']); if (r === 'NOT_FOUND') break; await sleep(700); }
      await shot('v21-03b-soothe-inside.png', (await send('Page.captureScreenshot')).data);
      console.log('  >>> 返回:', await clickBtn(send, ['返回战场'])); await sleep(1400); continue;
    }
    if (!shotHp && s.counter) { await shot('v21-02-battle-hp.png', (await send('Page.captureScreenshot')).data); shotHp = true; console.log('  >>> 血条:', s.counter); }
    if (!shotDefy && s.defy) { await shot('v21-05-defy.png', (await send('Page.captureScreenshot')).data); shotDefy = true; console.log('  >>> 抗命:', s.defy); }

    const step = tut.tutorialSteps[s.stepNo - 1];
    if (!step) { console.log('  步骤越界'); break; }
    const exp = step.expectedAction || '';
    let act = 'NONE';
    if (exp === 'CLICK_HIGHLIGHT') act = await clickHighlight(send);
    else if (exp === 'CONFIRM_ROSTER') act = await clickBtn(send, ['进入教程', '确认编队']);
    else if (exp.startsWith('SELECT_FORM:')) { const f = exp.includes('ASSAULT') ? '强攻' : exp.includes('AEGIS') ? '守护' : '游猎'; act = await ev(send, .replace('PLACEHOLDER', f)); }
    else if (exp.startsWith('SOOTHE:')) { act = await clickBtn(send, ['疏导']); if (act !== 'NOT_FOUND') { await sleep(900); await clickBtn(send, ['萨缪尔']); await sleep(800); } }
    else if (exp.startsWith('SYNERGY:')) act = await clickBtn(send, ['夹击']);
    else if (exp === 'ROUND_DONE' || exp === 'CONTINUE') act = await clickBtn(send, ['确认下令', '继续', '下令']);
    else if (exp === 'END_TUTORIAL') act = await clickBtn(send, ['结束教程', '返回']);
    console.log(`     ${step.stepId}[${exp}] -> ${act}`);
    if (act === 'NOT_FOUND' || act === 'NO_HL') {
      const alt = await clickBtn(send, ['确认下令', '继续']); console.log('     alt:', alt);
      if (alt === 'NOT_FOUND') { await shot('v21-99-stuck.png', (await send('Page.captureScreenshot')).data); console.log('     卡住'); break; }
    }
    await sleep(1150);
  }
  await shot('v21-06-final.png', (await send('Page.captureScreenshot')).data);
  console.log('\n最终:', JSON.stringify(await state(send)), '\n步骤序列:', seen.join(','));
  console.log('JS异常:', errs.length ? errs.join(' | ') : '无');
  ws.close();
} catch (e) { console.error('FAIL:', e.message); }
finally { edge.kill(); await sleep(700); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
