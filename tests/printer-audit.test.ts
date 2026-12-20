import { describe, expect, it } from 'vitest';
import { parse, printMarkup } from '../packages/core/src/index.js';
import { compileAngular } from '../packages/angular/src/index.js';
import { compileAstro } from '../packages/astro/src/index.js';
import { compileHtml } from '../packages/html/src/index.js';
import { compileReact } from '../packages/react/src/compiler.js';
import { compileSvelte } from '../packages/svelte/src/index.js';
import { compileVue } from '../packages/vue/src/index.js';

// Audit 12-20, work package 8: the markup printer in core, which the html, svelte, vue and angular targets share

const targets = {
  html: compileHtml,
  svelte: compileSvelte,
  vue: compileVue,
  angular: compileAngular,
  astro: compileAstro,
  react: compileReact,
} as const;

describe('@html in a void element (audit 2.3)', () => {
  it.each(Object.entries(targets))('is the void element error in the %s target', (_name, compile) => {
    // old output: <img v-html="raw"> in vue, [innerHTML] in angular, set:html in astro, dangerouslySetInnerHTML in react
    expect(() => compile(`img { @html raw }`, { filename: 'x.braceml' })).toThrow('<img> is a void element and cannot have children');
    expect(() => compile(`div { br { @html raw } }`, { filename: 'x.braceml' })).toThrow('<br> is a void element and cannot have children');
  });

  it.each([['vue', compileVue, '<div v-html="raw"></div>'], ['angular', compileAngular, '<div [innerHTML]="raw"></div>'], ['astro', compileAstro, '<div set:html={raw} />']] as const)(
    'is still the inner HTML of another element in the %s target',
    (_name, compile, expected) => {
      expect(compile(`div { @html raw }`, { filename: 'x.braceml' }).trim()).toBe(expected);
    },
  );

  it('tells where the error is', () => {
    expect(() => compileVue(`div {\n  input { @html raw }\n}`, { filename: 'x.braceml' })).toThrow('x.braceml:2:3');
  });
});

describe('text and elements at the root of a template (audit 2.3, Low)', () => {
  const source = `'Hello ' b 'x' '!'`;

  it.each([['html', compileHtml], ['svelte', compileSvelte], ['vue', compileVue], ['angular', compileAngular]] as const)(
    'are one line, with exactly the spaces the text has, in the %s target',
    (_name, compile) => {
      // old output: three lines, with a line break between </b> and the !
      expect(compile(source, { filename: 'x.braceml' })).toBe('Hello <b>x</b>!\n');
    },
  );

  it('are the same inside an element', () => {
    expect(compileHtml(`p { 'Hello ' b 'x' '!' }`)).toBe('<p>Hello <b>x</b>!</p>\n');
  });

  it('are on separate lines when none of them is text', () => {
    expect(compileHtml(`p 'a'\np 'b'`)).toBe('<p>a</p>\n<p>b</p>\n');
    expect(compileHtml(`div { 'a' p 'b' }`)).toBe('<div>a<p>b</p></div>\n');
    expect(compileHtml(`'a'\np 'b'`)).toBe('a<p>b</p>\n');
  });
});

describe('@preview in the markup printer (audit 2.3, Low)', () => {
  // the parser keeps `@preview` in the AST only for tools that reprint the source (keepComments)
  const ast = () => parse(`@preview { a: 1 }\np 'x'`, { keepComments: true });

  it('prints nothing for the svelte and html targets, as the others do', () => {
    expect(printMarkup(ast(), { target: 'svelte', source: '' })).toBe("<p>x</p>\n");
    expect(printMarkup(ast(), { target: 'html', source: '' })).toBe("<p>x</p>\n");
  });

  it('is not in the output of a compiled template', () => {
    for (const compile of [compileHtml, compileSvelte, compileVue, compileAngular, compileAstro]) {
      expect(compile(`@preview { a: 1 }\np 'x'`, { filename: 'x.braceml' })).toBe('<p>x</p>\n');
    }
  });
});
