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
