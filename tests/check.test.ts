import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { positionAt } from '@braceml/core';
import { reactToBraceml, sameReactCode } from '../packages/convert/src/react.js';
import { transformBraceML } from '../packages/react/src/vite.js';
import { check, copyKitEnvTypes, Mirror, projectKind } from '../packages/cli/src/check.js';

// inside the repo, so the project resolves svelte-check and svelte from its node_modules
const base = fileURLToPath(new URL('./.check-tmp/', import.meta.url));
// Windows holds a folder for a moment after a checker exits
const remove = (dir: string) => rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
afterAll(() => remove(base));

const tsconfig = JSON.stringify({
  compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', verbatimModuleSyntax: true, noEmit: true },
  include: ['src'],
});

function project(name: string, files: Record<string, string>, kind: 'svelte' | 'vue' | 'react' | 'server' = 'svelte', root = base): string {
  const dir = join(root, name);
  const marker =
    kind === 'svelte'
      ? { 'svelte.config.js': 'export default {};\n' }
      : { 'package.json': JSON.stringify({ name, private: true, type: 'module', dependencies: { [kind === 'server' ? '@braceml/express' : kind]: '*' } }) };
  const defaults = { ...marker, 'tsconfig.json': tsconfig, '.gitignore': 'build\n' };
  for (const [file, text] of Object.entries({ ...defaults, ...files })) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

async function run(dir: string) {
  const lines: string[] = [];
  const code = await check(dir, { log: (line) => lines.push(line) });
  return { code, output: lines.join('\n') };
}

const card = [
  '<script lang="ts">',
  '  let { title }: { title: string } = $props();',
  '</script>',
  '',
  '<template lang="braceml">',
  "  h2 '{title}'",
  '</template>',
  '',
].join('\n');

describe('braceml check', () => {
  it('reports type errors at their place in the BraceML block', async () => {
    const dir = project('errors', {
      'src/Card.svelte': card,
      'src/App.svelte': [
        '<script lang="ts">',
        "  import Card from './Card.svelte';",
        '  let count = $state(0);',
        '</script>',
        '',
        '<template lang="braceml">',
        '  div {',
        "    p 'Clicked {cuont} times'",
        '    Card title={count}',
        '  }',
        '</template>',
        '',
      ].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'src', 'App.svelte')}:8:17\nError: Cannot find name 'cuont'`);
    expect(output).toContain(`${join(dir, 'src', 'App.svelte')}:9:10\nError: Type 'number' is not assignable to type 'string'`);
    expect(output).toContain('svelte-check found 2 errors and 0 warnings in 1 file');
    expect(readFileSync(join(dir, '.braceml-check', '.gitignore'), 'utf8')).toContain('*');
  }, 60_000);

  it('exits with 0 for a clean project and removes stale copies', async () => {
    const dir = project('clean', { 'src/Card.svelte': card });
    mkdirSync(join(dir, '.braceml-check', 'src'), { recursive: true });
    writeFileSync(join(dir, '.braceml-check', 'src', 'Gone.svelte'), '<p>{missing}</p>\n');
    const { code, output } = await run(dir);
    expect(code).toBe(0);
    expect(output).toContain('svelte-check found 0 errors and 0 warnings');
    expect(existsSync(join(dir, '.braceml-check', 'src', 'Gone.svelte'))).toBe(false);
  }, 60_000);

  it('reports a BraceML syntax error and still checks the script', async () => {
    const dir = project('syntax', {
      'src/Bad.svelte': ['<script lang="ts">', '  let n: number = "x";', '</script>', '', '<template lang="braceml">', '  p {', '</template>', ''].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toMatch(/Bad\.svelte:6:5\nError: Unclosed '\{' \(braceml\)/);
    expect(output).toContain(`Bad.svelte:2:7\nError: Type 'string' is not assignable to type 'number'`);
  }, 60_000);

  it('--allow-unknown-tags accepts a custom tag with no hyphen', async () => {
    const dir = project('unknown-tag', {
      'src/App.svelte': ['<template lang="braceml">', "  foo 'x'", '</template>', ''].join('\n'),
    });
    const without = await run(dir);
    expect(without.code).toBe(1);
    expect(without.output).toContain("Unknown element 'foo'");
    const lines: string[] = [];
    const code = await check(dir, { log: (line) => lines.push(line), allowUnknownTags: true });
    expect(lines.join('\n')).not.toContain('Unknown element');
    expect(code).toBe(0);
  }, 60_000);
});

describe('braceml check in a workspace', () => {
  const pkg = (name: string, extra: object = {}) => JSON.stringify({ name, private: true, type: 'module', ...extra });
  const app = (body: string) => [
    '<script lang="ts">',
    "  import { Card } from 'lib';",
    '</script>',
    '',
    '<template lang="braceml">',
    `  ${body}`,
    '</template>',
    '',
  ].join('\n');
  /** `ws/lib` with the given files, and `ws/app` that imports it through a junction in its node_modules */
  function workspace(name: string, files: Record<string, string>, appBody = 'Card title={1}') {
    const lib = project(`${name}/lib`, {
      'package.json': pkg('lib', { exports: { '.': './src/index.ts' } }),
      'src/index.ts': "export { default as Card } from './Card.svelte';\n",
      ...files,
    });
    const dir = project(`${name}/app`, { 'package.json': pkg('app', { dependencies: { lib: '*' } }), 'src/App.svelte': app(appBody) });
    mkdirSync(join(dir, 'node_modules'), { recursive: true });
    symlinkSync(lib, join(dir, 'node_modules', 'lib'), 'junction');
    return { lib, dir };
  }

  it('reads a linked package that has BraceML templates as compiled', async () => {
    const { lib, dir } = workspace('ws1', { 'src/Card.svelte': card });
    const { code, output } = await run(dir);
    expect(output).not.toContain('Expected token');
    expect(output).not.toContain('no default export');
    expect(output).toContain(`${join(dir, 'src', 'App.svelte')}:6:8\nError: Type 'number' is not assignable to type 'string'`);
    expect(output).toContain('svelte-check found 1 error and 0 warnings in 1 file');
    expect(code).toBe(1);
    expect(existsSync(join(lib, '.braceml-check', 'src', 'Card.svelte'))).toBe(true);
  }, 60_000);

  it('reports a BraceML error in a linked package at its own file', async () => {
    const bad = ['<script lang="ts">', '  let { title }: { title: string } = $props();', '</script>', '', '<template lang="braceml">', '  p {', '</template>', ''].join('\n');
    const { lib, dir } = workspace('ws2', { 'src/Card.svelte': bad }, 'Card title="x"');
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(lib, 'src', 'Card.svelte')}:6:5\nError: Unclosed '{' (braceml)`);
    expect(output).not.toContain('Expected token');
  }, 60_000);

  it('leaves a linked package with no BraceML templates alone', async () => {
    const { lib, dir } = workspace('ws3', { 'src/Card.svelte': '<script lang="ts">\n  let { title }: { title: string } = $props();\n</script>\n\n<h2>{title}</h2>\n' }, 'Card title="x"');
    const { code } = await run(dir);
    expect(code).toBe(0);
    expect(existsSync(join(lib, '.braceml-check'))).toBe(false);
  }, 60_000);

  it('can run again, and keeps the linked package when it replaces the link', async () => {
    const { lib, dir } = workspace('ws4', { 'src/Card.svelte': card }, 'Card title="x"');
    expect((await run(dir)).code).toBe(0);
    expect((await run(dir)).code).toBe(0);
    expect(existsSync(join(lib, '.braceml-check', 'src'))).toBe(true);
    expect(existsSync(join(lib, 'src', 'Card.svelte'))).toBe(true);
  }, 120_000);
});

describe('braceml check and vitest', () => {
  const files = (deps: object) => ({ 'package.json': JSON.stringify({ name: 'v', private: true, type: 'module', devDependencies: deps }), 'src/a.ts': 'export const a = 1;\n', 'src/a.test.ts': 'export {};\n' });

  it('says once that vitest runs the copied tests too', async () => {
    const dir = project('vitest-note', files({ vitest: '*' }));
    const first = await run(dir);
    expect(first.output).toContain("'**/.braceml-check/**'");
    expect(first.output).toContain('configDefaults.exclude');
    expect((await run(dir)).output).not.toContain('.braceml-check/**');
  }, 120_000);

  it('says nothing without vitest or without tests', async () => {
    expect((await run(project('vitest-none', files({})))).output).not.toContain('.braceml-check/**');
    const { 'src/a.test.ts': _, ...noTests } = files({ vitest: '*' });
    expect((await run(project('vitest-no-tests', noTests))).output).not.toContain('.braceml-check/**');
  }, 120_000);
});

describe('braceml check in a Vue project', () => {
  const item = [
    '<script setup lang="ts">',
    'defineProps<{ title: string }>();',
    '</script>',
    '',
    '<template lang="braceml">',
    "  h2 '{title}'",
    '</template>',
    '',
  ].join('\n');

  it('runs vue-tsc and reports type errors at their place in the BraceML block', async () => {
    const dir = project(
      'vue-errors',
      {
        'src/Item.vue': item,
        'src/App.vue': [
          '<script setup lang="ts">',
          "import { ref } from 'vue';",
          "import Item from './Item.vue';",
          'const count = ref(0);',
          '</script>',
          '',
          '<template lang="braceml">',
          '  div {',
          "    p 'Clicked {cuont} times'",
          '    Item title={count}',
          '  }',
          '</template>',
          '',
        ].join('\n'),
      },
      'vue',
    );
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'src', 'App.vue')}:9:17\nError: Property 'cuont' does not exist`);
    expect(output).toContain(`${join(dir, 'src', 'App.vue')}:10:10\nError: Type 'number' is not assignable to type 'string'`);
    expect(output).toContain('vue-tsc found 2 errors and 0 warnings in 1 file');
  }, 60_000);

  it('exits with 0 for a clean Vue project', async () => {
    const dir = project('vue-clean', { 'src/Item.vue': item }, 'vue');
    const { code, output } = await run(dir);
    expect(code).toBe(0);
    expect(output).toContain('vue-tsc found 0 errors and 0 warnings');
  }, 60_000);

  it('type-checks the empty test of each…else for every kind of collection', async () => {
    const collections = ['list', 'set', 'map', 'record', 'count', 'maybe'];
    const dir = project(
      'vue-each-else',
      {
        'src/App.vue': [
          '<script setup lang="ts">',
          'const list: string[] = [];',
          'const set = new Set<string>();',
          'const map = new Map<string, number>();',
          'const record: Record<string, number> = {};',
          'const count: number = 0;',
          'const maybe = undefined as string[] | undefined;',
          '</script>',
          '',
          '<template lang="braceml">',
          '  div {',
          ...collections.flatMap((name) => [`    each ${name} as x {`, "      p '{x}'", '    } else {', "      p 'none'", '    }']),
          '  }',
          '</template>',
          '',
        ].join('\n'),
      },
      'vue',
    );
    const { code, output } = await run(dir);
    expect(output).toContain('vue-tsc found 0 errors and 0 warnings');
    expect(code).toBe(0);
  }, 60_000);

  // audit 12-20 WP9 follow-up: the walked collection of each…else typed the items as unknown, so `u.name` was TS18046
  it('keeps the type of the items of each…else, so that a property of an item type-checks', async () => {
    const dir = project(
      'vue-each-else-types',
      {
        'src/App.vue': [
          '<script setup lang="ts">',
          'interface User { name: string }',
          'const users: User[] = [];',
          'const names = new Set<string>();',
          'const maybe = undefined as User[] | undefined;',
          '</script>',
          '',
          '<template lang="braceml">',
          '  ul {',
          '    each users as u (u.name) {',
          "      li '{u.name.toUpperCase()}'",
          '    } else {',
          "      li 'none'",
          '    }',
          '    each maybe as m {',
          "      li '{m.name}'",
          '    } else {',
          "      li 'none'",
          '    }',
          '    each names as n {',
          "      li '{n.toUpperCase()}'",
          '    } else {',
          "      li 'none'",
          '    }',
          '  }',
          '</template>',
          '',
        ].join('\n'),
      },
      'vue',
    );
    const { code, output } = await run(dir);
    expect(output).not.toMatch(/ts18046/i);
    expect(output).toContain('vue-tsc found 0 errors and 0 warnings');
    expect(code).toBe(0);
  }, 60_000);

  it('reads a tsconfig.json with comments and trailing commas', async () => {
    const commented = tsconfig.replace('{', '{\n  /* written by a template */\n').replace(/\}$/, ',\n}');
    const dir = project('vue-jsonc', { 'src/Item.vue': item, 'tsconfig.json': commented }, 'vue');
    const { code, output } = await run(dir);
    expect(output).not.toContain('Unexpected token');
    expect(code).toBe(0);
  }, 60_000);
});

describe('the copy of the project', () => {
  it('skips build output only at the root', () => {
    const dir = project('nested-build', { 'build/out.js': 'x', 'src/routes/build/page.ts': 'export {};\n', 'src/lib/dist/x.ts': 'export {};\n' });
    const changed = new Mirror(dir, 'svelte').sync();
    expect(changed).toContain(join('src', 'routes', 'build', 'page.ts'));
    expect(changed).toContain(join('src', 'lib', 'dist', 'x.ts'));
    expect(changed).not.toContain(join('build', 'out.js'));
  });

  it('copies again only the files that changed', () => {
    const dir = project('resync', { 'src/a.ts': 'export const a = 1;\n', 'src/Card.svelte': card });
    expect(new Mirror(dir, 'svelte').sync()).toContain(join('src', 'a.ts'));
    const mirror = new Mirror(dir, 'svelte');
    expect(mirror.sync()).toEqual([]);
    // a compiled file is still known after a sync that didn't change it
    expect(mirror.files.get(join('src', 'Card.svelte'))?.segments).toBeTruthy();
    writeFileSync(join(dir, 'src', 'a.ts'), 'export const a = 22;\n');
    expect(mirror.sync()).toEqual([join('src', 'a.ts')]);
    expect(readFileSync(join(dir, '.braceml-check', 'src', 'a.ts'), 'utf8')).toBe('export const a = 22;\n');
  });
});

describe('the copy of a project with a broken template', () => {
  const T = '<template lang="braceml">';
  const bad = `<script lang="ts">\n  let n = 1;\n</script>\n${T}\n  // see </template>\n  p {\n</template>\n`;

  it('blanks the whole block, though a </template> sits in a comment of it', () => {
    const dir = project('blank', { 'src/Bad.svelte': bad });
    new Mirror(dir, 'svelte').sync();
    expect(readFileSync(join(dir, '.braceml-check', 'src', 'Bad.svelte'), 'utf8')).toBe('<script lang="ts">\n  let n = 1;\n</script>\n\n\n\n\n');
  });

  it('reports the error of the block at its line', () => {
    const dir = project('blank-error', { 'src/Bad.svelte': bad });
    const mirror = new Mirror(dir, 'svelte');
    mirror.sync();
    const errors = [...mirror.compileErrors.values()].map((e) => e.message);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Unclosed '\{'.*Bad\.svelte:6:5/);
  });
});

describe('the copy of a project with a template that may not do what it says', () => {
  const T = '<template lang="braceml">';
  const page = (body: string) => `<script lang="ts">\n  let n = 1;\n</script>\n${T}\n  ${body}\n</template>\n`;

  it('passes the warnings of a template that compiles to `warn`, with the file and position', () => {
    const dir = project('warn', { 'src/A.svelte': page('p Hello'), 'src/B.svelte': page("p 'Hello'") });
    const messages: string[] = [];
    const mirror = new Mirror(dir, 'svelte', undefined, false, false, false, [], (message) => messages.push(message));
    mirror.sync();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('Text must be quoted');
    expect(messages[0]).toContain(`${join(dir, 'src', 'A.svelte')}:5:5`);
    expect(mirror.compileErrors.size).toBe(0);
  });

  it('warns once for a server view that is compiled again, as when another view comes or goes', () => {
    const dir = project('warn-server', { 'views/a.braceml': 'p Hello\n', 'views/b.braceml': "p 'b'\n" }, 'server');
    const messages: string[] = [];
    const mirror = new Mirror(dir, 'server', undefined, false, false, false, [], (message) => messages.push(message));
    mirror.sync();
    expect(messages).toHaveLength(1);
    // what Mirror.watch does for the views when one is added or removed
    for (const copy of mirror.files.values()) copy.source = '\0';
    mirror.sync();
    expect(messages).toHaveLength(1);
    writeFileSync(join(dir, 'views', 'a.braceml'), 'p Hello world\n');
    mirror.update(join('views', 'a.braceml'));
    expect(messages).toHaveLength(2);
  });

  it('warns once for a file that did not change', () => {
    const dir = project('warn-once', { 'src/A.svelte': page('p Hello') });
    const messages: string[] = [];
    const mirror = new Mirror(dir, 'svelte', undefined, false, false, false, [], (message) => messages.push(message));
    mirror.sync();
    mirror.sync();
    expect(messages).toHaveLength(1);
  });
});

describe('the copy of the project: watching and paths', () => {
  it('copies the files of a folder that appears or moves in as a whole', () => {
    const dir = project('watch-folder', { 'src/a.ts': 'export const a = 1;\n' });
    const mirror = new Mirror(dir, 'svelte');
    mirror.sync();
    // a watcher can report only the folder, not the files in it
    mkdirSync(join(dir, 'src', 'lib', 'deep'), { recursive: true });
    writeFileSync(join(dir, 'src', 'lib', 'b.ts'), 'export const b = 1;\n');
    writeFileSync(join(dir, 'src', 'lib', 'deep', 'c.ts'), 'export const c = 1;\n');
    expect(mirror.update(join('src', 'lib'))).toBe(true);
    expect(existsSync(join(dir, '.braceml-check', 'src', 'lib', 'b.ts'))).toBe(true);
    expect(existsSync(join(dir, '.braceml-check', 'src', 'lib', 'deep', 'c.ts'))).toBe(true);
    // and the files of a folder that goes away
    rmSync(join(dir, 'src', 'lib'), { recursive: true, force: true });
    expect(mirror.update(join('src', 'lib'))).toBe(true);
    expect(existsSync(join(dir, '.braceml-check', 'src', 'lib'))).toBe(false);
    expect(mirror.update(join('src', 'never-was.ts'))).toBe(true);
  });

  it('does not copy the output of braceml copy-jsx', () => {
    const dir = project('skip-braceml', { '.braceml/extract/x.ts': 'export {};\n', 'src/a.ts': 'export {};\n' });
    const changed = new Mirror(dir, 'svelte').sync();
    expect(changed).toContain(join('src', 'a.ts'));
    expect(changed).not.toContain(join('.braceml', 'extract', 'x.ts'));
  });

  it('names a file outside the copy by its own path', () => {
    const dir = project('locate-outside', { 'src/a.ts': 'export {};\n' });
    const mirror = new Mirror(dir, 'svelte');
    expect(mirror.locate(join('..', 'src', 'a.ts'), 0, 0).rel).toBe(join(dir, 'src', 'a.ts'));
    expect(mirror.locate(join(dir, '..', 'elsewhere', 'x.ts'), 4, 2)).toEqual({ rel: join(base, 'elsewhere', 'x.ts'), line: 5, column: 3 });
    expect(mirror.locate(join('src', 'a.ts'), 0, 0).rel).toBe(join('src', 'a.ts'));
  });
});

describe('braceml check in an Angular project', () => {
  // inside the Angular example, so the project resolves @angular/* from its node_modules
  const ngBase = fileURLToPath(new URL('../examples/todo-angular/.check-tmp/', import.meta.url));
  afterAll(() => remove(ngBase));

  function ngProject(name: string, template: string): string {
    const dir = join(ngBase, name);
    const files: Record<string, string> = {
      'angular.json': JSON.stringify({ projects: { app: { architect: { build: { options: { tsConfig: 'tsconfig.json' } } } } } }),
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, target: 'ES2022', module: 'preserve', moduleResolution: 'bundler', skipLibCheck: true },
        angularCompilerOptions: { strictTemplates: true },
        files: ['src/main.ts'],
      }),
      'src/main.ts': "import { AppComponent } from './app.component';\nexport { AppComponent };\n",
      'src/app.component.ts': [
        "import { Component, Input } from '@angular/core';",
        '',
        "@Component({ selector: 'app-title', template: '<h2>{{ text }}</h2>' })",
        'export class TitleComponent {',
        '  @Input({ required: true }) text!: string;',
        '}',
        '',
        "@Component({ selector: 'app-root', templateUrl: './app.component.html', imports: [TitleComponent] })",
        'export class AppComponent {',
        '  count = 0;',
        '}',
        '',
      ].join('\n'),
      'src/app.component.braceml': template,
    };
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    return dir;
  }

  it('builds the templates, runs ngc and reports errors at the .braceml source', async () => {
    const dir = ngProject('errors', ["div {", "  p 'Clicked {cuont} times'", '  app-title text={count}', '}', ''].join('\n'));
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'src', 'app.component.braceml')}:2:15\nError: Property 'cuont' does not exist`);
    expect(output).toContain(`${join(dir, 'src', 'app.component.braceml')}:3:13\nError: Type 'number' is not assignable to type 'string'`);
    expect(output).toContain('ngc found 2 errors and 0 warnings in 1 file');
    expect(existsSync(join(dir, 'src', 'app.component.html'))).toBe(true);
  }, 60_000);

  it('prints what ngc says when it fails without a diagnostic', async () => {
    const dir = ngProject('no-diagnostic', "app-title text={'n: ' + count}\n");
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022' }, files: ['src/missing.ts'] }));
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain('TS6053');
  }, 60_000);

  it('--allow-unknown-tags passes a custom tag on to ngc, which then judges it', async () => {
    const template = "foo 'x'\n";
    const without = await run(ngProject('unknown-tag', template));
    expect(without.output).toContain("Unknown element 'foo'");
    const lines: string[] = [];
    await check(ngProject('unknown-tag-allowed', template), { log: (line) => lines.push(line), allowUnknownTags: true });
    expect(lines.join('\n')).not.toContain('Unknown element');
    expect(lines.join('\n')).toContain("'foo' is not a known element");
  }, 60_000);

  it('exits with 0 for a clean project and reports BraceML syntax errors', async () => {
    const clean = await run(ngProject('clean', "app-title text={'n: ' + count}\n"));
    expect(clean.code).toBe(0);
    expect(clean.output).toContain('ngc found 0 errors and 0 warnings');
    const broken = await run(ngProject('broken', 'div {\n'));
    expect(broken.code).toBe(1);
    expect(broken.output).toMatch(/app\.component\.braceml:1:5\nError: Unclosed '\{' \(braceml\)/);
  }, 60_000);
});

describe('braceml check in a React project', () => {
  // TypeScript 6 reports `baseUrl` as deprecated (TS5101) unless this says it is on purpose; TypeScript 5 rejects the value
  const tsMajor = Number(createRequire(import.meta.url)('typescript').version.split('.')[0]);
  const config = (extra: object = {}) =>
    JSON.stringify({
      compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', jsx: 'react-jsx', noEmit: true, ...('baseUrl' in extra && tsMajor >= 6 ? { ignoreDeprecations: '6.0' } : {}), ...extra },
      include: ['src'],
    });
  // the project's own @braceml/react, as far as the types go
  const runtime = {
    'node_modules/@braceml/react/package.json': JSON.stringify({ name: '@braceml/react', types: './index.d.ts' }),
    'node_modules/@braceml/react/index.d.ts': [
      'export declare function braceml(strings: TemplateStringsArray): any;',
      'export declare function Await(props: any): any;',
      'export declare function cx(...values: unknown[]): string;',
      '',
    ].join('\n'),
  };
  const app = (...body: string[]) =>
    ["import { braceml } from '@braceml/react';", '', 'export function App({ title }: { title: string }) {', '  return braceml`', ...body, '  `;', '}', ''].join('\n');
  const react = (name: string, files: Record<string, string>) => project(name, { ...runtime, 'tsconfig.json': config(), ...files }, 'react');

  it('reports type errors at their place in the template', async () => {
    const { code, output } = await run(react('react-errors', { 'src/App.tsx': app("    h1 '{titel}'") }));
    expect(code).toBe(1);
    expect(output).toContain('App.tsx:5:10');
    expect(output).toContain("Cannot find name 'titel'");
  }, 60_000);

  it('counts a name used only in a template as used', async () => {
    const dir = react('react-used', {
      'tsconfig.json': config({ noUnusedLocals: true }),
      'src/format.ts': 'export const upper = (value: string) => value.toUpperCase();\n',
      'src/App.tsx': "import { upper } from './format';\n" + app("    h1 '{upper(title)}'"),
    });
    const { code, output } = await run(dir);
    expect(output).not.toContain('Error');
    expect(code).toBe(0);
  }, 60_000);

  it('reports unused names with the unused option, also in referenced configs', async () => {
    const dir = react('react-unused', {
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }),
      'tsconfig.app.json': config(),
      'src/App.tsx': 'const nobody = 1;\n' + app("    h1 '{title}'"),
    });
    expect((await run(dir)).code).toBe(0);
    const lines: string[] = [];
    expect(await check(dir, { unused: true, log: (line) => lines.push(line) })).toBe(1);
    expect(lines.join('\n')).toContain("'nobody' is declared but its value is never read");
  }, 60_000);

  // the copy is one folder deeper than the project
  it('follows an import that leaves the project, as in a monorepo', async () => {
    mkdirSync(join(base, 'shared-source'), { recursive: true });
    writeFileSync(join(base, 'shared-source', 'size.ts'), 'export const size = 1;\n');
    const dir = react('react-outside', {
      'src/App.tsx': ["import { size } from '../../shared-source/size';", app("    h1 '{title} {size}'")].join('\n'),
      // a file that is copied as it is, with the other ways to name a module
      'src/other.ts': [
        "export * from '../../shared-source/size';",
        "export const later = () => import('../../shared-source/size');",
        "export type Size = typeof import('../../shared-source/size').size;",
        '',
      ].join('\n'),
    });
    const first = await run(dir);
    expect(first.output).not.toContain('Error');
    expect(first.code).toBe(0);
    // an import that stays inside the project is left as written
    expect(readFileSync(join(dir, '.braceml-check', 'src', 'App.tsx'), 'utf8')).toContain("'../../../shared-source/size'");
    expect((await run(dir)).code).toBe(0);
  }, 60_000);

  it('follows what a tsconfig points at outside the project, as in a monorepo', async () => {
    const dir = react('react-mono/app', {
      'tsconfig.json': JSON.stringify({ extends: '../tsconfig.base.json', include: ['src', '../env.d.ts'], references: [{ path: '../lib' }] }),
      'src/App.tsx': app("    h1 '{titel}{version}'"),
    });
    const outside = {
      'tsconfig.base.json': config(),
      'env.d.ts': 'declare const version: string;\n',
      'lib/tsconfig.json': JSON.stringify({ compilerOptions: { composite: true, outDir: 'build' }, include: ['index.ts'] }),
      'lib/index.ts': 'export const one = 1;\n',
    };
    for (const [file, text] of Object.entries(outside)) {
      mkdirSync(join(dir, '..', file, '..'), { recursive: true });
      writeFileSync(join(dir, '..', file), text);
    }
    const { output } = await run(dir);
    expect(output).not.toContain('TS5083');
    expect(output).not.toContain("'version'");
    expect(output).toContain("Cannot find name 'titel'");
    expect(output).toContain('tsc found 1 error');
  }, 60_000);

  // the copy has no node_modules of its own
  it('resolves an import of node_modules/… through baseUrl', async () => {
    const dir = react('react-baseurl', {
      'tsconfig.json': config({ baseUrl: '.' }),
      'node_modules/dep/index.d.ts': 'export declare const one: string;\n',
      'src/App.tsx': "import { one } from 'node_modules/dep';\n" + app("    h1 '{one}{title}'"),
    });
    const { code, output } = await run(dir);
    expect(output).not.toContain('Error');
    expect(code).toBe(0);
  }, 60_000);

  it('names a tsconfig.json that is not JSON', async () => {
    const dir = react('react-bad-tsconfig', { 'tsconfig.json': '{ "compilerOptions": ', 'src/App.tsx': app("    h1 '{title}'") });
    await expect(check(dir, { log: () => {} })).rejects.toThrow(/tsconfig\.json/);
  }, 60_000);

  it('follows a paths alias that leaves the project, with a baseUrl', async () => {
    mkdirSync(join(base, 'shared-alias'), { recursive: true });
    writeFileSync(join(base, 'shared-alias', 'size.ts'), 'export const size = 1;\n');
    const dir = react('react-alias', {
      'tsconfig.json': config({ baseUrl: '.', paths: { '@shared/*': ['../shared-alias/*'] } }),
      'src/App.tsx': ["import { size } from '@shared/size';", app("    h1 '{title} {size}'")].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(output).not.toContain('Error');
    expect(code).toBe(0);
  }, 60_000);

  it('reports an error in a file outside the project at that file', async () => {
    mkdirSync(join(base, 'shared-broken'), { recursive: true });
    writeFileSync(join(base, 'shared-broken', 'bad.ts'), 'export const bad: number = "x";\n');
    const dir = react('react-outside-error', {
      'src/App.tsx': ["import { bad } from '../../shared-broken/bad';", app("    h1 '{title} {bad}'")].join('\n'),
    });
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(base, 'shared-broken', 'bad.ts')}:1:14\nError: Type 'string' is not assignable to type 'number'`);
  }, 60_000);

  it('honours @ts-expect-error inside an attribute value', async () => {
    const box = 'const Box = (_: { style: { good?: number } }) => null;\n';
    const style = (...above: string[]) => box + app('    Box style={{', ...above, '      bad: 1,', '    }}');
    const without = await run(react('react-directive-off', { 'src/App.tsx': style() }));
    expect(without.output).toContain("'bad' does not exist");
    const { code, output } = await run(react('react-directive', { 'src/App.tsx': style('      // @ts-expect-error') }));
    expect(output).not.toContain('Error');
    expect(code).toBe(0);
  }, 60_000);

  // 29.2 step 10: a directive in a group, or a child before an element, is a comment on the line above the same code
  it('honours @ts-expect-error above an attribute in a group, and above an element', async () => {
    const box = 'const Box = (_: { a: number; b?: number }) => null;\n';
    const group = (...body: string[]) => box + app('    Box(', ...body, '    )');
    const without = await run(react('react-group-off', { 'src/App.tsx': group('      a="x"', '      b={1}') }));
    expect(without.code).toBe(1);
    expect(without.output).toContain("Type 'string' is not assignable to type 'number'");
    const above = await run(react('react-group', { 'src/App.tsx': group('      // @ts-expect-error', '      a="x"', '      b={1}') }));
    expect(above.output).not.toContain('Error');
    expect(above.code).toBe(0);
    // a block comment is the same directive
    const block = await run(react('react-group-block', { 'src/App.tsx': group('      /* @ts-expect-error */', '      a="x"') }));
    expect(block.code).toBe(0);
    // above another attribute it covers a line with no error: the directive is unused, and the error stays
    const drift = await run(react('react-group-drift', { 'src/App.tsx': group('      a="x"', '      // @ts-expect-error', '      b={1}') }));
    expect(drift.code).toBe(1);
    expect(drift.output).toContain("Unused '@ts-expect-error' directive");
    // reported at the directive, in the template: line 6 is `Box(`, 7 is `a="x"`, 8 is the directive
    expect(drift.output).toContain('App.tsx:8:');
    expect(drift.output).toContain("Type 'string' is not assignable to type 'number'");
    const child = await run(
      react('react-child', { 'src/App.tsx': box + app('    div {', '      /* @ts-expect-error */', '      Box a="x"', '    }') }),
    );
    expect(child.output).not.toContain('Error');
    expect(child.code).toBe(0);
  }, 90_000);

  // what migrate writes (or leaves) must report the errors the JSX did: a directive covers its line, and only its line
  describe('with a directive that migrate converts or leaves', () => {
    const header = 'type P = { a?: number; b?: number; children?: any; title?: any };\nconst Box = (_: P) => null;\ndeclare const bad: { x: number };\n';
    const source = (jsx: string) => `${header}export function App() {\n  return (\n    ${jsx}\n  );\n}\n`;
    const errors = (output: string) => [...output.matchAll(/^Error: (.*)$/gm)].map((m) => m[1]);
    /** the file as `migrate` leaves it: converted when it compiles back to the same code, as it was otherwise */
    const migrated = (src: string) => {
      const result = reactToBraceml(src, { filename: 'App.tsx' })!;
      const same = result.converted > 0 && sameReactCode(src, transformBraceML(result.code, 'App.tsx')!.code, 'App.tsx');
      return { code: same ? result.code : src, converted: same };
    };
    const name = (jsx: string) => `react-dir-${[...jsx].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
    async function compare(jsx: string) {
      const src = source(jsx);
      const before = await run(react(name(jsx) + '-a', { 'src/App.tsx': src }));
      const after = migrated(src);
      const now = await run(react(name(jsx) + '-b', { 'src/App.tsx': after.code }));
      return { before: errors(before.output), now: errors(now.output), converted: after.converted };
    }
    const hidden = "Property 'y' does not exist on type '{ x: number; }'. (ts2339)";

    it('keeps the error in a child of the element with the directive above its attribute', async () => {
      const r = await compare('<Box\n      // @ts-ignore\n      a={1}\n    >\n      {bad.y}\n    </Box>');
      expect(r.before).toEqual([hidden]);
      expect(r.now).toEqual([hidden]);
      const text = await compare("<Box\n      // @ts-expect-error\n      a={'x'}\n    >\n      {bad.y}\n    </Box>");
      expect(text.before).toEqual([hidden]);
      expect(text.now).toEqual([hidden]);
    }, 90_000);

    it('keeps the error in the child of an element that a comment child is above', async () => {
      const r = await compare('<div>\n      {/* @ts-ignore */}\n      <Box a={1}>\n        {bad.y}\n      </Box>\n    </div>');
      expect(r.before).toEqual([hidden]);
      expect(r.now).toEqual([hidden]);
    }, 90_000);

    it('keeps the error in a template literal over lines, which is one line in a template', async () => {
      const r = await compare('<Box\n      // @ts-ignore\n      title={`a ${\n        bad.y\n      }`}\n      b={2}\n    />');
      expect(r.before).toEqual([hidden]);
      expect(r.now).toEqual([hidden]);
    }, 90_000);

    it('converts a directive above an attribute or an element with elements in it, where it still covers its line', async () => {
      for (const jsx of [
        '<Box\n      // @ts-expect-error\n      a="x"\n    >\n      <Box b={1} />\n    </Box>',
        '<div>\n      {/* @ts-expect-error */}\n      <Box a="x">\n        <Box b={1} />\n      </Box>\n    </div>',
        '<Box\n      // @ts-expect-error\n      a="x"\n      b={bad.x}\n    />',
      ]) {
        const r = await compare(jsx);
        expect({ jsx, converted: r.converted, before: r.before, now: r.now }).toEqual({ jsx, converted: true, before: [], now: [] });
      }
    }, 120_000);
  });

  it('checks the type arguments of a component', async () => {
    const list = 'function List<T>(_: { items: T[] }) {\n  return null;\n}\n';
    const source = (type: string) => list + app(`    List<${type}> items={[title]}`);
    const good = await run(react('react-types', { 'src/App.tsx': source('string') }));
    expect(good.output).not.toContain('Error');
    expect(good.code).toBe(0);
    const bad = await run(react('react-types-wrong', { 'src/App.tsx': source('number') }));
    expect(bad.code).toBe(1);
    expect(bad.output).toContain("Type 'string' is not assignable to type 'number'");
    expect(bad.output).toContain('App.tsx:8:');
  }, 60_000);

  it('types the items of an each over a union of arrays or an any', async () => {
    const types = ['type A = { a: string };', 'type B = { b: string };', 'declare const union: A[] | B[];', 'declare const loose: any;', ''].join('\n');
    const source = (...blocks: string[]) => types + app('    ul {', ...blocks.map((block) => `      ${block}`), '    }');
    const good = await run(react('react-each', { 'src/App.tsx': source("each union as item { li 'x' }", "each loose as item { li '{item.name}' }") }));
    expect(good.output).not.toContain('Error');
    expect(good.code).toBe(0);
    // the items are still checked
    const bad = await run(react('react-each-wrong', { 'src/App.tsx': source("each loose as item { li '{missing}' }") }));
    expect(bad.code).toBe(1);
    expect(bad.output).toContain("Cannot find name 'missing'");
  }, 60_000);

  it('reports a template that does not compile', async () => {
    const { code, output } = await run(react('react-broken', { 'src/App.tsx': app('    h1 {oops}') }));
    expect(code).toBe(1);
    expect(output).toContain('App.tsx:5');
    expect(output).toContain('(braceml)');
  }, 60_000);
});

describe('braceml check in a server project', () => {
  const types = 'export interface Item { id: number; name: string }\n';
  const card = [
    "@props title as string,",
    "       items as import('../types').Item[] = [],",
    "       count? as number",
    "article {",
    "  h2 '{title}'",
    "  each items as item {",
    "    p '{item.name} {item.nme}'",
    "  }",
    "  p '{items.lenght}'",
    "}",
    "",
  ].join('\n');
  const home = ["div {", "  Card title='A' count={'3'}", "  Card count={1}", "  Card title='ok'", "}", ""].join('\n');

  it('is a project that depends on @braceml/express, unless a framework does too', () => {
    expect(projectKind(project('kind-server', {}, 'server'))).toBe('server');
    const both = join(base, 'kind-both');
    mkdirSync(both, { recursive: true });
    writeFileSync(join(both, 'package.json'), JSON.stringify({ dependencies: { '@braceml/express': '*', react: '*' } }));
    expect(projectKind(both)).toBe('react');
    writeFileSync(join(both, 'package.json'), JSON.stringify({ dependencies: { '@braceml/html': '*' } }));
    expect(projectKind(both)).toBe('server');
    writeFileSync(join(both, 'package.json'), JSON.stringify({ dependencies: { '@braceml/eleventy': '*' } }));
    expect(projectKind(both)).toBe('server');
  });

  it('reports type errors at their place in the .braceml file, and a call that does not fit the props', async () => {
    const dir = project('server-errors', { 'types.ts': types, 'views/Card.braceml': card, 'views/home.braceml': home }, 'server');
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    const at = (file: string, source: string, text: string, plus = 0) => {
      const { line, column } = positionAt(source, source.indexOf(text) + plus);
      return `${join(dir, 'views', file)}:${line}:${column}`;
    };
    expect(output).toContain(`${at('Card.braceml', card, 'item.nme', 5)}\nError: Property 'nme' does not exist on type 'Item'. Did you mean 'name'? (ts2551)`);
    expect(output).toContain(`${at('Card.braceml', card, 'items.lenght', 6)}\nError: Property 'lenght' does not exist on type 'Item[]'. Did you mean 'length'? (ts2551)`);
    expect(output).toContain(`${at('home.braceml', home, 'count={\'3\'}')}\nError: Type 'string' is not assignable to type 'number'. (ts2322)`);
    expect(output).toContain(`${at('home.braceml', home, 'Card count')}\nError: Property 'title' is missing in type '{ count: number; }' but required in type 'CardProps'. (ts2741)`);
    expect(output).toContain('tsc found 4 errors');
    expect(readFileSync(join(dir, '.braceml-check', '.gitignore'), 'utf8')).toContain('*');
  }, 60_000);

  it('exits with 0 for a clean project', async () => {
    const dir = project('server-clean', { 'views/Card.braceml': "@props title as string\np '{title}'\n", 'views/home.braceml': "Card title='x'\nLayout title='t' {\n  p 'in'\n}\n", 'views/Layout.braceml': "@props title as string\nmain {\n  h1 '{title}'\n  @render children()\n}\n" }, 'server');
    const { code, output } = await run(dir);
    expect(output).toContain('tsc found 0 errors');
    expect(code).toBe(0);
  }, 60_000);

  it('reports a BraceML syntax error, and checks the other views', async () => {
    const dir = project('server-syntax', { 'views/Bad.braceml': 'p {\n', 'views/Card.braceml': "@props title as string\np '{title.lenght}'\n", 'views/home.braceml': "Bad\nCard title='x'\n" }, 'server');
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toMatch(/Bad\.braceml:1:3\nError: Unclosed '\{' \(braceml\)/);
    expect(output).toContain("Property 'lenght' does not exist on type 'string'");
    expect(output).not.toContain('home.braceml');
    // a view that doesn't compile is still imported by the views that use it, so that they need no new compile when it is fixed
    expect(readFileSync(join(dir, '.braceml-check', 'views', 'home.braceml.ts'), 'utf8')).toContain('./Bad.braceml.js');
  }, 60_000);

  it('reads an Eleventy page with front matter, and finds components in _includes of the input folder', async () => {
    const dir = project(
      'server-eleventy',
      {
        'package.json': JSON.stringify({ name: 'eleventy', private: true, type: 'module', dependencies: { '@braceml/eleventy': '*' } }),
        'eleventy.config.js': "export default function () {}\nexport const config = { dir: { input: 'src' } };\n",
        'src/_includes/Badge.braceml': "@props label as string\nb '{label}'\n",
        'src/index.braceml': "---\ntitle: Posts\nlayout: base.braceml\n---\nh1 '{title}'\nBadge label={1}\n",
      },
      'server',
    );
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'src', 'index.braceml')}:6:7\nError: Type 'number' is not assignable to type 'string'.`);
    expect(output).toContain('tsc found 1 error');
  }, 60_000);

  it('exits with 0 when there are no views', async () => {
    const { code, output } = await run(project('server-no-views', { 'src/index.ts': 'export const x = 1;\n' }, 'server'));
    expect(output).not.toContain('TS18003');
    expect(code).toBe(0);
  }, 60_000);

  it('keeps checking the views whatever the project config excludes or lists', async () => {
    const dir = project(
      'server-exclude',
      {
        'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler' }, files: ['src/a.ts'], exclude: ['views'] }),
        'src/a.ts': 'export const a: number = "x";\n',
        'views/Card.braceml': "@props title as string\np '{title.lenght}'\n",
      },
      'server',
    );
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain("Property 'lenght' does not exist on type 'string'");
    expect(output).not.toContain('a.ts');
  }, 60_000);

  it('--components says where the components are', async () => {
    const files = { 'partials/Badge.braceml': "@props label as string\nb '{label}'\n", 'views/home.braceml': "Badge label={1}\n" };
    const dir = project('server-components', files, 'server');
    // views/ has no Badge, so the call is not checked
    expect((await run(dir)).code).toBe(0);
    const lines: string[] = [];
    const code = await check(dir, { components: [join(dir, 'partials')], log: (line) => lines.push(line) });
    expect(code).toBe(1);
    expect(lines.join('\n')).toContain(`${join(dir, 'views', 'home.braceml')}:1:7\nError: Type 'number' is not assignable to type 'string'.`);
  }, 60_000);

  it('without a views folder, finds the components next to the file', async () => {
    const dir = project('server-next', { 'pages/Badge.braceml': "@props label as string\nb '{label}'\n", 'pages/home.braceml': "Badge label={1}\n" }, 'server');
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain(`${join(dir, 'pages', 'home.braceml')}:1:7\nError: Type 'number' is not assignable to type 'string'.`);
  }, 60_000);

  it('follows an import() that leaves the project', async () => {
    mkdirSync(join(base, 'server-shared'), { recursive: true });
    writeFileSync(join(base, 'server-shared', 'item.ts'), 'export interface Item { name: string }\n');
    const dir = project('server-outside', { 'views/Card.braceml': "@props item as import('../../server-shared/item').Item\np '{item.nme}'\n" }, 'server');
    const { code, output } = await run(dir);
    expect(code).toBe(1);
    expect(output).toContain("Property 'nme' does not exist on type 'Item'");
  }, 60_000);

  it('uses its own options without a tsconfig.json, or with one that only has references', async () => {
    const view = { 'views/Card.braceml': "@props title as string\np '{title.lenght}'\n" };
    const none = project('server-no-config', view, 'server');
    rmSync(join(none, 'tsconfig.json'));
    const solution = project('server-solution', { ...view, 'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.app.json' }] }), 'tsconfig.app.json': tsconfig }, 'server');
    for (const dir of [none, solution]) {
      const { code, output } = await run(dir);
      expect(output).toContain(`Card.braceml:2:11\nError: Property 'lenght' does not exist on type 'string'`);
      expect(code).toBe(1);
    }
  }, 60_000);

  it('rejects --unused', async () => {
    await expect(check(project('server-unused', {}, 'server'), { unused: true })).rejects.toThrow('--unused is for React projects.');
  });
});

describe('copyKitEnvTypes', () => {
  const types = (dir: string) => join(dir, 'node_modules', '$app', 'types', 'env.d.ts');
  const write = (file: string, text: string) => {
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, text);
  };

  it('copies the types Kit wrote, and again when they change', () => {
    const root = join(base, 'env-copy', 'root');
    const dir = join(base, 'env-copy', 'copy');
    write(types(root), 'declare module "$app/env/private" { export const A: string; }\n');
    expect(copyKitEnvTypes(root, dir)).toBe(true);
    expect(readFileSync(types(dir), 'utf8')).toContain('const A');
    write(types(root), 'declare module "$app/env/private" { export const B: string; }\n');
    expect(copyKitEnvTypes(root, dir)).toBe(true);
    expect(readFileSync(types(dir), 'utf8')).toContain('const B');
  });

  it('leaves the copy alone when the types are the same, so that a checker in watch mode does not run again', () => {
    const root = join(base, 'env-same', 'root');
    const dir = join(base, 'env-same', 'copy');
    write(types(root), 'declare const x: string;\n');
    copyKitEnvTypes(root, dir);
    const old = new Date(2020, 0, 1);
    utimesSync(types(dir), old, old);
    expect(copyKitEnvTypes(root, dir)).toBe(false);
    expect(statSync(types(dir)).mtime.getTime()).toBe(old.getTime());
  });

  it('does nothing without types in the project', () => {
    const root = join(base, 'env-none', 'root');
    const dir = join(base, 'env-none', 'copy');
    mkdirSync(root, { recursive: true });
    expect(copyKitEnvTypes(root, dir)).toBe(false);
    expect(existsSync(types(dir))).toBe(false);
  });
});

// a link in the project is not copied, which `sync` does by walking with `withFileTypes`; `update`, which a watcher calls for
// each change, must read it the same way. A linked workspace package in node_modules is followed by its own mirror: see above.
describe('Mirror.update and a link in the project', () => {
  /** a file symlink needs a privilege on Windows: the tests that need one run where it can be made */
  const canLink = (() => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-canlink-'));
    try {
      writeFileSync(join(dir, 'a'), 'x');
      symlinkSync(join(dir, 'a'), join(dir, 'b'), 'file');
      return true;
    } catch {
      return false;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  })();

  it('does not copy a link to a folder outside the project', () => {
    const dir = project('mirror-link-out/app', { 'src/a.ts': 'export const a = 1;\n' });
    const outside = project('mirror-link-out/other', { 'secret.txt': 'x', 'deep/more.txt': 'y' });
    symlinkSync(outside, join(dir, 'src', 'link'), 'junction');
    const mirror = new Mirror(dir, 'svelte');
    mirror.sync();
    expect(existsSync(join(mirror.dir, 'src', 'link'))).toBe(false);
    expect(mirror.update(join('src', 'link'))).toBe(false);
    expect(mirror.update('src')).toBe(false);
    expect(existsSync(join(mirror.dir, 'src', 'link'))).toBe(false);
    expect(existsSync(join(mirror.dir, 'src', 'a.ts'))).toBe(true);
  });

  it('ends on a link to the project itself, and copies nothing through it', () => {
    const dir = project('mirror-link-self', { 'src/a.ts': 'export const a = 1;\n' });
    symlinkSync(dir, join(dir, 'self'), 'junction');
    try {
      const mirror = new Mirror(dir, 'svelte');
      mirror.sync();
      const started = Date.now();
      expect(mirror.update('self')).toBe(false);
      expect(Date.now() - started).toBeLessThan(5000);
      expect(existsSync(join(mirror.dir, 'self'))).toBe(false);
      expect([...mirror.files.keys()].some((rel) => rel.startsWith('self'))).toBe(false);
    } finally {
      // a junction to the folder that holds it would make the cleanup of the temp folder loop
      // removes the link, not what it points to; `rmdir` would fail on Linux, where it is a symbolic link
      unlinkSync(join(dir, 'self'));
    }
  });

  it.skipIf(!canLink)('does not copy a link to a file outside the project', () => {
    const dir = project('mirror-link-file/app', { 'src/a.ts': 'export const a = 1;\n' });
    const outside = project('mirror-link-file/other', { 'secret.txt': 'x' });
    symlinkSync(join(outside, 'secret.txt'), join(dir, 'src', 'secret.txt'), 'file');
    const mirror = new Mirror(dir, 'svelte');
    mirror.sync();
    expect(existsSync(join(mirror.dir, 'src', 'secret.txt'))).toBe(false);
    expect(mirror.update(join('src', 'secret.txt'))).toBe(false);
    expect(existsSync(join(mirror.dir, 'src', 'secret.txt'))).toBe(false);
  });
});

describe('braceml check: WP18 (audit 12-20)', () => {
  const repo = fileURLToPath(new URL('..', import.meta.url));
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], { cwd: repo, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } });
  // a folder of its own: other runs of this file share `base`, and remove it when they end
  const wbase = fileURLToPath(new URL('./.check-tmp-wp18/', import.meta.url));
  beforeAll(() => remove(wbase));
  afterAll(() => remove(wbase));
  const p = (name: string, files: Record<string, string>, kind: 'svelte' | 'vue' | 'react' | 'server' = 'svelte') => project(name, files, kind, wbase);
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  describe('--fail-on-warnings and --threshold outside Svelte', () => {
    it.each(['react', 'vue'] as const)('a %s project is checked with both flags, which tsc would reject', (kind) => {
      const dir = p(`flags-${kind}`, { 'src/a.ts': 'export const a = 1;\n' }, kind);
      const { status, stdout, stderr } = cli('check', dir, '--fail-on-warnings', '--threshold', 'error');
      expect(stdout + stderr).not.toMatch(/TS5023|Unknown compiler option/);
      expect(stdout).toContain('found 0 errors and 0 warnings');
      expect(status).toBe(0);
    }, 120_000);

    it('a server project is checked with both flags', () => {
      const dir = p('flags-server', { 'views/a.braceml': "p 'x'\n" }, 'server');
      const { status, stdout, stderr } = cli('check', dir, '--fail-on-warnings', '--threshold', 'error');
      expect(stdout + stderr).not.toMatch(/TS5023|Unknown compiler option/);
      expect(stdout).toContain('found 0 errors and 0 warnings');
      expect(status).toBe(0);
    }, 120_000);
  });

  describe('a broken package.json or link', () => {
    it('braceml check on a package.json that is not JSON is one line and exit 1', () => {
      const dir = join(wbase, 'bad-package');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{ "dependencies": ');
      const { status, stderr } = cli('check', dir);
      expect(status).toBe(1);
      expect(stderr.trim()).toMatch(/^Can't read '.*package\.json': .*/);
      expect(stderr.trim().split('\n')).toHaveLength(1);
    });

    it('a dangling link in node_modules is skipped, not an ENOENT', () => {
      const dir = p('dangling', { 'src/a.ts': 'export const a = 1;\n', 'package.json': JSON.stringify({ name: 'd', dependencies: { lib: '*', svelte: '*' } }) });
      const gone = join(wbase, 'dangling-target');
      mkdirSync(gone, { recursive: true });
      mkdirSync(join(dir, 'node_modules'), { recursive: true });
      symlinkSync(gone, join(dir, 'node_modules', 'lib'), 'junction');
      rmSync(gone, { recursive: true });
      const mirror = new Mirror(dir, 'svelte');
      mirror.sync();
      expect(() => mirror.link()).not.toThrow();
      expect(mirror.linked).toHaveLength(0);
    });
  });

  describe('a file that becomes a folder, and a folder that becomes a file', () => {
    it('Mirror.update copies a folder that took the place of a file', () => {
      const dir = p('swap-to-dir', { 'src/a': 'export const a = 1;\n' });
      const mirror = new Mirror(dir, 'svelte');
      mirror.sync();
      rmSync(join(dir, 'src', 'a'));
      mkdirSync(join(dir, 'src', 'a'));
      writeFileSync(join(dir, 'src', 'a', 'b.ts'), 'export const b = 1;\n');
      expect(() => mirror.update(join('src', 'a'))).not.toThrow();
      expect(readFileSync(join(mirror.dir, 'src', 'a', 'b.ts'), 'utf8')).toBe('export const b = 1;\n');
      expect(statSync(join(mirror.dir, 'src', 'a')).isDirectory()).toBe(true);
    });

    it('Mirror.update copies a file that took the place of a folder', () => {
      const dir = p('swap-to-file', { 'src/a/b.ts': 'export const b = 1;\n' });
      const mirror = new Mirror(dir, 'svelte');
      mirror.sync();
      rmSync(join(dir, 'src', 'a'), { recursive: true });
      writeFileSync(join(dir, 'src', 'a'), 'export const a = 1;\n');
      expect(() => mirror.update(join('src', 'a'))).not.toThrow();
      expect(readFileSync(join(mirror.dir, 'src', 'a'), 'utf8')).toBe('export const a = 1;\n');
      expect([...mirror.files.keys()]).not.toContain(join('src', 'a', 'b.ts'));
    });

    it('copies a file again when its copy has its size and its time', () => {
      const dir = p('same-time', { 'src/data.ts': 'export const a = 1;\n' });
      const mirror = new Mirror(dir, 'svelte');
      mirror.sync();
      writeFileSync(join(dir, 'src', 'data.ts'), 'export const a = 2;\n');
      const time = new Date(2026, 0, 1);
      for (const file of [join(dir, 'src', 'data.ts'), join(mirror.dir, 'src', 'data.ts')]) utimesSync(file, time, time);
      expect(mirror.update(join('src', 'data.ts'))).toBe(true);
      expect(readFileSync(join(mirror.dir, 'src', 'data.ts'), 'utf8')).toBe('export const a = 2;\n');
    });

    it('sync, run again after the swap, does the same', () => {
      const dir = p('swap-sync', { 'src/a': 'x', 'src/c/d.ts': 'export {};\n' });
      new Mirror(dir, 'svelte').sync();
      rmSync(join(dir, 'src', 'a'));
      mkdirSync(join(dir, 'src', 'a'));
      writeFileSync(join(dir, 'src', 'a', 'b.ts'), 'export {};\n');
      rmSync(join(dir, 'src', 'c'), { recursive: true });
      writeFileSync(join(dir, 'src', 'c'), 'y');
      const mirror = new Mirror(dir, 'svelte');
      expect(() => mirror.sync()).not.toThrow();
      expect(existsSync(join(mirror.dir, 'src', 'a', 'b.ts'))).toBe(true);
      expect(readFileSync(join(mirror.dir, 'src', 'c'), 'utf8')).toBe('y');
    });
  });

  describe('an Eleventy page with empty front matter', () => {
    const eleventy = (name: string, page: string) =>
      p(
        name,
        { 'package.json': JSON.stringify({ name, private: true, dependencies: { '@braceml/eleventy': '*' } }), 'src/index.braceml': page, 'eleventy.config.js': "export const config = { dir: { input: 'src' } };\n" },
        'server',
      );

    it.each([['LF', '---\n---\nh1 \'x\'\n'], ['CRLF', "---\r\n---\r\nh1 'x'\r\n"], ['with data', "---\ntitle: a\n---\nh1 'x'\n"]])('strips it (%s)', (_name, page) => {
      const mirror = new Mirror(eleventy(`empty-front-${_name.replace(' ', '-')}`, page), 'server');
      mirror.sync();
      expect([...mirror.compileErrors.keys()]).toEqual([]);
    });
  });

  describe('--watch', () => {
    it('prints a BraceML error of a template once, not before and again at "Starting compilation"', async () => {
      const dir = p('watch-twice', { 'views/a.braceml': 'div {\n' }, 'server');
      const child = spawn(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', 'check', dir, '--watch'], { cwd: repo, env: { ...process.env, NODE_PATH: '' } });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      try {
        for (let i = 0; i < 400 && !/found \d+ errors?/.test(out); i++) await sleep(100);
        await sleep(1500);
        expect(out).toMatch(/found 1 error/);
        expect(out.split('Unclosed').length - 1).toBe(1);
      } finally {
        child.kill();
      }
    }, 60_000);
  });

  describe('braceml check in an Angular project: multi-line errors', () => {
    const ngBase = fileURLToPath(new URL('../examples/todo-angular/.check-tmp-wp18/', import.meta.url));
    afterAll(() => remove(ngBase));

    it('keeps the lines a diagnostic goes on over', async () => {
      const dir = join(ngBase, 'multi');
      const files: Record<string, string> = {
        'angular.json': JSON.stringify({ projects: { app: { architect: { build: { options: { tsConfig: 'tsconfig.json' } } } } } }),
        'tsconfig.json': JSON.stringify({
          compilerOptions: { strict: true, target: 'ES2022', module: 'preserve', moduleResolution: 'bundler', skipLibCheck: true },
          angularCompilerOptions: { strictTemplates: true },
          files: ['src/main.ts'],
        }),
        'src/main.ts': "import { AppComponent } from './app.component';\nexport { AppComponent };\n",
        'src/app.component.ts': [
          "import { Component, Input } from '@angular/core';",
          "@Component({ selector: 'app-box', template: '' })",
          'export class BoxComponent {',
          '  @Input() fn!: (x: { q: number }) => void;',
          '}',
          "@Component({ selector: 'app-root', templateUrl: './app.component.html', imports: [BoxComponent] })",
          'export class AppComponent {',
          '  g(x: { q: string }) {}',
          '}',
          '',
        ].join('\n'),
        'src/app.component.braceml': 'app-box fn={g}\n',
      };
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(join(dir, file, '..'), { recursive: true });
        writeFileSync(join(dir, file), text);
      }
      const { code, output } = await run(dir);
      expect(code).toBe(1);
      expect(output).toContain("Types of parameters 'x' and 'x' are incompatible.");
      expect(output).toContain("Types of property 'q' are incompatible.");
      expect(output).toContain('ngc found 1 error');
    }, 120_000);

    it('check with both flags is not passed to ngc', () => {
      const dir = join(ngBase, 'flags');
      for (const [file, text] of Object.entries({
        'angular.json': JSON.stringify({ projects: { app: { architect: { build: { options: { tsConfig: 'tsconfig.json' } } } } } }),
        'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, target: 'ES2022', module: 'preserve', moduleResolution: 'bundler', skipLibCheck: true }, files: ['src/main.ts'] }),
        'src/main.ts': 'export const a = 1;\n',
      })) {
        mkdirSync(join(dir, file, '..'), { recursive: true });
        writeFileSync(join(dir, file), text);
      }
      const { status, stdout, stderr } = cli('check', dir, '--fail-on-warnings', '--threshold', 'error');
      expect(stdout + stderr).not.toMatch(/Unknown (compiler )?option|unknown argument/i);
      expect(status).toBe(0);
    }, 120_000);
  });
});
