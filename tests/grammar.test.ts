import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import vsctm from 'vscode-textmate';
import oniguruma from 'vscode-oniguruma';

const require = createRequire(import.meta.url);
const grammarPath = new URL('../editors/vscode/syntaxes/braceml.tmLanguage.json', import.meta.url);

const JS_STUB = vsctm.parseRawGrammar(
  JSON.stringify({ scopeName: 'source.js', patterns: [{ match: '\\bnull\\b', name: 'constant.language.null.js' }] }),
  'stub.json',
);

async function loadGrammar() {
  const wasm = readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer;
  await oniguruma.loadWASM(wasm);
  const registry = new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (s: string[]) => new oniguruma.OnigScanner(s),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope: string) =>
      scope === 'source.braceml'
        ? vsctm.parseRawGrammar(readFileSync(grammarPath, 'utf8'), grammarPath.pathname)
        : scope === 'source.js'
          ? JS_STUB // provided by VS Code at runtime; rules that only include a missing grammar are dropped
          : null,
  });
  return (await registry.loadGrammar('source.braceml'))!;
}

/** returns [text, lastScope] pairs for one line */
async function tokenize(lines: string[]) {
  const grammar = await loadGrammar();
  let state = vsctm.INITIAL;
  const out: [string, string][] = [];
  for (const line of lines) {
    const r = grammar.tokenizeLine(line, state);
    for (const t of r.tokens) {
      const text = line.slice(t.startIndex, t.endIndex);
      if (text.trim()) out.push([text.trim(), t.scopes[t.scopes.length - 1]]);
    }
    state = r.ruleStack;
  }
  return out;
}

const injectionPath = new URL('../editors/vscode/syntaxes/braceml-jsx.injection.json', import.meta.url);

async function tokenizeTsx(lines: string[]) {
  const wasm = readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer;
  await oniguruma.loadWASM(wasm).catch(() => {});
  const sources: Record<string, unknown> = {
    'source.braceml': vsctm.parseRawGrammar(readFileSync(grammarPath, 'utf8'), grammarPath.pathname),
    'source.js': JS_STUB,
    'source.tsx': vsctm.parseRawGrammar(
      JSON.stringify({ scopeName: 'source.tsx', patterns: [{ match: '\\breturn\\b', name: 'keyword.control.tsx' }] }),
      'tsx.json',
    ),
    'braceml.jsx.injection': vsctm.parseRawGrammar(readFileSync(injectionPath, 'utf8'), injectionPath.pathname),
  };
  const registry = new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (s: string[]) => new oniguruma.OnigScanner(s),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope: string) => (sources[scope] ?? null) as never,
    getInjections: (scope: string) => (scope === 'source.tsx' ? ['braceml.jsx.injection'] : []),
  });
  const grammar = (await registry.loadGrammar('source.tsx'))!;
  let state = vsctm.INITIAL;
  const out: [string, string][] = [];
  for (const line of lines) {
    const r = grammar.tokenizeLine(line, state);
    for (const t of r.tokens) {
      const text = line.slice(t.startIndex, t.endIndex);
      if (text.trim()) out.push([text.trim(), t.scopes[t.scopes.length - 1]]);
    }
    state = r.ruleStack;
  }
  return out;
}

async function tokenizeMarkdown(lines: string[]) {
  await oniguruma.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer).catch(() => {});
  const url = new URL('../editors/vscode/syntaxes/braceml-markdown.injection.json', import.meta.url);
  const sources: Record<string, unknown> = {
    'source.braceml': vsctm.parseRawGrammar(readFileSync(grammarPath, 'utf8'), grammarPath.pathname),
    'source.js': JS_STUB,
    'text.html.markdown': vsctm.parseRawGrammar(
      JSON.stringify({ scopeName: 'text.html.markdown', patterns: [{ match: '\\bplain\\b', name: 'markup.plain' }] }),
      'md.json',
    ),
    'braceml.markdown.injection': vsctm.parseRawGrammar(readFileSync(url, 'utf8'), url.pathname),
  };
  const registry = new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (s: string[]) => new oniguruma.OnigScanner(s),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope: string) => (sources[scope] ?? null) as never,
    getInjections: (scope: string) => (scope === 'text.html.markdown' ? ['braceml.markdown.injection'] : []),
  });
  const grammar = (await registry.loadGrammar('text.html.markdown'))!;
  let state = vsctm.INITIAL;
  const out: [string, string][] = [];
  for (const line of lines) {
    const r = grammar.tokenizeLine(line, state);
    for (const t of r.tokens) {
      const text = line.slice(t.startIndex, t.endIndex);
      if (text.trim()) out.push([text.trim(), t.scopes[t.scopes.length - 1]]);
    }
    state = r.ruleStack;
  }
  return out;
}

/** tokenizes a .vue or .astro file, with a stub for the host language and the BraceML injection */
async function tokenizeVue(lines: string[], host: 'vue' | 'astro' = 'vue') {
  await oniguruma.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer).catch(() => {});
  const url = new URL(`../editors/vscode/syntaxes/braceml-${host}.injection.json`, import.meta.url);
  const sources: Record<string, unknown> = {
    'source.braceml': vsctm.parseRawGrammar(readFileSync(grammarPath, 'utf8'), grammarPath.pathname),
    'source.js': JS_STUB,
    [`source.${host}`]: vsctm.parseRawGrammar(
      JSON.stringify({ scopeName: `source.${host}`, patterns: [{ match: '\\bplain\\b', name: 'markup.plain' }] }),
      `${host}.json`,
    ),
    [`braceml.${host}.injection`]: vsctm.parseRawGrammar(readFileSync(url, 'utf8'), url.pathname),
  };
  const registry = new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (s: string[]) => new oniguruma.OnigScanner(s),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope: string) => (sources[scope] ?? null) as never,
    getInjections: (scope: string) => (scope === `source.${host}` ? [`braceml.${host}.injection`] : []),
  });
  const grammar = (await registry.loadGrammar(`source.${host}`))!;
  let state = vsctm.INITIAL;
  const out: [string, string][] = [];
  for (const line of lines) {
    const r = grammar.tokenizeLine(line, state);
    for (const t of r.tokens) {
      const text = line.slice(t.startIndex, t.endIndex);
      if (text.trim()) out.push([text.trim(), t.scopes[t.scopes.length - 1]]);
    }
    state = r.ruleStack;
  }
  return out;
}

describe('TextMate grammar', () => {
  it('highlights <template lang="braceml"> in Astro files', async () => {
    const tokens = await tokenizeVue(['---', '---', '<template lang="braceml">', '  each posts as post {', "    li '{post.title}'", '  }', '</template>', 'plain'], 'astro');
    const scopesOf = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopesOf('each')).toEqual(['keyword.control.flow.braceml']);
    expect(scopesOf('li')).toEqual(['entity.name.tag.braceml']);
    expect(scopesOf('plain')).toEqual(['markup.plain']);
  });

  it('highlights <template lang="braceml"> in Vue files', async () => {
    const tokens = await tokenizeVue(['<template lang="braceml">', '  if open {', "    p 'Hi'", '  }', '</template>', 'plain']);
    const scopesOf = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopesOf('if')).toEqual(['keyword.control.flow.braceml']);
    expect(scopesOf('p')).toEqual(['entity.name.tag.braceml']);
    // the template ends at </template>
    expect(scopesOf('plain')).toEqual(['markup.plain']);
  });

  it('highlights braceml code blocks in Markdown', async () => {
    const tokens = await tokenizeMarkdown(['plain', '```braceml', 'if open {', "  p 'Hi'", '}', '```', 'if plain']);
    const scopesOf = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopesOf('p')).toEqual(['entity.name.tag.braceml']);
    expect(tokens.find(([t]) => t === 'if')?.[1]).toBe('keyword.control.flow.braceml');
    // the block ends at the closing fence
    expect(scopesOf('plain')).toEqual(['markup.plain', 'markup.plain']);

    const tagged = await tokenizeMarkdown(['```svelte braceml', "p 'Hi'", '```']);
    expect(tagged.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });

  it('highlights braceml templates in JSX and TSX files', async () => {
    const tokens = await tokenizeTsx(['return braceml`', '  if open {', "    p 'Hi'", '  }', '`;', 'return x;']);
    const scopesOf = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopesOf('if')).toEqual(['keyword.control.flow.braceml']);
    expect(scopesOf('p')).toEqual(['entity.name.tag.braceml']);
    // the template ends at the backtick
    expect(scopesOf('return')).toEqual(['keyword.control.tsx', 'keyword.control.tsx']);
  });

  it('highlights @preview data that goes on over lines', async () => {
    const tokens = await tokenize(['@preview [', '  { a: null },', ']', "p 'x'"]);
    const scopeOf = (text: string) => tokens.find(([t]) => t === text)?.[1];
    expect(scopeOf('preview')).toBe('keyword.control.braceml');
    expect(scopeOf('null')).toBe('constant.language.null.js');
    // the value ends with its bracket
    expect(scopeOf('p')).toBe('entity.name.tag.braceml');
  });

  it('highlights the type arguments of a component', async () => {
    const tokens = await tokenize(["List<Row<string>, () => void> items={rows} {", "  p 'a'"]);
    expect(tokens).toContainEqual(['List', 'support.class.component.braceml']);
    expect(tokens).toContainEqual(['Row', 'entity.name.type.braceml']);
    expect(tokens).toContainEqual(['=>', 'storage.type.function.arrow.braceml']);
    // what follows is an attribute, not a tag
    expect(tokens.find(([text]) => text === 'items')![1]).not.toBe('entity.name.tag.braceml');
    expect(tokens).toContainEqual(['p', 'entity.name.tag.braceml']);
  });

  it('highlights the main constructs', async () => {
    const tokens = await tokenize([
      'form.login#main onsubmit={save} {',
      "  label for=email 'Hello {name}'",
      '  if users.length {',
      '    Card ...props',
      '  } else {',
      '    @render row(x)',
      '  }',
      '  // note',
      '}',
    ]);
    const scopeOf = (text: string) => tokens.find(([t]) => t === text)?.[1];
    expect(scopeOf('form')).toBe('entity.name.tag.braceml');
    expect(scopeOf('login')).toBe('entity.other.attribute-name.class.braceml');
    expect(scopeOf('main')).toBe('entity.other.attribute-name.id.braceml');
    expect(scopeOf('onsubmit')).toBe('entity.other.attribute-name.braceml');
    expect(scopeOf('email')).toBe('string.unquoted.braceml');
    expect(scopeOf('if')).toBe('keyword.control.flow.braceml');
    expect(scopeOf('Card')).toBe('support.class.component.braceml');
    expect(scopeOf('...')).toBe('keyword.operator.spread.braceml');
    expect(scopeOf('else')).toBe('keyword.control.flow.braceml');
    expect(scopeOf('render')).toBe('keyword.control.braceml');
    expect(scopeOf('// note')).toBe('comment.line.double-slash.braceml');
    expect(tokens.some(([t, s]) => t === 'Hello' && s === 'string.quoted.single.braceml')).toBe(true);
  });

  it('highlights a triple-quoted string across lines', async () => {
    const tokens = await tokenize(["pre '''", "  It's here", "  '''", 'p']);
    expect(tokens.some(([t, s]) => t.includes("It's here") && s === 'string.quoted.triple.braceml')).toBe(true);
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });

  it('highlights a text after a language name as that language', async () => {
    const tokens = await tokenize(["pre > code js'''", '  x = null {n}', "  '''", "md'# Hi'", "p js 'a'", 'p']);
    expect(tokens).toContainEqual(['js', 'storage.type.language.braceml']);
    expect(tokens).toContainEqual(['null', 'constant.language.null.js']);
    expect(tokens).toContainEqual(['{', 'punctuation.section.embedded.begin.braceml']);
    expect(tokens).toContainEqual(['md', 'storage.type.language.braceml']);
    expect(tokens).toContainEqual(['# Hi', 'meta.embedded.block.markdown']);
    // with a space, js is an attribute
    expect(tokens.filter(([t]) => t === 'js').length).toBe(2);
    expect(tokens.find(([t]) => t === "'a'" || t === 'a')?.[1]).toMatch(/^string\.quoted\.single/);
    expect(tokens[tokens.length - 1]).toEqual(['p', 'entity.name.tag.braceml']);
  });

  it('highlights backtick text, with a language name and across lines', async () => {
    const tokens = await tokenize(["p `Don't {n}`", 'pre > code js`', '  x = null', '  `', 'p']);
    expect(tokens.some(([t, s]) => t.includes("Don't") && s === 'string.quoted.backtick.braceml')).toBe(true);
    expect(tokens).toContainEqual(['{', 'punctuation.section.embedded.begin.braceml']);
    expect(tokens).toContainEqual(['js', 'storage.type.language.braceml']);
    expect(tokens).toContainEqual(['null', 'constant.language.null.js']);
    expect(tokens[tokens.length - 1]).toEqual(['p', 'entity.name.tag.braceml']);
  });

  it('highlights the /- marker as a comment', async () => {
    const tokens = await tokenize(["/-p 'x'"]);
    expect(tokens.find(([t]) => t === '/-')?.[1]).toBe('comment.block.node.braceml');
  });

  it('highlights doctype as a keyword', async () => {
    const tokens = await tokenize(['doctype html', 'html {', '}']);
    expect(tokens.find(([t]) => t === 'doctype')?.[1]).toBe('keyword.other.doctype.braceml');
  });

  it('keeps an object pattern and an array-like collection in the each header', async () => {
    const tokens = await tokenize(['each items as { id, name } (id) {', "  li 'x'", '}', 'each { length: 3 }, i {', '}']);
    const scopes = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopes('id').every((s) => s !== 'entity.name.tag.braceml')).toBe(true);
    expect(scopes('li')).toEqual(['entity.name.tag.braceml']);
    expect(scopes('length').every((s) => s !== 'entity.name.tag.braceml')).toBe(true);
  });

  it('highlights the {name} shorthand inside a group as an attribute', async () => {
    const tokens = await tokenize(['img({src} alt=x)', 'video(', '  {poster}', '  controls', ")  'x'", "p 'after'"]);
    const scopeOf = (text: string) => tokens.find(([t]) => t === text)?.[1];
    expect(scopeOf('src')).toBe('entity.other.attribute-name.braceml');
    expect(scopeOf('poster')).toBe('entity.other.attribute-name.braceml');
    expect(scopeOf('p')).toBe('entity.name.tag.braceml');
  });

  it('highlights @render and @html after >', async () => {
    const tokens = await tokenize(['header.flex > @render languages()', 'div > @html body']);
    expect(tokens.filter(([, s]) => s === 'keyword.control.braceml').map(([t]) => t)).toEqual(['render', 'html']);
  });

  it('highlights an attachment in an element head, not a children block', async () => {
    const tokens = await tokenize(["div {@attach tooltip('hi')} 'x'"]);
    const scopeOf = (text: string) => tokens.find(([t]) => t === text)?.[1];
    expect(scopeOf('attach')).toBe('keyword.control.braceml');
    expect(tokens.some(([t, s]) => t === 'x' && s === 'string.quoted.single.braceml')).toBe(true);
  });

  it('highlights keywords that continue a block after }', async () => {
    const tokens = await tokenize([
      'if a {',
      '} else if b {',
      '}',
      'await p {',
      '} then value {',
      '} catch err {',
      '}',
    ]);
    const scopeOf = (text: string) => tokens.find(([t]) => t === text)?.[1];
    expect(scopeOf('else if')).toBe('keyword.control.flow.braceml');
    expect(scopeOf('then')).toBe('keyword.control.flow.braceml');
    expect(scopeOf('catch')).toBe('keyword.control.flow.braceml');
  });
  it('ends an interpolation at the end of the line', async () => {
    const tokens = await tokenize(["p 'Use { to open'", "p 'next'", 'section {', '}']);
    expect(tokens.filter(([t]) => t === 'p').map(([, s]) => s)).toEqual(['entity.name.tag.braceml', 'entity.name.tag.braceml']);
    expect(tokens.find(([t]) => t === 'section')?.[1]).toBe('entity.name.tag.braceml');
  });

  it('ends a backtick block only on a backtick alone on its line', async () => {
    const tokens = await tokenize(['pre > code js`', '  run(`code`)', '  x = null', '  `', 'p']);
    expect(tokens.find(([t]) => t === 'null')?.[1]).toBe('constant.language.null.js');
    expect(tokens[tokens.length - 1]).toEqual(['p', 'entity.name.tag.braceml']);
    const md = await tokenize(['p md`', 'Press `x` now', '`', 'em']);
    expect(md.find(([t]) => t.includes('Press'))?.[1]).toBe('meta.embedded.block.markdown');
    expect(md.find(([t]) => t === 'now' || t.includes('now'))?.[1]).toBe('meta.embedded.block.markdown');
    expect(md[md.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
    const plain = await tokenize(['p `', 'a `b` c', '`', 'em']);
    expect(plain.find(([t]) => t.includes('c'))?.[1]).toBe('string.quoted.backtick.braceml');
    expect(plain[plain.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
  });

  it('keeps an escaped backtick inside a braceml template in JSX', async () => {
    const tokens = await tokenizeTsx(['return braceml`', "  p \\`a b\\`", "  p 'Hi'", '`;', 'return x;']);
    const scopesOf = (text: string) => tokens.filter(([t]) => t === text).map(([, s]) => s);
    expect(scopesOf('return')).toEqual(['keyword.control.tsx', 'keyword.control.tsx']);
    expect(scopesOf('p')).toEqual(['entity.name.tag.braceml', 'entity.name.tag.braceml']);
  });

  it('highlights a placeholder, loading or error branch on its own line', async () => {
    const tokens = await tokenize(['defer on viewport {', '  x', '}', 'placeholder minimum 500ms {', '}', 'loading {', '}', 'error {', '}']);
    for (const w of ['placeholder', 'loading', 'error']) {
      expect(tokens.find(([t]) => t === w)?.[1]).toBe('keyword.control.flow.braceml');
    }
  });

  it('highlights Angular (click) and [x] attributes', async () => {
    const tokens = await tokenize(['button (click)="save()" [disabled]="busy" \'Save\'', 'p']);
    expect(tokens).toContainEqual(['(click)', 'entity.other.attribute-name.braceml']);
    expect(tokens).toContainEqual(['[disabled]', 'entity.other.attribute-name.braceml']);
    expect(tokens[tokens.length - 1]).toEqual(['p', 'entity.name.tag.braceml']);
  });

  it('highlights a class after type arguments', async () => {
    const tokens = await tokenize(["List<User>.wide items={us} 'x'"]);
    expect(tokens).toContainEqual(['wide', 'entity.other.attribute-name.class.braceml']);
  });

  it('highlights the tag after /-', async () => {
    const tokens = await tokenize(["/-p 'x'", '/-Card a=1']);
    expect(tokens).toContainEqual(['p', 'entity.name.tag.braceml']);
    expect(tokens).toContainEqual(['Card', 'support.class.component.braceml']);
  });

  it('keeps braces in a special tag expression', async () => {
    const tokens = await tokenize(['@const o = { a: null }', "p 'x'", 'li { @render row(x) }']);
    expect(tokens.find(([t]) => t === 'null')?.[1]).toBe('constant.language.null.js');
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
    expect(tokens.filter(([, s]) => s === 'punctuation.section.block.end.braceml').length).toBe(1);
  });

  it('highlights the type after as in @props, and not the default', async () => {
    const tokens = await tokenize(["@props title as string = '', items as Map<string, number[]> = new Map(), cb as (a: string) => void", "p 'x'"]);
    expect(tokens.filter(([t]) => t === 'as').map(([, scope]) => scope)).toEqual(Array(3).fill('keyword.operator.type.braceml'));
    for (const type of ['string', 'Map', 'number', 'void']) expect(tokens.filter(([t]) => t === type).map(([, scope]) => scope), type).toContain('entity.name.type.braceml');
    expect(tokens.find(([t]) => t.includes('new Map()'))?.[1]).toBe('meta.embedded.expression.braceml');
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });

  it('keeps the next line in @props after a comma, and ends it after a line without one', async () => {
    const tokens = await tokenize(['@props a as string,', '       b? as number = null', "p 'x'"]);
    expect(tokens.find(([t]) => t === 'b?')?.[1]).toBe('meta.embedded.expression.braceml');
    expect(tokens.find(([t]) => t === 'number')?.[1]).toBe('entity.name.type.braceml');
    expect(tokens.find(([t]) => t === 'null')?.[1]).toBe('constant.language.null.js');
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });

  // audit 12-20 WP24
  it('highlights a bare #id selector', async () => {
    const tokens = await tokenize(['#main {', "  .a > #x 'y'", '}', 'p']);
    expect(tokens).toContainEqual(['#', 'punctuation.definition.entity.braceml']);
    expect(tokens).toContainEqual(['main', 'entity.other.attribute-name.id.braceml']);
    expect(tokens).toContainEqual(['x', 'entity.other.attribute-name.id.braceml']);
    // a # in an unquoted value is not an id
    const value = await tokenize(['a href=#top']);
    expect(value.some(([, s]) => s === 'entity.other.attribute-name.id.braceml')).toBe(false);
  });

  it('opens an attribute group after type arguments and after an arbitrary-value class', async () => {
    for (const head of ['List<User>(', '.w-[100px](', 'Card.w-[100px](']) {
      const tokens = await tokenize([head, '  items={us}', '  title="x"', ')', 'p']);
      expect(tokens.find(([t]) => t === 'items')?.[1], head).toBe('entity.other.attribute-name.braceml');
      expect(tokens.find(([t]) => t === 'title')?.[1], head).toBe('entity.other.attribute-name.braceml');
      expect(tokens[tokens.length - 1], head).toEqual(['p', 'entity.name.tag.braceml']);
    }
  });

  it('keeps a {…} expression open over lines in triple-quoted and backtick texts', async () => {
    const triple = await tokenize(["p '''", '  {items.map(x =>', '    x.name)} after', "  '''", 'em']);
    expect(triple.find(([t]) => t.startsWith('x.name'))?.[1]).toBe('meta.embedded.expression.braceml');
    expect(triple.find(([t]) => t === 'after')?.[1]).toBe('string.quoted.triple.braceml');
    expect(triple[triple.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
    const tick = await tokenize(['p `', '  {a +', '    b} after', '`', 'em']);
    expect(tick.find(([t]) => t.startsWith('b'))?.[1]).toBe('meta.embedded.expression.braceml');
    expect(tick.find(([t]) => t === 'after')?.[1]).toBe('string.quoted.backtick.braceml');
    expect(tick[tick.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
    // an expression never opened-and-forgotten swallows the closing quotes
    const open = await tokenize(["p '''", '  {oops', "  '''", 'em']);
    expect(open[open.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
    // a one-line text still ends its expression at the end of the line
    const one = await tokenize(["p 'a {oops", 'em']);
    expect(one[one.length - 1]).toEqual(['em', 'entity.name.tag.braceml']);
  });

  it('keeps a multi-line @props default with [ or ( open', async () => {
    const tokens = await tokenize(['@props items = [', '  1,', '  2', '], cb = fn(', '  a', '), title as string', "p 'x'"]);
    for (const w of ['2', 'a']) expect(tokens.find(([t]) => t === w)?.[1], w).toBe('meta.embedded.expression.braceml');
    expect(tokens.find(([t]) => t.endsWith('title'))?.[1]).toBe('meta.embedded.expression.braceml');
    expect(tokens.find(([t]) => t === 'string')?.[1]).toBe('entity.name.type.braceml');
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });

  it('still reads a plain @props line, with a name called as', async () => {
    const tokens = await tokenize(['@props as, title, class: className = null', "p 'x'"]);
    expect(tokens.some(([, scope]) => scope === 'keyword.operator.type.braceml')).toBe(false);
    expect(tokens.find(([t]) => t === 'null')?.[1]).toBe('constant.language.null.js');
    expect(tokens.find(([t]) => t === 'p')?.[1]).toBe('entity.name.tag.braceml');
  });
});
