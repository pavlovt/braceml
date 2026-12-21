import { describe, expect, it } from 'vitest';
import { findTemplates, formatTemplates } from '@braceml/core';
import type { FileKind } from '@braceml/core';

const T = '<template lang="braceml">';

const sources = (text: string, kind: FileKind = 'svelte') => findTemplates(text, kind).map((r) => r.source);

describe('findTemplates: where a block ends', () => {
  // the scanner's result only: Svelte and Vue reject the stray </template> the compiled page holds in a text
  it('reads past a </template> inside a text', () => {
    const text = `${T}\n  p 'Close with </template>.'\n</template>\n<p>after</p>\n`;
    expect(sources(text)).toEqual(["\n  p 'Close with </template>.'\n"]);
  });

  it.each([`// old </template>`, `/* old </template> */`])('reads past a </template> inside %s', (comment) => {
    const body = `\n  ${comment}\n  p 'x'\n`;
    expect(sources(`${T}${body}</template>\n`)).toEqual([body]);
  });

  it('reads past a </template> inside an html text', () => {
    const body = `\n  pre > code html'''\n    <template>\n      <p>x</p>\n    </template>\n  '''\n  p 'y'\n`;
    expect(sources(`${T}${body}</template>\n`)).toEqual([body]);
  });

  it.each([`\n  @html '<template><i>x</i></template>'\n  p 'y'\n`, `\n  p title={'</template>'} 'y'\n`])(
    'reads past a </template> inside an expression: %j',
    (body) => {
      expect(sources(`${T}${body}</template>\n`)).toEqual([body]);
    },
  );

  it('reads past an opener and a </template> inside a text, before the next block', () => {
    const body = `\n  p 'Write ${T} and </template>.'\n`;
    expect(sources(`${T}${body}</template>\n${T}\n  p 'y'\n</template>\n`)).toEqual([body, "\n  p 'y'\n"]);
  });

  it('reads past a </template> inside a text, before an opener inside the text', () => {
    const body = `\n  p 'close </template> open ${T}'\n`;
    expect(sources(`${T}${body}</template>\n<p>after</p>\n`)).toEqual([body]);
  });

  it('reads past an opener inside an html text, with a </template> before it', () => {
    const body = `\n  pre > code html'''\n    ${T}p 'a'</template>\n    ${T}p 'b'</template>\n  '''\n`;
    expect(sources(`${T}${body}</template>\n<p>after</p>\n`)).toEqual([body]);
  });

  it('ends a broken body at the first </template> where a node could start, at any depth', () => {
    const text = `${T}\n  // see </template>\n  p {\n</template>\n<p>after</p>\n`;
    expect(sources(text)).toEqual(['\n  // see </template>\n  p {\n']);
  });

  it('reads many broken blocks in a file in linear time', () => {
    // each unclosed expression is read to the end of the file when the retry has no budget: 20 s for these
    const found = findTemplates(`${T}\n  p a={\n</template>\n`.repeat(8000), 'svelte');
    expect(found).toHaveLength(8000);
    expect(found[7999].source).toBe('\n  p a={\n');
  }, 3000);

  it("falls back to the first </template> when the body doesn't parse up to one", () => {
    const text = `${T}\n  p 'it</template>\n<p>after</p>\n`;
    expect(sources(text)).toEqual(["\n  p 'it"]);
  });

  it('skips an unclosed block, or throws when strict', () => {
    const text = `${T}\n  p 'x'\n`;
    expect(sources(text)).toEqual([]);
    expect(() => findTemplates(text, 'svelte', { strict: true, filename: 'A.svelte' })).toThrow(
      /Missing '<\/template>'.*A\.svelte:1:1/,
    );
  });
});

describe('findTemplates: strict', () => {
  const strict = (text: string, kind: FileKind = 'svelte') => findTemplates(text, kind, { strict: true, filename: 'A.svelte' });

  it.each([
    `<p>Write <code>{'${T}'}</code> in a file.</p>\n`,
    `<p>Write ${T} in a file.</p>\n`,
    `${T}\n  p 'x'\n</template>\n<p>Write <code>{'${T}'}</code></p>\n`,
  ])('does not throw for an opener in the middle of a line: %j', (text) => {
    expect(() => strict(text)).not.toThrow();
  });

  it('keeps the closed blocks before an opener in the middle of a line', () => {
    const text = `${T}\n  p 'x'\n</template>\n<p>Write <code>{'${T}'}</code></p>\n`;
    expect(strict(text).map((r) => r.source)).toEqual(["\n  p 'x'\n"]);
  });

  it.each([`${T}\n  p 'x'\n`, `  ${T}\n  p 'x'\n`, `<p>a</p>\n\t${T}\n  p 'x'\n`])(
    'throws for an unclosed opener that begins its line: %j',
    (text) => {
      expect(() => strict(text)).toThrow(/Missing '<\/template>'/);
    },
  );
});

describe('findTemplates: the opening tag', () => {
  it('puts a multi-line opener on one line of the strict message', () => {
    const text = `<template\n  lang="braceml"\n  setup>\n  p 'x'\n`;
    expect(() => findTemplates(text, 'vue', { strict: true, filename: 'A.vue' })).toThrow(
      /^Missing '<\/template>' for '<template lang="braceml" setup>' \(A\.vue:1:1\)/,
    );
  });

  it('gives the attributes before and after the last lang', () => {
    const attributes = (tag: string) => findTemplates(`${tag}p 'x'</template>`, 'vue')[0].attributes;
    expect(attributes(`<template lang="braceml">`)).toBe(' ');
    expect(attributes(`<template\n  lang='braceml'\n  setup>`)).toBe('\n  \n  setup');
    expect(attributes(`<template x lang="braceml" lang='braceml' y>`)).toBe(' x lang="braceml"  y');
    // the tag ends at the first >
    expect(attributes(`<template lang="braceml" data-a="b>c">`)).toBe('  data-a="b');
  });

  it('does not take another tag or a lang of another value for an opener', () => {
    expect(sources(`<templates lang="braceml">p 'a'</template>\n<template lang="bxml">p 'b'</template>\n`)).toEqual([]);
  });

  it.each(['<script', '<style', '<script lang="ts"', '<SCRIPT'])('finds a block below an unfinished %s', (open) => {
    expect(sources(`${open}\n${T}\n  p 'x'\n</template>\n`)).toEqual(["\n  p 'x'\n"]);
  });

  it('reads openers with no > in linear time', () => {
    // 4000 of them took 35 s with the regular expression
    const text = `<template lang="braceml" \n`.repeat(4000);
    expect(findTemplates(text, 'svelte')).toEqual([]);
    expect(findTemplates(`${text}${T}p 'x'</template>`, 'svelte')).toHaveLength(1);
  }, 3000);
});

describe('findTemplates: blocks that are not compiled', () => {
  it.each([
    `<!-- ${T}\n  p {broken}\n</template> -->\n${T}\n  p 'x'\n</template>\n`,
    `<!-- old: ${T} -->\n${T}\n  p 'x'\n</template>\n`,
  ])('skips a block inside an HTML comment: %j', (text) => {
    expect(sources(text)).toEqual(["\n  p 'x'\n"]);
  });

  it.each([
    `<script>\n  const s = '${T}p {x}</template>';\n</script>\n${T}\n  p 'x'\n</template>\n`,
    `<style>\n  /* ${T}p {x}</template> */\n</style>\n${T}\n  p 'x'\n</template>\n`,
  ])('skips a block inside a script or a style: %j', (text) => {
    expect(sources(text)).toEqual(["\n  p 'x'\n"]);
  });

  it.each([
    `<style-guide>\n${T}\n  p 'x'\n</template>\n</style-guide>\n`,
    `<script:x>a</script:x>\n${T}\n  p 'x'\n</template>\n`,
    `<Script src="a.js" />\n${T}\n  p 'x'\n</template>\n<script>let a;</script>\n`,
    `<Style>a</Style>\n${T}\n  p 'x'\n</template>\n<style>b</style>\n`,
    `<scripts>\n${T}\n  p 'x'\n</template>\n`,
  ])('does not take a custom element or a component for a script or a style: %j', (text) => {
    expect(sources(text, 'astro')).toEqual(["\n  p 'x'\n"]);
  });

  it.each([`<SCRIPT>\n  '${T}p {x}</template>'\n</SCRIPT>\n`, `<STYLE >\n  /* ${T}p {x}</template> */\n</STYLE>\n`])(
    'skips a block inside an upper-case script or style: %j',
    (head) => {
      expect(sources(`${head}${T}\n  p 'x'\n</template>\n`)).toEqual(["\n  p 'x'\n"]);
    },
  );

  it('skips a block inside an Astro frontmatter', () => {
    const text = `---\nconst s = '${T}p {x}</template>';\n---\n${T}\n  p 'x'\n</template>\n`;
    expect(sources(text, 'astro')).toEqual(["\n  p 'x'\n"]);
  });
});

// The reference is what the Svelte and Vue compilers take for a tag: a quoted attribute value may hold `<` and `>`, a
// tag name ends at whitespace, `/` or `>`, and a quote that doesn't match is not closed.
describe('findTemplates: what the Svelte and Vue compilers take for a tag', () => {
  const live = ["\n  p 'x'\n"];
  const block = `${T}\n  p 'x'\n</template>\n`;
  const inScript = `\n  const s = '${T}p {x}</template>';\n</script>\n`;

  it.each([
    `<script lang="ts" generics="T extends Record<string, unknown>">${inScript}`,
    `<script lang="ts" generics='T extends Array<string>'>${inScript}`,
    `<script lang="ts" generics="A extends Map<string, Set<number>>, B = A extends B ? 1 : 2">${inScript}`,
    `<script setup lang="ts" generics="T extends Record<string, unknown>">${inScript}`,
  ])('skips a block inside a script with generics: %j', (script) => {
    expect(sources(`${script}${block}`, 'svelte')).toEqual(live);
    expect(sources(`${script}${block}`, 'vue')).toEqual(live);
  });

  it('skips a block inside a style whose attribute holds a > ', () => {
    expect(sources(`<style data-x="a>b">\n  /* ${T}p {x}</template> */\n</style>\n${block}`)).toEqual(live);
  });

  it('finds a block below a script that is unfinished after an attribute with a quoted <', () => {
    expect(sources(`<script lang="ts" generics="T extends Array<X>"\n${block}`)).toEqual(live);
  });

  it('does not take a custom element named template-* for a block', () => {
    // it closes with </template-card>, so the block of the next </template> would hold it and what is between
    expect(sources(`<template-card lang="braceml">\n  p 'x'\n</template-card>\n`, 'vue')).toEqual([]);
    expect(sources(`<template-card lang="braceml">\n  p 'x'\n</template-card>\n${block}`)).toEqual(live);
    expect(() => findTemplates(`<template-card lang="braceml">\n  p 'x'\n`, 'svelte', { strict: true })).not.toThrow();
  });

  it.each([`<template lang="braceml'>`, `<template lang='braceml">`, `<template lang="braceml>`])(
    'does not take an opener with a lang whose quotes do not match: %s',
    (open) => {
      expect(sources(`${open}\n  p 'x'\n</template>\n`)).toEqual([]);
    },
  );

  it('does not take the attribute of another name for lang', () => {
    expect(sources(`<template data-lang="braceml">\n  p 'x'\n</template>\n`)).toEqual([]);
  });

  it('keeps taking the tag of a template for a tag at the first >, as Vue does', () => {
    // `<p` is an attribute name to Vue's tokenizer, and the tag ends at the `>` after it
    expect(sources(`<template lang="braceml"\n<p>x</p>\n</template>\n`, 'vue')).toEqual(['x</p>\n']);
    // the next opener is the tag's own lang
    expect(sources(`<template lang="braceml"\n${block}`)).toEqual(live);
  });

  it('reads many script tags that each open a quote that never ends in linear time', () => {
    const text = `<script a="\n`.repeat(4000);
    expect(findTemplates(text, 'svelte')).toEqual([]);
    expect(findTemplates(`${text}${block}`, 'svelte')).toHaveLength(1);
  }, 3000);
});

describe('findTemplates: tagged templates in a .jsx file', () => {
  const head = "import { braceml } from '@braceml/react';\n";
  const jsx = (code: string) => sources(`${head}${code}`, 'jsx');

  it.each([
    "const url = 'https://a.b', el = braceml`div 'hi'`;",
    'const url = "https://a.b"; const el = braceml`div \'hi\'`;',
    'const url = `https://a.b`; const el = braceml`div \'hi\'`;',
    "const a = /\\/\\//, el = braceml`div 'hi'`;",
    "const el = braceml`div 'hi'`; // see https://a.b",
    "el = [braceml`div 'hi'`, 'http://x']",
  ])('finds a template on a line with // in code that is not a comment: %s', (code) => {
    expect(jsx(code)).toEqual(["div 'hi'"]);
  });

  it.each([
    "/* braceml`div 'old'` */",
    "/*\n  braceml`div 'old'`\n*/",
    "// braceml`div 'old'`",
    "const x = 1; // braceml`div 'old'`",
    "const s = \"braceml`div 'str'`\";",
    "const s = 'braceml`x`';",
    "const s = `braceml\\`div 'old'\\``;",
    "const s = `a ${'braceml`x`'} b`;",
    "const r = /braceml`/;",
  ])('does not take a template inside a comment, a string or a regex: %s', (code) => {
    expect(jsx(code)).toEqual([]);
  });

  it('finds the template after a comment, a string or a regex that mentions one', () => {
    expect(jsx("/* braceml`div 'old'` */\nconst el = braceml`div 'new'`;\n")).toEqual(["div 'new'"]);
    expect(jsx("const s = \"braceml`x`\"; const el = braceml`div 'new'`;\n")).toEqual(["div 'new'"]);
  });

  it('finds a template inside a hole of a template literal and after one', () => {
    expect(jsx("const s = `a ${braceml`p 'in'`} b`, el = braceml`p 'out'`;\n")).toEqual(["p 'in'", "p 'out'"]);
  });

  it('finds a template below JSX that has a lone quote in its text', () => {
    const code = "function A() {\n  return <p>Don't panic</p>;\n}\nconst el = braceml`i 'y'`;\n";
    expect(jsx(code)).toEqual(["i 'y'"]);
  });

  it.each([
    "const a = <p>It's {braceml`b 'x'`}</p>;",
    "const a = <p>It's here, it's {braceml`b 'x'`}</p>;",
    'const a = <p>Use a ` mark {braceml`b \'x\'`}</p>;',
    "const a = <p>the dogs' bowl {braceml`b 'x'`}</p>;",
  ])('finds a template after a lone apostrophe or backtick in JSX text on the same line: %s', (code) => {
    expect(jsx(code)).toEqual(["b 'x'"]);
  });

  it('still reads a string after a keyword and a template literal after one', () => {
    expect(jsx("function f() { return'braceml`x`'; }\nconst el = braceml`b 'y'`;\n")).toEqual(["b 'y'"]);
    expect(jsx("function f() { return `braceml\\`x\\``; }\nconst el = braceml`b 'y'`;\n")).toEqual(["b 'y'"]);
    expect(jsx("const el = braceml `b 'y'`;\n")).toEqual(["b 'y'"]);
  });

  it('finds templates in a row, and one with a / after it', () => {
    expect(jsx("const a = braceml`p 'a'`, b = braceml`p 'b'` / 2, c = braceml`p 'c'`;\n")).toEqual(["p 'a'", "p 'b'", "p 'c'"]);
  });

  it('does not take a name that only ends in braceml', () => {
    expect(jsx("const a = xbraceml`p 'a'`;\n")).toEqual([]);
  });

  it('keeps the offsets of a template after a string with a //', () => {
    const text = `${head}const url = 'https://a.b', el = braceml\`p 'x'\`;\n`;
    const [r] = findTemplates(text, 'jsx');
    expect(text.slice(r.open, r.start)).toBe('braceml`');
    expect(text.slice(r.start, r.end)).toBe("p 'x'");
  });
});

describe('findTemplates: region fields', () => {
  it('gives the whole block, the other attributes and identity maps', () => {
    const text = `<script>let a;</script>\n<template setup lang="braceml" data-x>p 'x'</template>\n`;
    const [r] = findTemplates(text, 'vue');
    expect(text.slice(r.open, r.start)).toBe('<template setup lang="braceml" data-x>');
    expect(text.slice(r.end, r.close)).toBe('</template>');
    expect(r.attributes).toBe(' setup  data-x');
    expect(r.source).toBe("p 'x'");
    expect(r.fileOffset(2)).toBe(r.start + 2);
    expect(r.sourceOffset(r.start + 2)).toBe(2);
  });

  it('takes a lang', () => {
    const text = `<template lang="bxml">p 'a'</template>\n<template lang="b.ml">p 'b'</template>\n`;
    expect(findTemplates(text, 'svelte', { lang: 'b.ml' }).map((r) => r.source)).toEqual(["p 'b'"]);
  });

  it('gives a .braceml file and a tagged template their whole block', () => {
    const [file] = findTemplates("p 'x'\n", 'braceml');
    expect([file.open, file.start, file.end, file.close, file.attributes]).toEqual([0, 0, 6, 6, '']);
    const text = "import { braceml } from '@braceml/react';\nconst a = braceml`\n  p 'x'\n`;\n";
    const [r] = findTemplates(text, 'jsx');
    expect(text.slice(r.open, r.start)).toBe('braceml`');
    expect(text.slice(r.end, r.close)).toBe('`');
    expect(r.source).toBe("\n  p 'x'\n");
  });
});

describe('formatTemplates with the scanner', () => {
  it('keeps a </template> inside a text', () => {
    const text = `${T}\n  p 'Close with </template>.'\n</template>\n<p>after</p>\n`;
    expect(formatTemplates(text, 'svelte')).toBe(text);
  });

  it('leaves a block inside an HTML comment as written', () => {
    const text = `<!-- ${T}\n  p {broken}\n</template> -->\n${T}\n  p 'x'\n</template>\n`;
    expect(formatTemplates(text, 'svelte')).toBe(text);
  });
});

describe('findTemplates: offsets in a .jsx file', () => {
  const head = "import { braceml } from '@braceml/react';\n";

  it('maps an offset across the escaped backticks before it', () => {
    const text = `${head}const a = braceml\`\n  p title='\\\`\\\`' 'x'\n  input bind:value={v}\n\`;\n`;
    const [r] = findTemplates(text, 'jsx');
    expect(r.source).toContain("title='``'");
    expect(r.fileOffset(r.source.indexOf('input'))).toBe(text.indexOf('input'));
    expect(r.sourceOffset(text.indexOf('input'))).toBe(r.source.indexOf('input'));
  });

  it('round-trips every offset of a source with every escape', () => {
    const text = `${head}const a = braceml\`\\\`\\$\{x}\\\\ p '\\\`' \\\\\\\`\n  \\\\ \\$\\\`\`;\n`;
    const [r] = findTemplates(text, 'jsx');
    expect(r.source).toBe("`${x}\\ p '`' \\`\n  \\ $`");
    for (let o = 0; o <= r.source.length; o++) expect(r.sourceOffset(r.fileOffset(o))).toBe(o);
    // an escaped character is at its backslash
    expect(text[r.fileOffset(0)]).toBe('\\');
    expect(text[r.fileOffset(r.source.indexOf('x'))]).toBe('x');
    expect(r.fileOffset(r.source.length)).toBe(r.end);
  });

  it('ends a template with a backslash at the end of the file inside the file', () => {
    const text = `${head}const a = braceml\`\n  p 'x'\\`;
    const [r] = findTemplates(text, 'jsx');
    expect(r.end).toBe(text.length);
    expect(r.close).toBe(text.length);
    expect(r.source).toBe("\n  p 'x'\\");
  });

  it('gives an error in formatTemplates at its column in the file', () => {
    const text = `${head}const a = braceml\`\n  p title='\\\`\\\`' 'x' 'y' {\n\`;\n`;
    expect(() => formatTemplates(text, 'jsx')).toThrow(/\(3:26\)/);
  });

  it('keeps the error of other kinds as it is', () => {
    expect(() => formatTemplates(`${T}\n  p 'x' 'y' {\n</template>\n`, 'svelte')).toThrow(/\(2:13\)/);
  });
});
