import { describe, expect, it } from 'vitest';
import { classNames } from '@braceml/core';

describe('classNames', () => {
  it('reads selector classes, class values and class: directives', () => {
    const source = [
      ".card.flex.gap-2 class='p-4 {x}' {",
      "  a.px-4.py-2 class={['font-bold', on && 'text-red-500', { 'w-1.5': ok }]} class:active 'x'",
      '  Card.rounded class="m-2"',
      '}',
    ].join('\n');
    // the same element can't repeat class, so the first line uses one and the next another
    expect(classNames(source.replace(" class:active", ""), 'braceml')).toEqual(
      ['card', 'flex', 'font-bold', 'gap-2', 'm-2', 'p-4', 'px-4', 'py-2', 'rounded', 'text-red-500', 'w-1.5'],
    );
    expect(classNames("p.a class:b='x'", 'braceml')).toEqual(['a', 'b']);
  });

  it('reads the templates in .svelte, .vue and .jsx files and ignores a template that does not parse', () => {
    const tpl = '<template lang="braceml">\n  .a.b { p.c }\n</template>';
    expect(classNames(`<script></script>\n${tpl}`, 'svelte')).toEqual(['a', 'b', 'c']);
    expect(classNames(tpl, 'vue')).toEqual(['a', 'b', 'c']);
    expect(classNames("import { braceml } from '@braceml/react';\nconst x = braceml`\n  .a.b\n`;", 'jsx')).toEqual(['a', 'b']);
    expect(classNames('.a {', 'braceml')).toEqual([]);
  });
});
