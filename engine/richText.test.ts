// ============================================================
// engine/richText.test.ts — 全局富文本解析与编辑工具单元测试
// 运行：npx --yes tsx --test engine/richText.test.ts
// ============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseRichText,
    stripRichText,
    hasRichTextMarkup,
    applyRichWrap,
    clearRichTextSelection,
    isValidHexColor,
} from './richText';

test('plain text passes through unchanged without markup', () => {
    const src = '白塔的警报声突然响起，走廊灯光闪烁不定。';
    const runs = parseRichText(src);
    assert.deepEqual(runs, [
        { text: src, bold: false, italic: false, underline: false, highlight: false },
    ]);
    assert.equal(stripRichText(src), src);
    assert.equal(hasRichTextMarkup(src), false);
});

test('parses bold, italic, underline, highlight, and preset colors', () => {
    const src = '警告：**[red]污染超限[/red]**，请*立即*前往__白塔大厅__提交[hl]核心报告[/hl]。';
    const runs = parseRichText(src);

    assert.equal(stripRichText(src), '警告：污染超限，请立即前往白塔大厅提交核心报告。');
    assert.equal(hasRichTextMarkup(src), true);

    const redBold = runs.find(r => r.text === '污染超限');
    assert.ok(redBold);
    assert.equal(redBold.bold, true);
    assert.equal(redBold.color, 'red');

    const italicRun = runs.find(r => r.text === '立即');
    assert.ok(italicRun?.italic);

    const underlineRun = runs.find(r => r.text === '白塔大厅');
    assert.ok(underlineRun?.underline);

    const hlRun = runs.find(r => r.text === '核心报告');
    assert.ok(hlRun?.highlight);
});

test('validates custom hex colors and rejects unsafe values', () => {
    assert.equal(isValidHexColor('#e11d48'), true);
    assert.equal(isValidHexColor('#abc'), true);
    assert.equal(isValidHexColor('red;background:url(x)'), false);

    const safeRuns = parseRichText('注意[color=#e11d48]危险频段[/color]');
    assert.equal(safeRuns[1]?.color, '#e11d48');

    const unsafeSrc = '注意[color=red;x:1]普通文本[/color]';
    const unsafeRuns = parseRichText(unsafeSrc);
    assert.equal(unsafeRuns[0]?.color, undefined);
    assert.equal(unsafeRuns[0]?.text, unsafeSrc);
});

test('handles nested same-type color tags and unclosed markers gracefully', () => {
    const nested = '[cyan]外层[cyan]内层[/cyan]继续[/cyan]';
    const nestedRuns = parseRichText(nested);
    assert.equal(stripRichText(nested), '外层内层继续');
    assert.equal(nestedRuns.every(r => r.color === 'cyan'), true);

    const unclosed = '未闭合的 **星号 与 [red]标签';
    assert.equal(stripRichText(unclosed), unclosed);
    assert.equal(hasRichTextMarkup(unclosed), false);
});

test('supports backslash escapes without turning literals into formatting', () => {
    const escaped = '保留星号 \\*测试\\* 与 \\[red]字面值';
    assert.equal(stripRichText(escaped), '保留星号 *测试* 与 [red]字面值');
    assert.equal(hasRichTextMarkup(escaped), false);
});

test('applyRichWrap wraps selection and inserts placeholder on empty cursor', () => {
    const wrapped = applyRichWrap('前往白塔大厅报到', 2, 6, { color: 'cyan' });
    assert.equal(wrapped.value, '前往[cyan]白塔大厅[/cyan]报到');
    assert.equal(wrapped.value.slice(wrapped.selectionStart, wrapped.selectionEnd), '白塔大厅');

    // Chain bold onto the inner selection
    const chained = applyRichWrap(wrapped.value, wrapped.selectionStart, wrapped.selectionEnd, 'bold');
    assert.equal(chained.value, '前往[cyan]**白塔大厅**[/cyan]报到');
    assert.equal(chained.value.slice(chained.selectionStart, chained.selectionEnd), '白塔大厅');

    // Empty cursor inserts placeholder and selects it
    const inserted = applyRichWrap('提示：', 3, 3, 'highlight');
    assert.equal(inserted.value, '提示：[hl]高亮关键词[/hl]');
    assert.equal(inserted.value.slice(inserted.selectionStart, inserted.selectionEnd), '高亮关键词');
});

test('clearRichTextSelection strips markup in selection or entire string', () => {
    const src = '请[red]**注意**[/red]这里和[cyan]那里[/cyan]';
    const partial = clearRichTextSelection(src, 1, 18);
    assert.equal(partial.value, '请注意这里和[cyan]那里[/cyan]');

    const full = clearRichTextSelection(src, 0, 0);
    assert.equal(full.value, '请注意这里和那里');
});
