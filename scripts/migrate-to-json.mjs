// 一次性迁移：把 content/*.ts 里的数据导出为 content/data/*.json
//
// 做法：用 esbuild 把每个 .ts 打包成 ESM（枚举引用会求值成字符串），
// 通过 data: URL 动态导入，再 JSON.stringify 落盘。
// 原 .ts 会先备份到 .workbuddy/backup/content-ts-<时间戳>/，再被薄壳覆盖。
//
// 用法：node scripts/migrate-to-json.mjs

import { build } from 'esbuild';
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'content', 'data');

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const BACKUP_DIR = join(ROOT, '.workbuddy', 'backup', `content-ts-${stamp}`);

async function loadModule(tsPath) {
  const result = await build({
    entryPoints: [tsPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const url = 'data:text/javascript;base64,' + Buffer.from(code, 'utf8').toString('base64');
  return import(url);
}

function writeJson(name, value) {
  const file = join(DATA_DIR, name);
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf8' });
  console.log(`  ✔ ${name}  (${JSON.stringify(value).length} bytes)`);
}

function backup(tsRelPath) {
  const src = join(ROOT, tsRelPath);
  if (!existsSync(src)) return;
  copyFileSync(src, join(BACKUP_DIR, tsRelPath.replace(/[\\/]/g, '__')));
}

(async () => {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(BACKUP_DIR, { recursive: true });

  console.log('备份原文件到 ' + BACKUP_DIR);
  for (const f of ['content/events.ts', 'content/characters.ts', 'content/locations.ts', 'content/progress.ts']) {
    backup(f);
  }

  console.log('导出 JSON：');
  const events = await loadModule(join(ROOT, 'content', 'events.ts'));
  if (!Array.isArray(events.GAME_EVENTS)) throw new Error('events.ts 没有导出 GAME_EVENTS 数组');
  writeJson('events.json', events.GAME_EVENTS);

  const chars = await loadModule(join(ROOT, 'content', 'characters.ts'));
  if (!Array.isArray(chars.CHARACTER_ROSTER)) throw new Error('characters.ts 没有导出 CHARACTER_ROSTER 数组');
  writeJson('characters.json', chars.CHARACTER_ROSTER);

  const locs = await loadModule(join(ROOT, 'content', 'locations.ts'));
  if (!Array.isArray(locs.LOCATIONS)) throw new Error('locations.ts 没有导出 LOCATIONS 数组');
  writeJson('locations.json', locs.LOCATIONS);

  const prog = await loadModule(join(ROOT, 'content', 'progress.ts'));
  writeJson('unlocks.json', {
    characters: prog.CHARACTER_UNLOCKS ?? {},
    locations: prog.LOCATION_UNLOCKS ?? {},
  });

  console.log('完成。接下来把 4 个 .ts 改写成薄壳。');
})().catch((e) => { console.error(e); process.exit(1); });
