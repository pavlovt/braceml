import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { compileHtml } from '@braceml/html';
import { compileSvelte } from '@braceml/svelte';

describe('a quoted class value with an expression', () => {
  it('escapes a double quote in the html target, where {…} is not an expression', () => {
    expect(compileHtml(`p.a class="x {on ? "b" : "c"}" 'T'`)).toBe('<p class="a x {on ? &quot;b&quot; : &quot;c&quot;}">T</p>\n');
    expect(compileHtml(`p class="x {on ? "b" : "c"}" 'T'`)).toBe('<p class="x {on ? &quot;b&quot; : &quot;c&quot;}">T</p>\n');
  });

  it('keeps a double quote inside {…} in the svelte target, where it is JavaScript', () => {
    expect(compileSvelte(`p.a class="x {on ? "b" : "c"}" 'T'`)).toBe('<p class="a x {on ? "b" : "c"}">T</p>\n');
  });

  it('escapes a double quote outside {…} in both targets', () => {
    expect(compileHtml(`p class='say "hi" {x}' 'T'`)).toBe('<p class="say &quot;hi&quot; {x}">T</p>\n');
    expect(compileSvelte(`p class='say "hi" {x}' 'T'`)).toBe('<p class="say &quot;hi&quot; {x}">T</p>\n');
  });
});

describe('selector classes in a class={…} array', () => {
  it('escapes a backslash in the string the svelte target builds', () => {
    expect(compileSvelte(`p.a\\b class={x} 'T'`)).toBe(`<p class={['a\\\\b', x]}>T</p>\n`);
  });
});

describe('a class: directive that Svelte cannot read by its name', () => {
  it('is an error next to a spread, where the spread\'s class would replace the class array', () => {
    for (const source of [`p {...o} class:w-1/2={x} 'a'`, `p class:w-1/2={x} {...o} 'a'`, `p {...o} class:w-1/2="{x}" 'a'`]) {
      expect(() => compileSvelte(source), source).toThrow(/class:w-1\/2.*next to a spread/);
    }
  });

  it('is kept next to a spread when Svelte reads its name', () => {
    expect(compileSvelte(`p {...o} class:on={x} 'a'`)).toBe('<p {...o} class:on={x}>a</p>\n');
  });

  it('is read from quoted text, and compiles', () => {
    for (const [source, expected] of [
      [`p class:w-1/2="x" 'a'`, `<p class={[{ 'w-1/2': 'x' }]}>a</p>\n`],
      [`p class:w-1/2="a{b}" 'a'`, '<p class={[{ \'w-1/2\': `a${b}` }]}>a</p>\n'],
    ]) {
      const out = compileSvelte(source);
      expect(out, source).toBe(expected);
      expect(() => compile(`<script>let b;</script>\n${out}`, { generate: 'client' }), source).not.toThrow();
    }
  });

  it('is read from a quoted value that is one expression', () => {
    expect(compileSvelte(`p class:w-1/2="{x}" 'a'`)).toBe(`<p class={[{ 'w-1/2': x }]}>a</p>\n`);
  });
});

describe('a class: directive with a quoted value, in the svelte target (audit B10)', () => {
  it('prints text as a string and a text with an expression as a template literal, which Svelte compiles', () => {
    const cases: [string, string][] = [
      [`p class:off="x" 'a'`, `<p class:off={'x'}>a</p>\n`],
      [`p class:on="a{b}" 'a'`, '<p class:on={`a${b}`}>a</p>\n'],
      [`p class:on="{a}" 'a'`, `<p class:on="{a}">a</p>\n`],
      [`p style:color="red" 'a'`, `<p style:color="red">a</p>\n`],
    ];
    for (const [source, expected] of cases) {
      const out = compileSvelte(source);
      expect(out, source).toBe(expected);
      expect(() => compile(`<script>let a, b;</script>\n${out}`, { generate: 'client' }), source).not.toThrow();
    }
  });
});
