import { describe, expect, it } from 'vitest';
import { compileHtml, compileHtmlFunction } from '@braceml/html';
import { compileReact } from '../packages/react/src/compiler.js';
import { compileSvelte } from '../packages/svelte/src/index.js';
import { compileVue } from '../packages/vue/src/index.js';
import { compileAstro } from '../packages/astro/src/index.js';

// `class=""` on a component is a prop the component receives as '', which differs from no class when
// the component gives `class` a default. On an element the markup is the same, so it is still dropped.
const source = `Card class="" { p class="" 'x' }`;

describe('an empty class="" on a component', () => {
  it('is kept in the svelte target, and dropped on an element', () => {
    expect(compileSvelte(source)).toBe('<Card class="">\n  <p>x</p>\n</Card>\n');
  });

  it('is kept in the html target', () => {
    expect(compileHtml(source)).toBe('<Card class="">\n  <p>x</p>\n</Card>\n');
  });

  it('is kept in the react target', () => {
    expect(compileReact(source)).toBe('<Card className="">\n  <p>x</p>\n</Card>\n');
  });

  it('is kept in the vue target', () => {
    expect(compileVue(source)).toBe('<Card class="">\n  <p>x</p>\n</Card>\n');
  });

  it('is kept in the astro target', () => {
    expect(compileAstro(source)).toBe('<Card class="">\n  <p>x</p>\n</Card>\n');
  });

  it('is not added next to selector classes', () => {
    expect(compileSvelte(`Card.a class="" 'x'`)).toBe('<Card class="a">x</Card>\n');
  });

  it('arrives as "" in a component of the html renderer', () => {
    const Card = (props: Record<string, unknown>) => `<i>${JSON.stringify(props.class)}</i>`;
    expect(compileHtmlFunction(`Card class=""`)({ Card })).toBe('<i>""</i>');
    expect(compileHtmlFunction(`Card`)({ Card })).toBe('<i>undefined</i>');
  });
});
