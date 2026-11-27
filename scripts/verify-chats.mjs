// ============================================================
// scripts/verify-chats.mjs — 通讯对话树表单逻辑的断言网（常驻回归）
//
// 守的是 editor/chatForm.ts（ChatsCard 的全部表单动作 + 内联问题检测）：
//   · 树跟随角色生命周期（ensureTree / removeTree / rekeyTree）
//   · 节点增删改的不变量（removeNode 不级联改写 / renameNode 全树改写）
//   · 选项增删改（patchOption 的「显式 undefined = 删键」口径）
//   · chatProblemsOf 的可见提示（玩家在编辑器里看到的每一条问题文案）
//
// 为什么是 .mjs + --experimental-strip-types：直接实跑被测对象本身
// （editor/chatForm.ts 只 import type，node 装得进来），不引测试框架、零 npm 依赖。
// 刻意**不 import content/validateContent.ts**：它有运行期 import '../types'
// 无后缀，strip-types 装不进来 —— 结构体检的断言在 check-content.mjs 的 A19。
//
// 期望值一律写死字面量（含入口状态名 'initial'），不从被测模块 import 常量。
//
// 用法：node --experimental-strip-types scripts/verify-chats.mjs
//   （失败条数 > 0 时 exit 1；已接进 npm test 与 build-with-log.mjs [1.5]）
// ============================================================

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
    ensureTree, removeTree, rekeyTree,
    addNode, removeNode, renameNode, patchNodePrompt,
    addOption, removeOption, patchOption, chatProblemsOf,
} from '../editor/chatForm.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
    if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ' + extra : '')); }
    else { fail++; console.log('  ✗ ' + name + (extra ? '  ' + extra : '')); }
};

// ---------------------------------------------------------------
// 夹具：两棵手写树。ALEX 带一条跨状态跳转（initial → state_2）和
// 一条带 changes 的自环；SAMUEL 只有单状态自环。
// ---------------------------------------------------------------
const mkDoc = () => ({
    version: 1,
    chats: {
        ALEX: {
            initial: {
                prompt: '有事？',
                options: [
                    { text: '聊聊', reply: '……', nextState: 'initial', changes: [{ target: 'ALEX', stat: 'craving', value: 2 }] },
                    { text: '深入聊聊', reply: '说吧。', nextState: 'state_2' },
                ],
            },
            state_2: {
                prompt: '我在听。',
                options: [{ text: '回去吧', reply: '嗯。', nextState: 'initial' }],
            },
        },
        SAMUEL: {
            initial: {
                prompt: '有何贵干？',
                options: [{ text: '向您问好', reply: '收到了。', nextState: 'initial' }],
            },
        },
    },
});
const mkEmpty = () => ({ version: 1, chats: {} });

console.log('=== 1. ensureTree：给没有树的角色造入口 ===');
{
    const doc = mkEmpty();
    const d1 = ensureTree(doc, 'ZERO');
    const tree = d1.chats.ZERO;
    ok('新树带 initial 节点', !!tree && !!tree.initial);
    ok('initial 恰好 1 条占位选项', tree.initial.options.length === 1, String(tree.initial.options.length));
    ok('占位选项 text / reply / nextState 写死核对',
        tree.initial.options[0].text === '你好。'
        && tree.initial.options[0].reply === '……'
        && tree.initial.options[0].nextState === 'initial',
        JSON.stringify(tree.initial.options[0]));
    ok('initial 的 prompt 是「……」', tree.initial.prompt === '……', tree.initial.prompt);
    ok('纯函数：不就地修改原文档', doc.chats.ZERO === undefined);
    const d2 = ensureTree(d1, 'ZERO');
    ok('已有树时幂等（原样返回同一引用）', d2 === d1);
}

console.log('\n=== 2. removeTree：整棵删除 ===');
{
    const doc = mkDoc();
    const d1 = removeTree(doc, 'ALEX');
    ok('删除后键消失', d1.chats.ALEX === undefined && 'ALEX' in d1.chats === false);
    ok('其他角色的树原样保留', d1.chats.SAMUEL === doc.chats.SAMUEL);
    const d2 = removeTree(doc, 'NOBODY');
    ok('对无树角色原样返回（同一引用）', d2 === doc);
}

console.log('\n=== 3. rekeyTree：角色改 id 时树跟着换键 ===');
{
    const doc = mkDoc();
    const d1 = rekeyTree(doc, 'ALEX', 'ALEX_V2');
    ok('换键成功：新键在、旧键消失', !!d1.chats.ALEX_V2 && d1.chats.ALEX === undefined);
    ok('树内容跟着走（initial 还在）', !!d1.chats.ALEX_V2.initial);
    ok('其他键原样保留', d1.chats.SAMUEL === doc.chats.SAMUEL);
    ok('from 不存在 → 原样返回', rekeyTree(doc, 'NOBODY', 'X') === doc);
    ok('to 已被占用 → 原样返回（避免两棵树合并丢数据）', rekeyTree(doc, 'ALEX', 'SAMUEL') === doc);
    ok('from === to → 原样返回', rekeyTree(doc, 'ALEX', 'ALEX') === doc);
}

console.log('\n=== 4. addNode：新状态名避开现有 ===');
{
    const doc = mkDoc();
    const d1 = addNode(doc, 'SAMUEL'); // SAMUEL 树里只有 initial
    ok('只有 initial 时新状态名是 state_2', !!d1.chats.SAMUEL.state_2,
        Object.keys(d1.chats.SAMUEL).join(','));
    const d2 = addNode(d1, 'SAMUEL');
    ok('已有 state_2 时跳过，生成 state_3', !!d2.chats.SAMUEL.state_3,
        Object.keys(d2.chats.SAMUEL).join(','));
    ok('原有节点不受影响', d2.chats.SAMUEL.initial === doc.chats.SAMUEL.initial);
}

console.log('\n=== 5. removeNode：不级联改写，死链交给问题检测 ===');
{
    const doc = mkDoc();
    const d1 = removeNode(doc, 'ALEX', 'state_2');
    ok('删除后 state_2 消失', d1.chats.ALEX.state_2 === undefined);
    ok('其他选项的 nextState 悬空不改写（设计：不级联）',
        d1.chats.ALEX.initial.options[1].nextState === 'state_2',
        d1.chats.ALEX.initial.options[1].nextState);
    const problems = chatProblemsOf(d1, 'ALEX');
    ok('chatProblemsOf 报出死链（含「断线」或「不存在」）',
        problems.some(p => p.includes('断线') || p.includes('不存在')),
        JSON.stringify(problems));
    ok('删除不存在的状态 → 原样返回', removeNode(doc, 'ALEX', 'nope') === doc);
}

console.log('\n=== 6. renameNode：全树一致改写指向旧名的 nextState ===');
{
    const doc = mkDoc();
    const d1 = renameNode(doc, 'ALEX', 'state_2', 'bond');
    ok('改名后旧键消失、新键出现', d1.chats.ALEX.state_2 === undefined && !!d1.chats.ALEX.bond);
    ok('指向旧名的 nextState 全部改写为新名',
        d1.chats.ALEX.initial.options[1].nextState === 'bond',
        d1.chats.ALEX.initial.options[1].nextState);
    ok('指向别处的 nextState 不动',
        d1.chats.ALEX.bond.options[0].nextState === 'initial'
        && d1.chats.ALEX.initial.options[0].nextState === 'initial');
    ok('改名后不再有死链', chatProblemsOf(d1, 'ALEX').length === 0,
        JSON.stringify(chatProblemsOf(d1, 'ALEX')));
    ok('新名与现有状态冲突 → 原样返回', renameNode(doc, 'ALEX', 'state_2', 'initial') === doc);
    ok('新名为空白 → 原样返回', renameNode(doc, 'ALEX', 'state_2', '   ') === doc);
    ok('旧名不存在 → 原样返回', renameNode(doc, 'ALEX', 'nope', 'x') === doc);
}

console.log('\n=== 7. patchNodePrompt / addOption / removeOption / patchOption ===');
{
    const doc = mkDoc();
    const d1 = patchNodePrompt(doc, 'ALEX', 'initial', '换了开场白');
    ok('patchNodePrompt 只改 prompt', d1.chats.ALEX.initial.prompt === '换了开场白'
        && d1.chats.ALEX.initial.options === doc.chats.ALEX.initial.options);

    const d2 = addOption(doc, 'ALEX', 'initial');
    const added = d2.chats.ALEX.initial.options[2];
    ok('addOption 追加到末尾', d2.chats.ALEX.initial.options.length === 3 && !!added);
    ok('新选项默认留在当前状态（nextState === 所在状态名）',
        added.nextState === 'initial', added.nextState);
    ok('新选项占位文案写死核对', added.text === '新消息' && added.reply === '……');

    const d3 = removeOption(doc, 'ALEX', 'initial', 0);
    ok('removeOption 按索引删（剩 1 条，原来的第 2 条顶上来）',
        d3.chats.ALEX.initial.options.length === 1
        && d3.chats.ALEX.initial.options[0].text === '深入聊聊',
        JSON.stringify(d3.chats.ALEX.initial.options));

    const d4 = patchOption(doc, 'ALEX', 'initial', 0, { reply: '改过的回复' });
    const merged = d4.chats.ALEX.initial.options[0];
    ok('patchOption 部分字段合并：reply 被改',
        merged.reply === '改过的回复', merged.reply);
    ok('patchOption 未提及字段保留（text / nextState / changes 都在）',
        merged.text === '聊聊' && merged.nextState === 'initial'
        && Array.isArray(merged.changes) && merged.changes.length === 1);
    const d5 = patchOption(doc, 'ALEX', 'initial', 0, { changes: undefined });
    const stripped = d5.chats.ALEX.initial.options[0];
    ok('patchOption 显式传 undefined = 删键（changes 键消失）',
        !('changes' in stripped), JSON.stringify(Object.keys(stripped)));
    ok('删键后其他字段不受影响', stripped.text === '聊聊' && stripped.reply === '……');
}

console.log('\n=== 8. chatProblemsOf：玩家可见的问题提示 ===');
{
    ok('没有树的角色 → 无提示', chatProblemsOf(mkDoc(), 'NOBODY').length === 0);

    const emptyTree = { version: 1, chats: { X: {} } };
    const pEmpty = chatProblemsOf(emptyTree, 'X');
    ok('空树（0 个状态）→ 有提示', pEmpty.length === 1, JSON.stringify(pEmpty));

    const noInitial = { version: 1, chats: { X: { state_2: { prompt: 'p', options: [{ text: 'a', reply: 'b', nextState: 'state_2' }] } } } };
    ok('缺 initial → 提示里含 initial',
        chatProblemsOf(noInitial, 'X').some(p => p.includes('initial')),
        JSON.stringify(chatProblemsOf(noInitial, 'X')));

    const noOptions = { version: 1, chats: { X: { initial: { prompt: 'p', options: [] } } } };
    ok('状态 0 选项 → 提示含「卡住」',
        chatProblemsOf(noOptions, 'X').some(p => p.includes('卡住')),
        JSON.stringify(chatProblemsOf(noOptions, 'X')));

    const blankText = { version: 1, chats: { X: { initial: { prompt: 'p', options: [{ text: '  ', reply: 'b', nextState: 'initial' }] } } } };
    ok('text 空白 → 提示玩家消息为空',
        chatProblemsOf(blankText, 'X').some(p => p.includes('玩家消息为空')),
        JSON.stringify(chatProblemsOf(blankText, 'X')));

    const blankReply = { version: 1, chats: { X: { initial: { prompt: 'p', options: [{ text: 'a', reply: '', nextState: 'initial' }] } } } };
    ok('reply 空白 → 提示角色回复为空',
        chatProblemsOf(blankReply, 'X').some(p => p.includes('角色回复为空')),
        JSON.stringify(chatProblemsOf(blankReply, 'X')));

    const deadLink = { version: 1, chats: { X: { initial: { prompt: 'p', options: [{ text: 'a', reply: 'b', nextState: 'ghost' }] } } } };
    ok('nextState 死链 → 提示（含「断线」或「不存在」）',
        chatProblemsOf(deadLink, 'X').some(p => p.includes('断线') || p.includes('不存在')),
        JSON.stringify(chatProblemsOf(deadLink, 'X')));
}

console.log(`\n===== verify-chats 结果：${pass} 通过 / ${fail} 失败 =====`);
if (fail > 0) {
    console.log('✘ 通讯对话树表单断言失败 —— 对话编辑器可能改坏数据或漏报死链，禁止放行本次构建。');
    process.exit(1);
}
console.log('✔ 通讯对话树（chatForm）断言全部通过');
process.exit(0);
