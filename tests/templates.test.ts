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
    expect(attributes(`<template-x lang="braceml" data-a="b>c">`)).toBe('-x  data-a="b');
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
