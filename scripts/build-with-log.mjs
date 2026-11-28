// 打包流程（带类型检查 + 内容体检 + 全程日志）
// 用法：
//   node scripts/build-with-log.mjs              # 类型检查 -> 内容体检 -> 打游戏 -> 打编辑器 -> 复制中文名
//   node scripts/build-with-log.mjs --check-only # 只做类型检查 + 内容体检
//   node scripts/build-with-log.mjs --strict     # 有类型错误就中止，不询问
// 日志统一写到 logs/build-<时间戳>.log（UTF-8 无 BOM），出错时把这个文件交给 AI 即可。
// 注：tsc 启动失败 / 内容体检不通过 / 非交互环境下的类型错误，都会直接中止——不会静默放行。

import { spawn } from 'child_process';
import { mkdirSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOG_DIR = join(ROOT, 'logs');
const KEEP_LOGS = 20;

const args = process.argv.slice(2);
const CHECK_ONLY = args.includes('--check-only');
const STRICT = args.includes('--strict');

// ---------- 基础工具 ----------
function nowStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function humanTime() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

const logLines = [];
function log(text = '') {
  logLines.push(text);
  try { process.stdout.write(text + '\n'); } catch { /* ignore */ }
}
let LOG_FILE = '';
function flushLog() {
  mkdirSync(LOG_DIR, { recursive: true });
  const file = join(LOG_DIR, `build-${nowStamp()}.log`);
  LOG_FILE = file;
  saveLog();
  try { writeFileSync(join(LOG_DIR, 'latest.txt'), file, { encoding: 'utf8' }); } catch { /* ignore */ }
  pruneLogs();
  return file;
}
// 每次追加内容后调用，保证日志始终是最新完整版
function saveLog() {
  if (!LOG_FILE) return;
  try { writeFileSync(LOG_FILE, logLines.join('\n') + '\n', { encoding: 'utf8' }); } catch { /* ignore */ }
}
function pruneLogs() {
  try {
    const files = readdirSync(LOG_DIR)
      .filter((f) => f.startsWith('build-') && f.endsWith('.log'))
      .map((f) => ({ f, t: statSync(join(LOG_DIR, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const item of files.slice(KEEP_LOGS)) {
      try { unlinkSync(join(LOG_DIR, item.f)); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

// 去掉 ANSI 颜色码，避免日志里一堆转义字符
const ANSI = /\u001b\[[0-9;]*m/g;
function clean(s) {
  return String(s).replace(ANSI, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function run(cmd, argsArr, title, opts = {}) {
  return new Promise((done) => {
    const started = Date.now();
    const chunks = [];
    const onData = (buf) => {
      const s = clean(buf.toString('utf8'));
      chunks.push(s);
      if (opts.stream) {
        for (const line of s.split('\n')) {
          if (line.trim()) process.stdout.write('  ' + line + '\n');
        }
      }
    };
    const child = spawn(cmd, argsArr, {
      cwd: ROOT,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => {
      chunks.push('\n[spawn error] ' + (err && err.message ? err.message : String(err)));
      done({ code: 1, out: chunks.join(''), ms: Date.now() - started, title, spawnError: true });
    });
    child.on('close', (code) => {
      done({ code: code || 0, out: chunks.join(''), ms: Date.now() - started, title });
    });
  });
}

// ---------- 类型检查结果解析 ----------
// tsc 错误形如： src/foo.ts(12,5): error TS2322: Type 'x' is not assignable...
const TS_ERR = /^([^\s(][^\r\n]*?)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.*)$/;
function parseTsErrors(output) {
  const list = [];
  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    const m = TS_ERR.exec(line);
    if (m) {
      list.push({ file: m[1], line: Number(m[2]), col: Number(m[3]), code: m[4], msg: m[5] });
      continue;
    }
    if (/error TS\d+/.test(line)) list.push({ file: '(未知文件)', line: 0, col: 0, code: '', msg: line });
  }
  return list;
}
function groupByFile(errs) {
  const map = new Map();
  for (const e of errs) {
    const key = e.file;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
}

function ask(question) {
  return new Promise((done) => {
    if (!process.stdin.isTTY) return done('');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => { rl.close(); done(String(ans || '').trim().toLowerCase()); });
  });
}

// ---------- 主流程 ----------
(async () => {
  const nodeExe = process.execPath;
  log('==============================================================');
  log(' 白塔誓约：哨向羁绊 —— 构建日志');
  log('==============================================================');
  log(`时间     : ${humanTime()}`);
  log(`Node     : ${process.version}`);
  log(`系统     : ${process.platform} ${process.arch}`);
  log(`工作目录 : ${ROOT}`);
  log(`模式     : ${CHECK_ONLY ? '仅类型检查' : '完整构建'}${STRICT ? '（严格：有类型错误即中止）' : ''}`);
  log('');

  // ---- 步骤 1：类型检查 ----
  log('----- [1] 类型检查 (tsc --noEmit) -----');
  const tscBin = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const tsc = await run(nodeExe, [tscBin, '--noEmit', '--pretty', 'false'], 'typecheck', { stream: false });
  const tsErrors = parseTsErrors(tsc.out);
  log(tsc.out.trim() || '（无输出）');
  log('');
  // 假绿灯防护：进程没跑起来（spawn 失败）或非零退出却解析不到任何 TS 错误行，
  // 都不能算「通过」——检查根本没执行，或输出格式出乎意料。一律按失败处理。
  const tscNotRun = !!tsc.spawnError || (tsc.code !== 0 && tsErrors.length === 0);
  if (tscNotRun) {
    log(`结果: ✘ 类型检查未能执行（退出码 ${tsc.code}${tsc.spawnError ? '，进程启动失败' : ''}）`);
    log('       这不是通过：tsc 可能没有安装或已损坏。请先在项目目录执行 npm install。');
  } else if (tsErrors.length === 0) {
    log(`结果: ✔ 类型检查通过（耗时 ${(tsc.ms / 1000).toFixed(1)}s）`);
  } else {
    log(`结果: ✘ 类型检查失败 —— 共 ${tsErrors.length} 个错误（耗时 ${(tsc.ms / 1000).toFixed(1)}s）`);
    log('');
    log('按文件统计：');
    for (const [file, arr] of groupByFile(tsErrors)) log(`  ${String(arr.length).padStart(3)} 处  ${file}`);
    log('');
    log('错误明细（前 50 条）：');
    for (const e of tsErrors.slice(0, 50)) {
      log(`  ${e.file}(${e.line},${e.col}) ${e.code}: ${e.msg}`);
    }
    if (tsErrors.length > 50) log(`  ... 另有 ${tsErrors.length - 50} 条，见上方 tsc 原始输出`);
  }
  log('');

  const logFile = flushLog(); // 先落盘，保证即使后面崩了也有日志

  // ---- 步骤 1.5：内容数据体检 + 第 2 批断言网（存档链路 / 备份与事务）----
  // verify-*.mjs 直接实跑 TS 源码模块，需要 --experimental-strip-types（Node 22+）。
  // 三者并列串联：任何一个非零退出都按「体检未通过」中止 —— 门禁不接进执行链等于没有门禁。
  const gateScripts = [
    ['check-content', [join(ROOT, 'scripts', 'check-content.mjs')]],
    ['verify-saves', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-saves.mjs')]],
    ['verify-backup', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-backup.mjs')]],
    ['verify-locationform', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-locationform.mjs')]],
    ['verify-appearance', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-appearance.mjs')]],
    ['verify-cooldown', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-cooldown.mjs')]],
    ['verify-combat', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-combat.mjs')]],
    ['verify-combat-form', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-combat-form.mjs')]],
    ['verify-conditions', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-conditions.mjs')]],
    ['verify-engine', [join(ROOT, 'scripts', 'verify-engine.mjs')]],
    ['verify-chats', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-chats.mjs')]],
    ['verify-editor-model', [join(ROOT, 'scripts', 'verify-editor-model.mjs')]],
    ['verify-evaluation-form', ['--experimental-strip-types', join(ROOT, 'scripts', 'verify-evaluation-form.mjs')]],
  ];
  const gateResults = [];
  for (const [title, argsArr] of gateScripts) {
    log(`----- [1.5] 断言网：${title} -----`);
    const g = await run(nodeExe, argsArr, title, { stream: false });
    const gOk = !g.spawnError && g.code === 0;
    log((g.out || '').trim() || '（无输出）');
    log(`结果: ${gOk ? '✔ ' + title + ' 通过' : '✘ ' + title + ' 发现问题（详见上方输出）'}`);
    log('');
    saveLog();
    gateResults.push({ title, ok: gOk });
  }
  const ccOk = gateResults.every(r => r.ok);
  if (!ccOk) {
    console.log('');
    console.log('✘ 断言网未通过——已中止。把下面这个日志发给 AI 即可：');
    console.log('  ' + logFile);
    process.exit(1);
  }

  if (CHECK_ONLY) {
    log('');
    log(`日志文件: ${logFile}`);
    const allOk = tsErrors.length === 0 && !tscNotRun && ccOk;
    log(allOk ? '✔ 仅类型检查完成：全部通过' : `✘ 仅类型检查完成：存在问题（类型错误 ${tsErrors.length} 个${tscNotRun ? '；类型检查未能执行' : ''}${ccOk ? '' : '；内容体检未通过'}）`);
    saveLog();
    process.exit(allOk ? 0 : 1);
  }

  // 类型检查根本没跑起来：直接中止，不进入「要不要继续」的询问
  if (tscNotRun) {
    log('类型检查未能执行 -> 已中止（这不是类型错误，是检查本身没有运行）');
    saveLog();
    console.log('');
    console.log('✘ 类型检查未能执行（tsc 启动失败），已中止。请先执行 npm install，或把日志发给 AI：');
    console.log('  ' + logFile);
    process.exit(1);
  }

  // ---- 有类型错误时是否继续 ----
  if (tsErrors.length > 0) {
    console.log('');
    console.log('==================================================');
    console.log(` 类型检查发现 ${tsErrors.length} 个错误（vite 仍可能打包成功，但运行时可能异常）`);
    console.log('==================================================');
    for (const [file, arr] of groupByFile(tsErrors).slice(0, 10)) {
      console.log(`  ${String(arr.length).padStart(3)} 处  ${file}`);
    }
    console.log('');
    let goOn = true;
    if (STRICT) {
      goOn = false;
      console.log('严格模式：已中止。');
    } else if (!process.stdin.isTTY) {
      // 非交互环境（计划任务/管道）默认中止，绝不静默放行
      goOn = false;
      console.log('非交互环境：类型检查有错误，默认中止（不会自动打包带错的版本）。');
    } else {
      const ans = await ask('直接回车 = 仍然继续打包；输入 s 回车 = 中止并保留日志。你的选择：');
      goOn = ans !== 's';
    }
    log('');
    log(`类型检查有 ${tsErrors.length} 个错误 -> 用户选择：${goOn ? '继续打包' : '中止'}`);
    saveLog();
    if (!goOn) {
      console.log('');
      console.log('已中止。请把这个日志文件发给 AI：');
      console.log('  ' + logFile);
      process.exit(1);
    }
  }

  // ---- 步骤 2：打包游戏 ----
  log('----- [2] 打包游戏 (vite build) -----');
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const g = await run(nodeExe, [viteBin, 'build'], 'build:game', { stream: true });
  log(g.out.trim() || '（无输出）');
  log(`结果: ${g.code === 0 ? '✔ 成功' : '✘ 失败'}（耗时 ${(g.ms / 1000).toFixed(1)}s）`);
  log('');
  saveLog();
  if (g.code !== 0) return finish(false, '打包游戏失败', logFile, g.out);

  // ---- 步骤 3：打包编辑器 ----
  log('----- [3] 打包可视化开发编辑器 (vite build --config vite.config.editor.ts) -----');
  const e = await run(nodeExe, [viteBin, 'build', '--config', 'vite.config.editor.ts'], 'build:editor', { stream: true });
  log(e.out.trim() || '（无输出）');
  log(`结果: ${e.code === 0 ? '✔ 成功' : '✘ 失败'}（耗时 ${(e.ms / 1000).toFixed(1)}s）`);
  log('');
  saveLog();
  if (e.code !== 0) return finish(false, '打包编辑器失败', logFile, e.out);

  // ---- 步骤 4：复制中文名单文件 ----
  log('----- [4] 生成中文名单文件 -----');
  const p = await run(nodeExe, [join(ROOT, 'scripts', 'postbuild.mjs')], 'postbuild', { stream: true });
  log(p.out.trim() || '（无输出）');
  log(`结果: ${p.code === 0 ? '✔ 成功' : '✘ 失败'}`);
  log('');
  saveLog();
  if (p.code !== 0) return finish(false, '生成中文名单文件失败', logFile, p.out);

  const warn = tsErrors.length > 0 ? `（注意：类型检查有 ${tsErrors.length} 个错误）` : '';
  log(`总结: 构建完成 ${warn}`);
  saveLog();
  console.log('');
  console.log(`✔ 全部完成 ${warn}`);
  console.log(`日志文件: ${logFile}`);
  process.exit(0);
})().catch((err) => {
  const msg = err && err.stack ? err.stack : String(err);
  log('');
  log('----- [崩溃] 构建脚本自身异常 -----');
  log(msg);
  console.error('\n构建脚本异常：');
  console.error(msg);
  try { flushLog(); } catch { /* ignore */ }
  process.exit(1);
});

function finish(ok, reason, logFile, out) {
  log('');
  log(`总结: ${reason}`);
  saveLog();
  console.log('');
  console.log(`✘ ${reason}`);
  const tail = clean(out || '').split('\n').filter((l) => /error|Error|错误|failed/i.test(l)).slice(-15);
  if (tail.length) {
    console.log('关键错误信息：');
    for (const l of tail) console.log('  ' + l.trim());
  }
  console.log('完整日志（发给 AI 即可）：');
  console.log('  ' + logFile);
  process.exit(1);
}
