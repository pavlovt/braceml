import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import type { Position, Range } from 'vscode-languageserver';
import {
  getCodeActions,
  getDefinition,
  getDiagnostics,
  getDocumentSymbols,
  getFoldingRanges,
  getReferences,
  getRename,
  prepareRename,
} from '../src/index.js';
import { matchingClose } from '../src/navigation.js';

const braceml = (text: string, uri = 'file:///a.braceml') => TextDocument.create(uri, 'braceml', 1, text);
const svelte = (text: string, uri = 'file:///a.svelte') => TextDocument.create(uri, 'svelte', 1, text);

/** `|` marks the cursor */
function at(text: string, make = braceml): { document: TextDocument; position: Position } {
  const i = text.indexOf('|');
  const document = make(text.replace('|', ''));
  return { document, position: document.positionAt(i) };
}
const textOf = (document: TextDocument, r: Range) => `${r.start.line}:${r.start.character}:${document.getText(r)}`;
const applyEdits = (document: TextDocument, edits: { range: Range; newText: string }[]) =>
  TextDocument.applyEdits(document, edits);

const TEMPLATE = `snippet row(item) {
  li '{item.name}'
}
ul {
  each items as item {
    @render |row(item)
  }
}
@render row(first)
`;

describe('snippets', () => {
  it('goes from @render to the snippet', () => {
    const { document, position } = at(TEMPLATE);
    const def = getDefinition(document, position)!;
    expect(textOf(document, def.range)).toBe('0:8:row');
  });

  it('finds every @render, with or without the declaration', () => {
    const { document, position } = at(TEMPLATE);
    expect(getReferences(document, position, true).map((l) => textOf(document, l.range))).toEqual([
      '0:8:row',
      '5:12:row',
      '8:8:row',
    ]);
    expect(getReferences(document, position, false)).toHaveLength(2);
  });

  it('renames a snippet everywhere, and not a member with the same name', () => {
    const { document, position } = at(TEMPLATE.replace('first)', "first)\np '{x.row}'"));
    const edit = getRename(document, position, 'line')!;
    const output = applyEdits(document, edit.changes![document.uri]);
    expect(output).toContain('snippet line(item)');
    expect(output).toContain('@render line(item)');
    expect(output).toContain('@render line(first)');
    expect(output).toContain("'{x.row}'");
  });

  it('finds a snippet passed as an attribute', () => {
    const { document, position } = at(`snippet |cell(x) {\n  td '{x}'\n}\nTable({cell} rows={rows})\nTable cell={cell}\n`);
    expect(getReferences(document, position, false).map((l) => textOf(document, l.range))).toEqual([
      '3:7:cell',
      '4:12:cell',
    ]);
  });

  it("rejects an invalid new name and refuses what it can't rename", () => {
    const { document, position } = at(TEMPLATE);
    expect(() => getRename(document, position, '1x')).toThrow('not a valid name');
    expect(prepareRename(document, position)).not.toBeNull();
    const other = at(`p '{|count}'`);
    expect(prepareRename(other.document, other.position)).toBeNull();
  });
});

describe('@const', () => {
  const SOURCE = `each items as item {
  @const total = item.price * item.qty
  p 'Total: {total}'
  span title={total} 'x'
  each item.parts as total {
    em '{total}'
  }
}
p '{total}'
`;

  it('is visible in its block only, and an inner each with the same name hides it', () => {
    const { document, position } = at(SOURCE.replace('@const total', '@const |total'));
    expect(getReferences(document, position, true).map((l) => textOf(document, l.range))).toEqual([
      '1:9:total',
      '2:13:total',
      '3:14:total',
    ]);
  });

  it('goes to its declaration and renames it', () => {
    const { document, position } = at(SOURCE.replace('title={total}', 'title={|total}'));
    expect(textOf(document, getDefinition(document, position)!.range)).toBe('1:9:total');
    const output = applyEdits(document, getRename(document, position, 'sum')!.changes![document.uri]);
    expect(output).toContain('@const sum = item.price');
    expect(output).toContain("p 'Total: {sum}'");
    expect(output).toContain("em '{total}'");
    expect(output).toContain("p '{total}'\n");
  });

  it('skips strings and comments', () => {
    const { document, position } = at(`if a {\n  @const |n = 1\n  // n here\n  p 'n {n} {"n"}'\n}\n`);
    expect(getReferences(document, position, false).map((l) => textOf(document, l.range))).toEqual(['3:8:n']);
  });

  const refs = (text: string) => {
    const { document, position } = at(text);
    return getReferences(document, position, false).map((l) => textOf(document, l.range));
  };

  it('is found in the holes of a template literal', () => {
    expect(refs("@const |total = 1\np title={`${total}`} 'x'\np '{`${total}`}'")).toEqual(['1:12:total', '2:7:total']);
  });

  it('is not found in a comment, and is found after a regex literal with a quote', () => {
    expect(refs("@const |total = 1\np title={/* total */ total} 'x'\np title={/'/.test(s) && total} 'y'")).toEqual([
      '1:21:total',
      '2:24:total',
    ]);
  });

  it.each([
    ["@const |a = [1]\neach a as a {\n  p '{a}'\n}", ['1:5:a']],
    ['@const |t = tip\ndiv {@attach t}', ['1:13:t']],
    ["@const |a = p\nawait a then a {\n  p '{a}'\n}", ['1:6:a']],
    ["@const |v = 1\nscript 'let x = {v}'\np '{v}'", ['2:4:v']],
  ])('is read from the spans of %j', (text, expected) => {
    expect(refs(text)).toEqual(expected);
  });
});

describe('components', () => {
  it('goes to the imported file in a .svelte file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-ls-'));
    writeFileSync(join(dir, 'Card.svelte'), '<p>card</p>');
    const uri = pathToFileURL(join(dir, 'Page.svelte')).href;
    const { document, position } = at(
      `<script>\n  import Card from './Card.svelte';\n  import { Tabs } from 'bits-ui';\n</script>\n<template lang="braceml">\n  |Card title="a"\n  Tabs.Root { }\n  Card\n</template>\n`,
      (t) => svelte(t, uri),
    );
    expect(getDefinition(document, position)!.uri).toBe(pathToFileURL(join(dir, 'Card.svelte')).href);
    expect(getReferences(document, position, true).map((l) => textOf(document, l.range))).toEqual([
      '1:9:Card',
      '5:2:Card',
      '7:2:Card',
    ]);
    // a package: the import itself
    const tabs = document.positionAt(document.getText().indexOf('Tabs.Root'));
    expect(textOf(document, getDefinition(document, tabs)!.range)).toBe('2:11:Tabs');
  });

  it('finds Name.braceml next to a .braceml view or above it', () => {
    const root = mkdtempSync(join(tmpdir(), 'braceml-ls-'));
    writeFileSync(join(root, 'package.json'), '{}');
    mkdirSync(join(root, 'views', 'blog'), { recursive: true });
    writeFileSync(join(root, 'views', 'Layout.braceml'), "p 'x'");
    const uri = pathToFileURL(join(root, 'views', 'blog', 'post.braceml')).href;
    const { document, position } = at(`La|yout title="x" {\n  p 'y'\n}\n`, (t) => braceml(t, uri));
    expect(getDefinition(document, position)!.uri).toBe(pathToFileURL(join(root, 'views', 'Layout.braceml')).href);
    const missing = at(`Nav|bar`, (t) => braceml(t, uri));
    expect(getDefinition(missing.document, missing.position)).toBeNull();
  });
});

describe('document symbols', () => {
  it('lists snippets, @const, components and ids, nested', () => {
    const document = braceml(`snippet row(a: string) {\n  Card#c {\n    @const x = a\n  }\n}\nmain#app {\n  p 'x'\n}\n`);
    const simple = (symbols: ReturnType<typeof getDocumentSymbols>): unknown =>
      symbols.map((s) => (s.children?.length ? [s.name, simple(s.children)] : s.name));
    expect(simple(getDocumentSymbols(document))).toEqual([['row', [['Card#c', ['x']]]], 'main#app']);
    expect(textOf(document, getDocumentSymbols(document)[1].selectionRange)).toBe('5:4:#app');
  });
});

describe('matching brackets', () => {
  it('skips a quoted brace and a comment', () => {
    expect(matchingClose("{ a: '}' /* } */ }", 0)).toBe(17);
  });

  it('skips a brace in a regex literal', () => {
    expect(matchingClose('{ /}/.test(s) }', 0)).toBe(14);
  });

  it('skips a brace in a template literal hole', () => {
    expect(matchingClose('{ `${`}`}` }', 0)).toBe(11);
  });

  it('returns -1 for a bracket that does not close', () => {
    expect(matchingClose("{ a: '}'", 0)).toBe(-1);
  });

  it('is not fooled by a comma in a comment of a snippet signature', () => {
    const { document, position } = at('@const |x = 1\nsnippet row(a /* , x */, b) {\n  p \'{x}\'\n}');
    expect(getReferences(document, position, false).map((l) => textOf(document, l.range))).toEqual(['2:6:x']);
  });

  it('splits parameters at the top level only', () => {
    const { document, position } = at("@const |x = 1\nsnippet row(a = f(1, 2), { b, c }: T<U, V>, d = (e) => e) {\n  p '{x}'\n}");
    expect(getReferences(document, position, false).map((l) => textOf(document, l.range))).toEqual(['2:6:x']);
  });

  it('keeps the arrow of a function type out of the angle count of a parameter', () => {
    const { document, position } = at("@const |x = 1\nsnippet row(m: Map<() => void, x>) {\n  p '{x}'\n}");
    expect(getReferences(document, position, false).map((l) => textOf(document, l.range))).toEqual(['2:6:x']);
  });
});

describe('folding ranges', () => {
  it('folds children blocks, else branches and multi-line text', () => {
    const document = braceml(
      `div {\n  if a {\n    p 'x'\n    p 'y'\n  } else {\n    pre '''\n      code\n      more\n      '''\n  }\n}\n`,
    );
    expect(getFoldingRanges(document).map((r) => [r.startLine, r.endLine])).toEqual([
      [0, 9],
      [1, 3],
      [4, 8],
      [5, 7],
    ]);
  });

  const folds = (text: string) => getFoldingRanges(braceml(text)).map((r) => [r.startLine, r.endLine]);

  it('folds a block that holds a comment with an apostrophe', () => {
    expect(folds(`div {\n  // don't\n  p 'a'\n}\nul {\n  li 'b'\n  li 'c'\n}`)).toEqual([[0, 2], [4, 6]]);
  });

  it('folds a block that holds a multi-line text with an apostrophe', () => {
    expect(folds(`div {\n  p '''\n    it's\n  '''\n}\nul {\n  li 'b'\n  li 'c'\n}`)).toEqual([[0, 3], [1, 2], [5, 7]]);
  });
});

describe('code actions', () => {
  const fix = (text: string, title?: string) => {
    const document = braceml(text);
    const actions = getCodeActions(document, getDiagnostics(document));
    const action = title ? actions.find((a) => a.title.startsWith(title)) : actions.find((a) => a.isPreferred);
    return { titles: actions.map((a) => a.title), output: action && applyEdits(document, action.edit!.changes![document.uri]) };
  };

  it('quotes an expression child', () => {
    expect(fix(`p {name}`).output).toBe(`p '{name}'`);
  });

  it('turns {src} on a void element into an attribute or a group', () => {
    expect(fix(`img {src}`).output).toBe(`img src={src}`);
    expect(fix(`img alt=x {src}`, 'Use the shorthand').output).toBe(`img(alt=x {src})`);
    expect(fix(`Card {title}`).output).toBe(`Card title={title}`);
  });

  it('moves text after a void element onto its own line', () => {
    expect(fix(`label {\n  input type=checkbox ' Name'\n}`).output).toBe(`label {\n  input type=checkbox\n  ' Name'\n}`);
  });

  it('offers nothing for other errors', () => {
    expect(fix(`div {`).titles).toEqual([]);
  });
});
