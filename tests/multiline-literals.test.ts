import { describe, expect, it } from 'vitest';
import { compileVue } from '@braceml/vue';
import { compileAngular } from '@braceml/angular';

const src = "div(\n  class:on={a}\n  style:color='red\nblue'\n) 'x'";

describe('multi-line quoted values', () => {
  it('vue escapes newlines in a style string', () => {
    expect(compileVue(src)).toContain("{ color: 'red\\nblue' }");
  });
  it('angular escapes newlines in a style string', () => {
    expect(compileAngular(src)).toContain("'red\\nblue'");
  });
});
