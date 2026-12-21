import { transformSync } from 'esbuild';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { BraceMLError, parse } from '../packages/core/src/index.js';
import type { ElementNode, TextNode } from '../packages/core/src/index.js';
import { compileHtml } from '../packages/html/src/index.js';
import { markdown } from '../packages/markdown/src/index.js';
import { compileJsx } from '../packages/react/src/compiler.js';
import type { CompileReactOptions } from '../packages/react/src/compiler.js';

const options = { markdown: markdown() };

/** what React renders for a template, with `scope` as its variables */
function render(source: string, scope: Record<string, unknown> = {}, opts: CompileReactOptions = {}): string {
  const jsx = compileJsx(source, opts).code;
  const { code } = transformSync(`const output = (${jsx});`, { loader: 'jsx', jsxFactory: 'createElement', jsxFragment: 'Fragment' });
  const fn = new Function('createElement', 'Fragment', ...Object.keys(scope), `${code}\nreturn output;`);
  return renderToStaticMarkup(fn(createElement, Fragment, ...Object.values(scope)));
}

describe('line breaks in pre in the react target', () => {
  it('keeps them in a text with entities', () => {
    expect(render("pre '''\n  a &lt; b\n    c {n}\n  '''", { n: 1 })).toBe('<pre>a &lt; b\n  c 1</pre>');
  });
});

describe('@braceml/markdown', () => {
  it('renders a code block with its lines and braces in React', () => {
    const source = "div md'''\n  ```\n  if (a < b) {\n    go();\n  }\n  ```\n  '''";
    expect(render(source, {}, options)).toBe('<div><pre><code>if (a &lt; b) {\n  go();\n}\n</code></pre></div>');
  });

  it('keeps expressions in React, also in a link', () => {
    const source = "div md'''\n  # Hi {name}\n\n  [me](/u/{id})\n  '''";
    expect(render(source, { name: 'Ann', id: 7 }, options)).toBe('<div><h1>Hi Ann</h1><p><a href="/u/7">me</a></p></div>');
  });

  it('reads code spans before expressions', () => {
    const braces = compileHtml("p md'Write `{` to open and `}` to close'", options);
    expect(braces).toContain('<code>&#123;</code>');
    expect(braces).toContain('<code>&#125;</code>');
    expect(compileHtml("p md'`{a}` is {b}'", options)).toContain('<code>&#123;a&#125;</code> is {b}');
    expect(compileHtml("div md'''\n  ```sh\n  echo ${HOME} {\n  ```\n  '''", options)).toContain('echo $&#123;HOME&#125; &#123;');
  });

  it('leaves the & of an interpolated link to the target', () => {
    const source = "p md'[go](/search?q={q}&page={p})'";
    expect(compileHtml(source, options)).toContain('<a href="/search?q={q}&page={p}">go</a>');
    // a static link keeps its entity
    expect(compileHtml("p md'[go](/a?b=1&c=2)'", options)).toContain('<a href="/a?b=1&amp;c=2">go</a>');
    expect(render(source, { q: 'x', p: 2 }, options)).toBe('<p><a href="/search?q=x&amp;page=2">go</a></p>');
    expect(compileJsx(source, options).code).toContain('`/search?q=${q}&page=${p}`');
  });

  it('makes blocks only from a multi-line text', () => {
    expect(compileHtml("div md'- a'", options)).toBe('<div>- a</div>\n');
    expect(compileHtml("div md'''- a'''", options)).toBe('<div>- a</div>\n');
    expect(compileHtml('div md"""\n  - a\n  """', options)).toContain('<li>a</li>');
    expect(compileHtml('div md`\n  - a\n  `', options)).toContain('<li>a</li>');
  });

  it('keeps the built-in inline parser without the option', () => {
    expect(compileHtml("div md'''\n  # **a**\n  '''")).toBe('<div># <strong>a</strong></div>\n');
  });

  it('takes markdown-it settings and plugins', () => {
    const typographer = markdown({ typographer: true, setup: (md) => md.disable('emphasis') });
    expect(compileHtml("p md'*a* (c)'", { markdown: typographer })).toBe('<p>*a* ©</p>\n');
  });

  it('reports an error of the converter at the text', () => {
    const failing = () => {
      throw new Error('boom');
    };
    expect(() => compileHtml("div {\n  p md'x'\n}", { markdown: failing })).toThrow('Markdown: boom');
  });

  it('closes a backtick text only at a backtick with nothing after it', () => {
    const [div] = parse('div md`\n  `a` b\n  ```\n  c\n  ```\n  `\n', { markdown: (t) => [t] }).children as ElementNode[];
    expect((div.children![0] as TextNode).value).toBe('`a` b\n```\nc\n```');
    expect(compileHtml('div {\n  md`\n    x\n    ` }')).toBe('<div>x</div>\n');
  });
});

describe('an expression right after < in md text (audit B12)', () => {
  const html = (source: string) => compileHtml(source, options);

  it('is an error at the expression, which names the link form', () => {
    for (const [source, line, column] of [
      ["div md'''\n  <{url}> and [x]({url})\n  '''", 2, 5],
      ["div md'''\n  text\n\n  <{tag}>\n  '''", 4, 5],
    ] as const) {
      try {
        html(source);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(BraceMLError);
        expect((e as BraceMLError).message).toContain('[text]({');
        expect([(e as BraceMLError).line, (e as BraceMLError).column]).toEqual([line, column]);
      }
    }
  });

  it('keeps a < before an expression that is not a tag, also across a line end', () => {
    expect(html("div md'''\n  count <{n} items\n  '''")).toContain('count &lt;{n} items');
    expect(html("div md'''\n  a <\n  {n} b\n  '''")).toContain('{n}');
  });

  it('reports the position only when the expressions are counted the same', () => {
    for (const source of ["div md'''\n  `{x}` then <{url}>\n  '''", "div md'''\n  ```\n  {x}\n  ```\n\n  <{url}>\n  '''"]) {
      try {
        html(source);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(BraceMLError);
        expect((e as BraceMLError).message).toContain('[text]({url})');
        expect([(e as BraceMLError).line, (e as BraceMLError).column], source).toEqual([1, 5]);
      }
    }
  });

  it('keeps an autolink with an expression, a link and a code span', () => {
    const out = html("div md'''\n  <https://a.b/{p}> and [x]({url}) and `{x}`\n  '''");
    expect(out).toContain('<a href="https://a.b/{p}">');
    expect(out).toContain('<a href="{url}">x</a>');
    expect(out).toContain('<code>&#123;x&#125;</code>');
    expect(out).not.toMatch(/braceml\d+braceml/i);
  });

  it('leaves no placeholder tag in the output of an md-full fixture', () => {
    const dirs = readdirSync('spec/fixtures').filter((d) => d.startsWith('md-full-'));
    expect(dirs.length).toBeGreaterThan(0);
    for (const dir of dirs) {
      for (const file of readdirSync(`spec/fixtures/${dir}`).filter((f) => f.startsWith('expected.'))) {
        expect(readFileSync(`spec/fixtures/${dir}/${file}`, 'utf8'), `${dir}/${file}`).not.toMatch(/braceml\d+braceml/i);
      }
    }
  });
});

describe('raw HTML and placeholders in full Markdown text (audit 12-20 WP5)', () => {
  const html = (source: string) => compileHtml(source, options);
  const PUA = /[\uE000-\uF8FF]/;

  it('keeps {name} an expression after a <style> or <script>, as a sibling and below it', () => {
    for (const tag of ['style', 'script']) {
      const out = html(`div md'''\n  <${tag}>a b</${tag}>\n\n  hello {name}\n  '''`);
      expect(out, tag).toContain('<p>hello {name}</p>');
      expect(out, tag).not.toContain('&#123;name');
      const nested = html(`div md'''\n  <${tag}>a b</${tag}>\n\n  > quote {name}\n\n  - item {name}\n  '''`);
      expect(nested, tag).toContain('quote {name}');
      expect(nested, tag).toContain('item {name}');
    }
    expect(render("div md'''\n  <style>a {color: red}</style>\n\n  hello {name}\n  '''", { name: 'Ann' }, options)).toContain('<p>hello Ann</p>');
  });

  it('still prints the braces of code as text, also after a <script>', () => {
    expect(html("div md'''\n  <script>x</script>\n\n  `{a}` and {b}\n  '''")).toContain('<code>&#123;a&#125;</code> and {b}');
  });

  it('prints the text of <script> and <style> raw, as the script and style elements of BraceML do', () => {
    expect(html("div md'''\n  <script>const x = {a};</script>\n  '''")).toContain('<script>const x = {a};</script>');
    expect(html("script 'const x = {a};'")).toBe('<script>const x = {a};</script>\n');
    // the braces of a code span in a script are just characters: no private-use characters, no entities
    const out = html("div md'''\n  <script>const s = `{a}`;</script>\n  '''");
    expect(out).toContain('<script>const s = `{a}`;</script>');
    expect(out).not.toMatch(PUA);
    expect(html("div md'''\n  <style>a::after { content: '`{a}`' }</style>\n  '''")).toContain("content: '`{a}`'");
  });

  it('keeps no private-use character and no placeholder in a comment', () => {
    const out = html("div md'''\n  <!-- {a} `{b}` -->\n\n  x\n  '''");
    expect(out).toContain('<!-- {a} `{b}` -->');
    expect(out).not.toMatch(PUA);
    expect(out).not.toMatch(/bracemlbraceml|braceml\d/i);
  });

  it("reports a closing tag that an expression hides in <script> and <style>, as 'script' text does", () => {
    expect(() => html("script '{'</script>'}'")).toThrow("Text inside 'script' can't contain '</script'");
    for (const [tag, source] of [
      ['script', "div md'''\n  <script>const x = {'</script>'}</script>\n  '''"],
      ['style', "div md'''\n  <style>a { content: {'</style>'} }</style>\n  '''"],
      ['script', "div md'''\n  text\n\n  <script>\n  const x = {'</SCRIPT>'};\n  </script>\n  '''"],
    ] as const) {
      try {
        html(source);
        expect.unreachable(source);
      } catch (e) {
        expect(e, source).toBeInstanceOf(BraceMLError);
        expect((e as BraceMLError).message).toContain(`Text inside '${tag}' can't contain '</${tag}'`);
        expect((e as BraceMLError).line, source).toBeGreaterThan(1);
      }
    }
  });

  it('leaves a script that only looks like a closing tag, and an expression elsewhere, alone', () => {
    expect(html("div md'''\n  <script>const x = '<\\/script>' + {a};</script>\n  '''")).toContain('<script>const x = \'<\\/script>\' + {a};</script>');
    expect(html("div md'''\n  <p>{'</script>'}</p>\n  '''")).toContain("{'</script>'}");
  });

  it('keeps literal text that looks like the placeholder of an expression', () => {
    expect(html("div md'bRaCeMl0bRaCeMl'")).toBe('<div>bRaCeMl0bRaCeMl</div>\n');
    expect(html("div md'''\n  bRaCeMl0bRaCeMl and {a}\n  '''")).toContain('<p>bRaCeMl0bRaCeMl and {a}</p>');
    expect(html("div md'''\n  bRaCeMl1bRaCeMl and {a}\n  '''")).toContain('<p>bRaCeMl1bRaCeMl and {a}</p>');
    expect(html("div md'''\n  bRaCeMl1{a} and {b}bRaCeMl\n  '''")).toContain('<p>bRaCeMl1{a} and {b}bRaCeMl</p>');
    expect(html("div md'''\n  [x](/bRaCeMl0bRaCeMl/{id}) `bRaCeMl0bRaCeMl`\n  '''")).toContain('<a href="/bRaCeMl0bRaCeMl/{id}">x</a> <code>bRaCeMl0bRaCeMl</code>');
    expect(html("div md'''\n  braceml0braceml {a} BRACEML0BRACEML\n  '''")).toContain('<p>braceml0braceml {a} BRACEML0BRACEML</p>');
    expect(render("div md'''\n  bRaCeMl0bRaCeMl {a}\n  '''", { a: 1 }, options)).toBe('<div><p>bRaCeMl0bRaCeMl 1</p></div>');
  });

  it('does not read a tag that looks like the placeholder as an expression', () => {
    // the tag is raw HTML, as any other tag a name can be made of (parse5 lower-cases it): it is neither an error nor the expression {a}
    expect(html("div md'''\n  <bRaCeMl0bRaCeMl> {a}\n  '''")).toBe('<div>\n  <p>\n    <braceml0braceml> {a}</braceml0braceml>\n  </p>\n</div>\n');
    expect(html("div md'bRaCeMl0bRaCeMl <bRaCeMl0bRaCeMl>x</bRaCeMl0bRaCeMl> {a}'")).toBe('<div>bRaCeMl0bRaCeMl <braceml0braceml>x</braceml0braceml> {a}</div>\n');
  });

  describe('a spelling of the placeholder that a decoder turns into it', () => {
    const lit = 'bRaCeMl0bRaCeMl';
    const wrap = (md: string) => html(`div md'''\n  ${md}\n  '''`);

    it('keeps text written with decimal and hex character references literal', () => {
      expect(wrap('&#98;RaCeMl0&#98;RaCeMl and {a}')).toContain(`<p>${lit} and {a}</p>`);
      expect(wrap('&#x62;RaCeMl0&#x62;RaCeMl and {a}')).toContain(`<p>${lit} and {a}</p>`);
      expect(wrap('&#X62;RaCeMl0&#X62;RaCeMl and {a}')).toContain(`<p>${lit} and {a}</p>`);
      expect(wrap('bRaCeMl0bRaCe&#77;l and {a}')).toContain(`<p>${lit} and {a}</p>`);
      expect(wrap('bRaC&#101;Ml0bRaC&#101;Ml {a} {b}')).toContain(`<p>${lit} {a} {b}</p>`);
      expect(wrap('{a} bRaCeMl&#49;bRaCeMl {b}')).toContain('<p>{a} bRaCeMl1bRaCeMl {b}</p>');
    });

    it('keeps a literal that a character reference completes next to an expression', () => {
      expect(wrap('bRaCeMl&#48;{a}')).toContain('<p>bRaCeMl0{a}</p>');
      expect(wrap('&#98;RaCeMl5{a}bRaCeMl')).toContain('<p>bRaCeMl5{a}bRaCeMl</p>');
      expect(wrap('&#98;RaCeMl0{a} {b}&#98;RaCeMl')).toContain('<p>bRaCeMl0{a} {b}bRaCeMl</p>');
    });

    it('keeps a link destination and a title literal', () => {
      expect(wrap(`[x](/p?q=&#98;RaCeMl0&#98;RaCeMl) {a}`)).toContain(`<a href="/p?q=${lit}">x</a> {a}`);
      expect(wrap(`[x](/p?q=&#x62;RaCeMl0&#x62;RaCeMl) {a}`)).toContain(`<a href="/p?q=${lit}">x</a> {a}`);
      expect(wrap(`[x](/p?q=&#98;RaCeMl0&#98;RaCeMl/{id})`)).toContain(`<a href="/p?q=${lit}/{id}">x</a>`);
      expect(wrap(`[x](/u "&#98;RaCeMl0&#98;RaCeMl {a}")`)).toContain(`<a href="/u" title="${lit} {a}">x</a>`);
      // an autolink reads no character reference: the text stays as written, and nothing of it is {a}
      const auto = wrap(`<https://a.b/&#98;RaCeMl0&#98;RaCeMl> {a}`);
      expect(auto).toContain('<a href="https://a.b/&amp;#98;RaCeMl0&amp;#98;RaCeMl">');
      expect(auto.match(/\{a\}/g)).toHaveLength(1);
    });

    it('keeps a percent-encoded link destination as written', () => {
      const out = wrap('[x](/p?q=%62RaCeMl0%62RaCeMl) {a}');
      expect(out).toContain('<a href="/p?q=%62RaCeMl0%62RaCeMl">x</a> {a}');
      expect(wrap('[x]({u}%62RaCeMl0%62RaCeMl)')).toContain('<a href="{u}%62RaCeMl0%62RaCeMl">x</a>');
    });

    it('keeps an attribute value of raw HTML and an image literal', () => {
      expect(wrap('<span title="&#98;RaCeMl0&#98;RaCeMl">x</span> {a}')).toContain(`<span title="${lit}">x</span> {a}`);
      // markdown-it leaves a character reference out of the alt text; what counts is that {a} is there once
      expect(wrap('![&#98;RaCeMl0&#98;RaCeMl](/i.png) {a}').match(/\{a\}/g)).toHaveLength(1);
    });

    it('keeps text in code, a comment, <script> and <style> as written', () => {
      expect(wrap('`&#98;RaCeMl0&#98;RaCeMl` {a}')).toContain('<code>&amp;#98;RaCeMl0&amp;#98;RaCeMl</code> {a}');
      expect(wrap('<!-- &#98;RaCeMl0&#98;RaCeMl {a} -->')).toContain('<!-- &#98;RaCeMl0&#98;RaCeMl {a} -->');
      // the text of a script is raw: a character reference in it is not read, and {a} is not an expression
      expect(wrap("<script>var s = '&#98;RaCeMl0&#98;RaCeMl'; {a}</script>")).toContain("<script>var s = '&#98;RaCeMl0&#98;RaCeMl'; {a}</script>");
      expect(wrap('<style>a::after { content: "&#98;RaCeMl0&#98;RaCeMl" }</style>')).toContain('content: "&#98;RaCeMl0&#98;RaCeMl"');
      expect(wrap('<script>x = "bRaCeMl0bRaCeMl"; {a}</script>')).toContain('<script>x = "bRaCeMl0bRaCeMl"; {a}</script>');
    });

    it('renders the literal text and the expression apart in React', () => {
      expect(render("div md'''\n  &#98;RaCeMl0&#98;RaCeMl and {a}\n  '''", { a: 7 }, options)).toBe(`<div><p>${lit} and 7</p></div>`);
      expect(render("div md'''\n  [x](/p?q=&#98;RaCeMl0&#98;RaCeMl)\n  '''", { a: 7 }, options)).toContain(`href="/p?q=${lit}"`);
    });

    it('still prints an expression more than once where Markdown repeats it', () => {
      const out = wrap('[x][r] and [y][r] {b}\n\n  [r]: /u/{a}');
      expect(out.match(/\{a\}/g)).toHaveLength(2);
      expect(out).toContain('{b}');
    });
  });
});

// core's markdown.ts hides the braces of code as \uE002 and \uE003; a text that writes those characters itself, such
// as the glyphs of an icon font, keeps them (audit 12-20 S9, the follow-up of WP5 for @braceml/markdown)
describe('the private-use characters of an icon font in full Markdown text', () => {
  const html = (source: string) => compileHtml(source, options);
  const glyphs = '\uE000\uE001\uE002\uE003\uFDD0\uFDD1';

  // markdown-it percent-encodes them in a URL, as any other character that is not ASCII
  it('keeps them in prose, code, attributes, comments, script and style', () => {
    expect(html(`div md'${glyphs} {a}'`)).toBe(`<div>${glyphs} {a}</div>\n`);
    expect(html(`div md'''\n  ${glyphs} {a} \`${glyphs} {b}\`\n  '''`)).toContain(`<p>${glyphs} {a} <code>${glyphs} &#123;b&#125;</code></p>`);
    expect(html(`div md'''\n  [x](/${glyphs}/{id} "${glyphs}")\n  '''`)).toContain(`<a href="/${encodeURI(glyphs)}/{id}" title="${glyphs}">x</a>`);
    expect(html(`div md'''\n  <!-- ${glyphs} -->\n\n  x\n  '''`)).toContain(`<!-- ${glyphs} -->`);
    expect(html(`div md'''\n  <script>const s = '${glyphs}' + \`{a}\`;</script>\n  '''`)).toContain(`<script>const s = '${glyphs}' + \`{a}\`;</script>`);
    expect(html(`div md'''\n  <style>i::before { content: '${glyphs}' }</style>\n  '''`)).toContain(`content: '${glyphs}'`);
    expect(html(`div md'''\n  \`\`\`\n  ${glyphs} {a}\n  \`\`\`\n  '''`)).toContain(`${glyphs} &#123;a&#125;`);
  });

  it('keeps every character of the private-use area, beyond which the braces of code are hidden', () => {
    const all = Array.from({ length: 0xf900 - 0xe000 }, (_, i) => String.fromCharCode(0xe000 + i)).join('');
    const out = html(`div md'''\n  ${all} {a} \`{b}\`\n  '''`);
    expect(out).toContain(`${all} {a} <code>&#123;b&#125;</code>`);
  });

  it('keeps them in the react target', () => {
    expect(render(`div md'''\n  ${glyphs} {a} \`${glyphs}\`\n  '''`, { a: 1 }, options)).toBe(`<div><p>${glyphs} 1 <code>${glyphs}</code></p></div>`);
  });
});

describe('an expression as an attribute name in raw HTML of md text (audit 12-20 final)', () => {
  const messages = (source: string, opts = options): string[] => {
    try {
      compileHtml(source, opts);
    } catch (e) {
      expect(e).toBeInstanceOf(BraceMLError);
      return [(e as BraceMLError).message];
    }
    return [];
  };

  it('is an error, as an expression after < is, in a block text and in an inline one', () => {
    for (const source of ["div md'''\n  <a {x}>t</a>\n  '''", "p md'<a {x}>t</a>'", "div md'''\n  <a href=\"/\" {x} class=\"c\">t</a>\n  '''"]) {
      const [message] = messages(source);
      expect(message, source).toContain("An expression can't be an attribute name in Markdown text");
    }
  });

  it('puts the error at the expression', () => {
    try {
      compileHtml("div md'''\n  text\n\n  <a {x}>t</a>\n  '''", options);
      expect.unreachable();
    } catch (e) {
      expect([(e as BraceMLError).line, (e as BraceMLError).column]).toEqual([4, 7]);
    }
  });

  it('leaves an expression as an attribute value, or in a name that has other letters, as it was', () => {
    expect(compileHtml("div md'''\n  <a href={x}>t</a>\n  '''", options)).not.toMatch(/braceml\d+braceml/i);
    expect(compileHtml('div md\'\'\'\n  <a href="/u/{x}">t</a>\n  \'\'\'', options)).toContain('<a href="/u/{x}">t</a>');
  });
});
