import { describe, expect, it } from 'vitest';
import { parseTemplate } from '@angular/compiler';
import { compile } from 'svelte/compiler';
import { compileAngular } from '@braceml/angular';
import { compileHtmlFunction } from '@braceml/html';
import { compileSvelte } from '@braceml/svelte';
import { compileVue } from '@braceml/vue';

// A block body whose children mix text with other nodes prints on one line, as the children of an element do,
// so the page has exactly the spaces inside the quotes. The block tags stay on their own lines.

describe('html render functions', () => {
  it('prints a mixed block body with the spaces inside the quotes', () => {
    expect(compileHtmlFunction("if a { 'x' b 'y' 'z' }")({ a: true })).toBe('x<b>y</b>z\n');
    expect(compileHtmlFunction("each xs as x { '{x}' b 'y' }")({ xs: [1, 2] })).toBe('1<b>y</b>\n2<b>y</b>\n');
    expect(compileHtmlFunction("if a { 'x' b 'y' } else { 'p' i 'q' }")({ a: false })).toBe('p<i>q</i>\n');
  });

  it('leaves a single text, and elements with no text, one per line', () => {
    expect(compileHtmlFunction("if a { 'x' }")({ a: true })).toBe('x\n');
    expect(compileHtmlFunction("if a { b 'y' i 'z' }")({ a: true })).toBe('<b>y</b>\n<i>z</i>\n');
  });

  it('prints a mixed body on one line also when the block is in an element', () => {
    expect(compileHtmlFunction("p { if a { 'x' b 'y' } }")({ a: true })).toBe('<p>\n  x<b>y</b>\n</p>\n');
  });

  it('leaves a block inside an element that is already on one line alone', () => {
    expect(compileHtmlFunction("p { 'a' if c { 'x' b 'y' } 'z' }")({ c: true })).toBe('<p>ax<b>y</b>z</p>\n');
  });

  it('prints a special tag and a comment inside a mixed body on the line', () => {
    expect(compileHtmlFunction("each xs as x {\n@const y = x * 2\n'{y}' b 'y' /* c */\n}")({ xs: [1] })).toBe('2<b>y</b><!-- c -->\n');
  });
});

describe('svelte', () => {
  it('prints the mixed bodies of every block on one line', () => {
    expect(compileSvelte("await p { 'Loading ' i 'x' '…' } then v { '{v}' b '!' } catch e { 'Failed: ' em '{e}' }")).toBe(
      ['{#await p}', '  Loading <i>x</i>…', '{:then v}', '  {v}<b>!</b>', '{:catch e}', '  Failed: <em>{e}</em>', '{/await}', ''].join('\n'),
    );
    expect(compileSvelte("key k { 'k' br }")).toBe('{#key k}\n  k<br>\n{/key}\n');
    expect(compileSvelte("snippet row(x) { '{x}' b 'y' '.' }")).toBe('{#snippet row(x)}\n  {x}<b>y</b>.\n{/snippet}\n');
    expect(compileSvelte("each xs as x { '{x}' b 'y' } else { 'none' i '!' }")).toBe(
      '{#each xs as x}\n  {x}<b>y</b>\n{:else}\n  none<i>!</i>\n{/each}\n',
    );
  });

  it('leaves a single text, and elements with no text, one per line', () => {
    expect(compileSvelte("if a { 'x' }")).toBe('{#if a}\n  x\n{/if}\n');
    expect(compileSvelte("if a { b 'y' i 'z' }")).toBe('{#if a}\n  <b>y</b>\n  <i>z</i>\n{/if}\n');
  });

  it('prints a nested element with only elements in it on the same line, with no space between them', () => {
    expect(compileSvelte("if a { 'x' div { b '1' i '2' } }")).toBe('{#if a}\n  x<div><b>1</b><i>2</i></div>\n{/if}\n');
    expect(compileHtmlFunction("if a { 'x' div { b '1' i '2' } }")({ a: true })).toBe('x<div><b>1</b><i>2</i></div>\n');
  });

  it('prints a nested block inside the line', () => {
    expect(compileSvelte("if a { 'x' if b { i 'y' } }")).toBe('{#if a}\n  x{#if b}<i>y</i>{/if}\n{/if}\n');
    expect(compileSvelte("p { if a { 'x' b 'y' } }")).toBe('<p>\n  {#if a}\n    x<b>y</b>\n  {/if}\n</p>\n');
  });
});

describe('a directive or a comment in a mixed body', () => {
  it('stays valid for Svelte', () => {
    const source = "each xs as x {\n  @const y = x * 2\n  '{y}' b 'y' /* c */\n  @render row(x)\n  @html raw\n}";
    const svelte = compileSvelte(source);
    expect(svelte).toBe('{#each xs as x}\n  {@const y = x * 2}{y}<b>y</b><!-- c -->{@render row(x)}{@html raw}\n{/each}\n');
    compile(`<script>let xs = [1], row, raw;</script>\n${svelte}`, { filename: 'a.svelte' });
  });

  it('stays valid for Angular, where @const is @let', () => {
    const angular = compileAngular("each xs as x {\n  @const y = x * 2\n  '{y}' b 'y' /* c */\n}");
    expect(angular).toBe('@for (x of xs; track $index) {\n  @let y = x * 2;{{ y }}<b>y</b><!-- c -->\n}\n');
    expect(parseTemplate(angular, 'a.component.html', {}).errors ?? []).toEqual([]);
  });
});

describe('vue and angular', () => {
  it('print a mixed body on one line', () => {
    expect(compileVue("if a { 'x' b 'y' }")).toBe('<template v-if="a">\n  x<b>y</b>\n</template>\n');
    expect(compileAngular("if a { 'x' b 'y' }")).toBe('@if (a) {\n  x<b>y</b>\n}\n');
    expect(compileAngular("switch k { case 'a' { 'x' b 'y' } }")).toBe("@switch (k) {\n  @case ('a') {\n    x<b>y</b>\n  }\n}\n");
  });
});
