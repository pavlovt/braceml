import { describe, expect, it, vi } from 'vitest';
import { BraceMLError, diagnose, formatDiagnostic, lint, parse, printMarkup } from '@braceml/core';
import type { LintTarget } from '@braceml/core';
import { braceml as astroPlugin, transformAstro } from '@braceml/astro/vite';
import { braceml as reactPlugin, transformBraceML } from '@braceml/react/vite';
import { braceml as sveltePreprocessor, compileSvelteFile } from '@braceml/svelte';
import { braceml as vuePlugin, transformVue } from '@braceml/vue/vite';

/** the messages of the warnings, with the text each one covers */
function warnings(source: string, target?: LintTarget): { message: string; text: string }[] {
  return lint(parse(source), source, { target }).map((d) => ({ message: d.message, text: source.slice(d.start, d.end) }));
}

describe('lint: a capitalised word that is read as an attribute', () => {
  it('warns on `p Hello world`, where the text is not quoted', () => {
    const [w, ...rest] = warnings('p Hello world');
    expect(rest).toEqual([]);
    expect(w.message).toContain('Text must be quoted');
    expect(w.text).toBe('Hello');
  });

  it('warns for a div with a class too, and in a group', () => {
    expect(warnings('.row Hello').map((w) => w.text)).toEqual(['Hello']);
    expect(warnings('p(\n  Hello\n)').map((w) => w.text)).toEqual(['Hello']);
  });

  it.each([
    "p 'Hello world'",
    'p hello world',
    'input disabled required',
    'Card Hello',
    'Card title=x Dense',
    'button mat-button',
    'p Hello=x',
    "p Hello='x'",
  ])('does not warn on %s', (source) => {
    expect(warnings(source)).toEqual([]);
  });
});

describe('lint: a valueless attribute right after an unquoted value', () => {
  it('warns on `title=My page`, which is title="My" and an attribute page', () => {
    const [w, ...rest] = warnings("a href=/ title=My page 'x'");
    expect(rest).toEqual([]);
    expect(w.text).toBe('page');
    expect(w.message).toContain('title="My page"');
  });

  it.each([
    "a href=/ title=\"My page\" 'x'",
    "a href=/ title='My page' 'x'",
    'a href=/ title={x} page',
    'input type=checkbox checked',
    'input type=text disabled required readonly',
    'option value=a selected',
    'video src=x controls autoplay muted loop',
    'a href=/ download',
    'button type=submit mat-button',
    'a href=/ use:tooltip',
    'a href=/ class:on',
    'Card title=x dense',
    'p title=x',
    'input type=text spellcheck',
    'a href=/ translate',
    'td colspan=2 nowrap',
    'hr size=2 noshade',
    'input type=file webkitdirectory',
    'template shadowrootmode=open shadowrootdelegatesfocus',
    'template shadowrootmode=open shadowrootclonable',
    'template shadowrootmode=open shadowrootserializable',
    'sl-button variant=primary pill',
    'ion-item lines=none button',
  ])('does not warn on %s', (source) => {
    expect(warnings(source)).toEqual([]);
  });

  it('warns once, for a capitalised word, with the message about text', () => {
    const ws = warnings('p title=My Page');
    expect(ws.map((w) => w.text)).toEqual(['Page']);
    expect(ws[0].message).toContain('Text must be quoted');
  });
});

describe('lint: a single | in an expression', () => {
  it('warns on a filter written with a pipe, in text, a quoted value and an expression value', () => {
    for (const source of ["p '{body | truncate(10)}'", "a title='{body | truncate(10)}' 'x'", 'a title={body | truncate(10)} \'x\'']) {
      const [w, ...rest] = warnings(source, 'svelte');
      expect(rest).toEqual([]);
      expect(w.message).toContain('body -> truncate(10)');
      expect(w.text).toBe('| truncate');
    }
  });

  it('warns on a pipe before a name with no call', () => {
    expect(warnings("p '{name | upper}'", 'svelte').map((w) => w.text)).toEqual(['| upper']);
  });

  it('does not warn on the angular target, where | is a pipe', () => {
    expect(warnings("p '{body | truncate:10}'", 'angular')).toEqual([]);
    expect(warnings("p '{d | date}'", 'angular')).toEqual([]);
  });

  it.each([
    "p '{body -> truncate(10)}'",
    "p '{a || b}'",
    "p '{a ||= b}'",
    "p '{flags | 1}'",
    "p '{READ | WRITE}'",
    "p '{a | MASK}'",
    "p '{flags | FLAG_A}'",
    "p '{flags |= 2}'",
    "p '{(a | b)}'",
    "p '{x as string | undefined}'",
    "p '{y satisfies A | B}'",
    "p '{f(x) as Array<string | Row>}'",
    "p '{g<A | B>(x)}'",
    "p '{'a | b'}'",
    'p `{"a | b"}`',
    "p 'a | b'",
    "p 'a | {b}'",
    "p '{x} | {y}'",
    "p '{/a|b/.test(x)}'",
    'a on:click|once={f}',
    'a onclick={() => g(a | b)}',
  ])('does not warn on %s', (source) => {
    expect(warnings(source, 'svelte')).toEqual([]);
  });
});

describe('lint: className and htmlFor', () => {
  it.each([
    ['div className=x', 'className', 'class'],
    ['label htmlFor=a', 'htmlFor', 'for'],
    ['div className={x}', 'className', 'class'],
  ])('warns on %s', (source, name, right) => {
    for (const target of (['svelte', 'vue', 'astro', 'angular', 'html', 'braceml'] as const)) {
      const [w, ...rest] = warnings(source, target);
      expect(rest).toEqual([]);
      expect(w.text).toBe(name);
      expect(w.message).toContain(`'${right}'`);
    }
  });

  it.each(['div className=x', 'label htmlFor=a'])('does not warn on %s for react', (source) => {
    expect(warnings(source, 'react')).toEqual([]);
  });

  it.each(['Card className=x', 'div class=x', 'label for=a', 'div :className=x'])('does not warn on %s', (source) => {
    expect(warnings(source, 'svelte')).toEqual([]);
  });
});

describe('lint: not warned', () => {
  it("does not warn on '${x}' in text: it can be a price", () => {
    expect(warnings("p 'Total ${price}'")).toEqual([]);
    expect(warnings("p 'Hi ${name}'", 'svelte')).toEqual([]);
  });

  it('keeps the warnings the language server had', () => {
    expect(warnings('.w-1.5').map((w) => w.message)).toEqual([
      expect.stringContaining("reads as two classes, 'w-1' and '5'"),
    ]);
    expect(warnings('div {title}').map((w) => w.message)).toEqual([expect.stringContaining("'{title}' opens a children block")]);
  });
});

describe('diagnose', () => {
  it('returns the warnings of a valid template with their positions', () => {
    const source = "p 'ok'\np Hello";
    const [d, ...rest] = diagnose(source);
    expect(rest).toEqual([]);
    expect(d).toMatchObject({ severity: 'warning', start: 9, end: 14, line: 2, column: 3 });
  });

  it('returns the errors of a template that does not parse, and the warnings of what the parser recovered', () => {
    const ds = diagnose('p {a}\nimg {src}\n');
    expect(ds.map((d) => [d.severity, d.line])).toEqual([
      ['error', 2],
      ['warning', 1],
    ]);
  });

  it('returns the error of a parse the parser cannot recover from, with its position', () => {
    const [d] = diagnose("p 'a'\n/-");
    expect(d).toMatchObject({ severity: 'error', message: "Expected a node after '/-'", line: 2 });
  });

  it('returns the error of `print`, and no warnings with it', () => {
    const print = (ast: Parameters<typeof printMarkup>[0]) => void printMarkup(ast, { target: 'svelte', source: "input ' Name'" });
    const [d, ...rest] = diagnose("input ' Name'", { print });
    expect(rest).toEqual([]);
    expect(d.severity).toBe('error');
  });

  it('lints after a print that passes, for the target given', () => {
    const source = "p '{body | f}'";
    const print = (ast: Parameters<typeof printMarkup>[0]) => void printMarkup(ast, { target: 'svelte', source });
    expect(diagnose(source, { print, target: 'svelte' })).toHaveLength(1);
    expect(diagnose(source, { print, target: 'angular' })).toHaveLength(0);
  });

  it('rethrows what is not a BraceMLError', () => {
    expect(() =>
      diagnose("p 'a'", {
        print: () => {
          throw new TypeError('boom');
        },
      }),
    ).toThrow(TypeError);
    expect(BraceMLError).toBeDefined();
  });

  it('accepts unknown tags when asked', () => {
    expect(diagnose("foo 'x'")).toHaveLength(1);
    expect(diagnose("foo 'x'", { allowUnknownTags: true })).toEqual([]);
  });
});

describe('formatDiagnostic', () => {
  it('prints the message, the file with line and column, and a code frame', () => {
    const source = "p 'ok'\np Hello";
    const [d] = diagnose(source);
    const text = formatDiagnostic(d, source, 'a.braceml');
    expect(text.split('\n')[0]).toBe(`${d.message} (a.braceml:2:3)`);
    expect(text).toContain('> 2 | p Hello');
    expect(text).toContain('^^^^^');
  });
});

describe('the plugins warn about a template that compiles', () => {
  const block = (body: string) => `<script>\n</script>\n\n<template lang="braceml">\n${body}\n</template>\n`;
  /** a warning names the file, and the line and column in it */
  const at = (messages: string[]) => messages.map((m) => /\((\S+):(\d+):(\d+)\)/.exec(m)!.slice(1).join(' '));

  it('compileSvelteFile passes them to `warn`, with the position in the file', () => {
    const messages: string[] = [];
    compileSvelteFile(block('p Hello'), { filename: 'a.svelte', warn: (m) => messages.push(m) });
    expect(at(messages)).toEqual(['a.svelte 5 3']);
    expect(messages[0]).toContain('Text must be quoted');
    expect(messages[0]).toContain('> 5 | p Hello');
  });

  it('compileSvelteFile is silent without `warn`, and on a valid template', () => {
    const messages: string[] = [];
    expect(() => compileSvelteFile(block('p Hello'), { filename: 'a.svelte' })).not.toThrow();
    compileSvelteFile(block("p 'Hello'"), { filename: 'a.svelte', warn: (m) => messages.push(m) });
    expect(messages).toEqual([]);
  });

  it('the Svelte preprocessor warns on the console', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      sveltePreprocessor().markup({ content: block('p Hello'), filename: 'a.svelte' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('Text must be quoted');
    } finally {
      warn.mockRestore();
    }
  });

  it('does not warn on a template that does not compile', () => {
    const messages: string[] = [];
    expect(() => compileSvelteFile(block('p Hello {'), { filename: 'a.svelte', warn: (m) => messages.push(m) })).toThrow(BraceMLError);
    expect(messages).toEqual([]);
  });

  it('transformVue passes them to `warn`, with the target vue', () => {
    const messages: string[] = [];
    transformVue(block("p '{a | f}'\ndiv className=x"), 'a.vue', { warn: (m) => messages.push(m) });
    expect(at(messages)).toEqual(['a.vue 5 7', 'a.vue 6 5']);
  });

  it('the Vue hot update does not warn again for a file the transform warned about', async () => {
    const messages: string[] = [];
    const plugin = vuePlugin({ warn: (m) => messages.push(m) });
    const ctx = { file: 'a.vue', read: () => block('p Hello') };
    plugin.handleHotUpdate(ctx);
    await ctx.read();
    expect(messages).toEqual([]);
  });

  it('transformAstro passes them to `warn`', () => {
    const messages: string[] = [];
    transformAstro(block('p Hello'), 'a.astro', { warn: (m) => messages.push(m) });
    expect(at(messages)).toEqual(['a.astro 5 3']);
  });

  it('transformBraceML passes them to `warn`, and does not warn on className', () => {
    const messages: string[] = [];
    const code = "import { braceml } from '@braceml/react';\nexport const A = () => braceml`\n  p Hello\n  div className=x\n`;\n";
    transformBraceML(code, 'a.jsx', { warn: (m) => messages.push(m) });
    expect(at(messages)).toEqual(['a.jsx 3 5']);
  });

  it.each([
    ['vue', () => vuePlugin().transform, 'a.vue', block('p Hello')],
    ['astro', () => astroPlugin().transform.handler, 'a.astro', block('p Hello')],
    ['react', () => reactPlugin().transform, 'a.jsx', "import { braceml } from '@braceml/react';\nexport const A = () => braceml`\n  p Hello\n`;\n"],
  ])('the %s plugin uses this.warn of Vite', (_name, transform, id, code) => {
    const messages: string[] = [];
    (transform() as (this: { warn(m: string): void }, code: string, id: string) => unknown).call({ warn: (m) => messages.push(m) }, code, id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('Text must be quoted');
  });
});

describe('a plugin throws the first error, with the others in its message', () => {
  const body = 'p {foo}\nimg {src}';
  const message = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      expect(err).toBeInstanceOf(BraceMLError);
      return (err as Error).message;
    }
    throw new Error('did not throw');
  };
  const check = (text: string, firstLine: number) => {
    expect(text).toContain(`:${firstLine}:`);
    expect(text).toContain('Other errors in this file:');
    expect(text).toContain(`${firstLine + 1}:5 '{src}' opens a children block`);
  };

  it('svelte', () => {
    check(message(() => compileSvelteFile(`<template lang="braceml">\n${body}\n</template>\n`, { filename: 'a.svelte' })), 2);
  });
  it('vue', () => {
    check(message(() => transformVue(`<template lang="braceml">\n${body}\n</template>\n`, 'a.vue')), 2);
  });
  it('astro', () => {
    check(message(() => transformAstro(`<template lang="braceml">\n${body}\n</template>\n`, 'a.astro')), 2);
  });
  it('react, with offsets in the file', () => {
    check(message(() => transformBraceML(`import { braceml } from '@braceml/react';\nexport const A = () => braceml\`\n${body}\n\`;\n`, 'a.jsx')), 3);
  });
  it('a single error has no list', () => {
    expect(message(() => compileSvelteFile('<template lang="braceml">\nimg {src}\n</template>\n', { filename: 'a.svelte' }))).not.toContain('Other errors');
  });
});
