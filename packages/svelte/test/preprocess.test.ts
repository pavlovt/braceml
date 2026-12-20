import { describe, expect, it } from 'vitest';
import { compile, preprocess } from 'svelte/compiler';
import { braceml, compileSvelteFile } from '../src/index.js';

const component = `<script lang="ts">
  let count = $state(0);
</script>

<template lang="braceml">
  button onclick={() => count++} 'Clicked {count} times'
</template>

<style>
  button { color: red; }
</style>
`;

describe('svelte preprocessor', () => {
  it('replaces the braceml template and keeps script and style', async () => {
    const { code } = await preprocess(component, [braceml()], { filename: 'Counter.svelte' });
    expect(code).toContain('<button onclick={() => count++}>Clicked {count} times</button>');
    expect(code).toContain('<script lang="ts">');
    expect(code).toContain('button { color: red; }');
    expect(code).not.toContain('<template');
  });

  it('produces a component the Svelte compiler accepts', async () => {
    const { code } = await preprocess(component.replace(' lang="ts"', ''), [braceml()], { filename: 'Counter.svelte' });
    expect(() => compile(code, { filename: 'Counter.svelte' })).not.toThrow();
  });

  it('leaves files without a braceml template untouched', async () => {
    const plain = '<p>hello</p>';
    const { code } = await preprocess(plain, [braceml()], { filename: 'Plain.svelte' });
    expect(code).toBe(plain);
  });

  it('reports errors with line numbers of the .svelte file', async () => {
    const broken = '<script></script>\n\n<template lang="braceml">\n  div {\n</template>\n';
    await expect(preprocess(broken, [braceml()], { filename: 'Broken.svelte' })).rejects.toThrow('Broken.svelte:4:');
  });
});

describe('finding the templates', () => {
  const T = '<template lang="braceml">';
  const compile1 = (src: string) => compileSvelteFile(src, { filename: 'A.svelte' })?.code;

  // this is the scanner's result: Svelte rejects the stray </template> in the page, so write &lt;/template> in a text
  it('ends a block at the </template> where a node could start, not at one in a text', () => {
    expect(compile1(`${T}\n  p 'Close with </template>.'\n</template>\n<p>after</p>\n`)).toBe(
      '<p>Close with </template>.</p>\n<p>after</p>\n',
    );
  });

  it('leaves a block inside a script alone', () => {
    const src = `<script>\n  const s = '${T}p {x}</template>';\n</script>\n${T}\n  p 'x'\n</template>\n`;
    expect(compile1(src)).toBe(`<script>\n  const s = '${T}p {x}</template>';\n</script>\n<p>x</p>\n`);
  });

  it('compiles a block inside a custom element named like a style', () => {
    expect(compile1(`<style-guide>\n${T}\n  p 'x'\n</template>\n</style-guide>\n`)).toBe(
      '<style-guide>\n<p>x</p>\n</style-guide>\n',
    );
  });

  it('throws for a block without </template>', () => {
    expect(() => compile1(`${T}\n  p 'x'\n`)).toThrow(/Missing '<\/template>'.*A\.svelte:1:1/);
  });

  it('leaves a file that only writes the opening tag in a text alone', () => {
    expect(compile1(`<p>Write <code>{'${T}'}</code> in a file.</p>\n`)).toBeUndefined();
    const src = `${T}\n  p 'x'\n</template>\n<p>Write <code>{'${T}'}</code></p>\n`;
    expect(compile1(src)).toBe(`<p>x</p>\n<p>Write <code>{'${T}'}</code></p>\n`);
  });
});

describe('trailing spaces in a template', () => {
  const T = '<template lang="braceml">';
  const compile1 = (src: string) => compileSvelteFile(src, { filename: 'A.svelte' })?.code;

  it('keeps a space the template ends with, when markup follows on the same line', () => {
    expect(compile1(`${T}'Hello '</template><strong>world</strong>\n`)).toBe('Hello <strong>world</strong>\n');
    expect(compile1(`${T}\n  'Hello '\n</template><strong>world</strong>\n`)).toBe('Hello <strong>world</strong>\n');
  });

  it('reaches the Svelte compiler, which renders the space', async () => {
    const { code } = await preprocess(`${T}'Hello '</template><strong>world</strong>\n`, [braceml()], { filename: 'A.svelte' });
    expect(compile(code, { filename: 'A.svelte' }).js.code).toContain('Hello <strong>world</strong>');
  });

  it('drops only the newline the printer ends the template with', () => {
    expect(compile1(`${T}\n  p 'a'\n</template>\n<p>b</p>\n`)).toBe('<p>a</p>\n<p>b</p>\n');
    expect(compile1(`${T}\n  p 'a '\n</template>`)).toBe('<p>a </p>');
    expect(compile1(`${T}</template>\n<p>b</p>\n`)).toBe('\n<p>b</p>\n');
  });
});
