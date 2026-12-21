// Tests for the language-server findings of audit-2026-12-20 (WP20). The audit ran no code, so each claim has a test here
// that shows whether it is real; a test that passed before its fix is kept as a regression test.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from '@braceml/core';
import type { BraceMLError } from '@braceml/core';
import { DiagnosticSeverity } from 'vscode-languageserver';
import type { CodeAction, Diagnostic, Position, Range } from 'vscode-languageserver';
import { TextDocument } from 'vscode-languageserver-textdocument';
import {
  contextAt,
  findRegions,
  getCodeActions,
  getCompletions,
  getDefinition,
  getDiagnostics,
  getDocumentSymbols,
  getFoldingRanges,
  getHover,
  getReferences,
  getRename,
  InvalidNameError,
  prepareRename,
} from '../src/index.js';
import { safely } from '../src/guard.js';

const braceml = (text: string, uri = 'file:///a.braceml') => TextDocument.create(uri, 'braceml', 1, text);
const svelte = (text: string, uri = 'file:///a.svelte') => TextDocument.create(uri, 'svelte', 1, text);
const tsx = (text: string) => TextDocument.create('file:///a.tsx', 'typescriptreact', 1, text);

/** `|` marks the cursor */
function at(text: string, make: (t: string) => TextDocument = braceml): { document: TextDocument; position: Position } {
  const i = text.indexOf('|');
  const document = make(text.replace('|', ''));
  return { document, position: document.positionAt(i) };
}
const kind = (text: string) => contextAt(text.replace('|', ''), text.indexOf('|'));
const labels = (text: string, make: (t: string) => TextDocument = braceml) => {
  const { document, position } = at(text, make);
  return getCompletions(document, position).map((i) => i.label);
};
const here = (document: TextDocument, ls: { range: Range }[]) =>
  ls.map((l) => `${l.range.start.line}:${l.range.start.character}:${document.getText(l.range)}`);

// ------------------------------------------------------------------ 1. a document that is mid-edit

describe('a request on a document that is mid-edit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-ls-wp20-'));
  writeFileSync(join(dir, 'package.json'), '{}');
  const broken: Record<string, string> = {
    Half: "@props title as\np '{title}'\n",
    Twice: '@props a, a\np "x"\n',
    Dots: '@props ...\np "x"\n',
    Rest: '@props ...x, ...y\np "x"\n',
    Number: '@props 1\np "x"\n',
    Brace: '@props {\np "x"\n',
    Comma: '@props a as string,\n',
    Open: '@props a = f(\n',
  };
  for (const [name, source] of Object.entries(broken)) writeFileSync(join(dir, `${name}.braceml`), source);
  const uri = pathToFileURL(join(dir, 'page.braceml')).href;

  it.each(Object.keys(broken))('answers hover, completion and go-to-definition for a component whose @props is %s', (name) => {
    const page = TextDocument.create(uri, 'braceml', 1, `${name} title="x"`);
    expect(() => getHover(page, { line: 0, character: 1 })).not.toThrow();
    expect(() => getDefinition(page, { line: 0, character: 1 })).not.toThrow();
    const open = TextDocument.create(uri, 'braceml', 1, `${name} `);
    expect(() => getCompletions(open, { line: 0, character: name.length + 1 })).not.toThrow();
    // the definition is still the file itself
    expect(getDefinition(page, { line: 0, character: 1 })?.uri).toBe(pathToFileURL(join(dir, `${name}.braceml`)).href);
  });

  it('answers every request at every cursor of a document cut at every offset', () => {
    const text = `@props title as string = '',\n  items = []\nsnippet row<T>(x: T) {\n  li '{x}'\n}\n@const f: (n: number) => number = g\nCard title="x" {\n  each items as item (item.id) {\n    @render row(item)\n    input(type=text) 'x'\n    p \`a {b}\`\n  }\n}\ndoctype html\n`;
    for (let cut = 0; cut <= text.length; cut++) {
      const document = TextDocument.create(uri, 'braceml', 1, text.slice(0, cut));
      const position = document.positionAt(cut);
      const diagnostics = getDiagnostics(document);
      getCodeActions(document, diagnostics);
      getCompletions(document, position);
      getHover(document, position);
      getDefinition(document, position);
      getReferences(document, position, true);
      prepareRename(document, position);
      getRename(document, position, 'zz');
      getDocumentSymbols(document);
      getFoldingRanges(document);
    }
  });

  it('answers go-to-definition for a URI that is not a path', () => {
    // `%2F` is a path separator in a file name: Node's fileURLToPath refuses it
    const page = TextDocument.create('file:///x%2Fy/page.braceml', 'braceml', 1, 'Card');
    expect(getDefinition(page, { line: 0, character: 1 })).toBeNull();
    const view = TextDocument.create('file:///x%2Fy/Page.svelte', 'svelte', 1, `<script>\n  import Card from './Card.svelte';\n</script>\n<template lang="braceml">\n  Card\n</template>\n`);
    expect(() => getDefinition(view, { line: 4, character: 3 })).not.toThrow();
    expect(getDefinition(view, { line: 4, character: 3 })?.range.start.line).toBe(1);
  });
});

describe('safely', () => {
  it('returns the fallback and logs what a feature throws', () => {
    const log: string[] = [];
    const run = <T>(name: string, fallback: T, fn: () => T) => safely(name, fallback, fn, (message) => log.push(message));
    expect(run('hover', null, () => 'x')).toBe('x');
    expect(
      run('hover', null, () => {
        throw new Error('boom');
      }),
    ).toBeNull();
    expect(log).toHaveLength(1);
    expect(log[0]).toContain('hover');
    expect(log[0]).toContain('boom');
    expect(
      run('references', [] as number[], () => {
        throw 'not an Error';
      }),
    ).toEqual([]);
    expect(log).toHaveLength(2);
  });

  it('lets through the errors that are meant for the client', () => {
    const log: string[] = [];
    const { document, position } = at('@const |a = 1\np "{a}"');
    expect(() =>
      safely('rename', null, () => getRename(document, position, '1x'), (message) => log.push(message), (err) => err instanceof InvalidNameError),
    ).toThrow(/not a valid name/);
    expect(
      safely('rename', null, () => {
        throw new Error('a bug');
      }, (message) => log.push(message), (err) => err instanceof InvalidNameError),
    ).toBeNull();
    expect(log).toHaveLength(1);
  });
});

// ------------------------------------------------------------------ 2. quotes inside {…} of a text

describe('cursor context: quotes inside the braces of a text', () => {
  it.each([
    [`p '{name ?? "it's ok"}'\n|`, 'node'],
    [`p '{name ?? "it's ok"}'\np |`, 'attribute'],
    [`p "{a ? 'x' : "y"}"\n|`, 'node'],
    [`p "{a ? "it's" : 'y'}"\np |`, 'attribute'],
    ['p `{a ? `x` : \'y\'}`\n|', 'node'],
    [`a title='{x ?? "it's"}' |`, 'attribute'],
    [`ul {\n  li '{a ?? "it's"}'\n  li '{b ?? "that's"}'\n  |`, 'node'],
    // the braces end on their own line: a quote after them ends the text
    [`p '{a} it' \n|`, 'node'],
    // a brace that doesn't close on its line is an ordinary character
    [`p 'a { b'\n|`, 'node'],
    [`p 'a {\n b'\n|`, 'node'],
    // the cursor is inside the text, or inside the braces of it
    [`p '{name ?? "it|`, 'none'],
    [`p '{a} b|`, 'none'],
    [`p '{name ?? "it|'s ok"}'`, 'none'],
    [`p '{name ?? "it's ok"}|'`, 'none'],
    // a text of three quotes has no braces to read
    [`p '''\n  {a ?? "it's"}\n'''\n|`, 'node'],
  ])('%j is %s', (text, expected) => {
    expect(kind(text).kind).toBe(expected);
  });

  it('keeps the tag name for attributes after such a text', () => {
    expect(kind(`p '{name ?? "it's ok"}'\nspan |`)).toMatchObject({ kind: 'attribute', tag: 'span' });
    expect(kind(`p title='{a ?? "it's"}' |`)).toMatchObject({ kind: 'attribute', tag: 'p' });
  });

  it('completes after a text with a quote inside its braces', () => {
    expect(labels(`p '{name ?? "it's ok"}'\n|`)).toContain('each');
    expect(labels(`p '{name ?? "it's ok"}'\ninput |`)).toContain('type');
  });

  it('never throws and stays linear on code that does not close', () => {
    const lines: string[] = [];
    for (const piece of ["{'", '{"', "'{", "p '{{{{{{", '{`${', "a(b={'", "'''", '`', '\\', '@props a,', '/*']) {
      lines.push(piece.repeat(20000));
    }
    const started = Date.now();
    for (const line of lines) {
      for (const text of [line, `p ${line}`, `p '${line}\np |`, `p '${line}'\n|`]) {
        contextAt(text, text.length);
        contextAt(text, Math.floor(text.length / 2));
      }
    }
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

// ------------------------------------------------------------------ 3. `)` in a grouped attribute list

describe('cursor context: the end of a group', () => {
  it.each([
    ['button(disabled)\n|', 'node'],
    ['button(disabled)\n  |', 'node'],
    ['button(disabled) |', 'attribute'],
    ['button(disabled) \'x\'\n|', 'node'],
    ['input(a=b c)\n|', 'node'],
    ['input(type=text disabled)\n|', 'node'],
    ['div(class="a" hidden) {\n  |', 'node'],
    ['img({src} hidden)\n|', 'node'],
    ['ul {\n  button(disabled)\n  |', 'node'],
    ['button(\n  disabled\n)\n|', 'node'],
    ['button(disabled|', 'attribute'],
    ['button(disabled |', 'attribute'],
  ])('%j is %s', (text, expected) => {
    expect(kind(text).kind).toBe(expected);
  });

  it('keeps the tag name of the element after a group', () => {
    expect(kind('button(disabled)\np |')).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind('input(a=b c)\np |')).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind('button(disabled) > span |')).toMatchObject({ kind: 'attribute', tag: 'span' });
  });

  it('reads brackets and parentheses in a name as the parser does', () => {
    expect(kind('a (click)="go()" |')).toMatchObject({ kind: 'attribute', tag: 'a' });
    expect(kind('input [(ngModel)]="v"\n|').kind).toBe('node');
    expect(kind('input([(ngModel)]="v" (blur)="b()")\n|').kind).toBe('node');
    expect(kind('input([(ngModel)]="v" (blur)="b()")\np |')).toMatchObject({ kind: 'attribute', tag: 'p' });
  });
});

describe('cursor context: doctype', () => {
  it.each([
    ['doctype |', 'none'],
    ['doctype h|', 'none'],
    ['doctype html\n|', 'node'],
    ['doctype html\np |', 'attribute'],
    ['doctype html }\n|', 'node'],
  ])('%j is %s', (text, expected) => {
    expect(kind(text).kind).toBe(expected);
  });

  it('offers no HTML attributes after doctype', () => {
    expect(labels('doctype |')).toEqual([]);
    expect(labels('doctype h|')).toEqual([]);
  });
});

// ------------------------------------------------------------------ 4. quick fixes

describe('quick fixes', () => {
  /** every action the diagnostics get, with the template that results from it */
  function fixes(document: TextDocument) {
    const diagnostics = getDiagnostics(document);
    const regions = findRegions(document);
    return getCodeActions(document, diagnostics).map((action) => {
      const output = TextDocument.applyEdits(document, action.edit!.changes![document.uri]);
      return { action, output, sources: findRegions(TextDocument.create(document.uri, document.languageId, 2, output)).map((r) => r.source), before: regions.map((r) => r.source) };
    });
  }
  const errorsOf = (source: string) => {
    const errors: BraceMLError[] = [];
    parse(source, { errors });
    return errors.length;
  };
  /** the result of an action must not have more errors than the template had, and a brace fix has fewer */
  function expectParses(document: TextDocument) {
    for (const { output, sources, before, action } of fixes(document)) {
      sources.forEach((source, i) => {
        const had = errorsOf(before[i]);
        const has = errorsOf(source);
        expect(has, `${action.title} gives ${JSON.stringify(output)}`).toBeLessThanOrEqual(had);
        if (/^(Quote it|Pass it|Use the shorthand)/.test(action.title) && had > 0) expect(has, `${action.title} gives ${JSON.stringify(output)}`).toBeLessThan(had);
      });
    }
  }
  const outputs = (document: TextDocument) => fixes(document).map(({ action, output }) => [action.title, output]);
  const output = (document: TextDocument, title: string) => fixes(document).find(({ action }) => action.title.startsWith(title))?.output;

  it('does not offer a group that opens before a `>` chain', () => {
    const document = braceml('li > p {name}');
    expect(output(document, 'Quote it')).toBe("li > p '{name}'");
    expect(output(document, 'Pass it')).toBe('li > p name={name}');
    expect(fixes(document).map(({ action }) => action.title)).not.toContainEqual(expect.stringContaining('li(> p'));
    expectParses(document);
  });

  it('fixes the brace the diagnostic is at, not the last one on the line', () => {
    const document = braceml('Field {field} value={v}');
    expect(output(document, 'Pass it')).toBe('Field field={field} value={v}');
    for (const [, out] of outputs(document)) expect(out).not.toContain('value=v=');
    expectParses(document);
  });

  it('fixes a brace inside a block on one line', () => {
    const document = braceml('ul { li {x} }');
    expect(output(document, 'Quote it')).toBe("ul { li '{x}' }");
    expectParses(document);
  });

  it('moves a backtick text after a void element onto its own line', () => {
    expect(output(braceml('input type=text `Name`'), 'Move the text')).toBe('input type=text\n`Name`');
    expect(output(braceml("label {\n  input type=text `Name`\n}"), 'Move the text')).toBe('label {\n  input type=text\n  `Name`\n}');
  });

  it('moves the text of `input > text` without leaving the `>`', () => {
    const document = braceml("input type=text > 'x'");
    expect(output(document, 'Move the text')).toBe("input type=text\n'x'");
    expectParses(document);
  });

  it('offers nothing for a void element inside a `>` chain', () => {
    const document = braceml("label > input ' Name'");
    expect(fixes(document).map(({ action }) => action.title)).toEqual([]);
  });

  it.each([
    'p {name}',
    'img {src}',
    'img alt=x {src}',
    'Card {title}',
    'Card {title} {other}',
    'a href=/ {x} \'y\'',
    "li > a {x}",
    'ul {\n  li > p {name}\n  img alt=x {src}\n}',
    "input ' Name'",
    "input type=text ' Name' ",
    'div {\n  p {a}\n  p {b}\n}',
    'p { span {a} }',
  ])('every action for %j gives a template that parses', (text) => {
    expectParses(braceml(text));
  });

  describe('in a .tsx file', () => {
    const head = "import { braceml } from '@braceml/react';\n";

    it('quotes the brace in a template on one line, and touches nothing outside it', () => {
      const document = tsx(`${head}const el = braceml\`p {x}\`; const o = {y}\n`);
      const results = fixes(document);
      expect(results.length).toBeGreaterThan(0);
      for (const { output } of results) {
        expect(output).toContain('const o = {y}');
        expect(output.startsWith(`${head}const el = braceml\``)).toBe(true);
      }
      expect(output(document, 'Quote it')).toBe(`${head}const el = braceml\`p '{x}'\`; const o = {y}\n`);
      expectParses(document);
    });

    it('fixes a template on several lines', () => {
      const document = tsx(`${head}export const A = () => braceml\`\n  Card {t} v={q}\n\`;\n`);
      expect(output(document, 'Pass it')).toBe(`${head}export const A = () => braceml\`\n  Card t={t} v={q}\n\`;\n`);
      expectParses(document);
      // a backtick text inside the template is escaped in the file: the fix moves the text and leaves it as it is
      const lines = (input: string) => [head.trimEnd(), 'export const A = () => braceml`', '  label {', input, '  }', '`;', ''].join('\n');
      const void_ = tsx(lines('    input \\`Name\\`'));
      expect(output(void_, 'Move the text')).toBe(lines('    input\n    \\`Name\\`'));
      expectParses(void_);
    });

    it('offers nothing on a line outside a template', () => {
      const document = tsx(`${head}const o = { y }\nconst el = braceml\`p 'x'\`;\n`);
      const message = "Unknown element 'y'. Text and expressions must be quoted, e.g. '{y}'.";
      const outside: Diagnostic = {
        range: { start: { line: 1, character: 12 }, end: { line: 1, character: 13 } },
        severity: DiagnosticSeverity.Error,
        source: 'braceml',
        message,
      };
      expect(getCodeActions(document, [outside])).toEqual([]);
      expect(getCodeActions(document, [{ ...outside, message: "<input> is a void element and cannot have children. If the text should follow it" }])).toEqual([]);
    });

    it('offers nothing in a .svelte file outside the template block', () => {
      const document = svelte(`<script>\n  const o = { y }\n</script>\n<template lang="braceml">\n  p 'x'\n</template>\n`);
      const outside: Diagnostic = {
        range: { start: { line: 1, character: 12 }, end: { line: 1, character: 13 } },
        severity: DiagnosticSeverity.Error,
        source: 'braceml',
        message: "Unknown element 'y'. Text and expressions must be quoted, e.g. '{y}'.",
      };
      expect(getCodeActions(document, [outside])).toEqual([]);
    });
  });
});

// ------------------------------------------------------------------ 5. navigation

describe('@const patterns', () => {
  const refs = (text: string, include = true) => {
    const { document, position } = at(text);
    return here(document, getReferences(document, position, include));
  };

  it('does not bind the default of a destructured name', () => {
    expect(refs("@const |fallback = 1\n@const { a = fallback } = obj\np '{a} {fallback}'")).toEqual([
      '0:7:fallback',
      '1:13:fallback',
      '2:8:fallback',
    ]);
    const { document, position } = at('@const fallback = 1\n@const { a = |fallback } = obj\np \'{a}\'');
    expect(here(document, [getDefinition(document, position)!])).toEqual(['0:7:fallback']);
    expect(prepareRename(document, position)).not.toBeNull();
    const own = at("@const |a = 1\n@const { b = a, c: d, ...rest } = obj\np '{a} {b} {c} {d} {rest}'");
    expect(here(own.document, getReferences(own.document, own.position, true))).toEqual(['0:7:a', '1:13:a', '2:4:a']);
  });

  it('still binds the names of a pattern, and not its keys', () => {
    for (const name of ['b', 'd', 'rest', 'e', 'g']) {
      const { document, position } = at(`@const { b = 1, c: d, ...rest, k: [e, , { f: g }] } = obj\np '{${name}}'`.replace(`{${name}}`, `{|${name}}`));
      expect(here(document, [getDefinition(document, position)!]), name).toEqual([expect.stringMatching(new RegExp(`^0:\\d+:${name}$`))]);
    }
    // `c` and `f` are keys of the object, not names
    for (const key of ['c', 'f', 'k']) {
      const { document, position } = at(`@const { b = 1, c: d, k: [e, { f: g }] } = obj\np '{|${key}}'`);
      expect(getDefinition(document, position), key).toBeNull();
    }
  });

  it('binds the name of a typed @const, and not its type', () => {
    expect(refs("@const |total: number = 1\np '{total}'")).toEqual(['0:7:total', '1:4:total']);
    expect(refs("@const total: |number = 1\np '{total}'")).toEqual([]);
    const { document, position } = at("@const total: number = 1\np '{|total}'");
    expect(here(document, [getDefinition(document, position)!])).toEqual(['0:7:total']);
    expect(refs("@const |items: Array<{ id: number }> = xs\np '{items}'")).toEqual(['0:7:items', '1:4:items']);
  });

  it('splits at the = of the declaration, not at the => of a function type', () => {
    expect(refs("@const |f: (n: number) => number = double\np '{f(1)}'\np '{double}'")).toEqual(['0:7:f', '1:4:f']);
    expect(refs("@const double = 2\n@const f: (n: number) => number = |double\np '{f(1)}'\np '{double}'")).toEqual(['0:7:double', '1:34:double', '3:4:double']);
    expect(refs("@const |g = (n) => n\np '{g(1)}'")).toEqual(['0:7:g', '1:4:g']);
    expect(refs("@const |h = a >= b\np '{h}'")).toEqual(['0:7:h', '1:4:h']);
  });

  it('renames a typed @const', () => {
    const { document, position } = at("@const |total: number = 1\np '{total}'");
    const out = TextDocument.applyEdits(document, getRename(document, position, 'sum')!.changes![document.uri]);
    expect(out).toBe("@const sum: number = 1\np '{sum}'");
  });
});

describe('rename', () => {
  const rename = (text: string, name = 'bar') => {
    const { document, position } = at(text);
    return TextDocument.applyEdits(document, getRename(document, position, name)!.changes![document.uri]);
  };

  it('does not rename an object key that looks like the name', () => {
    expect(rename("@const |foo = 1\np title={{ foo: 2, k: foo }} 'x'")).toBe("@const bar = 1\np title={{ foo: 2, k: bar }} 'x'");
    expect(rename("@const |foo = 1\np title={{ a: 1, foo: 2 }} 'x'")).toBe("@const bar = 1\np title={{ a: 1, foo: 2 }} 'x'");
    expect(rename("@const |foo = 1\np title={{\n  foo: 2,\n  b: foo,\n}} 'x'")).toBe("@const bar = 1\np title={{\n  foo: 2,\n  b: bar,\n}} 'x'");
  });

  // R2: `@const { a } = obj` declares `a` from the key `a`: a rename keeps the key
  it('keeps the key of a destructured @const, which is the declaration of the name', () => {
    expect(rename("@const { |a } = obj\np '{a}'")).toBe("@const { a: bar } = obj\np '{bar}'");
    expect(rename("@const { x, |a, y } = obj\np '{a}'")).toBe("@const { x, a: bar, y } = obj\np '{bar}'");
    expect(rename("@const { |a = 1 } = obj\np '{a}'")).toBe("@const { a: bar = 1 } = obj\np '{bar}'");
    expect(rename("@const { a: |b } = obj\np '{b}'")).toBe("@const { a: bar } = obj\np '{bar}'");
    expect(rename("@const { ...|rest } = obj\np '{rest}'")).toBe("@const { ...bar } = obj\np '{bar}'");
    expect(rename("@const [|a, b] = arr\np '{a}'")).toBe("@const [bar, b] = arr\np '{bar}'");
    // from a use too
    expect(rename("@const { a } = obj\np '{|a}'")).toBe("@const { a: bar } = obj\np '{bar}'");
  });

  it('does not rename a property', () => {
    expect(rename("@const |foo = 1\np title={a.foo + a?.foo + a\n  .foo + foo} 'x'")).toBe("@const bar = 1\np title={a.foo + a?.foo + a\n  .foo + bar} 'x'");
  });

  it('keeps the key of a shorthand property', () => {
    expect(rename("@const |foo = 1\np title={{ foo }} 'x'")).toBe("@const bar = 1\np title={{ foo: bar }} 'x'");
    expect(rename("@const |foo = 1\np title={{ a, foo, b }} 'x'")).toBe("@const bar = 1\np title={{ a, foo: bar, b }} 'x'");
    // the same shape in a call or an array is a plain use
    expect(rename("@const |foo = 1\np title={f(a, foo, b) + [a, foo, b]} 'x'")).toBe("@const bar = 1\np title={f(a, bar, b) + [a, bar, b]} 'x'");
  });

  it('keeps a ternary and a computed key as uses', () => {
    expect(rename("@const |foo = 1\np title={a ? foo : b} 'x'")).toBe("@const bar = 1\np title={a ? bar : b} 'x'");
    expect(rename("@const |foo = 1\np title={{ [foo]: 1 }} 'x'")).toBe("@const bar = 1\np title={{ [bar]: 1 }} 'x'");
    expect(rename("@const |foo = 1\np title={a ? { x: 1 } : foo} 'x'")).toBe("@const bar = 1\np title={a ? { x: 1 } : bar} 'x'");
  });

  it('does not list an object key as a reference', () => {
    const { document, position } = at("@const |foo = 1\np title={{ foo: 2, k: foo }} 'x'");
    expect(here(document, getReferences(document, position, false))).toEqual(['1:22:foo']);
  });
});

// ------------------------------------------------------------------ 6. imports and folding

describe('go to the import of a component', () => {
  const view = (imports: string) =>
    `<script>\n${imports}\n</script>\n<template lang="braceml">\n  |Card\n</template>\n`;
  /** the lines of the declaration of Card and of its uses, with the text at each */
  const defs = (imports: string) => {
    const { document, position } = at(view(imports), (t) => svelte(t, 'file:///x/Page.svelte'));
    return getReferences(document, position, true).map((l) => `${l.range.start.line}:${document.getText(l.range)}`);
  };

  it('does not take the original name of a renamed import', () => {
    // `Card as BaseCard` declares BaseCard, and the Card of the next line is the one used
    expect(defs("  import { Card as BaseCard } from './base';\n  import Card from './Card.svelte';")).toEqual(['2:Card', '5:Card']);
    expect(defs("  import { Card as X, Card } from './ui';")).toEqual(['1:Card', '4:Card']);
    expect(defs("  import { Card as X } from './ui';")).toEqual(['4:Card']);
  });

  it('does not take a type import', () => {
    expect(defs("  import type { Card } from './types';\n  import Card from './Card.svelte';")).toEqual(['2:Card', '5:Card']);
    expect(defs("  import type Card from './types';")).toEqual(['4:Card']);
    expect(defs("  import { type Card } from './types';\n  import { Card } from './ui';")).toEqual(['2:Card', '5:Card']);
    expect(defs("  import { type Card as Props } from './types';")).toEqual(['4:Card']);
  });

  it('still finds the usual forms, at the name', () => {
    for (const imports of [
      "  import Card from './Card.svelte';",
      "  import { Card } from './ui';",
      "  import { Base as Card } from './ui';",
      "  import Base, { Card } from './ui';",
      "  import Base, * as Card from './ui';",
      "  import * as Card from './ui';",
      "  import {\n    Base,\n    Card,\n  } from './ui';",
    ]) {
      const { document, position } = at(view(imports), (t) => svelte(t, 'file:///x/Page.svelte'));
      const [declaration] = getReferences(document, position, true);
      expect(document.getText(declaration.range), imports).toBe('Card');
      expect(document.offsetAt(declaration.range.start), imports).toBe(document.getText().lastIndexOf('Card', document.getText().indexOf('from')));
    }
  });

  it('goes to the file of the import it takes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-ls-wp20-import-'));
    writeFileSync(join(dir, 'Card.svelte'), '<p>card</p>');
    mkdirSync(join(dir, 'base'));
    writeFileSync(join(dir, 'base', 'index.ts'), 'export {}');
    const uri = pathToFileURL(join(dir, 'Page.svelte')).href;
    const { document, position } = at(
      view("  import { Card as BaseCard } from './base';\n  import Card from './Card.svelte';"),
      (t) => svelte(t, uri),
    );
    expect(getDefinition(document, position)!.uri).toBe(pathToFileURL(join(dir, 'Card.svelte')).href);
  });
});

describe('folding ranges', () => {
  const folds = (text: string) => getFoldingRanges(braceml(text)).map((r) => [r.startLine, r.endLine]);

  it('does not fold from an attribute of a chained element to the end of the parent', () => {
    expect(folds("ul {\n  li(\n    class={cls}\n  ) > a 'Home'\n}")).toEqual([[0, 3]]);
    expect(folds("ul {\n  li class={cls} > a 'Home'\n}\n")).toEqual([[0, 1]]);
    expect(folds("ul {\n  li onclick={() => { go() }} > a 'Home'\n  li > a 'x'\n}")).toEqual([[0, 2]]);
  });

  it('does not fold a text or chain body', () => {
    expect(folds("ul {\n  li(\n    class={cls}\n  ) 'Home'\n  li(\n    id=a\n  ) > img(\n    src=b\n  )\n}")).toEqual([[0, 8]]);
  });

  it('still folds a block after a chain', () => {
    expect(folds("ul {\n  li > ul {\n    li 'a'\n    li 'b'\n  }\n}")).toEqual([[0, 4], [1, 3]]);
    expect(folds("ul {\n  li(\n    class={cls}\n  ) {\n    p 'a'\n    p 'b'\n  }\n}")).toEqual([[0, 6], [3, 5]]);
  });
});

// ------------------------------------------------------------------ 7. @render completion

describe('@render completion', () => {
  it('offers a generic snippet', () => {
    expect(labels('snippet row<T>(x: T) {\n}\n@render |')).toEqual(['children', 'row']);
    expect(labels('snippet row <T, U>(x: T) {\n}\n@render |')).toEqual(['children', 'row']);
  });

  it('offers a snippet declared inline in a component', () => {
    expect(labels("Card { snippet header() { p 'x' } }\n@render |")).toEqual(['children', 'header']);
    expect(labels("Card {\n  snippet header() {\n    p 'x'\n  }\n}\n@render |")).toEqual(['children', 'header']);
    expect(labels("div { p 'x' snippet a() { } snippet b<T>(x: T) { } }\n@render |")).toEqual(['children', 'a', 'b']);
  });

  it('offers a snippet of a template block', () => {
    expect(labels('<template lang="braceml">\n  snippet row<T>(x: T) { }\n  @render |\n</template>', svelte)).toEqual(['children', 'row']);
  });

  it('does not offer a snippet that is only mentioned in a text or a comment', () => {
    expect(labels("p 'snippet fake() {'\n// snippet other() {\n@render |")).toEqual(['children']);
  });

  it('offers a snippet that is still being written', () => {
    expect(labels('snippet row(x) {\n\n@render |')).toEqual(['children', 'row']);
  });
});
