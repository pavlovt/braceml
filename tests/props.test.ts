import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileHtml, compileHtmlCheck, compileHtmlFunction } from '@braceml/html';
import { BraceMLError, format, originalOffset, parse, parseProps, positionAt } from '@braceml/core';
import type { Segment } from '@braceml/core';
import { inferPreviewData } from '../packages/cli/src/preview-data.js';
import { targets } from './targets.js';

const card = "@props title, subtitle = 'No subtitle', class: className = '', ...rest\narticle {...rest} class={className} {\n  h2 '{title}'\n  p '{subtitle}'\n  @render children?.()\n}\n";
const strict = "@props title, count = 1\np '{title} {count}'\n";

const render = (source: string, data?: Record<string, unknown>, components: Record<string, string> = {}) =>
  compileHtmlFunction(source, { resolveComponent: (name) => (components[name] ? { source: components[name] } : null) })(data) as string;

describe('@props', () => {
  it('reads the declared names, with defaults, renames, rest and children', () => {
    expect(render(card, { title: 'A', class: 'wide', 'data-x': '1' })).toBe(
      '<article data-x="1" class="wide">\n  <h2>A</h2>\n  <p>No subtitle</p>\n</article>\n',
    );
    const page = "Card title='B' subtitle='s' data-n='2' {\n  b 'in'\n}\n";
    expect(render(page, {}, { Card: card })).toBe('<article data-n="2">\n  <h2>B</h2>\n  <p>s</p>\n  <b>in</b>\n</article>\n');
  });

  it('lets a default use data, globals and earlier props', () => {
    const source = "@props name, label = name + site\np '{label}'\n";
    expect(compileHtmlFunction(source)({ name: 'a' }, { site: '.com' })).toBe('<p>a.com</p>\n');
    expect(render(strict)).toBe('<p> 1</p>\n');
  });

  it("takes a prop from the attributes, not from a global of the same name", () => {
    expect(compileHtmlFunction(strict)({}, { title: 'global' })).toBe('<p> 1</p>\n');
  });

  it.each([
    ["C titel='x'", "'C' has no prop 'titel'. It declares title, count"],
    ['C.wide', "'C' has no prop 'class'"],
    ["C {\n  snippet row() { 'r' }\n}", "'C' has no prop 'row'"],
  ])('reports %j', (page, message) => {
    expect(() => render(page, {}, { C: strict })).toThrow(message);
  });

  it('does not check what the data passes to a view, or a spread', () => {
    expect(render(strict, { title: 't', other: 1 })).toBe('<p>t 1</p>\n');
    expect(render('C {...{ other: 1 }}', {}, { C: strict })).toBe('<p> 1</p>\n');
  });

  it.each([
    ["p 'x'\n@props a", "'@props' must be the first node in the file"],
    ['div {\n  @props a\n}', "'@props' must be the first node in the file"],
    ['@props a, a', "'a' is declared twice"],
    ['@props class', "'class' is a reserved word"],
    ['@props children', "'children' is always available"],
    ['@props ...r, a', "'...r' must be the last name"],
    ["@props 'data-id'", "Give 'data-id' a name"],
    ['@props', "'@props' requires an expression"],
  ])('rejects %j', (source, message) => {
    expect(() => parse(source)).toThrow(message);
  });

  it('reports the whole list', () => {
    const errors: BraceMLError[] = [];
    parse('@props a, a', { errors });
    expect(errors.map((e) => [e.offset, e.endOffset])).toEqual([[7, 11]]);
  });

  it('parses names, renames and defaults', () => {
    expect(parseProps("'data-id': id = f(1, 2), ...more")).toEqual({ props: [{ name: 'data-id', local: 'id', default: 'f(1, 2)' }], rest: 'more' });
  });

  it('is an error in the other targets and in static html, and fmt keeps the line', () => {
    for (const [name, { compile }] of Object.entries(targets)) {
      if (name !== 'html') expect(() => compile('@props a\n', { filename: 'a.braceml' }), name).toThrow("'@props' is not supported");
    }
    expect(() => compileHtml('@props a\n')).toThrow('render function');
    expect(format(strict)).toBe(strict);
  });
});

describe('typed @props', () => {
  it('reads the type after as, with optional, rename, default and rest', () => {
    expect(
      parseProps('title as string, subtitle? as string, items as Map<string, number[]> = new Map(), cb as (a: string, b: number) => void, class: className as string = "", ...rest as Record<string, unknown>'),
    ).toEqual({
      props: [
        { name: 'title', local: 'title', default: null, type: 'string' },
        { name: 'subtitle', local: 'subtitle', default: null, type: 'string', optional: true },
        { name: 'items', local: 'items', default: 'new Map()', type: 'Map<string, number[]>' },
        { name: 'cb', local: 'cb', default: null, type: '(a: string, b: number) => void' },
        { name: 'class', local: 'className', default: '""', type: 'string' },
      ],
      rest: 'rest',
      restType: 'Record<string, unknown>',
    });
  });

  it('keeps an untyped list as it was, and allows ? without a type', () => {
    expect(parseProps('a, b? , c = 1')).toEqual({
      props: [
        { name: 'a', local: 'a', default: null },
        { name: 'b', local: 'b', default: null, optional: true },
        { name: 'c', local: 'c', default: '1' },
      ],
      rest: null,
    });
  });

  it('reads as as a name, and as inside a default as JavaScript', () => {
    expect(parseProps('as').props[0]).toEqual({ name: 'as', local: 'as', default: null });
    expect(parseProps('as as string').props[0]).toEqual({ name: 'as', local: 'as', default: null, type: 'string' });
    expect(parseProps('x = y as z').props[0]).toEqual({ name: 'x', local: 'x', default: 'y as z' });
  });

  it('does not mistake an emoji for a comment position', () => {
    expect(parseProps("icon = '😀', // the icon\n title").props.map((p) => [p.name, p.default])).toEqual([['icon', "'😀'"], ['title', null]]);
  });

  it('keeps x: as a rename to a variable called as, and rejects a type written like TypeScript', () => {
    expect(parseProps('x: as').props[0]).toEqual({ name: 'x', local: 'as', default: null });
    expect(parseProps('x: as as string').props[0]).toEqual({ name: 'x', local: 'as', default: null, type: 'string' });
    expect(() => parseProps('title: string')).toThrow("'title: string' renames 'title' to a variable called 'string'. Write the type after 'as', as in 'title as string'");
    expect(() => parseProps('title?: number = 1')).toThrow("Write the type after 'as'");
    expect(parseProps('title: str').props[0].local).toBe('str');
  });

  it('does not split at a comma inside <>, braces or a string, and ignores comments', () => {
    const p = parseProps("a as Map<string, number>, // one, two\n b as { x: number, y: 'a,b' } = { x: 1, y: '' } /* c, d */, c");
    expect(p.props.map((x) => [x.name, x.type, x.default])).toEqual([
      ['a', 'Map<string, number>', null],
      ['b', "{ x: number, y: 'a,b' }", "{ x: 1, y: '' }"],
      ['c', undefined, null],
    ]);
  });

  it.each([
    ['a as', "Write a type after 'as', as in 'title as string'"],
    ['a as = 1', "Write a type after 'as', as in 'title as string'"],
    ['a as string as number', "'a' has two types. Write one after 'as', as in 'title as string | number'"],
    ['a? = 1', "'a' has a default, so it is optional already. Remove the '?'"],
    ['...rest?', "'...rest' can't be optional. Remove the '?'"],
    ['...rest = {}', "'...rest' can't have a default: it holds the other attributes"],
    ['a as Map<string', "Unclosed '<' in the type of 'a'"],
    ['children as string', "'children' is always available"],
  ])('rejects %j', (source, message) => {
    expect(() => parseProps(source)).toThrow(message);
    expect(() => parse(`@props ${source}`)).toThrow(message);
  });

  it('renders a typed card exactly like the untyped one', () => {
    const typed = card.replace('title,', 'title as string,').replace("subtitle = 'No subtitle'", "subtitle as string = 'No subtitle'").replace('...rest', '...rest as Record<string, unknown>');
    const data = { title: 'A', class: 'wide', 'data-x': '1' };
    expect(typed).not.toBe(card);
    expect(render(typed, data)).toBe(render(card, data));
  });

  it('leaves a TypeScript default to the renderer, which reads JavaScript', () => {
    expect(() => render("@props items = [] as string[]\np 'x'\n", {})).toThrow('Invalid JavaScript');
  });
});

describe('@props over several lines', () => {
  const approved = "@props title as string,\n       subtitle? as string,\n       items as Item[] = [],\n       class: className as string = '',\n       ...rest as Record<string, unknown>\narticle {...rest} class={className} {\n  h2 '{title}'\n}\n";
  const names = (source: string) => {
    const first = parse(source).children[0];
    return first.type === 'Special' ? parseProps(first.expression).props.map((p) => p.name) : [];
  };

  it('reads the approved example, with LF and with CRLF', () => {
    expect(names(approved)).toEqual(['title', 'subtitle', 'items', 'class']);
    expect(names(approved.replace(/\n/g, '\r\n'))).toEqual(['title', 'subtitle', 'items', 'class']);
  });

  it('renders it like the one-line list', () => {
    const typed = render(approved, { title: 'A' });
    expect(typed).toBe(render("@props title, subtitle, items = [], class: className = '', ...rest\narticle {...rest} class={className} {\n  h2 '{title}'\n}\n", { title: 'A' }));
  });

  it('is kept by fmt', () => {
    expect(format(approved)).toBe(approved);
  });

  it('goes on after a comma, past a comment, and while a bracket is open', () => {
    expect(names("@props a, // note\n  b\np 'x'")).toEqual(['a', 'b']);
    expect(names("@props a = f(\n  1,\n  2\n), b\np 'x'")).toEqual(['a', 'b']);
    expect(names("@props a,\n\n  b\np 'x'")).toEqual(['a', 'b']);
    expect(names("@props a\np 'x'")).toEqual(['a']);
  });

  it('reports an unclosed bracket, and a following line that is not a name', () => {
    expect(() => parse("@props a = f(\np 'x'")).toThrow("Unclosed bracket in '@props'");
    expect(() => parse('@props a,\narticle {')).toThrow("Unclosed bracket in '@props'");
  });
});

/**
 * A folder of views compiled with `compileHtmlCheck` and checked with the repo's tsc, which is what `braceml check`
 * does in a server project. A diagnostic is returned at its place in the .braceml file: `views/Card.braceml:3:7 TS2551 message`.
 */
function typeCheck(files: Record<string, string>, dir: string): string[] {
  const maps = new Map<string, { source: string; segments: Segment[][] }>();
  const write = (rel: string, text: string) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const resolveComponent = (name: string) => {
    const filename = join(dir, 'views', `${name}.braceml`);
    return files[`views/${name}.braceml`] === undefined ? null : { source: files[`views/${name}.braceml`], filename };
  };
  for (const [rel, text] of Object.entries(files)) {
    if (!rel.endsWith('.braceml')) write(rel, text);
    else {
      const { code, segments } = compileHtmlCheck(text, { filename: join(dir, rel), resolveComponent });
      maps.set(rel + '.ts', { source: text, segments });
      write(rel + '.ts', code);
    }
  }
  write('tsconfig.json', JSON.stringify({
    compilerOptions: { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', noEmit: true, skipLibCheck: true, noImplicitAny: false, noUnusedLocals: false },
    include: ['**/*.ts'],
  }));
  let output = '';
  try {
    execFileSync(process.execPath, [join(__dirname, '..', 'node_modules', 'typescript', 'bin', 'tsc'), '-p', dir, '--pretty', 'false'], { encoding: 'utf8' });
  } catch (err) {
    // tsc exits with 2 when it found errors, and prints them to stdout
    if (!(err as { stdout?: string }).stdout) throw err;
    output = (err as { stdout: string }).stdout;
  }
  // an error with no file is a mistake in the setup, which would leave the check with nothing to say
  if (/^error TS/m.test(output)) throw new Error(output);
  const found: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const d = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(line);
    // the rest of a message is on the lines that follow, indented
    if (!d) {
      if (/^\s/.test(line) && found.length) found[found.length - 1] += ` ${line.trim()}`;
      continue;
    }
    const rel = relative(dir, d[1]).replace(/\\/g, '/');
    const map = maps.get(rel);
    const offset = map ? originalOffset(map.segments, Number(d[2]) - 1, Number(d[3]) - 1) : null;
    const at = map && offset !== null ? positionAt(map.source, offset) : { line: Number(d[2]), column: Number(d[3]) };
    found.push(`${rel.replace(/\.ts$/, '')}:${at.line}:${at.column} ${d[4]} ${d[5]}`);
  }
  return found;
}

describe('compileHtmlCheck', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-props-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const cardSource = [
    "@props title as string,",
    "       items as import('../types').Item[] = [],",
    "       count? as number,",
    "       ...rest as Record<string, unknown>",
    "article {...rest} {",
    "  h2 '{title}'",
    "  each items as item {",
    "    p '{item.nme}'",
    "  }",
    "  p '{items.lenght}'",
    "}",
    "",
  ].join('\n');
  const homeSource = ["div {", "  Card title='A' count={'3'}", "  Card items={[]}", "  Card title='ok' count={3} data-x='y'", "}", ""].join('\n');
  const layoutSource = "@props title as string, row? as (item: string) => string\nmain {\n  h1 '{title}'\n  @render children?.()\n  @render row?.('x')\n}\n";
  const pageSource = "Layout title='T' extra='x' {\n  snippet row(item: string) { b '{item}' }\n  p 'body'\n}\n";
  const twoSource = "@props a as number = 0,\n  b as string = 0\np '{a}{b}'\n";
  const badSource = "@props count as number = 'x'\np '{count}'\n";
  const files = {
    'types.ts': 'export interface Item { id: number; name: string }\n',
    'views/Card.braceml': cardSource,
    'views/home.braceml': homeSource,
    'views/Bad.braceml': badSource,
    'views/Two.braceml': twoSource,
    'views/Layout.braceml': layoutSource,
    'views/page.braceml': pageSource,
  };
  let found: string[] = [];
  beforeAll(() => {
    found = typeCheck(files, dir);
    }, 60_000);
  const at = (source: string, text: string, plus = 0) => {
    const { line, column } = positionAt(source, source.indexOf(text) + plus);
    return `${line}:${column}`;
  };

  it('reports an expression at its line and column, and resolves import() types', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/Card\\.braceml:${at(cardSource, 'items.lenght', 6)} TS2551 .*Did you mean 'length'`)));
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/Card\\.braceml:${at(cardSource, 'item.nme', 5)} TS2551 .*type 'Item'.*Did you mean 'name'`)));
  });

  it('reports a prop of the wrong type at the attribute', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/home\\.braceml:${at(homeSource, 'count={')} TS2322 Type 'string' is not assignable to type 'number'`)));
  });

  it('reports a missing required prop at the tag, and nothing for a declared or rest prop', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/home\\.braceml:${at(homeSource, 'Card items')} TS2322 .*Property 'title' is missing`)));
    expect(found.filter((line) => line.startsWith('views/home.braceml'))).toHaveLength(2);
  });

  it('reports a default that is not of the declared type, at the default', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/Bad\\.braceml:${at(badSource, "'x'")} TS1360 `)));
  });

  it('reports an attribute that a component without ...rest does not declare, and passes children and typed snippets', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/page\\.braceml:${at(pageSource, 'extra')} TS2353 .*extra`)));
    expect(found.filter((line) => line.startsWith('views/page.braceml'))).toHaveLength(1);
  });

  it('reports a default at its own place when an earlier one is the same text', () => {
    expect(found).toContainEqual(expect.stringMatching(new RegExp(`^views/Two\\.braceml:${at(twoSource, 'string = 0', 'string = '.length)} TS1360 `)));
  });

  it('keeps importing a component that does not compile, for the day it is fixed', () => {
    const { code } = compileHtmlCheck('Broken\n', { filename: '/v/home.braceml', resolveComponent: () => ({ source: 'p {', filename: '/v/Broken.braceml' }) });
    expect(code).toContain("from \"./Broken.braceml.js\"");
  });

  it('fails when tsc reports an error that has no file, such as no inputs', () => {
    expect(() => typeCheck({}, join(dir, 'empty'))).toThrow('TS18003');
  });

  it('finds nothing else', () => {
    expect(found).toHaveLength(7);
  });

  it('gives every fixture that renders a file with no type errors', () => {
    const root = join(__dirname, '..', 'spec', 'fixtures');
    // await-then-pattern imports a module, and props-typed uses a type
    const all: Record<string, string> = { 'fixtures/Map.svelte.ts': 'export default class {}\n', 'fixtures/Item.d.ts': 'interface Item { id: number; name: string }\n' };
    for (const name of readdirSync(root)) {
      const input = join(root, name, 'input.braceml');
      // typeCheck doesn't pass the markdown option
      if (!existsSync(input) || existsSync(join(root, name, 'markdown'))) continue;
      const source = readFileSync(input, 'utf8');
      try {
        compileHtmlFunction(source);
      } catch (err) {
        if (err instanceof BraceMLError) continue;
        throw err;
      }
      all[`fixtures/${name}.braceml`] = source;
    }
    expect(Object.keys(all).length).toBeGreaterThan(20);
    expect(typeCheck(all, join(dir, 'fixtures'))).toEqual([]);
  }, 120_000);
});

describe('preview data from the declared types', () => {
  const infer = (props: string, body: string) => inferPreviewData([`@props ${props}\n${body}\n`]).data;

  it('makes a value of the declared type', () => {
    expect(typeof infer('count as number', "p '{count}'").count).toBe('number');
    expect(typeof infer('open as boolean', "if open { p 'x' }").open).toBe('boolean');
    expect(infer("tone as 'a' | 'b'", "p '{tone}'").tone).toBe('a');
    expect(infer('n as 5 | 6', "p '{n}'").n).toBe(5);
  });

  it('makes the items of a list, with their own fields', () => {
    const { items } = infer('items as { id: number; name: string }[]', "each items as item { p '{item.id} {item.name}' }") as { items: { id: unknown; name: unknown }[] };
    expect(items).toHaveLength(3);
    expect(items.map((i) => typeof i.id)).toEqual(['number', 'number', 'number']);
    expect(typeof items[0].name).toBe('string');
    expect(infer('tags as Array<string> | null', "each tags as t { p '{t}' }").tags).toHaveLength(3);
  });

  it('keeps the value made from the template for a type it cannot read, a default, and an untyped prop', () => {
    const body = "p '{user.name}'";
    const untyped = infer('user', body);
    expect(infer('user as User', body)).toEqual(untyped);
    expect(infer('user as import("../types").User', body)).toEqual(untyped);
    expect(infer("count as string = 'x'", "p '{count}'")).toEqual(infer("count = 'x'", "p '{count}'"));
    expect(infer('count', "p '{count}'")).toEqual({ count: 'Sample count' });
  });
});

// audit 12-20 WP15
describe('@props: an empty default and a quoted name (audit 12-20 WP15)', () => {
  it.each(['title as string =', 'a =', 'a = , b', 'a = 1, b as number = ', 'a = // note'])('rejects the empty default in %j', (list) => {
    expect(() => parseProps(list)).toThrow(/Write a default after '='/);
  });

  it('rejects it in a template, at the list', () => {
    expect(() => parse("@props title as string =\np '{title}'")).toThrow(/Write a default after '='/);
  });

  it('still takes a default that starts with a comparison or an arrow', () => {
    expect(parseProps('a = 1, b = x == 1, c = () => 1').props.map((p) => p.default)).toEqual(['1', 'x == 1', '() => 1']);
  });

  it('shows a valid way to write a quoted name that has no name to read it by', () => {
    let message = '';
    try {
      parseProps("'data-a' as string");
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toBe(`Give 'data-a' a name to read it by, as in "'data-a': value"`);
    expect(parseProps("'data-a': dataA as string").props).toEqual([{ name: 'data-a', local: 'dataA', default: null, type: 'string' }]);
  });

  it('keeps the next line after a comma and a comment in the list, also when it starts with a string', () => {
    const ast = parse("@props a = 1, // note\n  'data-x': dataX\np '{a}'");
    expect(ast.children.map((node) => node.type)).toEqual(['Special', 'Element']);
    const props = ast.children[0] as { expression: string };
    expect(parseProps(props.expression).props.map((p) => [p.name, p.local])).toEqual([['a', 'a'], ['data-x', 'dataX']]);
  });
});
