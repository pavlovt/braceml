import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BraceMLError, codeFrame, parse, positionAt, splitEachHeader, walk, splitInterpolation, splitSnippetSignature, type ElementNode, type Loc } from '@braceml/core';
import { compileHtml } from '@braceml/html';
import { compileSvelte } from '@braceml/svelte';

describe('errors', () => {
  it('reports line and column with a code frame', () => {
    try {
      parse('div {\n  p \'ok\'\n  span {\n', { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(BraceMLError);
      const err = e as BraceMLError;
      expect(err.line).toBe(3);
      expect(err.column).toBe(8);
      expect(err.message).toContain('x.braceml:3:8');
      expect(err.frame).toContain('> 3 |   span {');
    }
  });

  it('rejects an unexpected closing brace', () => {
    expect(() => parse("p 'x' }")).toThrow("Unexpected '}'");
  });

  it('rejects a < in an attribute name, at the <, and keeps type arguments and expressions (audit B14)', () => {
    for (const [source, column] of [["p a<b 'x'", 4], ["p a< 'x'", 4], ["p a:b<c 'x'", 6]] as const) {
      try {
        parse(source);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(BraceMLError);
        expect((e as BraceMLError).message).toContain("'<'");
        expect((e as BraceMLError).column).toBe(column);
      }
    }
    expect(() => parse('List<User> items={users}')).not.toThrow();
    expect(() => parse("p x={a<b} y=\"a<b\" 'x<y'")).not.toThrow();
  });

  it('rejects children on void elements', () => {
    expect(() => compileSvelte("input { 'x' }")).toThrow('void element');
  });

  it('suggests name={name} only where {name} looks like an attribute', () => {
    const hint = "Write field={field}";
    expect(() => parse('FieldInput {field} value={v}')).toThrow(hint);
    expect(() => parse('Card {field}')).toThrow(hint);
    expect(() => parse('input type=text {field}')).toThrow(hint);
    expect(() => parse('Card {field} value={v}', { allowUnknownTags: true })).toThrow(hint);
    expect(() => parse('p {field}')).toThrow("Unknown element 'field'");
    expect(() => parse('Card {field}', { allowUnknownTags: true })).not.toThrow();
    expect(() => parse('div class=a {br}')).not.toThrow();
  });

  it('reads object patterns and array-like collections in each headers', () => {
    const each = (src: string) => parse(src).children[0] as any;
    expect(each('each xs as { a, b: { c } }, i (a) {\n}')).toMatchObject({ collection: 'xs', pattern: '{ a, b: { c } }', index: 'i', key: 'a' });
    expect(each('each { length: 3 }, i {\n}')).toMatchObject({ collection: '{ length: 3 }', pattern: '', index: 'i' });
    expect(each('each { length: 3 } as _ {\n}')).toMatchObject({ collection: '{ length: 3 }', pattern: '_' });
    expect(each('each { length: 3 } {\n}')).toMatchObject({ collection: '{ length: 3 }', children: [] });
    expect(() => parse("each {\n  p 'x'\n}")).toThrow("'each' requires an expression");
  });

  it('reads type arguments after a component name', () => {
    const element = (source: string) => parse(source).children[0] as { typeArguments?: string; classes: string[]; id: string | null };
    expect(element("List<User> items={users}").typeArguments).toBe('<User>');
    expect(element('Tabs.Root<Map<string, () => void>>#a.b')).toMatchObject({ typeArguments: '<Map<string, () => void>>', id: 'a', classes: ['b'] });
    expect(element("Select<'>' | '<'>").typeArguments).toBe("<'>' | '<'>");
    expect(element('ul > List<{\n  id: number;\n}>')).toBeTruthy();
    expect(() => parse('List<User items={users}')).toThrow("Unclosed '<' in type arguments");
    expect(() => parse('List<> items={users}')).toThrow('Empty type arguments');
    expect(() => parse('div<User>')).toThrow('Only a component takes type arguments');
  });

  it('accepts generic snippets', () => {
    expect((parse("snippet row<T extends Item>(item: T) {\n}").children[0] as any).signature).toBe('row<T extends Item>(item: T)');
    expect(splitSnippetSignature('row<T, U>(a: T, b: U)')).toEqual({ name: 'row', generics: 'T, U', params: 'a: T, b: U' });
    expect(splitSnippetSignature('row(a)')).toEqual({ name: 'row', generics: null, params: 'a' });
  });

  it('accepts a function type in the generics of a snippet', () => {
    expect((parse('snippet row<T extends () => void>(a: T) {\n}').children[0] as any).signature).toBe('row<T extends () => void>(a: T)');
  });

  it('splits a snippet signature whose generics hold a function type', () => {
    expect(splitSnippetSignature('row<T extends () => void>(a: T)')).toEqual({ name: 'row', generics: 'T extends () => void', params: 'a: T' });
  });

  it('reads {name} inside a group as name={name}', () => {
    const el = parse("img({src} alt=x) 'y'").children[0] as any;
    expect(el.attributes[0]).toMatchObject({ kind: 'expression', name: 'src', expression: 'src', shorthand: true });
    expect(el.children[0].value).toBe('y');
    expect(() => parse('img({a.b})')).toThrow("can only hold a name");
    expect(() => parse('img({src} src=x)')).toThrow("Duplicate attribute 'src'");
  });

  it('reads a bare spread through calls and indexes', () => {
    const el = parse(`input ...a.b('x)').c[0] disabled`).children[0] as any;
    expect(el.attributes.map((a: any) => a.expression ?? a.name)).toEqual([`a.b('x)').c[0]`, 'disabled']);
  });

  it('reports an empty spread and reads `{` then `...` on the next line as children', () => {
    const empty = "Expected an expression after '...'";
    expect(() => parse('ul {\n  ...\n}')).toThrow(empty);
    expect(() => parse("ul {\n  ...\n  li 'a'\n}")).toThrow(empty);
    expect(() => parse('Card {...}')).toThrow(empty);
    expect(() => parse('Card { ... }')).toThrow(empty);
    const spread = (src: string) => (parse(src).children[0] as any).attributes;
    expect(spread('Card {...props}')).toMatchObject([{ kind: 'spread', expression: 'props' }]);
    expect(spread('Card { ...props }')).toMatchObject([{ kind: 'spread', expression: 'props' }]);
  });

  it('allows unknown tags when asked', () => {
    expect(compileSvelte('foo', { allowUnknownTags: true })).toBe('<foo></foo>\n');
  });

  it("accepts Vue's built-in component element", () => {
    expect(() => parse('component :is="view"')).not.toThrow();
  });
});

describe('inputs that are never right', () => {
  it("rejects a quote that ends a text before a word, as in 'It's fine'", () => {
    expect(() => parse("p 'It's fine'")).toThrow("A ' inside '…' text ends it. Write \\' or use a backtick or double-quoted text");
    expect(() => parse("p 'Don't'")).toThrow("A ' inside '…' text ends it");
    expect(() => parse('p "Say "hi" now"')).toThrow('A " inside "…" text ends it. Write \\" or use a backtick or single-quoted text');
    expect(() => parse("li > a href=/ 'It's'")).toThrow("A ' inside '…' text ends it");
    expect(() => parse("p 'It's 5'")).toThrow("A ' inside '…' text ends it");
    expect(() => parse("p 'a'1")).toThrow("A ' inside '…' text ends it");
    const errors: BraceMLError[] = [];
    parse("p 'It's fine'\nspan 'ok'", { errors });
    expect(errors.map((e) => `${e.line}:${e.column}`)).toEqual(['1:6']);
  });

  it('keeps every text that ends its quote properly', () => {
    for (const ok of [
      "p 'It\\'s fine'",
      'p "It\'s fine"',
      "p `It's fine`",
      "p '''It's fine'''",
      "p '{ok ? 'yes' : 'no'}'",
      "p 'a {b} c'",
      "p 'x' // note",
      "p 'x'//note",
      "p 'x'\nspan 'y'",
      "div { p 'x' }",
      "div { p 'x'}",
      "p 'x'\n",
      "p 'x'",
      "ul > li 'x'",
      "a(href='/' title=\"t\") 'x'",
      "a href='/'title='t' 'x'",
      "a title='x'",
      "p 'Say \"hi\"'",
    ]) {
      expect(() => parse(ok), ok).not.toThrow();
    }
  });

  it('rejects `each x in y` and `each x of y`', () => {
    const msg = 'Write `each items as item`';
    expect(() => parse("each item in items {\n  p 'x'\n}")).toThrow(msg);
    expect(() => parse("each item of items {\n  p 'x'\n}")).toThrow(msg);
    expect(() => parse("each (item, i) in items {\n  p 'x'\n}")).toThrow(msg);
    expect(() => parse("each item, i in items {\n  p 'x'\n}")).toThrow(msg);
    for (const ok of [
      "each items as item {\n  p 'x'\n}",
      "each items {\n  p 'x'\n}",
      "each items, i {\n  p 'x'\n}",
      "each Object.keys(o) as k {\n  p 'x'\n}",
      "each xs as { in: a, of: b } {\n  p 'x'\n}",
      "each data.of {\n  p 'x'\n}",
      "each items as item, i (item.id) {\n  p 'x'\n}",
    ]) {
      expect(() => parse(ok), ok).not.toThrow();
    }
  });

  it('rejects a comma between attributes in a group', () => {
    const msg = 'Attributes are separated by spaces';
    expect(() => parse('a(href="/", title="x") \'Home\'')).toThrow(msg);
    expect(() => parse('a(href="/" , title="x") \'Home\'')).toThrow(msg);
    expect(() => parse('a(href="/" ,title="x") \'Home\'')).toThrow(msg);
    expect(() => parse('input(disabled, required)')).toThrow(msg);
    expect(() => parse('a(\n  href="/",\n  title="x"\n) \'Home\'')).toThrow(msg);
    expect(() => parse('a(href=/, title=x) \'Home\'')).toThrow(msg);
    expect(() => parse('input(type=text, name=q)')).toThrow(msg);
    expect(() => parse('input(type=text,\n  name=q\n)')).toThrow(msg);
    expect(() => parse('a(href=x,)')).toThrow(msg);
    for (const ok of ['a(href="/" title="x") \'Home\'', 'a(href="/a,b" title="x, y") \'Home\'', 'a(href=x,y)', 'img(srcset=a.png,b.png sizes=1)', 'a href=x, \'t\'', 'a(\n  href="/"\n  title="x"\n) \'Home\'', "p 'a, b'", 'a(href={f(a, b)})']) {
      expect(() => parse(ok), ok).not.toThrow();
    }
  });

  it('rejects a text right before a word, as in `p { \'Hello\'em \'x\' }`', () => {
    const msg = "A ' inside '…' text ends it";
    expect(() => parse("p { 'Hello'em 'x' }")).toThrow(msg);
    expect(() => parse("p '{a}'b")).toThrow(msg);
    expect(() => parse("p { 'Hello' em 'x' }")).not.toThrow();
  });

  it('goes on after the `)` of a group written `tag (`', () => {
    const errors: BraceMLError[] = [];
    parse("input (\n  type=text\n  name=q\n)\np 'ok'\nspan {x}", { errors });
    expect(errors.map((e) => `${e.line}:${e.column} ${e.reason.split('.')[0]}`)).toEqual(["1:7 No space before '('", "6:7 Unknown element 'x'"]);
  });

  it('rejects a space before the `(` of a multi-line group', () => {
    const msg = "No space before '('";
    expect(() => parse('input (\n  type=text\n  name=q\n)')).toThrow(msg);
    expect(() => parse('input (   \n  type=text\n)')).toThrow(msg);
    expect(() => parse('input (\n')).toThrow(msg);
    for (const ok of ['input(\n  type=text\n  name=q\n)', 'p (click)="go()" \'x\'', 'p x=1 (click)="go()"', 'input (click)=go()']) {
      expect(() => parse(ok, { allowUnknownTags: true }), ok).not.toThrow();
    }
  });
});

describe('lookahead with extra whitespace', () => {
  it('reads switch and spread however far apart the words are', () => {
    const ast = parse("switch    x {\n  case 1 { p 'a' }\n}");
    expect(ast.children[0].type).toBe('Switch');
    const el = parse('div {          ...props}').children[0] as { attributes: { kind: string }[] };
    expect(el.attributes.map((a) => a.kind)).toEqual(['spread']);
    const att = parse('div {\n    @attach tip(x)}').children[0] as { attributes: { kind: string }[] };
    expect(att.attributes.map((a) => a.kind)).toEqual(['attach']);
  });
});

describe('error recovery', () => {
  const recover = (source: string) => {
    const errors: BraceMLError[] = [];
    const ast = parse(source, { errors });
    return { ast, errors: errors.map((e) => `${e.line}:${e.column} ${e.reason.split('. ')[0]}`) };
  };

  it('records an unterminated block comment and a dangling /- instead of throwing', () => {
    expect(recover("p 'a'\n/* x").errors).toEqual(['2:1 Unterminated comment']);
    expect(recover("p 'a'\n/-").errors).toEqual(["2:1 Expected a node after '/-'"]);
    const { ast, errors } = recover("div {\n  /- foo\n  p 'b'\n}");
    expect(errors).toEqual(["2:6 Unknown element 'foo'"]);
    expect(ast.children).toHaveLength(1);
  });

  it('collects every error and keeps parsing at the next line', () => {
    const { ast, errors } = recover(`ul {
  foo 'a'
  li 'ok'
  p {bar}
}
}
span 'x'
baz
`);
    expect(errors).toEqual(["2:3 Unknown element 'foo'", "4:6 Unknown element 'bar'", "6:1 Unexpected '}'", "8:1 Unknown element 'baz'"]);
    const [ul, span] = ast.children;
    expect(ul.type === 'Element' && ul.children?.map((n) => n.type === 'Element' && n.name)).toEqual(['li', 'p']);
    expect(span.type === 'Element' && span.name).toBe('span');
  });

  it('skips the children of a node whose head is broken', () => {
    const { ast, errors } = recover(`if {
  foo
}
p 'after'
`);
    expect(errors).toEqual(["1:1 'if' requires a condition"]);
    expect(ast.children.map((n) => n.type === 'Element' && n.name)).toEqual(['p']);
  });

  it('reports an unclosed block once', () => {
    expect(recover(`div {\n  p 'x'\n`).errors).toEqual(["1:5 Unclosed '{'"]);
  });

  it('returns an empty list for valid code', () => {
    expect(recover("p 'x'").errors).toEqual([]);
  });
});

describe('expressions', () => {
  it('reads a property named like a keyword before a division in a header', () => {
    expect(() => parse("if (stats.new / total) / 2 > 1 {\n  p 'x'\n}")).not.toThrow();
  });

  it('respects strings and nested braces in attribute expressions', () => {
    const out = compileSvelte('div title={`a ${ {b: "}"}.b }`} \'x\'');
    expect(out).toBe('<div title={`a ${ {b: "}"}.b }`}>x</div>\n');
  });

  it('escapes quotes in a quoted value only outside its expressions', () => {
    expect(compileSvelte(`p title="it's {ok ? "a" : "b"}" 'x'`)).toBe(`<p title="it's {ok ? "a" : "b"}">x</p>\n`);
    expect(compileSvelte(`p title='say "{ok ? "a" : 'b'}"' 'x'`)).toBe(`<p title="say &quot;{ok ? "a" : 'b'}&quot;">x</p>\n`);
  });

  it('reads {@attach} as an attribute and keeps `{ @attachment }` a children block', () => {
    const [el] = parse("div {@attach a('}')} 'x'").children;
    expect(el).toMatchObject({ attributes: [{ kind: 'attach', expression: "a('}')" }], children: [{ value: 'x' }] });
    expect(() => parse('div {@attach}')).toThrow("Expected an expression after '@attach'");
    expect(() => parse('div { @attachment x }')).toThrow("Unknown special tag '@attachment'");
  });

  it('allows object literals inside parentheses in block headers', () => {
    const out = compileSvelte("if check({ a: 1 }) { p 'y' }");
    expect(out).toContain('{#if check({ a: 1 })}');
  });

  it('skips comments inside an expression, where an apostrophe is not a string', () => {
    const out = compileSvelte("div class={[\n  // it's one class\n  'a',\n  /* don't drop */ on && 'b',\n]} title={\n  // the owner's name\n  name\n} 'x'");
    expect(out).toContain("// it's one class");
    expect(out).toContain('name');
    expect(() => parse("div title={a / b} 'x'")).not.toThrow();
  });

  it('reads a destructuring pattern after then and catch', () => {
    const [block] = parse("await load() {\n p 'a'\n} then { default: Map } {\n Map\n} catch { message } {\n p 'e'\n}").children;
    expect(block).toMatchObject({ type: 'Await', expression: 'load()', thenValue: '{ default: Map }', catchError: '{ message }' });
  });

  it('keeps a class written after a spread after it', () => {
    expect(compileSvelte('span {...props} class="a"')).toBe('<span {...props} class="a"></span>\n');
    expect(compileSvelte('span class="a" {...props}')).toBe('<span class="a" {...props}></span>\n');
  });

  it('stops a special tag at a closing brace on the same line', () => {
    expect(compileSvelte('div { @html raw }')).toBe('<div>\n  {@html raw}\n</div>\n');
  });

  it('reads a regex literal, with a quote or a bracket in it, in an attribute expression or a spread', () => {
    expect(parse("p title={/'/.test(s)} 'x'").children[0]).toMatchObject({ attributes: [{ kind: 'expression', expression: "/'/.test(s)" }] });
    expect(parse("p title={/}/.test(s)} 'x'").children[0]).toMatchObject({ attributes: [{ kind: 'expression', expression: '/}/.test(s)' }] });
    const [input] = parse('input ...a.b(/[)]/) disabled').children;
    expect(input.type === 'Element' && input.attributes.map((a) => (a.kind === 'spread' ? a.expression : a.kind === 'static' ? a.name : ''))).toEqual(['a.b(/[)]/)', 'disabled']);
  });

  it('reads a template literal or a regex literal inside the braces of a quoted text', () => {
    const [nested] = parse("p '{`${`}'`}`}'").children;
    expect(nested).toMatchObject({ children: [{ value: "{`${`}'`}`}" }] });
    const [regex] = parse("p '{/'/.test(s)}'").children;
    expect(regex).toMatchObject({ children: [{ value: "{/'/.test(s)}" }] });
  });

  it('points an unterminated string at its quote', () => {
    try {
      parse("p title={'abc} 'x'\np 'y'");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(BraceMLError);
      expect([(e as BraceMLError).line, (e as BraceMLError).column]).toEqual([1, 18]);
      expect((e as BraceMLError).reason).toContain('Unterminated string in expression');
    }
  });
});

describe('block headers', () => {
  const where = (source: string) => {
    try {
      parse(source);
    } catch (e) {
      const err = e as BraceMLError;
      return `${err.line}:${err.column} ${err.reason.split('. ')[0]}`;
    }
    return 'no error';
  };

  it('reads a regex literal in a header', () => {
    expect(parse("if /'/.test(s) {\n  p 'x'\n}").children[0]).toMatchObject({ branches: [{ test: "/'/.test(s)" }] });
  });

  it('stops at a closing brace in a header, so a `{` in a comment does not swallow the blocks after it', () => {
    expect(where("if ok // it's on {\n  p 'x'\n}\ndiv {\n  p 'y'\n}")).toBe("3:1 Unexpected '}' in 'if' header");
  });

  it('hands a stray closing bracket in a header on to the target', () => {
    expect(parse("if a] {\n  p 'x'\n}").children[0]).toMatchObject({ branches: [{ test: 'a]' }] });
  });
});

describe('special tags', () => {
  const special = (source: string, options = {}) => parse(source, options).children[0];
  const where = (source: string) => {
    try {
      parse(source);
    } catch (e) {
      const err = e as BraceMLError;
      return `${err.line}:${err.column} ${err.reason.split('. ')[0]}`;
    }
    return 'no error';
  };

  it('ends at the line break after a backslash, with LF', () => {
    const ast = parse("@const r = x \\\np 'y'");
    expect(ast.children.map((n) => n.type)).toEqual(['Special', 'Element']);
  });

  it('ends at the line break after a backslash, with CRLF', () => {
    const ast = parse("@const r = x \\\r\np 'y'");
    expect(ast.children.map((n) => n.type)).toEqual(['Special', 'Element']);
  });

  it('ends before a // comment on its line, as after an element', () => {
    expect(special("@const y = f(1) // it's fine")).toMatchObject({ kind: 'const', expression: 'y = f(1)' });
    expect(compileSvelte('@html raw // note')).toBe('{@html raw}\n');
    expect(special('@props a, b // the props')).toMatchObject({ kind: 'props', expression: 'a, b' });
    expect(special('doctype html // x')).toMatchObject({ type: 'Doctype', value: 'html' });
  });

  it('keeps a /* */ comment inside the expression, with the apostrophe in it', () => {
    expect(special("@const y = 1 /* it's */")).toMatchObject({ expression: "y = 1 /* it's */" });
  });

  it('keeps the comment as a node with keepComments', () => {
    expect(parse('@html raw // note', { keepComments: true }).children).toMatchObject([{ type: 'Special', expression: 'raw' }, { type: 'Comment' }]);
  });

  it('ends at a closing brace that no bracket on the line opened', () => {
    const ast = parse("div { @const y = f(a)) }\np 'after'");
    expect(ast.children).toHaveLength(2);
  });

  it('reports an unterminated string at its quote', () => {
    expect(where("@const y = 'abc\np 'x'")).toBe('1:12 Unterminated string in expression');
  });
});

describe('each header', () => {
  it.each([
    ['items as item', { collection: 'items', pattern: 'item', index: null, key: null }],
    ['items as item, i', { collection: 'items', pattern: 'item', index: 'i', key: null }],
    ['items as item, i (item.id)', { collection: 'items', pattern: 'item', index: 'i', key: 'item.id' }],
    ['items as { id, name } (id)', { collection: 'items', pattern: '{ id, name }', index: null, key: 'id' }],
    ['items', { collection: 'items', pattern: '', index: null, key: null }],
    ["items as item (item['a)'])", { collection: 'items', pattern: 'item', index: null, key: "item['a)']" }],
    ["'a,b'", { collection: "'a,b'", pattern: '', index: null, key: null }],
    ['items /* as */ as item', { collection: 'items /* as */', pattern: 'item', index: null, key: null }],
  ])('%s', (header, expected) => {
    expect(splitEachHeader(header)).toEqual(expected);
  });
});

describe('await short forms', () => {
  it('await … then', () => {
    expect(compileSvelte("await p then v { p '{v}' }")).toBe('{#await p then v}\n  <p>{v}</p>\n{/await}\n');
  });
});

describe('unique attributes', () => {
  const at = (source: string) => {
    try {
      parse(source);
    } catch (err) {
      return { message: (err as BraceMLError).reason, column: (err as BraceMLError).column };
    }
    return null;
  };

  it('rejects a repeated name at its second occurrence', () => {
    expect(at("a href=/ title=x href=/home 'Home'")).toEqual({
      message: "Duplicate attribute 'href'. An element can have each attribute only once.",
      column: 18,
    });
    expect(at('input disabled disabled')?.column).toBe(16);
    expect(at('Card title="a" title={b}')?.message).toContain("'title'");
  });

  it('ends the error at the end of the name', () => {
    const errors: BraceMLError[] = [];
    parse('a [x]=1 [x]=2', { allowUnknownTags: true, errors });
    expect(errors.map((e) => [e.offset, e.endOffset])).toEqual([[8, 11]]);
  });

  it('counts #id as an id attribute', () => {
    expect(at("a#home id=start 'x'")).toEqual({
      message: "Duplicate attribute 'id': the element already has #home.",
      column: 8,
    });
  });

  it('merges selector classes with one class attribute, but not two', () => {
    expect(at(".a class=b 'x'")).toBeNull();
    expect(at(".a class=b class={c} 'x'")?.message).toContain("'class'");
  });

  it('counts directives by their full name', () => {
    expect(at('div class:on={a} class:off={b}')).toBeNull();
    expect(at('div class:on={a} class:on={b}')?.message).toContain("'class:on'");
    expect(at('div style:color=red style:color=blue')?.message).toContain("'style:color'");
  });

  it('lets on: and use: directives repeat, as Svelte does', () => {
    expect(at('button on:click={a} on:click={b} use:tip use:tip')).toBeNull();
  });

  it('does not count spreads and attachments, and compares names exactly', () => {
    expect(at('div {...a} {...b} ...c {@attach x} {@attach y} id=z')).toBeNull();
    expect(at('Button onclick={a} onClick={b}')).toBeNull();
  });
});

describe('doctype', () => {
  it('is a node with the rest of the line as its value', () => {
    const [node] = parse('doctype html\np "x"').children;
    expect(node).toMatchObject({ type: 'Doctype', value: 'html' });
  });

  it('requires a value', () => {
    expect(() => parse('doctype\np "x"')).toThrow("'doctype' requires a value");
  });
});

describe('switch', () => {
  it('reads cases with several values and a default', () => {
    const [node] = parse("switch s {\n  case 'a', f(1, 2) { p 'x' }\n  default { p 'y' }\n}").children;
    expect(node).toMatchObject({
      type: 'Switch',
      subject: 's',
      cases: [{ tests: ["'a'", 'f(1, 2)'] }, { tests: null }],
    });
  });

  it('does not split a case value at a comma in a comment', () => {
    const [node] = parse("switch x {\n  case 'a' /* b, c */ { p 'x' }\n}").children;
    expect(node).toMatchObject({ cases: [{ tests: ["'a' /* b, c */"] }] });
  });

  it('leaves the SVG element alone', () => {
    expect(parse('svg > switch { g }').children[0]).toMatchObject({ children: [{ type: 'Element', name: 'switch' }] });
    expect(parse('svg > switch(\n  id=a\n)').children[0]).toMatchObject({ children: [{ type: 'Element', name: 'switch' }] });
  });

  it('keeps a comment after the last case for the formatter', () => {
    const [node] = parse("switch s {\n  case 1 { p 'x' }\n  // end\n}", { keepComments: true }).children;
    expect(node).toMatchObject({ cases: [{ children: [{ type: 'Element' }, { type: 'Comment', style: 'line' }] }] });
  });

  it('reports misplaced parts', () => {
    expect(() => parse("switch s {\n  p 'x'\n}")).toThrow("Expected 'case', 'default' or '}'");
    expect(() => parse('switch s {\n}')).toThrow("needs at least one 'case' or 'default'");
    expect(() => parse('switch s {\n  default { }\n  case 1 { }\n}')).toThrow("'default' must be the last case");
    expect(() => parse('switch s {\n  case { }\n}')).toThrow("'case' requires one or more values");
    expect(() => parse("case 1 { p 'x' }")).toThrow("'case' outside a 'switch' block");
  });
});

describe('triple-quoted text', () => {
  const text = (source: string) => (parse(source).children[0] as { children: { value: string }[] }).children[0].value;

  it('removes the indentation of the closing quotes', () => {
    expect(text("pre '''\n    a\n      b\n\n    c\n    '''")).toBe('a\n  b\n\nc');
    expect(text('p """\n  say "hi"\n  """')).toBe('say "hi"');
  });

  it('reads Windows line endings as plain line breaks', () => {
    expect(text("pre '''\r\n  a\r\n    b\r\n  '''")).toBe('a\n  b');
  });

  it('needs no escape for the quote, and keeps backslash escapes', () => {
    expect(text("p '''It's'''")).toBe("It's");
    expect(text("p '''a \\''' b'''")).toBe("a ''' b");
  });

  it('unescapes only the quote of its own delimiter', () => {
    expect(text("pre js'''\n  a = \"x\\\"y\"\n  '''")).toBe('a = "x\\"y"');
    expect(text('pre """\n  a = \'x\\\'y\'\n  """')).toBe("a = 'x\\'y'");
    expect(text("pre '''\n  it\\'s \\\\ \\\"\n  '''")).toBe('it\'s \\ \\"');
    expect(text('p """a \\" \\\' b"""')).toBe('a " \\\' b');
  });

  it('reports misplaced lines', () => {
    expect(() => parse("p '''x\n  '''")).toThrow("Text after ''' must start on the next line");
    expect(() => parse("p '''\n  a'''")).toThrow("The closing ''' must be on its own line");
    expect(() => parse("p '''\n  a\n b\n  '''")).toThrow("This line is indented less than the closing '''");
    expect(() => parse("p '''\n  a")).toThrow('Unterminated string');
  });
});

describe('a language name before a text', () => {
  const first = (source: string) => parse(source).children[0] as any;

  it('names the language of a text as a node, a body and after >', () => {
    expect(first("md'''\n  # Hi\n  '''")).toMatchObject({ type: 'Text', value: '# Hi', lang: 'md' });
    expect(first(`p js"a = {n}"`).children[0]).toMatchObject({ value: 'a = {n}', lang: 'js' });
    expect(first("li > html'<b>x</b>'").children[0]).toMatchObject({ value: '<b>x</b>', lang: 'html' });
    expect(first("p js'x'").attributes).toEqual([]);
  });

  it('keeps other names and a name followed by a space', () => {
    expect(first("p js 'x'").attributes).toMatchObject([{ name: 'js', value: null }]);
    expect(first("p js 'x'").children[0].lang).toBeUndefined();
    expect(first("html 'x'")).toMatchObject({ type: 'Element', name: 'html' });
    expect(first("p css'x'").attributes).toMatchObject([{ name: 'css' }]);
    expect(first("p 'x'").children[0]).not.toHaveProperty('lang');
  });
});

describe('node comments', () => {
  it('drop the next node with its children and branches', () => {
    const ast = parse("/-if a {\n  p 'x'\n} else {\n  p 'y'\n}\np 'z'");
    expect(ast.children).toMatchObject([{ type: 'Element', name: 'p' }]);
  });

  it('are kept for the formatter', () => {
    const [comment] = parse("/-p 'x'", { keepComments: true }).children;
    expect(comment).toMatchObject({ type: 'Comment', style: 'node', node: { type: 'Element', name: 'p' } });
  });

  it('require a node', () => {
    expect(() => parse('div {\n  /-\n}')).toThrow("Expected a node after '/-'");
  });
});

describe('backtick text', () => {
  const text = (src: string) => (parse(src).children[0] as any);
  const body = (src: string) => text(src).children[0];

  it('is text without escapes for the other quotes', () => {
    expect(body('p `Don\'t say "no"`')).toMatchObject({ type: 'Text', value: 'Don\'t say "no"' });
    expect(body('p `a \\` b \\\\ c`').value).toBe('a ` b \\ c');
    expect(text('`x`')).toMatchObject({ type: 'Text', value: 'x' });
    expect(body('li > `x {a ? `b` : \'c\'}`').value).toBe("x {a ? `b` : 'c'}");
    expect(body('p { `a` }').value).toBe('a');
  });

  it('opens a multi-line text with a backtick at the end of a line', () => {
    const src = 'pre > code js`\n  const x = 1\n  if (x) run()\n  `';
    const node = (parse(src).children[0] as any).children[0].children[0];
    expect(node).toMatchObject({ type: 'Text', lang: 'js', value: 'const x = 1\nif (x) run()' });
    expect(body('p `\n    a ` b\n    c\n    `').value).toBe('a ` b\nc');
    expect(() => parse('p `\n  a`')).toThrow('Unterminated string');
    expect(() => parse('p `\n  a\n b\n  `')).toThrow('This line is indented less than the closing `');
  });

  it('allows ${x} in the code of an md text, where braces are literal', () => {
    expect(() => parse('div md`\n  ```sh\n  echo ${HOME}\n  ```\n  `\n')).not.toThrow();
    expect(() => parse('div md`\n  Run `echo ${HOME}` first\n  `\n')).not.toThrow();
    expect(() => parse('div md`\n  Hi ${name}\n  `\n')).toThrow("Use '{name}' instead of '${name}'");
    expect(() => parse('div `\n  echo ${HOME}\n  `\n')).toThrow("Use '{HOME}'");
  });

  it('reports ${x} and an unterminated text', () => {
    expect(() => parse('p `Hi ${name}`')).toThrow("Use '{name}' instead of '${name}'");
    expect(body('p `Hi {`${a}`}`').value).toBe('Hi {`${a}`}');
    expect(() => parse('p `abc')).toThrow('Unterminated string');
  });
});

describe('inline Markdown in md text', () => {
  const kids = (src: string, options = {}) => (parse(src, options).children[0] as any).children as any[];
  const shape = (nodes: any[]): any[] => nodes.map((n) => (n.type === 'Text' ? n.value : [n.name, ...shape(n.children)]));

  it('turns markers into elements, and leaves unmatched ones as text', () => {
    expect(shape(kids("p md'a **b** *c* _d_ `e` ~~f~~'"))).toEqual(['a ', ['strong', 'b'], ' ', ['em', 'c'], ' ', ['em', 'd'], ' ', ['code', 'e'], ' ', ['del', 'f']]);
    expect(shape(kids("p md'**unclosed and snake_case and 2 * 3 * 4'"))).toEqual(['**unclosed and snake_case and 2 * 3 * 4']);
    expect(shape(kids("p md'**[a](b)** and **x *y* z**'"))).toEqual([['strong', ['a', 'a']], ' and ', ['strong', 'x ', ['em', 'y'], ' z']].map((x) => x));
  });

  it('keeps expressions, also in a link, and does not read markers inside them', () => {
    const nodes = kids("p md'{a * b} and [x](/u/{id}) **{name}**'");
    expect(nodes[0].value).toBe('{a * b} and ');
    expect(nodes[1]).toMatchObject({ name: 'a', attributes: [{ name: 'href', value: '/u/{id}' }] });
    expect(nodes[3].children[0].value).toBe('{name}');
  });

  it('keeps braces literal inside code, honours escapes, and leaves other text alone', () => {
    expect(kids("p md'`{x}`'")[0].children[0].value).toBe('&#123;x&#125;');
    expect(kids("p md'\\*a\\* \\\\ \\`b\\`'")[0].value).toBe('*a* \\ `b`');
    const plain = kids("p md'Press <kbd>S</kbd>'");
    expect(plain).toHaveLength(1);
    expect(plain[0]).toMatchObject({ value: 'Press <kbd>S</kbd>', lang: 'md' });
    expect(kids("p 'a **b**'")[0].value).toBe('a **b**');
  });

  it('reads code spans before expressions, so braces in two spans do not pair up', () => {
    expect(shape(kids("p md'Write `{` to open and `}` to close'"))).toEqual(['Write ', ['code', '&#123;'], ' to open and ', ['code', '&#125;'], ' to close']);
    expect(shape(kids("p md'`{a}` is {b}'"))).toEqual([['code', '&#123;a&#125;'], ' is {b}']);
    // a backtick inside an expression is JavaScript's
    expect(shape(kids("p md'{`a`} and **b**'"))).toEqual(['{`a`} and ', ['strong', 'b']]);
  });

  it('leaves the attributes of an HTML tag alone', () => {
    expect(shape(kids('p md\'<a href="/_a_b_" title="*x* `y`">go</a> **z**\''))).toEqual(['<a href="/_a_b_" title="*x* `y`">go</a> ', ['strong', 'z']]);
    expect(shape(kids("p md'*see <b class=\"a*b\">x</b>*'"))).toEqual([['em', 'see <b class="a*b">x</b>']]);
    // not a tag
    expect(shape(kids("p md'a < b and *c*'"))).toEqual(['a < b and ', ['em', 'c']]);
  });

  it('keeps the text as written when keepComments is set, for formatters and editors', () => {
    expect(kids("p md'a **b**'", { keepComments: true })).toMatchObject([{ type: 'Text', value: 'a **b**' }]);
  });
});

describe('@preview', () => {
  it('is kept apart from the nodes, over several lines', () => {
    const ast = parse("@preview {\n  a: '}',\n}\n@preview [{}] // two\np 'x'");
    expect(ast.preview).toEqual(["{\n  a: '}',\n}", '[{}] // two']);
    expect(ast.children).toHaveLength(1);
    expect(parse("/- @preview { a: 1 }\np 'x'").preview).toBeUndefined();
    expect(parse("@preview { a: 1 }", { keepComments: true }).children).toMatchObject([{ kind: 'preview' }]);
  });

  it('reads a regex literal in its value', () => {
    expect(parse('@preview { re: /}/ }').preview).toEqual(['{ re: /}/ }']);
  });

  it('is an object or an array, at the top level, with its brackets closed', () => {
    expect(() => parse('@preview title')).toThrow("'@preview' takes an object or an array");
    expect(() => parse('@preview\n{ a: 1 }')).toThrow("'@preview' requires an expression");
    expect(() => parse("@preview { a: 1\np 'x'")).toThrow("Unclosed bracket in '@preview'");
    expect(() => parse("div {\n  @preview { a: 1 }\n}")).toThrow("'@preview' is only allowed at the top level");
    expect(() => parse("@preview {}\n@props a")).toThrow("'@props' must be the first node");
  });
});

describe('a stray ] in an attribute name', () => {
  it('does not swallow the closing brace', () => {
    expect(parse("div { p a]}\np 'y'").children).toHaveLength(2);
  });
});

describe('block comments in an attribute group', () => {
  const attributes = (source: string) => (parse(source).children[0] as ElementNode).attributes;

  it('drops a /* */ comment', () => {
    const [only, ...rest] = attributes('img(\n  /* the source */\n  src=x\n)');
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ kind: 'static', name: 'src', value: 'x' });
  });

  it('does not read a quote in the comment', () => {
    expect(attributes("img(\n  /* it's */\n  src=x\n)")).toHaveLength(1);
  });

  it('reports an unterminated comment at its opener', () => {
    let error: BraceMLError | undefined;
    try {
      parse('img(\n  /* x\n  src=x\n)');
    } catch (err) {
      error = err as BraceMLError;
    }
    expect(error?.reason).toBe('Unterminated comment');
    expect([error?.line, error?.column]).toEqual([2, 3]);
  });
});

describe('source spans', () => {
  const root = new URL('../spec/fixtures/', import.meta.url);
  const inputs = readdirSync(root).flatMap((dir) => {
    const file = new URL(`${dir}/input.braceml`, root);
    return existsSync(file) ? [readFileSync(file, 'utf8')] : [];
  });
  const extra = [
    '@props a, b = 1\ninput(\n  {src}\n  value={ v }\n)',
    'div {  ...rest} {@attach  tip(x) }',
    'a ...{p} ...q.r',
    '@debug\n@const x = 1 // c',
    'await p then v {\n} catch e {\n}',
    'await p catch e {\n}',
    "switch s {\n  case 'a', 'b' { p 'x' }\n  default { }\n}",
    "switch s {\n  case x.a, a { p 'x' }\n  case -1, 1, 0.5, 5 { }\n  case f(a, b), [1, 2] { }\n}",
    'defer on viewport {\n} placeholder minimum 1s {\n}',
    "pre > code js'''\n  a {b}\n'''",
    "p `\n  x {y}\n`",
  ];
  const options = { keepComments: true, allowUnknownTags: true };
  let checked = 0;

  const slice = (source: string, loc: Loc | undefined, what: string) => {
    expect(loc, `missing loc of ${what}`).toBeDefined();
    checked++;
    return source.slice(loc!.start, loc!.end);
  };
  const expectLoc = (source: string, loc: Loc | undefined, field: string | null | undefined, what: string) => {
    if (!field) return expect(loc, `loc of an empty ${what}`).toBeUndefined();
    expect(slice(source, loc, what)).toBe(field);
  };
  const expectLocs = (source: string, locs: Loc[] | undefined, value: string, what: string) => {
    const expressions = splitInterpolation(value).filter((p) => p.kind === 'expression');
    if (!expressions.length) return expect(locs, `locs of ${what} without expressions`).toBeUndefined();
    expect(locs, `missing locs of ${what}`).toHaveLength(expressions.length);
    locs!.forEach((loc, i) => {
      const code = slice(source, loc, what);
      if (!expressions[i].value.includes('\n')) expect(code).toBe(expressions[i].value);
    });
  };

  const visit = (source: string, o: Record<string, any>): void => {
    const what = `${o.type ?? o.kind ?? 'branch'} at ${o.loc?.start}`;
    if (o.kind === 'static') expectLocs(source, o.expressionLocs, o.value ?? '', what);
    else if (o.kind === 'expression' || o.kind === 'spread' || o.kind === 'attach') expectLoc(source, o.expressionLoc, o.expression, what);
    else if (o.type === 'Text') {
      if (o.raw) expect(o.expressionLocs).toBeUndefined();
      else expectLocs(source, o.expressionLocs, o.value, what);
    } else if (o.type === 'Special') expectLoc(source, o.expressionLoc, o.expression, what);
    else if (o.type === 'Switch') {
      expectLoc(source, o.subjectLoc, o.subject, what);
      for (const c of o.cases) {
        if (c.tests === null) {
          expect(c.testsLoc).toBeUndefined();
          expect(c.testLocs).toBeUndefined();
        } else {
          const header = slice(source, c.testsLoc, what);
          for (const test of c.tests) if (!test.includes('\n')) expect(header).toContain(test);
          // one span per value, each the value itself
          expect(c.testLocs, `testLocs of ${what}`).toHaveLength(c.tests.length);
          c.tests.forEach((test: string, i: number) => expect(slice(source, c.testLocs[i], what)).toBe(test));
        }
      }
    } else if (o.type === 'Each') expectLoc(source, o.headerLoc, o.header, what);
    else if (o.type === 'Await') {
      expectLoc(source, o.expressionLoc, o.expression, what);
      expectLoc(source, o.thenValueLoc, o.thenValue, what);
      expectLoc(source, o.catchErrorLoc, o.catchError, what);
    } else if (o.type === 'Key') expectLoc(source, o.expressionLoc, o.expression, what);
    else if (o.type === 'Snippet') expectLoc(source, o.signatureLoc, o.signature, what);
    else if (o.type === 'Defer') expectLoc(source, o.triggerLoc, o.trigger, what);
    else if ('test' in o && 'children' in o) expectLoc(source, o.testLoc, o.test, what);
    else if ('params' in o && 'children' in o) expectLoc(source, o.paramsLoc, o.params, what);
    for (const [key, value] of Object.entries(o)) {
      if (key === 'loc' || key === 'syntax' || !value || typeof value !== 'object') continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === 'object' && !('start' in child && 'end' in child && Object.keys(child).length === 2)) visit(source, child);
      }
    }
  };

  /** whether `source` parses; if it does, every span in it is checked */
  const check = (source: string): boolean => {
    let ast;
    try {
      ast = parse(source, options);
    } catch {
      return false;
    }
    visit(source, ast as any);
    return true;
  };

  it('records where each expression is written, in the fixtures and with CRLF', () => {
    const skipped: number[] = [];
    [...inputs, ...extra].forEach((source, i) => {
      const lf = check(source);
      // the CRLF variant of a source that parses must parse too
      expect(check(source.replace(/\n/g, '\r\n')), `the CRLF variant of source ${i}`).toBe(lf);
      if (!lf) skipped.push(i);
    });
    // the sources a target rejects are skipped; the rest are checked
    expect(skipped.length, `skipped sources ${skipped}`).toBeLessThan((inputs.length + extra.length) / 5);
    expect(checked).toBeGreaterThan(300);
  });
});

describe('a second element body', () => {
  it.each(["p 'a' { }", "p 'a' { p 'b' }", 'p { } { }', 'a > b > i { } { }'])('names what is expected in %s', (src) => {
    try {
      parse(src);
      expect.unreachable();
    } catch (e) {
      expect((e as BraceMLError).reason).toMatch(/^An element has one body/);
    }
  });
});

describe('codeFrame', () => {
  it('keeps tabs so the caret lines up', () => {
    const src = "div {\n\tp 'a' {\n}";
    const off = src.indexOf('{', 8);
    const frame = codeFrame(src, off);
    const lines = frame.split('\n');
    const text = lines.find((l) => l.startsWith('>'))!;
    const caret = lines[lines.indexOf(text) + 1];
    expect(caret.indexOf('^')).toBe(text.indexOf('{', 8));
    expect(caret.slice(0, caret.indexOf('^'))).toContain('\t');
  });

  it('underlines up to the end offset', () => {
    const frame = codeFrame("p 'abc'", 2, 7);
    expect(frame).toContain('| ' + '  ' + '^^^^^');
  });

  it('reads CRLF, a lone CR and offsets outside the source', () => {
    const crlf = 'a\r\nbc\r\n\td\r\n';
    expect(positionAt(crlf, 4)).toEqual({ line: 2, column: 2 });
    expect(codeFrame(crlf, 8)).toBe('  1 | a\n  2 | bc\n> 3 | \td\n    | \t^\n  4 | ');
    expect(codeFrame('x\ry\nz', 4)).toBe('  1 | x\ry\n> 2 | z\n    | ^');
    expect(positionAt('ab\ncd', 9)).toEqual({ line: 2, column: 3 });
    expect(positionAt('ab\ncd', -1)).toEqual({ line: 1, column: 1 });
    expect(codeFrame('p\n', 2)).toBe('  1 | p\n> 2 | \n    | ^');
    expect(codeFrame('a\nb\r', 2)).toBe('  1 | a\n> 2 | b\r\n    | ^');
  });
});

describe('collecting errors', () => {
  it('takes time in proportion to the file, not to the file times the errors', () => {
    // 4,000 errors took a second when each one counted the lines from the start, so 16,000 take 16 seconds that way;
    // counting once, they take under 2 on the slowest CI runner
    const broken = (n: number) => Array.from({ length: n }, (_, i) => `p 'ok ${i}'\np {x}`).join('\n');
    parse(broken(100), { errors: [] });
    const errors: BraceMLError[] = [];
    const start = performance.now();
    parse(broken(16000), { errors });
    const ms = performance.now() - start;
    expect(errors).toHaveLength(16000);
    expect(errors[15999].line).toBe(32000);
    expect(ms).toBeLessThan(8000);
  });
});

describe('known tags', () => {
  it('accepts MathML and SVG filter elements', () => {
    expect(() => parse(`math { mrow { mi 'x' msup { mi 'x' mn '2' } } }`)).not.toThrow();
    expect(() => parse('svg { filter { feGaussianBlur stdDeviation=2 } }')).not.toThrow();
  });
});

// audit 12-20 WP15
describe('the end of an md backtick text (audit 12-20 WP15)', () => {
  const texts = (source: string) => {
    const out: string[] = [];
    walk(parse(source).children, (node) => {
      if (node.type === 'Text') out.push(node.value);
    });
    return out;
  };

  it('keeps a line that starts with a code span in the text', () => {
    const source = ['div {', '  md`', '  a', '  `}` is a brace', '  `// not a comment`', '  `/* nor this */`', '  `/-x`', '  b', '  `', '}'].join('\n');
    expect(compileHtml(source)).toBe('<div>a\n<code>&#125;</code> is a brace\n<code>// not a comment</code>\n<code>/* nor this */</code>\n<code>/-x</code>\nb</div>\n');
  });

  it('is closed by a backtick with nothing after it, or only a } or a comment', () => {
    expect(texts('div {\n  md`\n  a\n  `\n}')).toEqual(['a']);
    expect(texts('div {\n  md`\n  a\n  `}')).toEqual(['a']);
    expect(texts('div {\n  md`\n  a\n  `  }\n')).toEqual(['a']);
    expect(texts('div {\n  md`\n  a\n  ` // note\n  p \'x\'\n}')).toEqual(['a', 'x']);
    expect(texts('div {\n  md`\n  a\n  ` /* note */\n  p \'x\'\n}')).toEqual(['a', 'x']);
    expect(texts("if a {\n  md`\n  a\n  ` } else {\n  p 'b'\n}")).toEqual(['a', 'b']);
    expect(texts('p md`\n  a\n  `')).toEqual(['a']);
    expect(texts('p md`\r\n  a\r\n  `\r\n')).toEqual(['a']);
  });

  it('closes a text that is not md at any backtick that starts a line, as before', () => {
    expect(texts('div {\n  p `\n  a\n  `}')).toEqual(['a']);
  });
});

describe('error recovery after a triple-double-quoted text (audit 12-20 WP15)', () => {
  const errors = (source: string) => {
    const out: BraceMLError[] = [];
    try {
      parse(source, { errors: out });
    } catch (e) {
      out.push(e as BraceMLError);
    }
    return out.map((e) => `${e.line}:${e.column} ${e.reason}`);
  };

  it.each(["'''", '"""'])('skips a %s text with a } in it on the broken line, as one error', (q) => {
    expect(errors(`div {\n  p a<b ${q}\n  }\n  ${q}\n  p 'ok'\n}\n`)).toEqual(["2:6 '<' is not allowed in an attribute name"]);
  });
});

describe('codeFrame and positionAt for an offset outside the source (audit 12-20 WP15)', () => {
  it('keeps the caret in the line', () => {
    expect(codeFrame('abc\ndef', 100)).toBe('  1 | abc\n> 2 | def\n    |    ^');
    expect(codeFrame('abc\ndef', -5)).toBe('> 1 | abc\n    | ^\n  2 | def');
    expect(codeFrame('abc', 100, 105)).toBe('> 1 | abc\n    |    ^');
  });

  it('positionAt clamps a negative offset to the start and an offset past the end to the end', () => {
    expect(positionAt('abc\ndef', 100)).toEqual({ line: 2, column: 4 });
    expect(positionAt('abc\ndef', -5)).toEqual({ line: 1, column: 1 });
  });
});
