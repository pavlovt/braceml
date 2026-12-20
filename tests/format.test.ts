import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as prettier from 'prettier';
import { fileKind, format, formatTemplates, parse } from '@braceml/core';
import { htmlToBraceml } from '@braceml/convert';
import { compileHtml } from '@braceml/html';
import { compileSvelte } from '@braceml/svelte';
import { shape } from '../packages/core/src/format.js';
import { compileReact } from '../packages/react/src/compiler.js';
import plugin from '@braceml/prettier-plugin';

const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
const parses = (name: string) => {
  try {
    parse(readFileSync(join(root, name, 'input.braceml'), 'utf8'), { allowUnknownTags: true });
    return true;
  } catch {
    return false;
  }
};

describe('format', () => {
  it.each(readdirSync(root).filter(parses))('is stable and keeps the meaning of %s', (name) => {
    const input = readFileSync(join(root, name, 'input.braceml'), 'utf8');
    const once = format(input);
    expect(format(once)).toBe(once);
  });

  it('fixes indentation and expands one-line blocks', () => {
    expect(format(`div {\n      p 'a'\n  tr { @render row(x) }\n}`)).toBe(
      `div {\n  p 'a'\n  tr {\n    @render row(x)\n  }\n}\n`,
    );
  });

  it('keeps a // comment after a special tag on its line', () => {
    expect(format("@const y = 1 // c\np 'x'\n")).toBe("@const y = 1 // c\np 'x'\n");
    expect(format('li > @render row(x) // c\n')).toBe('li > @render row(x) // c\n');
  });

  it('keeps type arguments, also when it sorts the classes of the selector', () => {
    const source = 'Tabs.Root<Row<string>>.b.a#id items={x}\n';
    expect(format(source)).toBe(source);
    const sortClasses = (lists: string[]) => lists.map((list) => list.split(' ').sort().join(' '));
    expect(format(source, { sortClasses })).toBe('Tabs.Root<Row<string>>.a.b#id items={x}\n');
  });

  it('keeps the {name} shorthand in a group', () => {
    expect(format('img(  {src}   alt=x )')).toBe('img({src} alt=x)\n');
    expect(format('video(\n{poster}\n  controls\n)')).toBe('video(\n  {poster}\n  controls\n)\n');
  });

  it('keeps attachments in the head, on one line or in a group', () => {
    expect(format(`div   {@attach a}  {@attach b(1)} 'x'`)).toBe(`div {@attach a} {@attach b(1)} 'x'\n`);
    const grouped = `canvas(\n  width=320\n  {@attach draw}\n)\n`;
    expect(format(grouped)).toBe(grouped);
  });

  it('keeps comments, blank lines, quotes and short bodies', () => {
    const source = [
      '// top',
      '.a {',
      `  p "it's" // trailing`,
      '',
      '  /* kept */',
      `  li > a href=/ title='x' 'Home'`,
      '  div {}',
      '}',
      '',
    ].join('\n');
    expect(format(source)).toBe(source);
  });

  it('keeps comments in a group and before else', () => {
    const output = format(`input(\n  // why\n  type=text\n)\nif a {\n}\n// note\nelse {\n  p 'x'\n}`);
    expect(output).toContain('  // why\n  type=text');
    expect(output).toContain("} else {\n  // note\n  p 'x'");
  });

  it('keeps each comment of a group where it was', () => {
    const source = [
      'input(',
      '  // what it takes',
      '  type=text',
      '  // why this name',
      '  name=a // and this',
      '  value={v}',
      '  // nothing more',
      ')',
      '',
    ].join('\n');
    expect(format(source)).toBe(source);
  });

  it('moves long heads to a group and collapses nothing', () => {
    const long = `input ${Array.from({ length: 12 }, (_, i) => `data-attribute-${i}=value`).join(' ')}`;
    expect(format(long).split('\n')[0]).toBe('input(');
    expect(format(`a(\n  href=/\n) 'x'`)).toBe(`a(\n  href=/\n) 'x'\n`);
    expect(format(`a(href=/) 'x'`)).toBe(`a href=/ 'x'\n`);
  });

  it('formats every block form', () => {
    const source = [
      'await p then v {',
      "  p '{v}'",
      '} catch e {',
      "  p 'x'",
      '}',
      'await q catch e {',
      "  p 'y'",
      '}',
      'each xs as x, i (x.id) {',
      "  p 'a'",
      '} else {',
      "  p 'b'",
      '}',
      'key k {',
      '  Page',
      '}',
      'snippet row(a) {',
      "  td 'a'",
      '}',
      '@debug',
      '',
    ].join('\n');
    expect(format(source)).toBe(source);
  });

  it('formats switch blocks', () => {
    expect(format("switch s { case 'a',  'b' { p 'x' } // c\n default { p 'y' } }")).toBe(
      "switch s {\n  case 'a', 'b' {\n    p 'x'\n  }\n  default {\n    // c\n    p 'y'\n  }\n}\n",
    );
  });

  it('re-indents triple-quoted text without changing it', () => {
    expect(format("div {\npre > code '''\n      a\n        b\n      '''\n}")).toBe(
      "div {\n  pre > code '''\n    a\n      b\n    '''\n}\n",
    );
    expect(format("div {\n'''\nx\n'''\n}")).toBe("div {\n  '''\n    x\n    '''\n}\n");
  });

  it('keeps a language name before a text', () => {
    expect(format("div {\npre > code js'''\n      a()\n      '''\n}")).toBe("div {\n  pre > code js'''\n    a()\n    '''\n}\n");
    expect(format("div {\nmd'''\n# x\n'''\nhtml'<b>y</b>'\n}")).toBe("div {\n  md'''\n    # x\n    '''\n  html'<b>y</b>'\n}\n");
    expect(format("p js'a'")).toBe("p js'a'\n");
  });

  it('formats a node after /-', () => {
    expect(format("div {\n/- if a {\n p 'x'\n }\n}")).toBe("div {\n  /-if a {\n    p 'x'\n  }\n}\n");
  });

  it('leaves multi-line text alone', () => {
    const source = `pre 'a\n    b'\n`;
    expect(format(source)).toBe(source);
  });

  it('accepts tags the compiler would reject', () => {
    expect(format(`whatever 'x'`)).toBe(`whatever 'x'\n`);
  });

  it('reports syntax errors', () => {
    expect(() => format('div {')).toThrow("Unclosed '{'");
  });
});

describe('formatTemplates', () => {
  it('formats blocks in a Svelte file and nothing else', () => {
    const file = `<script>\n  let   a;\n</script>\n\n<template lang="braceml">\n p 'x'\n      p 'y'\n</template>\n`;
    expect(formatTemplates(file, 'svelte')).toBe(
      `<script>\n  let   a;\n</script>\n\n<template lang="braceml">\n  p 'x'\n  p 'y'\n</template>\n`,
    );
  });

  it('formats blocks in a Vue file', () => {
    const file = `<template lang="braceml">\n p 'x'\n</template>\n\n<script setup>\nconst  a = 1\n</script>\n`;
    expect(fileKind('App.vue')).toBe('vue');
    expect(formatTemplates(file, 'vue')).toBe(`<template lang="braceml">\n  p 'x'\n</template>\n\n<script setup>\nconst  a = 1\n</script>\n`);
  });

  it('formats blocks in an Astro file and keeps the frontmatter', () => {
    const file = `---\nconst  a = 1\n---\n<template lang="braceml">\n p 'x'\n</template>\n`;
    expect(fileKind('Page.astro')).toBe('astro');
    expect(formatTemplates(file, 'astro')).toBe(`---\nconst  a = 1\n---\n<template lang="braceml">\n  p 'x'\n</template>\n`);
  });

  it('indents a second template on a line as the first, which is on the same line', () => {
    const file = [`import { braceml } from '@braceml/react';`, 'function A() {', '  return on ? braceml`', "p 'a'", '` : braceml`', "p 'b'", '`;', '}', ''].join('\n');
    const expected = [`import { braceml } from '@braceml/react';`, 'function A() {', '  return on ? braceml`', "    p 'a'", '  ` : braceml`', "    p 'b'", '  `;', '}', ''].join('\n');
    expect(formatTemplates(file, 'jsx')).toBe(expected);
    expect(formatTemplates(expected, 'jsx')).toBe(expected);
  });

  it('formats tagged templates in a JSX file', () => {
    const file = [`import { braceml } from '@braceml/react';`, 'function A() {', '  return braceml`', "  p 'x'", '  `;', '}', ''].join('\n');
    const expected = [`import { braceml } from '@braceml/react';`, 'function A() {', '  return braceml`', "    p 'x'", '  `;', '}', ''].join('\n');
    expect(formatTemplates(file, 'jsx')).toBe(expected);
    expect(formatTemplates(expected, 'jsx')).toBe(expected);
  });

  it('keeps CRLF line endings', () => {
    expect(formatTemplates(`div {\r\n p 'x'\r\n}\r\n`, 'braceml')).toBe(`div {\r\n  p 'x'\r\n}\r\n`);
  });
});

describe('format with sortClasses', () => {
  const reverse = (lists: string[]) => lists.map((l) => l.split(/\s+/).filter(Boolean).reverse().join(' '));

  it('sorts selector classes, class="…" and the strings in class={…}', () => {
    const source = `Tabs.Root.a.b 'x'\n.a#id.b.c 'x'\np class="a b" 'x'\np class={['a b', { 'c d': on }, \`e \${f}\`, g]} 'x'\n`;
    expect(format(source, { sortClasses: reverse })).toBe(
      `Tabs.Root.b.a 'x'\n.c#id.b.a 'x'\np class="b a" 'x'\np class={['b a', { 'd c': on }, \`e \${f}\`, g]} 'x'\n`,
    );
  });

  it('ignores a sorter that changes the classes', () => {
    const source = `p.a.b class="a b" 'x'\n`;
    expect(format(source, { sortClasses: (lists) => lists.map(() => 'z') })).toBe(source);
    expect(format(source, { sortClasses: () => [] })).toBe(source);
  });

  describe('with comments, regex literals and templates in class={…}', () => {
    const sortWords = (lists: string[]) => lists.map((l) => l.split(/\s+/).filter(Boolean).sort().join(' '));
    const run = (source: string) => format(source, { sortClasses: sortWords });

    it('sorts the strings after a // comment with an apostrophe and keeps the comment', () => {
      const source = `div class={[\n  // it's active\n  'p-4 flex',\n  on && 'b a',\n]} 'x'\n`;
      expect(run(source)).toBe(`div class={[\n  // it's active\n  'flex p-4',\n  on && 'a b',\n]} 'x'\n`);
    });

    it('sorts the strings around a /* */ comment with an apostrophe', () => {
      expect(run(`div class={[/* it's */ 'p-4 flex', 'z y']} 'x'\n`)).toBe(
        `div class={[/* it's */ 'flex p-4', 'y z']} 'x'\n`,
      );
    });

    it('does not sort a quoted word inside a comment', () => {
      expect(run(`div class={[/* 'b a' */ 'z y']} 'x'\n`)).toBe(`div class={[/* 'b a' */ 'y z']} 'x'\n`);
    });

    it('passes the shape guard with apostrophes in comments and is stable', () => {
      // format() compares the input and the output through the same string scan, so a scan that
      // paired quotes across a comment would be accepted by it: the output itself has to be right
      const once = run(`div class={[\n  // it's active\n  'p-4 flex', // don't\n  on && 'b a',\n]} 'x'\n`);
      expect(once).toBe(`div class={[\n  // it's active\n  'flex p-4', // don't\n  on && 'a b',\n]} 'x'\n`);
      expect(run(once)).toBe(once);
    });

    it('sorts a string after a regex literal with a quote', () => {
      expect(run(`div class={[/'/.test(s) && 'p-4 flex', 'z y']} 'x'\n`)).toBe(
        `div class={[/'/.test(s) && 'flex p-4', 'y z']} 'x'\n`,
      );
    });

    it('sorts a template literal without a hole and leaves one with a hole alone', () => {
      expect(run('div class={[`p-4 flex`, `p-4 ${on ? \'b a\' : \'\'} flex`, \'z y\']} \'x\'\n')).toBe(
        'div class={[`flex p-4`, `p-4 ${on ? \'b a\' : \'\'} flex`, \'y z\']} \'x\'\n',
      );
    });

    it('leaves a template hole next to a quote alone and sorts the strings after it', () => {
      expect(run('div class={[`it\'s ${x} d c`, "z y"]} \'x\'\n')).toBe('div class={[`it\'s ${x} d c`, "y z"]} \'x\'\n');
    });

    it('leaves a string with an escape or a brace, and a blank string, alone', () => {
      expect(run(`div class={['b\\' a', 'd {c}', ' ', 'z y']} 'x'\n`)).toBe(`div class={['b\\' a', 'd {c}', ' ', 'y z']} 'x'\n`);
    });
  });
});

describe('prettier plugin', () => {
  it('formats with Prettier options', async () => {
    const output = await prettier.format(`div {\np 'x'\n}`, { parser: 'braceml', plugins: [plugin], tabWidth: 4 });
    expect(output).toBe(`div {\n    p 'x'\n}\n`);
  });

  it('formats <template lang="braceml"> in .vue files through the Vue parser, indented as braceml fmt does', async () => {
    const source = `<template lang="braceml">\nul {\n      li 'a'\n }\n</template>\n`;
    const output = await prettier.format(source, { parser: 'vue', plugins: [plugin] });
    expect(output).toBe(`<template lang="braceml">\n  ul {\n    li 'a'\n  }\n</template>\n`);
    expect(output).toBe(formatTemplates(source, 'vue'));
  });

  // the optional plugins are dev dependencies of the Prettier plugin, so resolve them from there
  const optional = createRequire(fileURLToPath(new URL('../packages/prettier-plugin/package.json', import.meta.url)));
  const sveltePlugin = optional.resolve('prettier-plugin-svelte');
  const astroPlugin = optional.resolve('prettier-plugin-astro');
  const tailwindPlugin = optional.resolve('prettier-plugin-tailwindcss');
  const TEMPLATE = `<template lang="braceml">\n  ul {\n        li 'a'\n }\n</template>`;
  const FORMATTED = `<template lang="braceml">\n  ul {\n    li 'a'\n  }\n</template>`;

  it('formats every template in a .svelte file, and the rest with prettier-plugin-svelte', async () => {
    const options = { parser: 'svelte', plugins: [sveltePlugin, plugin] };
    const source = `<script>\n  let a = 1\n</script>\n\n${TEMPLATE}\n\n<style>\n  p { color: red }\n</style>\n`;
    const output = await prettier.format(source, options);
    expect(output).toBe(`<script>\n  let a = 1;\n</script>\n\n${FORMATTED}\n\n<style>\n  p {\n    color: red;\n  }\n</style>\n`);
    expect(await prettier.format(output, options)).toBe(output);

    const two = `${TEMPLATE}\n\n<template lang="braceml">\np 'b'\n</template>\n`;
    expect(await prettier.format(two, options)).toBe(`${FORMATTED}\n\n<template lang="braceml">\n  p 'b'\n</template>\n`);
  });

  it('leaves a block inside an HTML comment as written, and formats the ones after it', async () => {
    const options = { parser: 'svelte', plugins: [sveltePlugin, plugin] };
    const source = `<!-- <template lang="braceml">p 'old'</template> -->\n<template lang="braceml">\np 'b'\n</template>\n\n<template lang="braceml">\n    p 'c'\n</template>\n`;
    expect(await prettier.format(source, options)).toBe(
      `<!-- <template lang="braceml">p 'old'</template> -->\n<template lang="braceml">\n  p 'b'\n</template>\n\n<template lang="braceml">\n  p 'c'\n</template>\n`,
    );
  });

  // the scanner reads the text; Svelte and Vue reject the stray </template> it compiles to (write &lt;/template>)
  it('formats the block around a </template> inside a text', async () => {
    const source = `<template lang="braceml">\n  p 'Close with </template>.'\n</template>\n`;
    expect(await prettier.format(source, { parser: 'svelte', plugins: [sveltePlugin, plugin] })).toBe(source);
  });

  it('formats templates in an .astro file with prettier-plugin-astro', async () => {
    const source = `---\nconst a = 1\n---\n\n${TEMPLATE}\n`;
    const output = await prettier.format(source, { parser: 'astro', plugins: [astroPlugin, plugin] });
    expect(output).toBe(`---\nconst a = 1;\n---\n\n${FORMATTED}\n`);
  });

  it.each(['babel', 'babel-ts', 'typescript'])('formats braceml`…` templates with the %s parser', async (parser) => {
    const source = "import { braceml } from '@braceml/react';\nexport const A = () => braceml`\n  ul {\n        li 'a'\n }\n`;\n";
    const output = await prettier.format(source, { parser, plugins: [plugin] });
    expect(output).toBe('import { braceml } from "@braceml/react";\nexport const A = () => braceml`\n  ul {\n    li \'a\'\n  }\n`;\n');
  });

  it('leaves other JavaScript alone', async () => {
    const source = 'const t = sql`\n  select   1\n`;\n';
    expect(await prettier.format(source, { parser: 'babel', plugins: [plugin] })).toBe(source);
  });

  it('sorts Tailwind classes when the Tailwind plugin is enabled', async () => {
    const source = [
      `.p-4.flex#main.mt-2 'a'`,
      `p class="p-4 flex" 'b'`,
      `p class={['p-4 flex', on && 'mt-2 block', { 'p-2 grid': x }, \`p-4 \${y}\`]} 'c'`,
      `p class:flex={on} class=flex 'd'`,
      '',
    ].join('\n');
    const sorted = await prettier.format(source, { parser: 'braceml', plugins: [tailwindPlugin, plugin] });
    expect(sorted).toBe(
      [
        `.mt-2.flex#main.p-4 'a'`,
        `p class="flex p-4" 'b'`,
        `p class={['flex p-4', on && 'mt-2 block', { 'grid p-2': x }, \`p-4 \${y}\`]} 'c'`,
        `p class:flex={on} class=flex 'd'`,
        '',
      ].join('\n'),
    );
    // without the Tailwind plugin nothing is sorted
    expect(await prettier.format(source, { parser: 'braceml', plugins: [plugin] })).toBe(source);
  });

  it('sorts classes in embedded templates too', async () => {
    const source = `<template lang="braceml">\n  p.p-4.flex 'a'\n</template>\n`;
    const expected = `<template lang="braceml">\n  p.flex.p-4 'a'\n</template>\n`;
    expect(await prettier.format(source, { parser: 'svelte', plugins: [sveltePlugin, tailwindPlugin, plugin] })).toBe(expected);
    expect(await prettier.format(source, { parser: 'vue', plugins: [tailwindPlugin, plugin] })).toBe(expected);
  });

  it('works with the Tailwind plugin listed before it', async () => {
    const source = `${TEMPLATE}\n\n<div class="p-4 flex">x</div>\n`;
    const output = await prettier.format(source, { parser: 'svelte', plugins: [sveltePlugin, tailwindPlugin, plugin] });
    expect(output).toBe(`${FORMATTED}\n\n<div class="flex p-4">x</div>\n`);
  });

  it('finds the parser from the file name', async () => {
    const output = await prettier.format(`div {\n\tp 'x'\n}`, { filepath: 'a.braceml', plugins: [plugin] });
    expect(output).toBe(`div {\n  p 'x'\n}\n`);
  });
});

describe('htmlToBraceml', () => {
  const normal = (html: string) => html.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
  const roundTrip = (html: string) => expect(normal(compileHtml(htmlToBraceml(html)))).toBe(normal(html));

  it('uses selectors, chains and short bodies', () => {
    expect(htmlToBraceml('<div id="a" class="b c"><ul><li><a href="/">Home</a></li></ul></div>')).toBe(
      `#a.b.c > ul > li > a href=/ 'Home'\n`,
    );
  });

  it('keeps classes in class on request', () => {
    expect(htmlToBraceml('<p class="w-1.5 a">x</p>')).toBe(`p.a class="w-1.5" 'x'\n`);
    expect(htmlToBraceml('<p class="a b">x</p>', { classAttribute: true })).toBe(`p class="a b" 'x'\n`);
  });

  it('keeps text with inline tags together', () => {
    expect(htmlToBraceml('<p>Hello <strong>you</strong>, welcome.</p>')).toBe(`p 'Hello <strong>you</strong>, welcome.'\n`);
  });

  it('quotes and escapes', () => {
    expect(htmlToBraceml(`<p title="a b">it's &amp; "x"</p>`)).toBe(`p title="a b" 'it\\'s &amp; "x"'\n`);
  });

  it('keeps a literal brace literal (audit B6)', () => {
    for (const html of [`<p>it's {x} &amp; <b>y</b></p>`, '<p>{x}</p>', '<a href="a{b}">x</a>', '<pre>{x}</pre>']) {
      const braceml = htmlToBraceml(html);
      expect(braceml).not.toMatch(/[{}]x|a\{b/);
      expect(compileSvelte(braceml)).toMatch(/&#123;(x|b)&#125;|a&#123;b&#125;/);
      expect(compileSvelte(braceml)).not.toMatch(/\{x\}|\{b\}/);
      expect(compileReact(braceml)).not.toMatch(/\{x\}|\{b\}|[^{]\{x\b/);
      // static html keeps the character reference, which a browser reads as the same brace
      expect(normal(compileHtml(braceml))).toBe(normal(html.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')));
    }
  });

  it('keeps doctype, comments, scripts and pre', () => {
    const output = htmlToBraceml('<!doctype html><html><head><script>if (a < b) {}</script></head><body><!-- hi --><pre>a\n  b</pre></body></html>');
    expect(output).toContain('doctype html');
    expect(output).toContain(`/* hi */`);
    expect(output).toContain("    pre '''\n      a\n        b\n      '''");
    expect(compileHtml(output)).toContain('<pre>a\n  b</pre>');
    expect(compileHtml(output)).toContain('if (a < b) {}');
  });

  it('keeps the elements and the whitespace inside pre and textarea', () => {
    const exact = (html: string) => expect(compileHtml(htmlToBraceml(html))).toBe(html + '\n');
    expect(htmlToBraceml('<pre><code>x</code></pre>')).toBe("pre > code 'x'\n");
    exact('<pre><code>x</code></pre>');
    exact('<pre><code>a\n  b\n</code></pre>');
    exact('<pre>a <b>x  y</b>\n  c <i> </i></pre>');
    exact('<textarea>  a\n b </textarea>');
  });

  it.each([
    '<nav class="menu"><ul><li><a href="/">Home</a></li><li><a href="/x?a=1">X</a></li></ul></nav>',
    '<form action="/join" method="post"><label for="e">Email</label><input id="e" type="email" required><button class="p" type="submit">Join</button></form>',
    '<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>',
    '<div></div><section><h1>T</h1><p>One</p><p>Two <em>three</em></p></section>',
    '<svg viewBox="0 0 10 10"><path d="M0 0 L1 1"></path></svg>',
  ])('round trips %s', roundTrip);
});

describe('one-line children blocks', () => {
  it('keeps texts and one-line elements on one line when they were written so', () => {
    const one = "p { 'No closing tags, and ' strong 'text is always quoted' '.' }\n";
    expect(format(one)).toBe(one);
    expect(format("p { 'a ' ul { li 'x' } }\n")).toBe("p { 'a ' ul { li 'x' } }\n");
  });

  it('splits a block written on several lines, or with a comment, or too wide', () => {
    expect(format("p {\n  'a '\n  strong 'b'\n}\n")).toBe("p {\n  'a '\n  strong 'b'\n}\n");
    expect(format("p { // c\n 'a' }\n")).toBe("p {\n  // c\n  'a'\n}\n");
    const wide = `p { '${'x'.repeat(100)}' strong 'b' }\n`;
    expect(format(wide)).toContain('\n  strong');
  });
});

describe('backtick text', () => {
  it('keeps the backticks and re-indents a multi-line text like a triple quote', () => {
    expect(format("p `Don't say \"no\"`\n")).toBe("p `Don't say \"no\"`\n");
    const messy = 'div {\n      pre > code js`\n    const x = 1\n    if (x) run()\n    `\n}\n';
    const once = format(messy);
    expect(once).toBe('div {\n  pre > code js`\n    const x = 1\n    if (x) run()\n    `\n}\n');
    expect(format(once)).toBe(once);
  });
});

describe('backtick text in a JSX template', () => {
  it('formats a template literal and keeps its backticks escaped', () => {
    const src = "import { braceml } from '@braceml/react';\nconst x = braceml`\n  p   \\`Don't say \"no\"\\`\n`;\n";
    const out = formatTemplates(src, 'jsx');
    expect(out).toContain("p \\`Don't say \"no\"\\`");
    expect(formatTemplates(out, 'jsx')).toBe(out);
  });
});

describe('md text', () => {
  it('is kept as written, not turned into elements', () => {
    const src = "p md'a **b** and [c](/d)'\n";
    expect(format(src)).toBe(src);
  });
});

describe('one-line children in an embedded template', () => {
  it('has no extra spaces from the base indent', () => {
    const src = `<template lang="braceml">\n  div {\n    p { 'a ' b 'c' }\n  }\n</template>\n`;
    expect(formatTemplates(src, 'svelte')).toBe(src);
  });
});

describe('format with @preview', () => {
  it('keeps the sample data as written', () => {
    const source = "@preview {\n  title: 'Laptop',\n}\n\ndiv {\np '{title}'\n}\n";
    expect(format(source)).toBe("@preview {\n  title: 'Laptop',\n}\n\ndiv {\n  p '{title}'\n}\n");
  });
});

describe('format keeps comments in attribute groups', () => {
  it.each([
    'input(\n  // note\n)\n',
    'input(\n  // note\n  type=text\n)\n',
    'input(\n  /* note */\n)\n',
    'input(\n  /* note */\n  type=text\n)\n',
  ])('%j', (input) => {
    const out = format(input);
    expect(out).toContain('note');
    expect(format(out)).toBe(out);
  });
});

describe('format keeps block comments in a group where they were', () => {
  it('keeps /* */ and // comments in place', () => {
    const source = 'img(\n  /* the source */\n  src=x\n  alt=y // the alt\n)\n';
    expect(format(source)).toBe(source);
  });

  it('gives the same result when formatted twice', () => {
    const out = format('img(\n  /* the source */\n  src=x\n  alt=y /* the alt */\n)\n');
    expect(format(out)).toBe(out);
  });
});

// audit 12-20 WP14
describe('format keeps the text of an inline backtick text', () => {
  const treeOf = (source: string) => JSON.stringify(parse(source, { allowUnknownTags: true }).children, (key, value) => (key === 'loc' || key === 'syntax' || /Locs?$/.test(key) ? undefined : value));

  it.each([
    ['p `hello\nworld`\n', 'p `hello\nworld`\n'],
    ['div {\n  p `hello\n  world`\n}\n', 'div {\n  p `hello\n  world`\n}\n'],
    ['div {\n  `hello\n    world`\n}\n', 'div {\n  `hello\n    world`\n}\n'],
    ['p `a\n\nb`\n', 'p `a\n\nb`\n'],
  ])('keeps %j exactly', (source, expected) => {
    const out = format(source);
    expect(out).toBe(expected);
    expect(format(out)).toBe(out);
    expect(treeOf(out)).toBe(treeOf(source));
  });

  it('still re-indents a backtick block that opens at the end of its line', () => {
    const out = format('div {\n  p `\n    hello\n    world\n  `\n}\n');
    expect(out).toBe('div {\n  p `\n      hello\n      world\n    `\n}\n');
    expect(format(out)).toBe(out);
  });
});

describe('format keeps comments in a one-line attribute group', () => {
  it.each([
    "div(/* @ts-expect-error */ x={1}) { p 'hi' }",
    "div(// note\n x={1}) { p 'hi' }",
    "div(x={1} /* after */) { p 'hi' }",
    "div(/* only */) { p 'hi' }",
    "div(/* c */ x={1}) 'hi'",
    "div(/* c */ x={1}) > p 'hi'",
    "div(/* c */ x={1}) { p 'hi' strong 'there' }",
  ])('%j', (source) => {
    const out = format(source);
    for (const comment of source.match(/\/\/ note|\/\*[^*]*\*\//g)!) expect(out).toContain(comment);
    expect(out).toContain('(\n');
    expect(format(out)).toBe(out);
  });

  it('keeps an element without a comment on one line', () => {
    expect(format("div(x={1}) { p 'hi' }")).toBe("div x={1} { p 'hi' }\n");
  });

  it('compares the comments of attribute groups, so that a loss is an error', () => {
    const withComment = parse("div(/* c */ x={1}) { p 'hi' }", { allowUnknownTags: true, keepComments: true });
    const without = parse("div(x={1}) { p 'hi' }", { allowUnknownTags: true, keepComments: true });
    expect(shape(withComment, false)).not.toBe(shape(without, false));
    expect(shape(withComment, false)).toBe(shape(withComment, false));
  });
});

describe('format keeps a head with a trailing comma in an unquoted value', () => {
  const long = 'class=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa title=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const shapeOf = (source: string) => shape(parse(source, { allowUnknownTags: true, keepComments: true }), false);

  it.each([
    `a href=https://x.com/a,b, ${long} 'x'`,
    `a ${long} href=https://x.com/a,b,`,
    `a disabled, ${long} 'x'`,
    `a ${long} data-x=1, { p 'x' }`,
  ])('parses to the same tree: %j', (source) => {
    expect(() => parse(source, { allowUnknownTags: true })).not.toThrow();
    const out = format(source);
    expect(format(out)).toBe(out);
    expect(shapeOf(out)).toBe(shapeOf(source));
  });

  it('prints the head as it was written', () => {
    expect(format(`a href=https://x.com/a,b, ${long} 'x'`)).toBe(`a href=https://x.com/a,b, ${long} 'x'\n`);
  });

  it('still wraps a long head without one', () => {
    expect(format(`a href=https://x.com/a,b ${long} 'x'`)).toBe(`a(\n  href=https://x.com/a,b\n  ${long.replace(' ', '\n  ')}\n) 'x'\n`);
  });
});
