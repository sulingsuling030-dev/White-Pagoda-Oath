// v2.1 真机走查 终版：完整 14 步教程 + 独立疏导窗口 + 血条 + 抗命日志
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21f_profile';
const URL_ = 'file:///' + encodeURI(ROOT + '/白塔誓约.html');
const PORT = 9230;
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
  return {
    stepNo: parseInt((t.match(/教程\\s*(\\d+)\\s*\\//) || [])[1] || '0'),
    phase: (t.match(/(编队阶段|下令阶段|结算)/) || [])[1] || '',
    sootheWin: /窗口回合|疏导预览|战斗暂停了/.test(t),
    counter: ((t.match(/虫潮耐久[\\s\\S]{0,40}/) || [''])[0] || '').replace(/\\n/g,' '),
    defy: (t.match(/抗命[^\\n]{0,26}/) || [])[0] || ''
  };
})()`);
const clickRing = (send) => ev(send, `(() => {
  const els = [...document.querySelectorAll('b, span')].filter(e => e.offsetParent && /ring-2/.test(String(e.className||'')) && !e.disabled);
  if (!els.length) return 'NO_HL';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  els[0].dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, view:window}));
  return 'OK:' + els[0].textContent.trim().slice(0,18);
})()`);
// 按文本点 button，优先最内层（文本最短）且可见
const clickBtn = (send, texts, nth = 0) => ev(send, `(() => {
  const want = ${JSON.stringify(texts)};
  const els = [...document.querySelectorAll('button')].filter(e => e.offsetParent && want.some(w => (e.textContent||'').includes(w)));
  if (!els.length) return 'NOT_FOUND';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  const el = els[Math.min(${nth}, els.length-1)];
  el.scrollIntoView({block:'center'});
  el.click();
  return 'OK:' + el.textContent.trim().replace(/\\s+/g,' ').slice(0,22);
})()`);

const errs = [];
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--disable-gpu', '--window-size=1280,900', URL_], { stdio: 'ignore' });
try {
  let tg; for (let i = 0; i < 30; i++) { try { tg = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; } catch { await sleep(400); } }
  const ws = new WebSocket(tg.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = makeSend(ws);
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description || '').slice(0, 140)); });
  await sleep(2600);

  console.log('登录:', await clickBtn(send, ['建立精神链接'])); await sleep(1800);
  console.log('编队:', await clickBtn(send, ['进入教程', '确认编队'])); await sleep(1600);

  const seen = []; let shotWin = false, shotHp = false, shotDefy = false, shotEnd = false;
  for (let i = 0; i < 50; i++) {
    const s = await state(send);
    if (s.stepNo && !seen.includes(s.stepNo)) { seen.push(s.stepNo); console.log(`  → 教程 ${s.stepNo}/14 (${s.phase})`); }
    if (s.sootheWin && !shotWin) {
      await shot('v21-03-soothe-window.png', (await send('Page.captureScreenshot')).data);
      shotWin = true; console.log('  >>> 独立疏导窗口捕获（战场暂停）');
      for (let k = 0; k < 4; k++) { const r = await clickBtn(send, ['疏导一轮']); if (r === 'NOT_FOUND') break; await sleep(700); }
      await shot('v21-03b-soothe-inside.png', (await send('Page.captureScreenshot')).data);
      console.log('  >>> 返回战场:', await clickBtn(send, ['返回战场'])); await sleep(1400); continue;
    }
    if (!shotHp && /虫潮耐久/.test(JSON.stringify(s))) { await shot('v21-02-battle-hp.png', (await send('Page.captureScreenshot')).data); shotHp = true; console.log('  >>> 血条:', s.counter); }
    if (!shotDefy && s.defy) { await shot('v21-05-defy.png', (await send('Page.captureScreenshot')).data); shotDefy = true; console.log('  >>> 抗命:', s.defy); }

    const step = tut.tutorialSteps[s.stepNo - 1];
    if (!step) { console.log('  无当前步骤（可能已结算）'); break; }
    const exp = step.expectedAction || '';
    let act = 'NONE';
    if (exp === 'CLICK_HIGHLIGHT') act = await clickRing(send);
    else if (exp === 'CONFIRM_ROSTER') act = await clickBtn(send, ['进入教程', '确认编队']);
    else if (exp === 'SELECT_FORM:ASSAULT') act = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /^强攻/.test((x.textContent||'').trim()) && !/确认下令/.test(x.textContent)); return b.length? (b[0].click(),'OK:'+b[0].textContent.trim().slice(0,10)) : 'NOT_FOUND'; })()`);
    else if (exp === 'SELECT_FORM:AEGIS') act = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /^守护/.test((x.textContent||'').trim()) && !/确认下令/.test(x.textContent)); return b.length? (b[0].click(),'OK:'+b[0].textContent.trim().slice(0,10)) : 'NOT_FOUND'; })()`);
    else if (exp === 'SELECT_FORM:HUNT') act = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /^游猎/.test((x.textContent||'').trim()) && !/确认下令/.test(x.textContent)); return b.length? (b[0].click(),'OK:'+b[0].textContent.trim().slice(0,10)) : 'NOT_FOUND'; })()`);
    else if (exp.startsWith('SOOTHE:')) {
      act = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /指定一名哨兵/.test(x.textContent||'')); return b.length? (b[0].click(),'OK:疏导窗') : 'NOT_FOUND'; })()`);
      if (act !== 'NOT_FOUND') {
        await sleep(1300);
        if (s.sootheWin || /MENTAL DOMAIN|窗口回合/.test(await ev(send, 'document.body.innerText'))) {
          console.log('      窗口已开：压侵蚀 3 轮');
          for (let k = 0; k < 3; k++) { const r = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /压低侵蚀/.test(x.textContent||'') && !x.disabled); return b.length? (b[0].click(),'OK') : 'DISABLED'; })()`); console.log('        压低:', r); if (r !== 'OK') break; await sleep(700); }
          const back = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /返回战场/.test(x.textContent||'')); return b.length? (b[0].click(),'OK:返回') : 'NOT_FOUND'; })()`);
          console.log('      返回:', back);
          await shot('v21-03c-soothe-pressed.png', (await send('Page.captureScreenshot')).data);
          await sleep(1400);
        } else { const p = await clickBtn(send, ['萨缪尔']); console.log('      选目标:', p); await sleep(1000); }
      }
    }
    else if (exp.startsWith('SYNERGY:')) act = await clickBtn(send, ['夹击']);
    else if (exp === 'ROUND_DONE' || exp === 'CONTINUE') act = await clickBtn(send, ['确认下令', '继续', '下令']);
    else if (exp === 'END_TUTORIAL') {
      act = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /结束教程/.test(x.textContent||'')); return b.length? (b[0].click(),'OK:结束') : 'NOT_FOUND'; })()`);
      if (!shotEnd) { await sleep(900); await shot('v21-07-result.png', (await send('Page.captureScreenshot')).data); shotEnd = true; }
    }
    console.log(`     ${step.stepId}[${exp}] -> ${act}`);
    if (act === 'NOT_FOUND' || act === 'NO_HL') {
      const alt = await clickBtn(send, ['确认下令', '继续']); console.log('      alt:', alt);
      if (alt === 'NOT_FOUND') { await shot('v21-99-stuck.png', (await send('Page.captureScreenshot')).data); break; }
    }
    // 教程末段（S13 之后仍在打）：切回强攻阵保证清完，模拟"玩家学会后自己打"
    if (s.stepNo >= 14 && s.phase === '下令阶段') {
      await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /^强攻/.test((x.textContent||'').trim()) && !/确认下令/.test(x.textContent)); return b.length? (b[0].click(),'OK') : 'NF'; })()`);
      await sleep(400);
      const go = await ev(send, `(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.offsetParent && /确认下令/.test(x.textContent||'') && !x.disabled); return b.length? (b[0].click(),'OK:下令') : 'NF'; })()`);
      console.log('      末尾强攻下令:', go);
    }
    await sleep(1200);
  }
  await shot('v21-06-final.png', (await send('Page.captureScreenshot')).data);
  console.log('\n最终:', JSON.stringify(await state(send)));
  console.log('到达步骤:', seen.join(','));
  console.log('JS异常:', errs.length ? errs.join(' | ') : '无');
  ws.close();
} catch (e) { console.error('FAIL:', e.message); }
finally { edge.kill(); await sleep(700); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
