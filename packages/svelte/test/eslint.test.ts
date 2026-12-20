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
  it('gives ESLint the compiled markup as a plain string, which ESLint lints under the name of the file', () => {
    const blocks = processor.preprocess(file, 'App.svelte');
    // an object with a `filename` would make ESLint lint a file of another name, in a folder named like the file
    expect(blocks).toHaveLength(1);
    expect(typeof blocks[0]).toBe('string');
    const text = blocks[0] as string;
    expect(text).toContain('{#each items as item (item.id)}');
    expect(text).toContain('<script lang="ts">');
    expect(text).not.toContain('<template');
    processor.postprocess([[]], 'App.svelte');
  });

  it('moves a message in the template to its place in the BraceML source', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as string[];
    const [message] = p.postprocess([[at(block, 'item.name')]], 'App.svelte');
    expect(message).toMatchObject(where('item.name'));
    expect(message.endLine).toBe(message.line);
    expect(message.endColumn).toBe(message.column! + 'item.name'.length);
  });

  it('keeps a message in the script and moves one in the style, which comes after the template', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as string[];
    const messages = p.postprocess([[at(block, 'items }'), at(block, 'color: red')]], 'App.svelte');
    expect(messages[0]).toMatchObject(where('items }'));
    expect(messages[1]).toMatchObject(where('color: red'));
  });

  it('drops fixes and suggestions, whose offsets are in the copy', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as string[];
    const [message] = p.postprocess([[at(block, 'items }')]], 'App.svelte');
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

describe('ESLint processor: one run does not leak into the next', () => {
  it('forgets the segments of an earlier run when the next run has a file with no block', () => {
    const p = createProcessor();
    p.preprocess(file, 'App.svelte');
    // the run was cut short (a rule threw), so postprocess was not called; the file was edited and has no block now
    const plain = '<script>let a = 1;</script>\n<p>{a}</p>\n';
    expect(p.preprocess(plain, 'App.svelte')).toEqual([plain]);
    const message = at(plain, '{a}');
    expect(p.postprocess([[message]], 'App.svelte')).toEqual([message]);
  });

  it('forgets the syntax error of an earlier run when the next run has a file with no block', () => {
    const p = createProcessor();
    p.preprocess(`<template lang="braceml">\n  p {name}\n</template>\n`, 'App.svelte');
    const plain = '<p>hi</p>\n';
    expect(p.preprocess(plain, 'App.svelte')).toEqual([plain]);
    expect(p.postprocess([[]], 'App.svelte')).toEqual([]);
  });
});

describe('ESLint processor: syntax errors', () => {
  const two = `<script>let a = 1;</script>\n<template lang="braceml">\n  p {foo}\n  div {\n    span {bar}\n  }\n</template>\n`;

  it('reports every error of the file, each with its reason alone as the message', () => {
    const p = createProcessor();
    expect(p.preprocess(two, 'Bad.svelte')).toEqual([]);
    const messages = p.postprocess([], 'Bad.svelte');
    expect(messages.map((m) => [m.ruleId, m.severity, m.line])).toEqual([
      ['braceml/syntax', 2, 3],
      ['braceml/syntax', 2, 5],
    ]);
    for (const m of messages) {
      expect(m.message).not.toContain('\n');
      expect(m.message).not.toMatch(/\(Bad\.svelte:|\(\d+:\d+\)/);
    }
  });

  it('covers the code the error is about, when the parser knows where it ends', () => {
    const p = createProcessor();
    p.preprocess(`<script></script>\n<template lang="braceml">\n  p class=a class=b\n</template>\n`, 'Bad.svelte');
    const [message] = p.postprocess([], 'Bad.svelte');
    expect(message).toMatchObject({ line: 3, column: 13, endLine: 3, endColumn: 18 });
    expect(message.message).toMatch(/^Duplicate attribute 'class'/);
  });
});

describe('ESLint processor: positions', () => {
  it('keeps a message that ends past its source line on that line', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as string[];
    // `</li>` is longer than the BraceML `li '{item.name}'` it comes from, so its column is past the end of the source line
    const [message] = p.postprocess([[at(block, '</li>')]], 'App.svelte');
    const source = lines[message.line! - 1];
    expect(source).toContain('li ');
    expect(message.column! - 1).toBeLessThanOrEqual(source.length);
    if (message.endLine !== undefined) {
      expect(message.endLine).toBe(message.line);
      expect(message.endColumn! - 1).toBeLessThanOrEqual(source.length);
    }
  });

  it('moves a message at the end of the file, which is a shorter file in the copy, to the end of the source', () => {
    const p = createProcessor();
    const [block] = p.preprocess(file, 'App.svelte') as string[];
    const copyLines = block.split('\n');
    expect(copyLines.length).toBeLessThan(lines.length);
    const message: LintMessage = { ruleId: 'some/rule', severity: 2, message: 'm', line: copyLines.length, column: 1 };
    const [moved] = p.postprocess([[message]], 'App.svelte');
    expect(moved).toMatchObject({ line: lines.length, column: 1 });
  });
});

describe('ESLint processor: BraceML warnings', () => {
  const piped = `<script>let x = 1;\nfunction f(v) { return v; }</script>\n<template lang="braceml">\n  p '{x | f}'\n</template>\n`;

  it('reports a warning of the template as an ESLint warning of the rule braceml/lint', () => {
    const p = createProcessor();
    p.preprocess(piped, 'App.svelte');
    const messages = p.postprocess([[]], 'App.svelte');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ ruleId: 'braceml/lint', severity: 1, line: 4 });
    expect(messages[0].message).not.toContain('\n');
    expect(messages[0].column).toBe(piped.split('\n')[3].indexOf('|') + 1);
  });

  it('reports no warning for a template that has none, and none for a file with a syntax error', () => {
    const p = createProcessor();
    p.preprocess(file, 'App.svelte');
    expect(p.postprocess([[]], 'App.svelte')).toEqual([]);
    p.preprocess(`<template lang="braceml">\n  p {x | f}\n</template>\n`, 'App.svelte');
    expect(p.postprocess([], 'App.svelte').map((m) => m.ruleId)).toEqual(['braceml/syntax']);
  });
});
