import { describe, expect, it } from 'vitest';
import { createProcessor, processor } from '../src/eslint.js';
import type { LintMessage } from '../src/eslint.js';

const file = `<script lang="ts">
  let { items } = $props();
</script>

<template lang="braceml">
  ul {
    each items as item (item.id) {
      li '{item.name}'
    }
  }
</template>

<style>
  ul { color: red; }
</style>
`;

/** an ESLint message at the first place `text` is in `code` */
function at(code: string, text: string, rule = 'some/rule'): LintMessage {
  const before = code.slice(0, code.indexOf(text)).split('\n');
  const line = before.length;
  const column = before[before.length - 1].length + 1;
  return { ruleId: rule, severity: 2, message: 'm', line, column, endLine: line, endColumn: column + text.length, fix: { range: [0, 1], text: '' }, suggestions: [] };
}

const lines = file.split('\n');
const where = (text: string) => {
  const line = lines.findIndex((l) => l.includes(text));
  return { line: line + 1, column: lines[line].indexOf(text) + 1 };
};

describe('ESLint processor', () => {
  it('gives ESLint the compiled markup as a .svelte file', () => {
    const [block] = processor.preprocess(file, 'App.svelte');
    expect(block).toMatchObject({ filename: '0.svelte' });
    const text = (block as { text: string }).text;
    expect(text).toContain('{#each items as item (item.id)}');
    expect(text).toContain('<script lang="ts">');
    expect(text).not.toContain('<template');
    processor.postprocess([[]], 'App.svelte');
  });

  it('moves a message in the template to its place in the BraceML source', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as { text: string }[];
    const [message] = p.postprocess([[at(block.text, 'item.name')]], 'App.svelte');
    expect(message).toMatchObject(where('item.name'));
    expect(message.endLine).toBe(message.line);
    expect(message.endColumn).toBe(message.column! + 'item.name'.length);
  });

  it('keeps a message in the script and moves one in the style, which comes after the template', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as { text: string }[];
    const messages = p.postprocess([[at(block.text, 'items }'), at(block.text, 'color: red')]], 'App.svelte');
    expect(messages[0]).toMatchObject(where('items }'));
    expect(messages[1]).toMatchObject(where('color: red'));
  });

  it('drops fixes and suggestions, whose offsets are in the copy', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as { text: string }[];
    const [message] = p.postprocess([[at(block.text, 'items }')]], 'App.svelte');
    expect(message).not.toHaveProperty('fix');
    expect(message).not.toHaveProperty('suggestions');
    expect(p.supportsAutofix).toBe(false);
  });

  it('lints a file with no BraceML block as it is', () => {
    const p = createProcessor();
    const plain = '<script>let a = 1;</script>\n<p>{a}</p>\n';
    expect(p.preprocess(plain, 'Plain.svelte')).toEqual([plain]);
    const message = at(plain, '{a}');
    expect(p.postprocess([[message]], 'Plain.svelte')).toEqual([message]);
  });

  it('reports a BraceML syntax error and does not lint the file', () => {
    const p = createProcessor();
    const broken = `<template lang="braceml">\n  p {name}\n</template>\n`;
    expect(p.preprocess(broken, 'Bad.svelte')).toEqual([]);
    const [message] = p.postprocess([], 'Bad.svelte');
    expect(message).toMatchObject({ ruleId: 'braceml/syntax', severity: 2, line: 2 });
  });
});
