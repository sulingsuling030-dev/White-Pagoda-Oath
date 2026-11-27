// v2.1 真机走查 v3：精确定位卡片数值行（S2–S4）+ 完整教程 + 疏导窗口
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = 'C:/Users/suling/Desktop/2/白塔誓约：哨向羁绊';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PROFILE = ROOT + '/logs/_edge_v21c_profile';
const URL_ = 'file:///' + encodeURI(ROOT + '/白塔誓约.html');
const PORT = 9227;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const shot = (n, d) => fs.writeFileSync(`${ROOT}/logs/${n}`, Buffer.from(d, 'base64'));

let id = 0;
const makeSend = (ws) => (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id;
  const h = (ev) => { const m = JSON.parse(ev.data); if (m.id === mid) { ws.removeEventListener('message', h); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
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
    step: (t.match(/教程\\s*(\\d+)\\/(\\d+)/) || [])[0] || '',
    hint: ((t.match(/【教程 · 步骤[^】]*】\\s*([^\\n]+)/) || [])[1] || '').slice(0, 46),
    phase: (t.match(/(编队阶段|下令阶段)/) || [])[1] || '',
    wave: (t.match(/本波[^\\n]{0,22}/) || [])[0] || '',
    sootheWin: /窗口回合|战前 → 疏导预览|战斗暂停了/.test(t),
    counter: (t.match(/虫潮耐久[^\\n]{0,26}/) || [])[0] || '',
  };
})()`);

// 点卡片里带指定文字的「数值行」（span/div，文本形如「戾气 60」）
const clickStatRow = (send, key) => ev(send, `(() => {
  const els = [...document.querySelectorAll('div,span')].filter(e => e.offsetParent && new RegExp('^' + ${JSON.stringify(key)} + '\\\\s*\\\\d+$').test((e.textContent||'').trim()));
  if (!els.length) return 'NOT_FOUND';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  els[0].click();
  return 'OK:' + els[0].textContent.trim();
})()`);

const clickBtn = (send, texts) => ev(send, `(() => {
  const want = ${JSON.stringify(texts)};
  const els = [...document.querySelectorAll('button')].filter(e => e.offsetParent && want.some(w => (e.textContent||'').includes(w)));
  if (!els.length) return 'NOT_FOUND';
  els.sort((a,b)=>a.textContent.length-b.textContent.length);
  els[0].click(); return 'OK:' + els[0].textContent.trim().slice(0,26);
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
  await sleep(1500);
  console.log('  状态:', JSON.stringify(await state(send)));

  let shotWin = false, shotHp = false;
  for (let i = 1; i <= 26; i++) {
    const s = await state(send);
    console.log(`  [${i}] ${s.step} ${s.phase} hint="${s.hint}" ${s.counter} ${s.wave}`);
    if (s.sootheWin && !shotWin) {
      await shot('v21-03-soothe-window.png', (await send('Page.captureScreenshot')).data);
      shotWin = true; console.log('  >>> 独立疏导窗口已捕获');
      // 窗口内：连点「疏导一轮」再返回
      for (let k = 0; k < 4; k++) { const r = await clickBtn(send, ['疏导一轮', '疏导']); if (r === 'NOT_FOUND') break; await sleep(800); }
      await shot('v21-03b-soothe-inside.png', (await send('Page.captureScreenshot')).data);
      const back = await clickBtn(send, ['返回战场', '返回']);
      console.log('  >>> 返回:', back); await sleep(1300); continue;
    }
    if (!shotHp && s.wave) { await shot('v21-02-battle-hp.png', (await send('Page.captureScreenshot')).data); shotHp = true; }

    // 按提示类型选择动作
    const h = s.hint;
    let act = 'skip';
    if (/戾气/.test(h)) act = await clickStatRow(send, '戾气');
    else if (/固执/.test(h)) act = await clickStatRow(send, '固执');
    else if (/侵蚀过高的人/.test(h)) act = await clickStatRow(send, '侵蚀');
    else if (/选一个阵|强攻阵/.test(h)) act = await clickBtn(send, ['强攻阵']);
    else if (/守护阵/.test(h)) act = await clickBtn(send, ['守护阵']);
    else if (/疏导/.test(h)) {
      act = await clickBtn(send, ['疏导']);
      if (act !== 'NOT_FOUND') { await sleep(900); const pick = await clickBtn(send, ['萨缪尔']); console.log('     pick:', pick); await sleep(700); }
    } else if (/夹击/.test(h)) act = await clickBtn(send, ['夹击']);
    else act = await clickBtn(send, ['继续']);

    if (act === 'NOT_FOUND') { act = await clickBtn(send, ['继续', '确认下令', '下令']); }
    console.log('     act:', act);
    if (act === 'NOT_FOUND') { console.log('     >> 无可用动作，截图退出'); await shot('v21-99-stuck.png', (await send('Page.captureScreenshot')).data); break; }
    await sleep(1100);
  }
  await shot('v21-06-final.png', (await send('Page.captureScreenshot')).data);
  console.log('\n最终:', JSON.stringify(await state(send)));
  console.log('JS 异常:', errs.length ? errs.join(' | ') : '无');
  ws.close();
} catch (e) { console.error('FAIL:', e.message); }
finally { edge.kill(); await sleep(700); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
