import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { compile, preprocess } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { generatedPosition, joinWithMap, originalOffset, parse, printMarkup, printMarkupTracked } from '@braceml/core';
import { vueDialect } from '@braceml/vue';
import { angularDialect } from '@braceml/angular';
import { compileJsx } from '@braceml/react/compiler';
import { printAstro } from '../packages/astro/src/index.js';
import { braceml, compileSvelteFile } from '@braceml/svelte';
import { transformBraceML } from '@braceml/react/vite';
import { transformVue } from '@braceml/vue/vite';
import { compileAngularWithMap } from '@braceml/angular';
import { transformAstro } from '@braceml/astro/vite';
import { markdown } from '@braceml/markdown';

const lineOf = (code: string, text: string) => code.slice(0, code.indexOf(text)).split('\n').length;
const columnOf = (code: string, text: string) => {
  const at = code.indexOf(text);
  return at - code.lastIndexOf('\n', at) - 1;
};
const trace = (map: unknown, code: string, text: string) =>
  originalPositionFor(new TraceMap(map as never), { line: lineOf(code, text), column: columnOf(code, text) });

describe('joinWithMap', () => {
  it('maps copied lines and generated lines', () => {
    const source = 'one\ntwo\nthree\n';
    const { code, map } = joinWithMap(source, [
      { start: 0, end: 4 },
      { code: '  TWO', offsets: [4] },
      { start: 7, end: source.length },
    ]);
    expect(code).toBe('one\n  TWO\nthree\n');
    expect(trace(map, code, 'one')).toMatchObject({ line: 1, column: 0 });
    expect(trace(map, code, 'TWO')).toMatchObject({ line: 2, column: 0 });
    expect(trace(map, code, 'three').line).toBe(3);
  });
});

describe('svelte preprocessor', () => {
  const file = ['<script>', '  let a = 1;', '  const handler = () => a;', '</script>', '', '<template lang="braceml">', '  div {', "    h1 'Hi'", '', "    p.note onclick={handler} 'x'", '  }', '</template>', '', '<style>', '  p { color: red; }', '</style>', ''].join('\n');

  it('maps markup and the rest of the file', async () => {
    const { code, map } = braceml().markup({ content: file, filename: 'App.svelte' })!;
    expect(trace(map, code, '<p class="note"').line).toBe(10);
    expect(trace(map, code, '<h1').line).toBe(8);
    expect(trace(map, code, '<style>').line).toBe(14);
    expect(trace(map, code, 'let a').line).toBe(2);
  });

  it('survives the Svelte compiler', async () => {
    const processed = await preprocess(file, [braceml()], { filename: 'App.svelte' });
    const { js } = compile(processed.code, { filename: 'App.svelte', sourcemap: processed.map as never });
    const at = js.code.lastIndexOf('handler');
    const line = js.code.slice(0, at).split('\n').length;
    const column = at - js.code.lastIndexOf('\n', at) - 1;
    expect(originalPositionFor(new TraceMap(js.map as never), { line, column }).line).toBe(10);
  });
});

describe('svelte source map columns', () => {
  // each eN sits in a different construct; a diagnostic at it must map to its own column
  const template = [
    "  p 'Hi {e1.name} and {e2}'",
    '  a href="/u/{e3.id}" title={e4} {...e5} {@attach e6(x)} class={e7} {',
    "    'x'",
    '  }',
    '  img({e8} alt=x)',
    '  if e9 > 1 {',
    "    p 'a'",
    '  } else if e10 {',
    "    p 'b'",
    '  }',
    '  each e11 as { id }, i (id) {',
    '    @const e12 = id * 2',
    '    @render e13(id)',
    '  }',
    '  await e14 then e15 {',
    '    @html e16',
    '  } catch e17 {',
    "    p '{e17}'",
    '  }',
    '  key e18 {',
    "    p 'k'",
    '  }',
    '  snippet e19(e20: string) {',
    '    @debug e21',
    '  }',
    "  Card e22='v' disabled",
  ];
  const file = ['<script lang="ts">', '  let x = 1;', '</script>', '', '<template lang="braceml">', ...template, '</template>', ''].join('\n');

  it.each(Array.from({ length: 22 }, (_, i) => `e${i + 1}`))('maps %s to its own column', (name) => {
    const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte', allowUnknownTags: true })!;
    const word = new RegExp(`\\b${name}\\b`);
    const at = code.search(word);
    expect(at).toBeGreaterThan(-1);
    const line = code.slice(0, at).split('\n').length - 1;
    const column = at - code.lastIndexOf('\n', at - 1) - 1;
    expect(originalOffset(segments, line, column)).toBe(file.search(word));
  });

  it('maps each expression to its own column with CRLF line ends', () => {
    const crlf = file.replace(/\n/g, '\r\n');
    const { code, segments } = compileSvelteFile(crlf, { filename: 'App.svelte', allowUnknownTags: true })!;
    sameColumns(mapped(code, segments, crlf, names(22)));
  });

  it('maps each expression in the source to its place in the output', () => {
    const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte', allowUnknownTags: true })!;
    const lines = code.split('\n');
    const wrong = Array.from({ length: 22 }, (_, i) => `e${i + 1}`).filter((name) => {
      const at = generatedPosition(segments, file.search(new RegExp(`\\b${name}\\b`)));
      return !at || !lines[at.line].startsWith(name, at.column);
    });
    expect(wrong).toEqual([]);
    // in a tag name or text, which the output doesn't copy, there is no position
    expect(generatedPosition(segments, file.indexOf("'x'"))).toBe(null);
  });

  it('maps each expression in a block body that mixes text with elements, printed on one line', () => {
    const lines = [
      '  if e1 {',
      "    'a {e2} '",
      "    b title={e3} '{e4}'",
      "    ' c'",
      '  }',
      '  each e5 as e6 {',
      "    '{e6.n}' i '{e7}'",
      '  }',
    ];
    const mixed = ['<script lang="ts">', '  let x = 1;', '</script>', '', '<template lang="braceml">', ...lines, '</template>', ''].join('\n');
    const { code, segments } = compileSvelteFile(mixed, { filename: 'App.svelte' })!;
    expect(code).toContain('a {e2} <b title={e3}>{e4}</b> c\n');
    sameColumns(mapped(code, segments, mixed, names(7)));
  });

  it('maps an element and an attribute name to the source', () => {
    const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte', allowUnknownTags: true })!;
    const position = (text: string) => {
      const at = code.indexOf(text);
      return originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);
    };
    expect(position('Card')).toBe(file.indexOf('Card'));
    expect(position('disabled')).toBe(file.indexOf('disabled'));
  });
});

describe('svelte source map: a block that does not start its line, and text after it on the line', () => {
  const T = '<template lang="braceml">';
  /** the 1-based line and 0-based column in the source that `text` of the compiled file maps to */
  const traceFile = (source: string, text: string) => {
    const { code, map } = compileSvelteFile(source, { filename: 'A.svelte' })!;
    const { line, column } = trace(map, code, text);
    return { line, column };
  };
  const where = (source: string, text: string) => ({ line: lineOf(source, text), column: columnOf(source, text) });

  it('maps the first element of an indented block to its place, not to the opening tag', () => {
    const source = `  ${T}\n  p 'Hello'\n</template>\n`;
    // the compiled line is `  <p>Hello</p>`, whose `<p` comes from the `p` on line 2
    expect(traceFile(source, '<p>')).toEqual({ line: 2, column: 2 });
    const { segments } = compileSvelteFile(source, { filename: 'A.svelte' })!;
    expect(originalOffset(segments, 0, 2)).toBe(source.indexOf("p 'Hello'"));
  });

  it('maps an element on the line of an opening tag that follows other markup', () => {
    const source = `<div>${T}\n  p 'Hello'\n</template></div>\n`;
    expect(traceFile(source, '<p>')).toEqual({ line: 2, column: 2 });
  });

  it('maps the script that follows </template> on the same line to its own place', () => {
    const source = `${T}p 'a'</template><script>let abc = 1;</script>\n`;
    const { code, segments } = compileSvelteFile(source, { filename: 'A.svelte' })!;
    expect(code).toBe("<p>a</p><script>let abc = 1;</script>\n");
    expect(traceFile(source, '<script>')).toEqual(where(source, '<script>'));
    const at = code.indexOf('abc');
    expect(originalOffset(segments, 0, at)).toBe(source.indexOf('abc'));
  });

  it('maps a style that follows a block of several lines on the line of its </template>', () => {
    const source = `<p>x</p>\n${T}\n  p 'a'\n  p 'b'\n</template><style>\n  p { color: red; }\n</style>\n`;
    expect(traceFile(source, '<style>')).toEqual(where(source, '<style>'));
    expect(traceFile(source, 'color').line).toBe(where(source, 'color').line);
  });

  it('maps the last line of the file, which the copy shortens, to the end of the source', () => {
    const source = `<script>let a = 1;</script>\n\n${T}\n  p 'a'\n  p 'b'\n</template>\n`;
    const { code, segments } = compileSvelteFile(source, { filename: 'A.svelte' })!;
    const last = code.split('\n').length - 1;
    expect(code.endsWith('\n')).toBe(true);
    expect(originalOffset(segments, last, 0)).toBe(source.length);
  });
});

describe('originalOffset with the source', () => {
  const source = "ul {\n  li 'x'\n}\n";
  const segments = [[{ column: 0, offset: 0 }], [{ column: 0, offset: 5 }]];

  it('goes past the end of the line of its segment without the source, and stops at the line end with it', () => {
    expect(originalOffset(segments, 1, 20)).toBe(25);
    expect(originalOffset(segments, 1, 20, source)).toBe(source.indexOf('\n', 5));
    expect(originalOffset(segments, 1, 3, source)).toBe(8);
  });

  it('stops before the \\r of a CRLF line end', () => {
    const crlf = source.replace(/\n/g, '\r\n');
    expect(originalOffset([[{ column: 0, offset: 0 }]], 0, 20, crlf)).toBe(crlf.indexOf('\r'));
  });
});

/** for each eN in code, the offset its position maps back to, next to its offset in the source */
function mapped(code: string, segments: Parameters<typeof originalOffset>[0], source: string, names: string[]) {
  return names.map((name) => {
    const word = new RegExp(`\\b${name}\\b`);
    const at = code.search(word);
    if (at === -1) return [name, 'missing', source.search(word)];
    const line = code.slice(0, at).split('\n').length - 1;
    const column = at - code.lastIndexOf('\n', at - 1) - 1;
    return [name, originalOffset(segments, line, column), source.search(word)];
  });
}
const names = (n: number) => Array.from({ length: n }, (_, i) => `e${i + 1}`);
const sameColumns = (rows: unknown[][]) => expect(rows.filter(([, got, want]) => got !== want)).toEqual([]);

describe('vue source map columns', () => {
  const template = [
    "  p 'Hi {e1.name} and {e2}'",
    '  a href="/u/{e3.id}" title={e4} {...e5} class={e6} class:on={e7} style:color={e8} onclick={e9} {',
    "    'x'",
    '  }',
    '  input bind:value={e10} :placeholder="e11"',
    '  if e12 > 1 {',
    "    p 'a'",
    '  } else if e13 {',
    "    p 'b'",
    '  }',
    '  each e14 as e15, e16 (e15.id) {',
    "    li '{e15.name}'",
    '  }',
    '  key e17 {',
    "    p 'k'",
    '  }',
    "  div > @html e18",
  ];
  const file = ['<script setup lang="ts">', 'const x = 1;', '</script>', '', '<template lang="braceml">', ...template, '</template>', ''].join('\n');

  it('maps each expression to its own column', () => {
    const { code, segments } = transformVue(file, 'App.vue')!;
    sameColumns(mapped(code, segments, file, names(17)));
  });

  it('maps each expression to its own column with CRLF line ends', () => {
    const crlf = file.replace(/\n/g, '\r\n');
    const { code, segments } = transformVue(crlf, 'App.vue')!;
    sameColumns(mapped(code, segments, crlf, names(17)));
  });
});

describe('angular source map columns', () => {
  const source = [
    "p 'Hi {e1.name} and {e2}'",
    'a href="/u/{e3.id}" title={e4} class={e5} class:on={e6} (click)="e7()" {',
    "  'x'",
    '}',
    'if e8 > 1 {',
    "  p 'a'",
    '} else if e9 {',
    "  p 'b'",
    '}',
    'each e10 as e11, e12 (e11.id) {',
    '  @const e13 = e11.n * 2',
    "  li '{e13}'",
    '}',
    'switch e14 {',
    "  case 'a' { p 'a' }",
    '}',
    'snippet row(item) {',
    "  p '{item}'",
    '}',
    '@render row(e15)',
    '',
  ].join('\n');

  it('maps each expression to its own column', () => {
    const { code, segments } = compileAngularWithMap(source, { filename: 'app.component.braceml' });
    sameColumns(mapped(code, segments, source, names(15)));
  });

  it('maps each expression to its own column with CRLF line ends', () => {
    const crlf = source.replace(/\n/g, '\r\n');
    const { code, segments } = compileAngularWithMap(crlf, { filename: 'app.component.braceml' });
    sameColumns(mapped(code, segments, crlf, names(15)));
  });
});

describe('astro vite plugin', () => {
  const file = ['---', "const posts = [{ slug: 'a', title: 'A' }];", '---', '', '<template lang="braceml">', '  ul {', '    each posts as post {', "      li.post '{post.title}'", '    }', '  }', '</template>', '', '<style>', '  .post { color: red; }', '</style>', ''].join('\n');

  it('keeps the frontmatter and the styles, and maps the markup back', () => {
    const { code, map } = transformAstro(file, 'Page.astro')!;
    expect(code.startsWith("---\nconst posts = [{ slug: 'a', title: 'A' }];\n---\n")).toBe(true);
    expect(code).not.toContain('<template');
    expect(code).toContain('{Array.from(posts ?? [], (post) => (');
    expect(trace(map, code, '<li class="post"').line).toBe(8);
    expect(trace(map, code, '<ul>').line).toBe(6);
    expect(trace(map, code, '.post { color').line).toBe(14);
  });

  it('leaves a file without a BraceML block alone', () => {
    expect(transformAstro('---\n---\n<p>plain</p>\n', 'Plain.astro')).toBe(null);
  });

  describe('finding the templates', () => {
    const T = '<template lang="braceml">';
    const run = (src: string) => transformAstro(src, 'A.astro')?.code;

    it('leaves a block inside the frontmatter alone', () => {
      const src = `---\nconst s = '${T}p {x}</template>';\n---\n${T}\n  p 'x'\n</template>\n`;
      expect(run(src)).toBe(`---\nconst s = '${T}p {x}</template>';\n---\n<p>x</p>\n`);
    });

    it('ends a block at the </template> where a node could start', () => {
      expect(run(`${T}\n  /* old </template> */\n  p 'x'\n</template>\n`)).toBe('<!-- old </template> -->\n<p>x</p>\n');
    });

    it('throws for a block without </template>', () => {
      expect(() => run(`${T}\n  p 'x'\n`)).toThrow(/Missing '<\/template>'.*A\.astro:1:1/);
    });

    it('leaves an opening tag written in an expression alone', () => {
      expect(run(`<p>{'${T}'}</p>\n`)).toBeUndefined();
      expect(run(`${T}\n  p 'x'\n</template>\n<p>{'${T}'}</p>\n`)).toBe(`<p>x</p>\n<p>{'${T}'}</p>\n`);
    });
  });
});

describe('vite plugin', () => {
  const file = [`import { braceml } from '@braceml/react';`, 'const before = 1;', 'export const A = () => braceml`', '  div {', '    each xs as x (x) {', "      h1 '{x}'", '    }', '    key k {', "      p 'y'", '    }', '  }', '`;', 'const after = 2;', ''].join('\n');

  it('maps templates and the code around them', () => {
    const { code, map } = transformBraceML(file, '/App.jsx')!;
    expect(trace(map, code, '<h1').line).toBe(6);
    expect(trace(map, code, '<p>').line).toBe(9);
    expect(trace(map, code, 'const before').line).toBe(2);
  });

  it('maps a template in a CRLF file to the same lines and columns', () => {
    const crlf = file.replace(/\n/g, '\r\n');
    const { code, map } = transformBraceML(crlf, '/App.jsx')!;
    expect(trace(map, code, '<h1')).toMatchObject({ line: 6, column: 6 });
    expect(trace(map, code, '<p>')).toMatchObject({ line: 9, column: 6 });
    expect(trace(map, code, 'const after').line).toBe(13);
  });

  it('does not shift lines with helper imports', () => {
    const { code } = transformBraceML(file, '/App.jsx')!;
    expect(code.split('\n')[1]).toBe('const before = 1;');
  });
});

describe('react source map columns', () => {
  const template = [
    '  div {',
    "    p 'Hi {e1.name} and { e2 }'",
    '    a href="/u/{e3.id}" title={e4} {...e5} class={e6} class:on={e7} style:color={e8} onclick={e9} {',
    "      'x'",
    '    }',
    '    img({e10} alt=x)',
    '    if e11 > 1 {',
    "      p 'a'",
    '    } else if e12 {',
    "      p 'b'",
    '    }',
    '    each e13 as e14, e15 (e14.id) {',
    '      @const e16 = e14.n',
    '      @render e17(e16)',
    '    }',
    '    await e18 then e19 {',
    '      div {',
    '        @html e20',
    '      }',
    '    } catch e21 {',
    "      p '{e21}'",
    '    }',
    '    key e22 {',
    "      p 'k'",
    '    }',
    '    snippet e23(e24: string) {',
    '      @debug e25',
    '    }',
    '    p {',
    "      'one {e26}'",
    "      b 'two'",
    '    }',
    '    div style="color: {e27}" class="a {e28}" {@attach e29}',
    '  }',
  ];
  const file = [`import { braceml } from '@braceml/react';`, 'export const A = () => braceml`', ...template, '`;', ''].join('\n');

  it('maps each expression to its own column', () => {
    const { code, segments, map } = transformBraceML(file, '/App.tsx')!;
    sameColumns(mapped(code, segments, file, names(29)));
    const line = file.split('\n').findIndex((l) => l.includes('title={e4}'));
    expect(trace(map, code, 'e4')).toMatchObject({ line: line + 1, column: file.split('\n')[line].indexOf('e4') });
  });

  it('maps each expression to its own column with CRLF line ends', () => {
    const crlf = file.replace(/\n/g, '\r\n');
    const { code, segments } = transformBraceML(crlf, '/App.tsx')!;
    sameColumns(mapped(code, segments, crlf, names(29)));
  });

  it('counts the columns in the file, where a backtick is escaped', () => {
    const escaped = [`import { braceml } from '@braceml/react';`, 'export const A = () => braceml`', "  p title='\\`\\`' data-x={e1} 'x'", '`;', ''].join('\n');
    const { code, segments } = transformBraceML(escaped, '/App.jsx')!;
    sameColumns(mapped(code, segments, escaped, names(1)));
  });
});

describe('astro source map columns', () => {
  const template = [
    "  p 'Hi {e1.name} and {e2}'",
    '  a href="/u/{e3.id}" title={e4} {...e5} class={e6} class:on={e7} style:color={e8} {',
    "    'x'",
    '  }',
    '  if e9 {',
    "    p 'a'",
    '  }',
    '  each e10 as e11 {',
    '    @html e12',
    '  }',
    '  await e13 then e14 {',
    "    p '{e14}'",
    '  }',
  ];
  const file = ['---', '---', '', '<template lang="braceml">', ...template, '</template>', ''].join('\n');

  it('maps each expression to its own column', () => {
    const { code, segments } = transformAstro(file, 'Page.astro')!;
    sameColumns(mapped(code, segments, file, names(14)));
  });

  it('maps each expression to its own column with CRLF line ends', () => {
    const crlf = file.replace(/\n/g, '\r\n');
    const { code, segments } = transformAstro(crlf, 'Page.astro')!;
    sameColumns(mapped(code, segments, crlf, names(14)));
  });
});

it('maps an expression in a quoted class in the svelte target', () => {
  const file = ['<template lang="braceml">', '  p.a class="b {e1} c" \'x\'', '</template>', ''].join('\n');
  const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte' })!;
  sameColumns(mapped(code, segments, file, names(1)));
});

it('prints the same react and astro code with and without column marks, for every fixture', () => {
  const fixtures = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
  let compared = 0;
  for (const name of readdirSync(fixtures)) {
    const input = join(fixtures, name, 'input.braceml');
    if (!existsSync(input)) continue;
    const source = readFileSync(input, 'utf8').replace(/\r\n/g, '\n');
    for (const [target, plain, tracked] of [
      ['react', () => compileJsx(source).code, () => compileJsx(source, { track: true }).code],
      ['astro', () => printAstro(parse(source), { source }).code, () => printAstro(parse(source), { source, track: true }).code],
    ] as const) {
      let expected: string;
      try {
        expected = plain();
      } catch {
        continue; // a fixture for what the target rejects
      }
      expect(tracked(), `${name} (${target})`).toBe(expected);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(50);
});

it('still reads @render children() as the children when tracking', () => {
  expect(compileJsx('Card {\n  @render children?.()\n}\ndiv {\n  @render children()\n}\n', { track: true }).code).toContain('{children}');
  const slot = 'div {\n  @render children()\n}\n';
  expect(printAstro(parse(slot), { source: slot, track: true }).code).toContain('<slot />');
});

it('maps an expression in a quoted class to its own column when the id before it prints longer', () => {
  const file = ['<template lang="braceml">', '  p#i class="b {e1} c" \'x\'', '  p#j.k class="b {e2} c" \'x\'', '</template>', ''].join('\n');
  const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte' })!;
  sameColumns(mapped(code, segments, file, names(2)));
});

describe('multi-line expressions', () => {
  /** the source offset the output position of `at` maps back to */
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  const attr = 'p title={aa +\n    bb} \'x\'';
  const plain = `${attr}\n`;
  const indented = `div {\n  ${attr}\n}\n`;
  const targets: [string, string, (source: string) => { code: string; segments: Parameters<typeof originalOffset>[0] }][] = [
    ['svelte', `<template lang="braceml">\n${plain}</template>\n`, (f) => compileSvelteFile(f, { filename: 'App.svelte' })!],
    ['react', indented, (s) => compileJsx(s, { track: true }) as never],
    ['astro', plain, (s) => printAstro(parse(s), { source: s, track: true }) as never],
    ['vue', `<template lang="braceml">\n${plain}</template>\n`, (f) => transformVue(f, 'App.vue')!],
    ['angular', plain, (s) => compileAngularWithMap(s, { filename: 'app.component.braceml' })],
  ];

  it.each(targets)('maps the second line to its own line in %s', (_name, file, compile) => {
    const { code, segments } = compile(file);
    expect(back(code, segments, code.indexOf('bb'))).toBe(file.indexOf('bb'));
    const at = generatedPosition(segments, file.indexOf('bb'));
    expect(at).not.toBe(null);
    expect(code.split('\n')[at!.line].startsWith('bb', at!.column)).toBe(true);
  });

  it('maps the second line of an if test in svelte', () => {
    const file = '<template lang="braceml">\n  if cc &&\n    dd {\n    p \'y\'\n  }\n</template>\n';
    const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte' })!;
    expect(back(code, segments, code.indexOf('dd'))).toBe(file.indexOf('dd'));
  });

  it('prints the same svelte, vue and angular code with and without marks, for every fixture', () => {
    const fixtures = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
    let compared = 0;
    for (const name of readdirSync(fixtures)) {
      const input = join(fixtures, name, 'input.braceml');
      if (!existsSync(input)) continue;
      const source = readFileSync(input, 'utf8').replace(/\r\n/g, '\n');
      for (const target of ['svelte', 'vue', 'angular']) {
        try {
          const ast = parse(source);
          const dialect = target === 'svelte' ? 'svelte' : target === 'vue' ? vueDialect(ast) : angularDialect(ast);
          const expected = printMarkup(ast, { target: dialect, source });
          expect(printMarkupTracked(ast, { target: dialect, source }).code, `${name} (${target})`).toBe(expected);
          compared++;
        } catch (e) {
          if ((e as Error).name !== 'BraceMLError') throw e; // a fixture for what the target rejects
        }
      }
    }
    expect(compared).toBeGreaterThan(50);
  });
});

describe('a name written twice', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  // [template, where the output finds the expression, where the source writes it]
  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['  input value={value}', (s) => s.lastIndexOf('value'), (s) => s.indexOf('={value}') + 2],
    ['  input bind:value={value}', (s) => s.lastIndexOf('value'), (s) => s.indexOf('={value}') + 2],
    ['  a href="/users/{users}" \'x\'', (s) => s.lastIndexOf('users'), (s) => s.indexOf('{users}') + 1],
    ["  p 'item: {item}'", (s) => s.lastIndexOf('item'), (s) => s.indexOf('{item}') + 1],
    ['  div > @html html', (s) => s.lastIndexOf('html'), (s) => s.lastIndexOf('html')],
    ["  if aa {\n    p '{b}'\n  } else if b {\n    p 'x'\n  }", (s) => s.indexOf('else if b') + 8, (s) => s.indexOf('else if b') + 8],
    ["  await load() {\n    p 'Loading {name}'\n  } then name {\n    p 'x'\n  }", (s) => s.lastIndexOf('name'), (s) => s.lastIndexOf('name')],
    ["  switch s {\n    case a { p '{b}' }\n    case b { p 'x' }\n  }", (s) => s.lastIndexOf('(b)') + 1, (s) => s.indexOf('case b') + 5],
    ["  switch s {\n    case x.a, a { p 'x' }\n  }", (s) => s.lastIndexOf('(a)') + 1, (s) => s.lastIndexOf(', a') + 2],
  ];

  it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
    const file = `<template lang="braceml">\n${tpl}\n</template>\n`;
    const { code, segments } = compileSvelteFile(file, { filename: 'App.svelte', allowUnknownTags: true })!;
    expect(back(code, segments, outputAt(code))).toBe(sourceAt(file));
  });
});

describe('a name written twice in react and astro', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  // [template, where the output finds the expression, where the source writes it]
  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['input value={value}', (s) => s.lastIndexOf('value'), (s) => s.indexOf('={value}') + 2],
    ["a href=\"/users/{users}\" 'x'", (s) => s.lastIndexOf('users'), (s) => s.indexOf('{users}') + 1],
    ["p 'item: {item}'", (s) => s.lastIndexOf('item'), (s) => s.indexOf('{item}') + 1],
    ['div > @html html', (s) => s.lastIndexOf('html'), (s) => s.lastIndexOf('html')],
    ["if aa {\n  p '{b}'\n} else if b {\n  p 'x'\n}", (s) => s.indexOf(') : b ?') + 4, (s) => s.indexOf('else if b') + 8],
    ["await load() {\n  p 'Loading {name}'\n} then name {\n  p 'x'\n}", (s) => s.lastIndexOf('name'), (s) => s.lastIndexOf('name')],
    ["switch s {\n  case a { p '{b}' }\n  case b { p 'x' }\n}", (s) => s.lastIndexOf('(b)') + 1, (s) => s.indexOf('case b') + 5],
    ["switch s {\n  case x.a, a { p 'x' }\n}", (s) => s.lastIndexOf('(a)') + 1, (s) => s.lastIndexOf(', a') + 2],
  ];
  const compilers: [string, (source: string) => { code: string; segments: Parameters<typeof originalOffset>[0] }][] = [
    ['react', (s) => compileJsx(s, { track: true }) as never],
    ['astro', (s) => printAstro(parse(s), { source: s, track: true }) as never],
  ];

  describe.each(compilers)('%s', (_name, compile) => {
    it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
      const source = `${tpl}\n`;
      const { code, segments } = compile(source);
      expect(back(code, segments, outputAt(code))).toBe(sourceAt(source));
    });
  });

  it('maps the parameter of a snippet, not its name, in astro', () => {
    const source = "Card {\n  snippet row(row) {\n    p '{row}'\n  }\n}\n";
    const { code, segments } = printAstro(parse(source), { source, track: true });
    expect(back(code, segments!, code.indexOf('(row) =>') + 1)).toBe(source.indexOf('(row)') + 1);
  });
});

describe('a name written twice in vue', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  // [template, where the output finds the expression, where the source writes it]
  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['  input value={value}', (s) => s.indexOf(':value="value"') + 8, (s) => s.indexOf('={value}') + 2],
    ['  input bind:value={value}', (s) => s.indexOf('v-model="value"') + 9, (s) => s.indexOf('={value}') + 2],
    ['  a href="/users/{users}" \'x\'', (s) => s.lastIndexOf('users'), (s) => s.indexOf('{users}') + 1],
    ["  p 'item: {item}'", (s) => s.lastIndexOf('item'), (s) => s.indexOf('{item}') + 1],
    ["  if aa {\n    p '{b}'\n  } else if b {\n    p 'x'\n  }", (s) => s.indexOf('v-else-if="b"') + 11, (s) => s.indexOf('else if b') + 8],
    ["  switch s {\n    case a { p '{b}' }\n    case b { p 'x' }\n  }", (s) => s.lastIndexOf('(b)') + 1, (s) => s.indexOf('case b') + 5],
    ["  switch s {\n    case x.a, a { p 'x' }\n  }", (s) => s.lastIndexOf('(a)') + 1, (s) => s.lastIndexOf(', a') + 2],
    ["  each xs as x, i (x) {\n    li 'a'\n  }", (s) => s.indexOf(':key="x"') + 6, (s) => s.lastIndexOf('(x)') + 1],
  ];

  it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
    const file = `<template lang="braceml">\n${tpl}\n</template>\n`;
    const { code, segments } = transformVue(file, 'App.vue')!;
    expect(back(code, segments, outputAt(code))).toBe(sourceAt(file));
  });
});

describe('a name written twice in angular', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  // [template, where the output finds the expression, where the source writes it]
  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['input value={value}', (s) => s.indexOf('[value]="value"') + 9, (s) => s.indexOf('={value}') + 2],
    ["a href=\"/users/{users}\" 'x'", (s) => s.lastIndexOf('users'), (s) => s.indexOf('{users}') + 1],
    ["p 'item: {item}'", (s) => s.lastIndexOf('item'), (s) => s.indexOf('{item}') + 1],
    ["p 'item: {n, plural, =0 {none} other {many}} {item}'", (s) => s.lastIndexOf('item'), (s) => s.lastIndexOf('{item}') + 1],
    ["if aa {\n  p '{b}'\n} else if b {\n  p 'x'\n}", (s) => s.indexOf('else if (b)') + 9, (s) => s.indexOf('else if b') + 8],
    ["switch s {\n  case a { p '{b}' }\n  case b { p 'x' }\n}", (s) => s.indexOf('@case (b)') + 7, (s) => s.indexOf('case b') + 5],
    ["each xs as x, i (x) {\n  li 'a'\n}", (s) => s.indexOf('track x') + 6, (s) => s.lastIndexOf('(x)') + 1],
  ];

  it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
    const source = `${tpl}\n`;
    const { code, segments } = compileAngularWithMap(source, { filename: 'app.component.braceml' });
    expect(back(code, segments, outputAt(code))).toBe(sourceAt(source));
  });
});

describe('expressions in md text', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  const line = "p md'Hi **{alpha}** and {beta}'";
  const plain = `${line}\n`;
  const targets: [string, string, (source: string) => { code: string; segments: Parameters<typeof originalOffset>[0] }][] = [
    ['svelte', `<template lang="braceml">\n  ${plain}</template>\n`, (f) => compileSvelteFile(f, { filename: 'App.svelte' })!],
    ['react', `div {\n  ${line}\n}\n`, (s) => compileJsx(s, { track: true }) as never],
    ['astro', plain, (s) => printAstro(parse(s), { source: s, track: true }) as never],
    ['vue', `<template lang="braceml">\n  ${plain}</template>\n`, (f) => transformVue(f, 'App.vue')!],
    ['angular', plain, (s) => compileAngularWithMap(s, { filename: 'app.component.braceml' })],
  ];

  it.each(targets)('maps each expression to its own column in %s', (_name, file, compile) => {
    const { code, segments } = compile(file);
    expect(back(code, segments, code.indexOf('alpha'))).toBe(file.indexOf('alpha'));
    expect(back(code, segments, code.indexOf('beta'))).toBe(file.indexOf('beta'));
  });
});

describe('expressions in md text with the markdown package', () => {
  it('maps each expression to its own column in svelte', () => {
    const source = "p md'Hi **{alpha}** and [link]({beta})'\n";
    const { code, segments } = printMarkupTracked(parse(source, { markdown: markdown() }), { target: 'svelte', source });
    for (const name of ['alpha', 'beta']) {
      const at = code.indexOf(name);
      expect(originalOffset(segments!, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1)).toBe(source.indexOf(name));
    }
  });
});

describe('an astro slot argument named like the slot', () => {
  it('maps the argument, not the name, in @render row(row)', () => {
    const file = 'div {\n  @render row(row)\n}\n';
    const { code, segments } = printAstro(parse(file), { source: file, track: true }) as never as { code: string; segments: Parameters<typeof originalOffset>[0] };
    const at = code.lastIndexOf('row');
    expect(originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1)).toBe(file.lastIndexOf('row'));
  });
});

describe('vue: @html, slots and each fallbacks', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['  p.lead > @html body', (s) => s.indexOf('v-html="body"') + 8, (s) => s.lastIndexOf('body')],
    ["  Card {\n    snippet row(item) {\n      p '{item}'\n    }\n  }", (s) => s.indexOf('#row') + 1, (s) => s.indexOf('row(item)')],
    ["  Card {\n    snippet row(item) {\n      p '{item}'\n    }\n  }", (s) => s.indexOf('{ item }') + 2, (s) => s.indexOf('row(item)') + 4],
    ['  div > @render row(item)', (s) => s.indexOf('name="row"') + 6, (s) => s.indexOf('row(item)')],
    ['  div > @render row(item)', (s) => s.indexOf('{ item }') + 2, (s) => s.lastIndexOf('item')],
    ["  each xs as x {\n    li 'a'\n  } else {\n    p 'none'\n  }", (s) => s.indexOf('(xs)]') + 1, (s) => s.indexOf('xs')],
  ];
  it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
    const file = `<template lang="braceml">\n${tpl}\n</template>\n`;
    const { code, segments } = transformVue(file, 'App.vue')!;
    expect(back(code, segments, outputAt(code))).toBe(sourceAt(file));
  });
});

describe('angular: @html, snippets and @render', () => {
  const back = (code: string, segments: Parameters<typeof originalOffset>[0], at: number) =>
    originalOffset(segments, code.slice(0, at).split('\n').length - 1, at - code.lastIndexOf('\n', at - 1) - 1);

  const rows: [string, (s: string) => number, (s: string) => number][] = [
    ['p.lead > @html body', (s) => s.indexOf('[innerHTML]="body"') + 13, (s) => s.lastIndexOf('body')],
    ["snippet row(item) {\n  p '{item}'\n}", (s) => s.indexOf('#row') + 1, (s) => s.indexOf('row(item)')],
    ["snippet row(item) {\n  p '{item}'\n}", (s) => s.indexOf('let-item') + 4, (s) => s.indexOf('row(item)') + 4],
    ["snippet row(item) {\n  p '{item}'\n}\n@render row(item)", (s) => s.indexOf('"row;') + 1, (s) => s.lastIndexOf('row(')],
    ["snippet row() {\n  p 'x'\n}\n@render row()", (s) => s.lastIndexOf('"row"') + 1, (s) => s.lastIndexOf('row(')],
  ];
  it.each(rows)('maps %j to where it is written', (tpl, outputAt, sourceAt) => {
    const source = `${tpl}\n`;
    const { code, segments } = compileAngularWithMap(source, { filename: 'app.component.braceml' });
    expect(back(code, segments, outputAt(code))).toBe(sourceAt(source));
  });
});

// The printers tag the lines and columns they print with `\0offset\0` and `\x01offset\x01` while they track the
// source, and extractLineOffsets takes the tags out again. A template that writes those characters itself loses
// them, and the digits between them, when the output is tracked: in the Svelte preprocessor and the Vite plugins
// (audit 12-20 S9). A mark now holds a random key between the character and the offset, which a template can't write.
describe('the characters of the source map marks in a template (audit 12-20 S9)', () => {
  const sources = [
    "p 'a\x0112\x01b'\n",
    "'\x005\x00x'\n",
    "p title=\"a\x017\x01b\" 'x'\n",
    "div {\n  '\x003\x00\x013\x01'\n  p md'**\x01** \x002\x00'\n}\n",
  ];
  const marked = (source: string) => {
    const ast = parse(source);
    const out: [string, string, string][] = [];
    for (const target of ['svelte', 'vue', 'angular']) {
      const dialect = target === 'svelte' ? 'svelte' : target === 'vue' ? vueDialect(ast) : angularDialect(ast);
      out.push([target, printMarkupTracked(ast, { target: dialect, source }).code, printMarkup(ast, { target: dialect, source })]);
    }
    out.push(['react', compileJsx(source, { track: true }).code, compileJsx(source).code]);
    out.push(['astro', printAstro(parse(source), { source, track: true }).code, printAstro(parse(source), { source }).code]);
    return out;
  };

  it('keeps a lone mark character, which is no mark', () => {
    for (const [target, tracked, plain] of marked("p 'a\x01b\x00c'\n")) expect(tracked, target).toBe(plain);
  });

  it.each(sources)('prints %j the same with and without tracking', (source) => {
    for (const [target, tracked, plain] of marked(source)) expect(tracked, target).toBe(plain);
  });

  it('keeps them in the Svelte preprocessor and the Vite plugins', () => {
    const block = `<template lang="braceml">\np title="c\x007\x00d" 'a\x0112\x01b'\n</template>\n`;
    const kept = ['a\x0112\x01b', 'c\x007\x00d'];
    const outputs = [
      braceml().markup({ content: block, filename: 'App.svelte' })!.code,
      transformVue(block, 'App.vue')!.code,
      transformAstro(`---\n---\n${block}`, 'Page.astro')!.code,
      transformBraceML("import { braceml } from '@braceml/react';\nexport const A = () => braceml`p title=\"c\x007\x00d\" 'a\x0112\x01b'`;\n", 'App.jsx')!.code,
    ];
    for (const code of outputs) for (const text of kept) expect(code).toContain(text);
  });
});
