import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { TextEdit } from 'vscode-languageserver';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { contextAt, findRegions, getCompletions, getDefinition, getDiagnostics, getHover, getReferences } from '../src/index.js';

const braceml = (text: string) => TextDocument.create('file:///a.braceml', 'braceml', 1, text);
const svelte = (text: string) => TextDocument.create('file:///a.svelte', 'svelte', 1, text);

/** `|` marks the cursor */
function cursor(text: string, make = braceml) {
  const at = text.indexOf('|');
  const document = make(text.replace('|', ''));
  return { document, position: document.positionAt(at) };
}
const labels = (text: string, make = braceml) => {
  const { document, position } = cursor(text, make);
  return getCompletions(document, position).map((i) => i.label);
};
const kind = (text: string) => contextAt(text.replace('|', ''), text.indexOf('|'));

describe('regions', () => {
  it('finds every template block and ignores the rest of a Svelte file', () => {
    const doc = svelte(`<script>let a;</script>\n<template lang="braceml">p 'x'</template>\n<p>y</p>`);
    const [region, ...rest] = findRegions(doc);
    expect(region.source).toBe("p 'x'");
    expect(doc.getText().slice(region.start, region.start + 5)).toBe("p 'x'");
    expect(rest).toEqual([]);
  });

  it('checks templates in an Astro file against the astro target', () => {
    const astro = TextDocument.create('file:///a.astro', 'astro', 1, `---\n---\n<template lang="braceml">\n  button onclick={go} 'Go'\n</template>`);
    const [d] = getDiagnostics(astro);
    expect(d.message).toContain("is not supported by the 'astro' target. Astro markup is rendered on the server only");
    expect(d.range.start.line).toBe(3);
  });

  it('checks templates in a Vue file against the vue target', () => {
    const vue = TextDocument.create('file:///a.vue', 'vue', 1, `<template lang="braceml">\n  snippet row() { p }\n</template>`);
    const [d] = getDiagnostics(vue);
    expect(d.message).toContain("only supported as a direct child of a component in the 'vue' target");
    expect(d.range.start.line).toBe(1);
  });
});

describe('diagnostics', () => {
  it('reports a template block that is never closed', () => {
    for (const [name, id] of [['a.svelte', 'svelte'], ['a.vue', 'vue'], ['a.astro', 'astro']]) {
      const doc = TextDocument.create(`file:///${name}`, id, 1, `<p>x</p>\n<template lang="braceml">\n  p 'x'\n`);
      const ds = getDiagnostics(doc);
      expect(ds).toHaveLength(1);
      expect(ds[0].message).toBe('The <template lang="braceml"> block is never closed');
      expect(ds[0].severity).toBe(1);
      expect(ds[0].range.start).toEqual({ line: 1, character: 0 });
    }
  });

  it('reports nothing for valid code', () => {
    expect(getDiagnostics(braceml("if a {\n  p 'x'\n} else {\n  Card title={t}\n}"))).toEqual([]);
    // a .braceml file may be a page or layout for the html target
    expect(getDiagnostics(braceml("doctype html\nhtml {\n  body > @render children()\n}"))).toEqual([]);
  });

  it('reports an unterminated /* and a dangling /- while typing', () => {
    expect(getDiagnostics(braceml("p 'a'\n/* note")).map((d) => d.message)).toEqual(['Unterminated comment']);
    expect(getDiagnostics(braceml("p 'a'\n/-")).map((d) => d.message)).toEqual(["Expected a node after '/-'"]);
  });

  it('reports parser errors without the code frame', () => {
    const [d] = getDiagnostics(braceml("div {\n  p 'x'\n"));
    expect(d.message).toBe("Unclosed '{'");
    expect(d.range.start).toEqual({ line: 0, character: 4 });
    expect(d.severity).toBe(1);
  });

  it('marks the whole unknown element', () => {
    const [d] = getDiagnostics(braceml('p {name}'));
    expect(d.message).toContain("Unknown element 'name'");
    expect(d.range).toEqual({ start: { line: 0, character: 3 }, end: { line: 0, character: 7 } });
  });

  it('marks the second of two attributes with the same name', () => {
    const [d] = getDiagnostics(braceml("a href=/ href=/home 'Home'"));
    expect(d.message).toContain("Duplicate attribute 'href'");
    expect(d.range).toEqual({ start: { line: 0, character: 9 }, end: { line: 0, character: 13 } });
  });

  it("marks the whole code of an error that knows where it ends", () => {
    const range = (source: string) => getDiagnostics(braceml(source))[0].range;
    expect(range("p '{name -> 1}'")).toEqual({ start: { line: 0, character: 4 }, end: { line: 0, character: 13 } });
    expect(range("@props a, a\np '{a}'")).toEqual({ start: { line: 0, character: 7 }, end: { line: 0, character: 11 } });
    expect(range("a [href]=x [href]=y 'Home'")).toEqual({ start: { line: 0, character: 11 }, end: { line: 0, character: 17 } });
  });

  it('reports every parser error, not only the first', () => {
    const ds = getDiagnostics(braceml(`ul {
  foo 'a'
  li 'ok'
}
}
bar
`));
    expect(ds.map((d) => [d.range.start.line, (d.message as string).split('. ')[0]])).toEqual([
      [1, "Unknown element 'foo'"],
      [4, "Unexpected '}'"],
      [5, "Unknown element 'bar'"],
    ]);
  });

  it('reports errors from the printer', () => {
    const [d] = getDiagnostics(braceml("input ' Name'"));
    expect(d.message).toContain('void element');
  });

  it('maps positions into the .svelte file', () => {
    const [d] = getDiagnostics(svelte(`<script>\n</script>\n\n<template lang="braceml">\n  foo 'x'\n</template>\n`));
    expect(d.range.start).toEqual({ line: 4, character: 2 });
  });

  it('checks each template block on its own', () => {
    const doc = svelte(`<template lang="braceml">foo</template>\n<template lang="braceml">bar</template>`);
    expect(getDiagnostics(doc).map((d) => d.range.start.line)).toEqual([0, 1]);
  });

  it('ignores HTML in a Svelte file', () => {
    expect(getDiagnostics(svelte('<foo>{x}</foo>'))).toEqual([]);
  });

  it('honors allowUnknownTags', () => {
    expect(getDiagnostics(braceml("foo 'x'"), { allowUnknownTags: true })).toEqual([]);
  });

  it('warns that {title} is not a prop shorthand', () => {
    const [d] = getDiagnostics(braceml('Card {title}'));
    expect(d.severity).toBe(2);
    expect(d.message).toContain('title={title}');
    expect(d.range).toEqual({ start: { line: 0, character: 5 }, end: { line: 0, character: 12 } });
  });

  it('does not warn about a real child element', () => {
    expect(getDiagnostics(braceml('Card {\n  title\n}'))).toEqual([]);
    expect(getDiagnostics(braceml("Card { title 'x' }"))).toEqual([]);
  });

  it('warns about a class split by a dot', () => {
    const [d] = getDiagnostics(braceml('.w-1.5'));
    expect(d.severity).toBe(2);
    expect(d.message).toContain('class="w-1.5"');
    expect(d.range).toEqual({ start: { line: 0, character: 1 }, end: { line: 0, character: 6 } });
  });
});

describe('cursor context', () => {
  it.each([
    ['|', 'node'],
    ['di|', 'node'],
    ['div {\n  |', 'node'],
    ['if a {\n  |', 'node'],
    ["} else {\n  sp|", 'node'],
    ['if check({ a: 1 }) {\n  |', 'node'],
    ['li > |', 'node'],
    ['p `a {b}`\n|', 'node'],
    ['pre `\n  a\n  `\n|', 'node'],
    ['p `a b|', 'none'],
    ['@|', 'special'],
    ['@render |', 'render'],
    ['a |', 'attribute'],
    ['a hr|', 'attribute'],
    ['.row |', 'attribute'],
    ['input(\n  type=text\n  |', 'attribute'],
    ['a href=/ tar|', 'attribute'],
    ['Card {...props} |', 'attribute'],
    ['div {@attach tip(x)} |', 'attribute'],
    ['div {@attach |', 'none'],
    ['img({src} |', 'attribute'],
    ['img(\n  {src}\n  |', 'attribute'],
    ['img({sr|', 'none'],
    ['input type=|', 'value'],
    ['input type="|', 'value'],
    ["p 'hello |", 'none'],
    ['// comment |', 'none'],
    ['/* comment |', 'none'],
    ['a href={|', 'none'],
    ['a href={x ? 1 |', 'none'],
    ['if |', 'none'],
    ['each items as |', 'none'],
    ['if a > 0 |', 'none'],
    ['@html |', 'none'],
    ['.ro|', 'none'],
  ])('%j is %s', (text, expected) => {
    expect(kind(text).kind).toBe(expected);
  });

  it('keeps the tag name for attributes', () => {
    expect(kind('input.a#b(\n  |')).toMatchObject({ kind: 'attribute', tag: 'input' });
    expect(kind('ul > li > a |')).toMatchObject({ kind: 'attribute', tag: 'a' });
    // an apostrophe in a comment inside an expression is not a string
    expect(kind("p title={\n  // it's the owner's\n  name\n} |")).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind("if a /* don't */ {\n  p |")).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind('.row |')).toMatchObject({ kind: 'attribute', tag: 'div' });
  });

  it('leaves the head at the end of a line', () => {
    expect(kind('a href=/\n|').kind).toBe('node');
    expect(kind("a 'text'\n|").kind).toBe('node');
    expect(kind('a href={x}\n|').kind).toBe('node');
  });

  it('survives code it can not parse', () => {
    expect(kind(') ] = |')).toBeDefined();
    expect(kind('}}} {{{ |').kind).toBe('node');
  });
});

describe('completion', () => {
  it('offers tags, blocks and svelte elements for a new node', () => {
    const items = labels('|');
    expect(items).toEqual(expect.arrayContaining(['div', 'each', 'if', 'svelte:head']));
  });

  it('offers no blocks after >', () => {
    const items = labels('li > |');
    expect(items).toContain('a');
    expect(items).not.toContain('if');
  });

  it('offers nothing inside text or expressions', () => {
    expect(labels("p '|'")).toEqual([]);
    expect(labels('a href={|}')).toEqual([]);
  });

  it('offers nothing outside a template block', () => {
    expect(labels('<p>|</p>\n<template lang="braceml">div</template>', svelte)).toEqual([]);
  });

  it('offers imported components in Svelte files', () => {
    const doc = (body: string) =>
      `<script lang="ts">\n  import Card from './Card.svelte';\n  import { Icon, helper } from './ui';\n  import type { Props } from './types';\n</script>\n<template lang="braceml">\n  ${body}\n</template>`;
    const items = labels(doc('|'), svelte);
    expect(items).toEqual(expect.arrayContaining(['Card', 'Icon']));
    expect(items).not.toContain('Props');
    expect(items).not.toContain('helper');
  });

  it('offers the local names of imports, and not inline type imports', () => {
    const text =
      `<script lang="ts">\n  import Base, { type Props, Modal as Dialog, type Options as Opts } from './ui';\n</script>\n<template lang="braceml">\n  |\n</template>`;
    const items = labels(text, svelte);
    expect(items).toEqual(expect.arrayContaining(['Base', 'Dialog']));
    for (const name of ['Props', 'Modal', 'Options', 'Opts', 'type', 'as']) expect(items).not.toContain(name);
  });

  it('offers attributes for the element', () => {
    const items = labels('input |');
    expect(items).toEqual(expect.arrayContaining(['type', 'class', 'onclick', 'bind:value', '{@attach}']));
    expect(labels('a |')).not.toContain('type');
  });

  it('offers nothing for component attributes', () => {
    expect(labels('Card |')).toEqual([]);
  });

  it('offers attribute values', () => {
    expect(labels('input type=|')).toContain('email');
    expect(labels('button type=|')).toEqual(['button', 'submit', 'reset']);
  });

  it('offers snippets after @render', () => {
    expect(labels('snippet row(x) {\n}\n@render |')).toEqual(['children', 'row']);
  });

  it('replaces the typed prefix', () => {
    const { document, position } = cursor('sve|');
    const item = getCompletions(document, position).find((i) => i.label === 'svelte:head');
    expect(item?.textEdit).toMatchObject({
      range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } },
      newText: 'svelte:head',
    });
  });

  it('keeps @ when completing a special tag', () => {
    const { document, position } = cursor('@ren|');
    const item = getCompletions(document, position).find((i) => i.label === 'render');
    expect(item?.textEdit).toMatchObject({ range: { start: { line: 0, character: 1 } } });
  });
});

describe('hover', () => {
  const hover = (text: string) => {
    const { document, position } = cursor(text);
    const h = getHover(document, position);
    return h ? (h.contents as { value: string }).value : null;
  };

  it('explains block keywords', () => {
    expect(hover('e|ach items as item {\n}')).toContain('{#each');
    expect(hover('if a {\n} el|se {\n}')).toContain('`if`');
    expect(hover('await p {\n} th|en v {\n}')).toContain('{:then');
    expect(hover('doc|type html')).toContain('<!DOCTYPE html>');
    expect(hover("swi|tch s {\n  case 1 {\n  }\n}")).toContain('`===`');
    expect(hover("switch s {\n  ca|se 1 {\n  }\n}")).toContain('A `switch` case');
  });

  it('explains special tags', () => {
    expect(hover('@ren|der row(x)')).toContain('{@render');
  });

  it('ignores the same words elsewhere', () => {
    expect(hover("p 'i|f only'")).toBeNull();
    expect(hover('a href={i|f}')).toBeNull();
    expect(hover('d|iv')).toBeNull();
  });
});

describe('JSX templates', () => {
  const jsx = (text: string) => TextDocument.create('file:///a.jsx', 'javascriptreact', 1, text);
  const head = `import { braceml } from '@braceml/react';\nimport { TodoItem } from './TodoItem';\n`;

  it('finds tagged templates and skips comments', () => {
    const doc = jsx(`${head}// braceml\`p 'no'\`\nconst a = braceml\`p 'yes'\`;\n`);
    const regions = findRegions(doc);
    expect(regions.map((r) => r.source)).toEqual(["p 'yes'"]);
    expect(doc.getText().slice(regions[0].start, regions[0].start + 7)).toBe("p 'yes'");
  });

  it('ignores files that do not import the tag', () => {
    expect(findRegions(jsx("const a = braceml`p 'x'`;"))).toEqual([]);
  });

  it('reports errors at the right place, with the React target', () => {
    const doc = jsx(`${head}const a = braceml\`\n  input bind:value={v}\n\`;\n`);
    const [d] = getDiagnostics(doc);
    expect(d.message).toContain("'bind:value' is not supported by the 'react' target");
    expect(d.range.start.line).toBe(3);
  });

  it('accepts React attributes and Svelte-free templates', () => {
    expect(getDiagnostics(jsx(`${head}const a = braceml\`p onClick={f} 'x'\`;`))).toEqual([]);
  });

  it('completes inside the template and not outside it', () => {
    const text = `${head}const a = braceml\`\n  |\n\`;\n`;
    const offset = text.indexOf('|');
    const doc = jsx(text.replace('|', ''));
    const labels = getCompletions(doc, doc.positionAt(offset)).map((i) => i.label);
    expect(labels).toContain('TodoItem');
    expect(labels).toContain('each');
    expect(getCompletions(doc, doc.positionAt(5))).toEqual([]);
  });

  it('shows hover help', () => {
    const text = `${head}const a = braceml\`\n  each xs as x { }\n\`;\n`;
    const doc = jsx(text);
    expect(getHover(doc, doc.positionAt(text.indexOf('each') + 1))).not.toBeNull();
  });

  describe('after an escape in the file', () => {
    it('reports an error at its place in the file', () => {
      const text = `${head}const a = braceml\`\n  p title='\\\`\\\`' 'x'\n  input bind:value={v}\n\`;\n`;
      const doc = jsx(text);
      const [d] = getDiagnostics(doc);
      expect(d.range.start).toEqual(doc.positionAt(text.indexOf('bind:value')));
    });

    it('finds the references of a name at their place in the file', () => {
      const text = `${head}const a = braceml\`\n  p title='\\\`' 'x'\n  @const total = 1\n  p title='\\\`' '{total}'\n\`;\n`;
      const doc = jsx(text);
      const refs = getReferences(doc, doc.positionAt(text.indexOf('{total}') + 2), true);
      expect(refs.map((r) => doc.offsetAt(r.range.start))).toEqual([text.indexOf('total'), text.lastIndexOf('total')]);
    });

    it('shows hover help at the word in the file', () => {
      const text = `${head}const a = braceml\`\n  div title='\\\`' { each xs as x { } }\n\`;\n`;
      const doc = jsx(text);
      const hover = getHover(doc, doc.positionAt(text.indexOf('each') + 1));
      expect(doc.offsetAt(hover!.range!.start)).toBe(text.indexOf('each'));
    });

    it('completes after escapes in the file', () => {
      const text = `${head}const a = braceml\`\n  p title='\\\`\\\`\\\`' 'x'\n  e|\`;\n`;
      const doc = jsx(text.replace('|', ''));
      const items = getCompletions(doc, doc.positionAt(text.indexOf('|')));
      expect(items.map((i) => i.label)).toContain('each');
      expect(doc.offsetAt((items.find((i) => i.label === 'each')!.textEdit as TextEdit).range.start)).toBe(text.indexOf('e|'));
    });
  });
});

describe('a component with @props', () => {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-ls-props-'));
  writeFileSync(join(dir, 'package.json'), '{}');
  writeFileSync(join(dir, 'Card.braceml'), "// a card\n@props title, count = 1\np '{title}'\n");
  writeFileSync(join(dir, 'Typed.braceml'), "@props title as string = '',\n       count? as number,\n       items as Item[]\np '{title}'\n");
  const doc = (text: string) => TextDocument.create(pathToFileURL(join(dir, 'page.braceml')).href, 'braceml', 1, text);

  it('completes, shows and finds the declaration', () => {
    const items = getCompletions(doc('Card '), { line: 0, character: 5 });
    expect(items.map((i) => [i.label, i.detail])).toEqual([['title', undefined], ['count', '= 1']]);
    expect(JSON.stringify(getHover(doc('Card title="x"'), { line: 0, character: 1 })?.contents)).toContain('@props title, count = 1');
    expect(getDefinition(doc('Card'), { line: 0, character: 1 })?.range.start).toEqual({ line: 1, character: 0 });
  });

  it('shows the type of each prop, and the list over several lines', () => {
    const items = getCompletions(doc('Typed '), { line: 0, character: 6 });
    expect(items.map((i) => [i.label, i.detail])).toEqual([['title', "string = ''"], ['count', 'number'], ['items', 'Item[]']]);
    const hover = JSON.stringify(getHover(doc('Typed title="x"'), { line: 0, character: 1 })?.contents);
    expect(hover).toContain("@props title as string = ''");
    expect(hover).toContain('items as Item[]');
  });
});

describe('cursor context mirrors the parser', () => {
  it('reads type arguments and member components as part of the tag', () => {
    expect(kind('List<User> |')).toMatchObject({ kind: 'attribute', tag: 'List' });
    expect(kind('List<Map<string, number>> items=|')).toMatchObject({ kind: 'value', tag: 'List', attribute: 'items' });
    expect(kind('List<User>.wide |')).toMatchObject({ kind: 'attribute', tag: 'List' });
    expect(kind('List<User> items={xs}\n|').kind).toBe('node');
    expect(kind('List<Us|').kind).toBe('none');
    expect(kind('Tabs.Root |')).toMatchObject({ kind: 'attribute', tag: 'Tabs.Root' });
    expect(kind('Tabs.Root.Item class=|')).toMatchObject({ kind: 'value', tag: 'Tabs.Root.Item', attribute: 'class' });
  });

  it('keeps an @preview value open over lines while a bracket is open', () => {
    expect(kind("@preview {\n  title: 'x',\n  items: [1, 2]\n}\n|").kind).toBe('node');
    expect(kind("@preview {\n  title: 'x',\n|").kind).toBe('none');
    expect(kind("@preview { title: 'x' }\np |")).toMatchObject({ kind: 'attribute', tag: 'p' });
  });

  it('keeps an @props list open after a comma, and while a bracket is open', () => {
    expect(kind('@props a as string,\n  b\n|').kind).toBe('node');
    expect(kind('@props a as string,\n|').kind).toBe('none');
    expect(kind("@props a = f(\n  1,\n  2\n)\n|").kind).toBe('node');
    expect(kind("@props a, // note\n  b\np |")).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind('@props a\np |')).toMatchObject({ kind: 'attribute', tag: 'p' });
  });

  it('reads the node after /- as an ordinary node', () => {
    expect(kind('/- |').kind).toBe('node');
    expect(kind('/-p |')).toMatchObject({ kind: 'attribute', tag: 'p' });
    expect(kind('/- Card title=|')).toMatchObject({ kind: 'value', tag: 'Card', attribute: 'title' });
    expect(kind("/- div {\n  p 'x'\n}\n|").kind).toBe('node');
  });

  it('ends a backtick block at a backtick alone on its line', () => {
    expect(kind("p `\n  use `it's` here\n`\n|").kind).toBe('node');
    expect(kind("p `\n  a ` b\n`\n.row |")).toMatchObject({ kind: 'attribute', tag: 'div' });
    expect(kind("p `\n  a ` b\n  |").kind).toBe('none');
    // a one-line backtick text can hold either quote and ends at the line
    expect(kind('p `Don\'t say "no"`\n|').kind).toBe('node');
    expect(kind('p `unclosed\n|').kind).toBe('node');
  });
});

describe('diagnostics by file', () => {
  const at = (uri: string, text: string) => TextDocument.create(uri, 'braceml', 1, text);
  const messages = (uri: string, text: string) => getDiagnostics(at(uri, text)).map((d) => d.message);

  it('checks x.component.braceml against the angular target', () => {
    const defer = "defer on viewport {\n  p 'x'\n} placeholder {\n  p 'wait'\n}\n";
    expect(messages('file:///app/card.component.braceml', defer)).toEqual([]);
    // a plain .braceml file is still checked as svelte, which has no defer
    expect(messages('file:///app/card.braceml', defer)[0]).toContain("'defer' block is not supported by the 'svelte' target");
    expect(messages('file:///app/card.component.braceml', 'button onclick={go} \'Go\'\n')[0]).toContain("'angular' target");
  });

  it('checks a file that starts with @props against the html rules', () => {
    const card = "@props title, items = []\nh1 '{title}'\ndiv { @render children() }\n";
    expect(messages('file:///views/Card.braceml', card)).toEqual([]);
    // the html target has no event handlers
    expect(messages('file:///views/Card.braceml', "@props title\nbutton onclick={go} 'Go'\n")[0]).toContain("Event handlers can't be rendered to HTML");
  });
});
