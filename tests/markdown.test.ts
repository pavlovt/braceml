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
