import { describe, expect, it } from 'vitest';
import { parse } from '@braceml/core';
import { compileHtmlFunction } from '@braceml/html';
import { targets } from './targets.js';

// Audit 12-20 S5.1 and S5.2: the raw text of `script` and `style` (docs/language.md, "Text in script and style").
// A browser reads the tag name without regard to case, and ends the element at the first closing tag, wherever it is.

const compile = (target: string, source: string) => targets[target].compile(source, { filename: 'input.braceml' });
const render = (source: string, data: Record<string, unknown> = {}) => compileHtmlFunction(source)(data);

describe('script and style are written in lower case (S5.1)', () => {
  it.each(['script', 'style'])('%s keeps `{x}` as it is in the html render function', (tag) => {
    expect(render(`${tag} '{x}'`, { x: 'alert(1)' })).toBe(`<${tag}>{x}</${tag}>\n`);
  });

  it.each(['sCRIPT', 'scRIPT', 'sTYLE', 'stYLE', 'scripT'])('%s is an error in every target and in the html render function', (tag) => {
    const lower = tag.toLowerCase();
    const message = `Write '${lower}' in lower case`;
    for (const target of Object.keys(targets)) expect(() => compile(target, `div > ${tag} '{x} a < b'`)).toThrow(message);
    expect(() => render(`${tag} '{x}'`, { x: 'alert(1)' })).toThrow(message);
    expect(() => parse(`${tag} { 'x' }`)).toThrow(message);
  });

  it('the error is at the tag', () => {
    try {
      parse("div {\n  sCRIPT 'x'\n}", { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      const err = e as Error & { line: number; column: number };
      expect(err.line).toBe(2);
      expect(err.column).toBe(3);
    }
  });

  it('the svelte target no longer prints a live `{x}` in a script', () => {
    expect(() => compile('svelte', "div > sCRIPT '{x} a < b'")).toThrow("Write 'script' in lower case");
  });

  it.each(['html', 'svelte'])('script and style are raw in the %s target: md text is not compiled', (target) => {
    expect(compile(target, "script md'a **b**'")).toContain('<script>a **b**</script>');
    expect(compile(target, "style md'a **b**'")).toContain('<style>a **b**</style>');
  });

  it('the text of script is marked raw in the AST', () => {
    const el = parse("script 'x'").children[0] as { children: { raw?: boolean }[] };
    expect(el.children[0].raw).toBe(true);
  });

  it.each(['script', 'style'])("%s can't contain its closing tag, in any case", (tag) => {
    expect(() => parse(`${tag} 'a </${tag}> b'`)).toThrow(`Text inside '${tag}' can't contain '</${tag}'`);
    expect(() => parse(`${tag} 'a </${tag.toUpperCase()}> b'`)).toThrow(`can't contain '</${tag}'`);
  });

  it('Script, SCRIPT and Style, with an upper-case first letter, stay components', () => {
    for (const tag of ['SCRIPT', 'Script', 'Style', 'STYLE']) {
      const el = parse(`${tag} 'x'`).children[0] as { component: boolean; children: { raw?: boolean }[] };
      expect(el.component).toBe(true);
      expect(el.children[0].raw).toBeUndefined();
    }
    // a component's text is not raw: `{x}` is an expression, and a closing tag in it is allowed
    expect(() => parse("SCRIPT 'a </script> b'")).not.toThrow();
    expect(() => parse("Style 'a </style> b'")).not.toThrow();
  });
});

describe('the closing tag is looked for in the joined text of the element (S5.2)', () => {
  const split = `script { 'const a = "</scr' 'ipt><img src=x>"' }`;

  it('the single text keeps its error', () => {
    expect(() => parse(`script 'const a = "</script>"'`)).toThrow("Text inside 'script' can't contain '</script'. Write '<\\/script' in a string");
    expect(() => parse(`style { 'a { } </STYLE>' }`)).toThrow("Text inside 'style' can't contain '</style'");
  });

  it('a closing tag split over two texts is the same error, at the text where it starts', () => {
    try {
      parse(split, { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      const err = e as Error & { line: number; column: number };
      expect(err.message).toContain("Text inside 'script' can't contain '</script'. Write '<\\/script' in a string");
      expect(err.line).toBe(1);
      expect(err.column).toBe(10);
    }
  });

  it.each(Object.keys(targets))('is an error in the %s target', (target) => {
    expect(() => compile(target, split)).toThrow("Text inside 'script' can't contain '</script'");
    expect(() => compile(target, `style { 'a { } </s' 'tyle>' }`)).toThrow("Text inside 'style' can't contain '</style'");
  });

  it('is an error in the html render function, in any case', () => {
    expect(() => render(split)).toThrow("can't contain '</script'");
    expect(() => render(`script { '</SCR' 'IPT>' }`)).toThrow("can't contain '</script'");
  });

  it('is an error over three texts, and in any case', () => {
    expect(() => parse(`script { '</' 'sc' 'ript>' }`)).toThrow("can't contain '</script'");
    expect(() => parse(`script { 'a </SCR' 'ipt>' }`)).toThrow("can't contain '</script'");
  });

  it('is an error when a comment that is not printed is between the texts', () => {
    expect(() => parse(`script {\n  '</scr'\n  // a line comment\n  'ipt>'\n}`)).toThrow("can't contain '</script'");
    expect(() => parse(`script {\n  '</scr'\n  /- b 'dropped'\n  'ipt>'\n}`)).toThrow("can't contain '</script'");
  });

  it('is not an error when a printed node is between the texts', () => {
    // a block comment prints as `<!-- -->`, so the two texts are not next to each other
    expect(() => parse(`script { '</scr' /* c */ 'ipt>' }`)).not.toThrow();
    expect(() => parse(`script { '</scr' b { 'x' } 'ipt>' }`)).not.toThrow();
  });

  it('is not an error for texts that do not make the closing tag', () => {
    expect(compile('html', `script { 'a < b ' '&& c </scr' 'ipx' }`)).toContain('</scr');
    expect(compile('html', `script { 'a = "<" + "/script>"' }`)).toContain('<script>');
  });

  it('is not looked for in an element that is not script or style', () => {
    expect(compile('html', `p { '</scr' 'ipt>' }`)).toContain('<p>');
  });

  it('is looked for in an element inside script', () => {
    expect(() => parse(`script > p { '</scr' 'ipt>' }`)).toThrow("can't contain '</script'");
  });
});

// Audit 12-20 review R1-1: texts that print next to each other through a block or a node that prints nothing
describe('the closing tag across blocks and nodes that print nothing (R1-1)', () => {
  const joined = "can't contain '</script'";
  const prefix = "can't end with the start of '</script'";

  // each of these printed a `</script>` inside the script before the fix
  const reviewer: [string, string, string][] = [
    ['@const between the texts', "script {\n  '</scr'\n  @const y = 1\n  'ipt>'\n}", joined],
    ['@debug between the texts', "script {\n  '</scr'\n  @debug x\n  'ipt>'\n}", joined],
    ['an if block', "script { '</scr' if c { 'ipt><img src=x onerror=alert(1)>' } }", prefix],
    ['an each block', "script { each xs as x { '</scr' 'ipt>' } }", joined],
    ['an each block, over two iterations', "script { each xs as x { 'ipt><img src=x onerror=alert(1)></scr' } }", prefix],
    ['a key block', "script { key k { '</scr' 'ipt>' } }", joined],
    ['a snippet in the script', "script { snippet s() { '</scr' 'ipt>' } }", joined],
    ['a snippet in the script and @render', "script { snippet s() { 'x</scr' }\n  @render s()\n}", prefix],
    ['@render after a text', "script { '</scr' @render s() }", prefix],
    ['@html after a text', "script { 'a </' @html x }", prefix],
    ['a component after a text', "script { '<' Foo }", prefix],
    ['an else branch', "script { if c { 'a' } else { 'x</' } }", prefix],
    ['an else-if branch', "script { if c { 'a' } else if d { 'x</scrip' } else { 'b' } }", prefix],
    ['an each fallback', "script { each xs as x { 'a' } else { 'x</s' } }", prefix],
    ['an await block', "script { await p { 'x' } then v { 'y</' } }", prefix],
    ['a switch case', "script { switch s { case 'a' { 'x</scr' } default { 'y' } } }", prefix],
    ['a block inside a block', "script { if c { each xs as x { 'a' 'b</' } } }", prefix],
    ['a block inside an element', "script { b { if c { '</s' 'cript>' } } }", joined],
    ['upper case', "script { '</SCR' if c { 'x' } }", prefix],
    ['style', "style { 'a { }' if c { 'b <' } }", "can't end with the start of '</style'"],
    ['two blocks, the closing tag over three texts', "script { '</' @const a = 1\n 'sc' @debug a\n 'ript>' }", joined],
    ['a script inside a style', "style { script { 'x</scrip' if c { 'y' } } }", prefix],
    ['the closing tag of the outer script in an inner style', "script > style 'a </script> b'", "can't contain '</script'"],
  ];

  it.each(reviewer)('is an error in the html render function: %s', (_name, source, message) => {
    expect(() => render(source, { xs: [1, 2], c: true })).toThrow(message);
  });

  it.each(reviewer)('is an error from parse: %s', (_name, source, message) => {
    expect(() => parse(source)).toThrow(message);
  });

  it.each(Object.keys(targets))('the reviewer inputs are errors in the %s target', (target) => {
    for (const [, source, message] of reviewer) expect(() => compile(target, source)).toThrow(message);
  });

  it('the error of a joined run is at the text where the closing tag starts', () => {
    try {
      parse("script {\n  '</scr'\n  @const y = 1\n  'ipt>'\n}", { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      const err = e as Error & { line: number; column: number };
      expect(err.line).toBe(2);
      expect(err.column).toBe(3);
    }
  });

  it('the error of a prefix is at the text that ends with it, and says what to do', () => {
    try {
      parse("script {\n  'a'\n  '</scr'\n  if c { 'ipt>' }\n}", { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      const err = e as Error & { line: number; column: number };
      expect(err.message).toContain("Text in 'script' can't end with the start of '</script' ('</scr') before a block or at the end of one");
      expect(err.message).toContain('in one text');
      expect(err.line).toBe(3);
      expect(err.column).toBe(3);
    }
  });

  it('the prefix starts in the first text of the run that holds it', () => {
    try {
      parse("script { 'a<' '/s' if c { 'x' } }", { filename: 'x.braceml' });
      expect.unreachable();
    } catch (e) {
      const err = e as Error & { column: number };
      expect(err.column).toBe(10);
    }
  });

  // templates that are fine, and compile today
  const fine: [string, string][] = [
    ['an escaped closing tag', "script '<\\/script>'"],
    ['the closing tag in two strings of the script', `script '"</scr" + "ipt>"'`],
    ['two statements in two texts', "script { 'let a = 1;' 'let b = 2;' }"],
    ['a block of JavaScript', "script { if dev { 'console.log(1)' } }"],
    ['a block between two statements', "script { 'let a = 1;' if dev { 'console.log(a);' } 'let b = 2;' }"],
    ['each in a script', "script { each xs as x { 'run(1);' } }"],
    ['a text that ends with `<` next to a text', "script { 'if (a <' ' b) {}' }"],
    ['a text that ends with `<` at the end of the script', "script { 'if (a <' }"],
    ['a prefix at the end of the script', "script { 'x = \"</scr' }"],
    ['a prefix before an element', "script { '</scr' b { 'x' } 'ipt>' }"],
    ['a prefix before a block comment', "script { '</scr' /* c */ 'ipt>' }"],
    ['a prefix at the end of an element', "script { b { 'x </scr' } }"],
    ['a block that holds a closing tag in two blocks', "script { if c { 'a' } 'ipt>' }"],
    ['@render alone', "script { @render s() }"],
    ['a text before @render that is not a prefix', "script { 'a;' @render s() }"],
    ['@html alone', "script { @html code }"],
    ['a snippet that holds fine text', "script { snippet s() { 'a;' 'b;' } @render s() }"],
    ['style with a block', "style { if dark { 'a { color: red }' } }"],
    ['the closing tag outside the block', "div { if c { script '</scr' } 'ipt>' }"],
  ];

  it.each(fine)('still compiles: %s', (_name, source) => {
    expect(() => parse(source)).not.toThrow();
  });

  it('still compiles in the html render function and prints the text as it is', () => {
    expect(render("script { if dev { 'console.log(1)' } }", { dev: true })).toContain('console.log(1)');
    expect(render("script '<\\/script>'")).toContain('<\\/script>');
    expect(render(`script '"</scr" + "ipt>"'`)).toContain('"</scr" + "ipt>"');
  });

  it('still compiles in every target', () => {
    for (const target of Object.keys(targets)) {
      expect(() => compile(target, "script '<\\/script>'")).not.toThrow();
      expect(() => compile(target, `script '"</scr" + "ipt>"'`)).not.toThrow();
      expect(() => compile(target, "script { 'let a = 1;' 'let b = 2;' }")).not.toThrow();
    }
  });
});
