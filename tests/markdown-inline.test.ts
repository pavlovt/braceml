import { describe, expect, it } from 'vitest';
import { parse } from '../packages/core/src/index.js';
import type { Node } from '../packages/core/src/index.js';
import { protectMarkdownCode } from '../packages/core/src/markdown.js';
import { compileHtmlFunction } from '../packages/html/src/index.js';

// A backtick run opens a code span only if a later run has the same length, as in CommonMark; else the whole
// run is text, and the next run is looked at after it. Before, an unclosed run of three was read again from its
// second backtick, so ```hello`` gave a backtick and the code `hello`, and hid the braces of {x} in ```{x}``
// (audit 12-20 S6, and the table row "codeSpan splits unclosed backtick runs").

/** the nodes of `p md'…'`, with each element as `<tag>…</tag>` and each expression as `{…}` */
function show(text: string): string {
  const one = (node: Node): string => {
    if (node.type === 'Text') return node.value;
    if (node.type === 'Element') return `<${node.name}>${(node.children ?? []).map(one).join('')}</${node.name}>`;
    return `[${node.type}]`;
  };
  return parse(`p md'${text}'`).children.map(one).join('');
}

const cases: [string, string][] = [
  // a run without a closing run of its length is text
  ['```hello``', '<p>```hello``</p>'],
  ['``a`b', '<p>``a`b</p>'],
  ['```a``b`', '<p>```a``b`</p>'],
  ['a ``` b', '<p>a ``` b</p>'],
  // the search goes on after the run, which can then be inside a code span
  ['`` ```a`` b', '<p><code> ```a</code> b</p>'],
  ['```a`` `b`', '<p>```a`` <code>b</code></p>'],
  ['````a` `b`', '<p>````a<code> </code>b`</p>'],
  // as before
  ['`a``b`', '<p><code>a``b</code></p>'],
  ['``a`b``', '<p><code>a`b</code></p>'],
  ['`` ` ``', '<p><code>`</code></p>'],
  ['````', '<p>````</p>'],
  ['\\```a``', '<p>`<code>a</code></p>'],
  // emphasis around an unclosed run
  ['*a ```x* ``', '<p><em>a ```x</em> ``</p>'],
  ['**a ``` b**', '<p><strong>a ``` b</strong></p>'],
];

describe('backtick runs in md text', () => {
  it.each(cases)("reads md'%s'", (text, expected) => {
    expect(show(text)).toBe(expected);
  });

  it('keeps an expression after an unclosed run', () => {
    expect(compileHtmlFunction("p md'```{x}``'")({ x: 'X' })).toBe('<p>```X``</p>\n');
    expect(compileHtmlFunction("p md'``{x}`'")({ x: 'X' })).toBe('<p>``X`</p>\n');
    expect(compileHtmlFunction("p md'`{x}`'")({ x: 'X' })).toBe('<p>\n  <code>&#123;x&#125;</code>\n</p>\n');
  });

  it('hides the braces of code spans only', () => {
    const hidden = (s: string) => !protectMarkdownCode(s).includes('{');
    expect(hidden('```{x}``')).toBe(false);
    expect(hidden('``{x}`')).toBe(false);
    expect(hidden('`{x}`')).toBe(true);
    expect(hidden('``` ``{x}``')).toBe(true);
    expect(protectMarkdownCode('```{x}``', true)).toBe('```{x}``');
  });
});

// The inline Markdown of an `md` text stands for an expression and for the braces of code with private-use
// characters while it is read. Before, the same characters written in the text were read as those marks: an
// icon font's \uE002 and \uE003 became `&#123;` and `&#125;`, and \uE0000\uE001 became expression 0, so the
// value of {x} was printed twice (audit 12-20 S9, found again by review R2 of WP6).
describe('private-use characters in md text (audit 12-20 S9)', () => {
  const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source)(data) as string;

  it('keeps the characters that stand for the braces of code', () => {
    expect(render("p md'icon \uE002 and \uE003 **b**'")).toBe('<p>icon \uE002 and \uE003 <strong>b</strong></p>\n');
    expect(show('icon \uE002 and \uE003 **b**')).toBe('<p>icon \uE002 and \uE003 <strong>b</strong></p>');
    expect(show('`\uE002{x}\uE003` \uE003')).toBe('<p><code>\uE002&#123;x&#125;\uE003</code> \uE003</p>');
  });

  it('does not read the characters that stand for an expression as one', () => {
    const out = render("p md'glyph \uE0000\uE001 **b** {x}'", { x: 'X' });
    expect(out).toBe('<p>glyph \uE0000\uE001 <strong>b</strong> X</p>\n');
    expect(render("p md'\uE0001\uE001 {x} \uE000'", { x: 'X' })).toBe('<p>\uE0001\uE001 X \uE000</p>\n');
  });

  it('keeps every private-use and noncharacter as written, in text, code, a link and an expression', () => {
    const marks = '\uE000\uE001\uE002\uE003\uE004\uFDD0\uFDD1\uFDD2\uFDD3\uFDD4\uFDD5\uFDEF';
    expect(show(`${marks} _${marks}_`)).toBe(`<p>${marks} <em>${marks}</em></p>`);
    expect(show(`\`${marks}\``)).toBe(`<p><code>${marks}</code></p>`);
    expect(render(`p md'[${marks}](/a${marks}) {'${marks}'}'`)).toBe(`<p><a href="/a${marks}">${marks}</a> ${marks}</p>\n`);
  });
});
