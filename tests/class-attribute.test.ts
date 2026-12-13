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
