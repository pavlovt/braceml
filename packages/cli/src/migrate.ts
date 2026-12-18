import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { compileAngular } from '@braceml/angular';
import { transformBraceML } from '@braceml/react/vite';
import { compileSvelteFile } from '@braceml/svelte';
import { transformVue } from '@braceml/vue/vite';
import { findProjectRoot, projectKind } from './check.js';
import { angularSelectors } from './selectors.js';

export interface MigrateOptions {
  /** print what would change and write nothing */
  dryRun?: boolean;
  /** accept any lower-case element name when compiling the BraceML back (Angular: the project's own selectors are accepted anyway) */
  allowUnknownTags?: boolean;
  log?: (line: string) => void;
}

export interface MigrateResult {
  converted: string[];
  /** files left as they were, and why */
  left: { file: string; reason: string }[];
  skipped: number;
  /** React: how many pieces of JSX inside trees that stay JSX became templates */
  parts: number;
  /** React: how many `a && <x/>` became `if`, which no longer renders a falsy number */
  ands: number;
}

/** tests and stories keep their JSX: their runners may not run the Vite plugin */
const SOURCES = { svelte: /\.svelte$/, vue: /\.vue$/, angular: /\.component\.html$/, react: /(?<!\.(test|spec|stories))\.[jt]sx$/ };

/** The files `braceml migrate` reads: absolute paths, sorted. */
function sourceFiles(dir: string, files: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        const skip = ['node_modules', 'build', 'dist', '__tests__'].includes(entry.name) || entry.name.startsWith('.');
        return skip ? [] : sourceFiles(path, files);
      }
      return files.test(entry.name) ? [path] : [];
    })
    .sort();
}

/** true when `git status` shows changes, false in a clean tree, null when there is no repository */
function dirtyTree(root: string): boolean | null {
  const run = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0 || run.error) return null;
  return run.stdout.trim().length > 0;
}

/**
 * Converts the Svelte, Vue, Angular or React templates under `dir` to BraceML, in place. A file is written only
 * when the BraceML compiles back to the code it came from; any other file is left alone and listed.
 */
export async function migrate(dir: string, options: MigrateOptions = {}): Promise<MigrateResult> {
  const log = options.log ?? (() => {});
  const root = findProjectRoot(dir);
  const kind = root && projectKind(root);
  if (!root || (kind !== 'svelte' && kind !== 'vue' && kind !== 'angular' && kind !== 'react')) {
    throw new Error(`No Svelte project (svelte.config.js, or a package.json that depends on svelte), Vue project (a package.json that depends on vue), Angular project (angular.json) or React project (a package.json that depends on react) found in '${dir}' or above it.`);
  }
  if (!options.dryRun && dirtyTree(root)) {
    throw new Error('The working tree has uncommitted changes. Commit or stash them first, so the migration is one change to review, or use --dry-run.');
  }

  const result: MigrateResult = { converted: [], left: [], skipped: 0, parts: 0, ands: 0 };
  const allow = options.allowUnknownTags ?? false;
  const convert =
    kind === 'svelte'
      ? await svelteConverter(result, allow)
      : kind === 'vue'
        ? await vueConverter(result, allow)
        : kind === 'angular'
          ? await angularConverter(result, allow || angularSelectors(root))
          : await reactConverter(result, allow);
  for (const file of sourceFiles(dir, SOURCES[kind])) {
    let name = relative(root, file).replace(/\\/g, '/');
    // an Angular template becomes a .braceml file next to it, which `braceml build` turns back into the .html
    const target = kind === 'angular' ? file.replace(/\.html$/, '.braceml') : file;
    if (kind === 'angular' && existsSync(target)) {
      result.skipped++;
      continue;
    }
    const source = readFileSync(file, 'utf8');
    const output = convert(source, file, name);
    if (output === null) continue;
    if (kind === 'angular') name = name.replace(/\.html$/, '.braceml');
    result.converted.push(name);
    if (options.dryRun) log(unifiedDiff(source, output, kind === 'angular' ? name.replace(/\.braceml$/, '.html') : name, name));
    else writeFileSync(target, output);
  }
  return result;
}

/** A unified diff of two texts, with 3 lines of context: a plain longest-common-subsequence line diff. */
export function unifiedDiff(before: string, after: string, from: string, to = from): string {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  // lcs[i][j]: the common length of a[i..] and b[j..]
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const lines: { mark: ' ' | '-' | '+'; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) lines.push({ mark: ' ', text: a[i++] }), j++;
    else if (i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])) lines.push({ mark: '-', text: a[i++] });
    else lines.push({ mark: '+', text: b[j++] });
  }
  const context = 3;
  const changed = lines.flatMap((line, at) => (line.mark === ' ' ? [] : [at]));
  const out = [`--- a/${from}`, `+++ b/${to}`];
  for (let k = 0; k < changed.length; ) {
    // a hunk runs on while the next change is within twice the context
    let end = k;
    while (end + 1 < changed.length && changed[end + 1] - changed[end] <= 2 * context) end++;
    const start = Math.max(0, changed[k] - context);
    const stop = Math.min(lines.length, changed[end] + context + 1);
    const hunk = lines.slice(start, stop);
    const before = lines.slice(0, start).filter((l) => l.mark !== '+').length;
    const after = lines.slice(0, start).filter((l) => l.mark !== '-').length;
    const oldCount = hunk.filter((l) => l.mark !== '+').length;
    const newCount = hunk.filter((l) => l.mark !== '-').length;
    out.push(`@@ -${before + 1},${oldCount} +${after + 1},${newCount} @@`, ...hunk.map((l) => l.mark + l.text));
    k = end + 1;
  }
  return out.join('\n');
}

/** the new text of a file, or null when it stays; says why in `result` */
type Convert = (source: string, file: string, name: string) => string | null;

const lineOf = (source: string, offset: number) => source.slice(0, offset).split('\n').length;

async function svelteConverter(result: MigrateResult, allowUnknownTags: boolean): Promise<Convert> {
  let convert: typeof import('@braceml/convert/svelte');
  try {
    convert = await import('@braceml/convert/svelte');
  } catch {
    throw new Error("braceml migrate needs 'svelte' to be installed next to @braceml/cli, as it is in a Svelte project.");
  }
  return (source, file, name) => {
    try {
      const output = convert.svelteToBraceml(source);
      if (output === null) {
        result.skipped++;
        return null;
      }
      const back = compileSvelteFile(output, { filename: file, allowUnknownTags })?.code;
      if (back !== undefined && convert.sameSvelteMarkup(source, back)) return output;
      const spacing = back !== undefined && convert.differOnlyInTextSpacing(source, back);
      const spot = spacing ? convert.spacingDifferenceAt(source, back) : null;
      result.left.push({
        file: spot === null ? name : `${name}:${lineOf(source, spot)}`,
        reason: spacing
          ? 'A text, element or block sits right against the one before it with no space, and BraceML would put a space there'
          : 'The BraceML does not compile back to the same markup',
      });
    } catch (error) {
      const message = (error as Error).message.split('\n')[0];
      const at = error instanceof convert.UnsupportedError ? `:${lineOf(source, error.offset)}` : '';
      result.left.push({ file: `${name}${at}`, reason: message });
    }
    return null;
  };
}

async function vueConverter(result: MigrateResult, allowUnknownTags: boolean): Promise<Convert> {
  let convert: typeof import('@braceml/convert/vue');
  try {
    convert = await import('@braceml/convert/vue');
  } catch {
    throw new Error("braceml migrate needs 'vue' to be installed next to @braceml/cli, as it is in a Vue project.");
  }
  return (source, file, name) => {
    try {
      const output = convert.vueToBraceml(source);
      if (output === null) {
        result.skipped++;
        return null;
      }
      const back = transformVue(output, file, { allowUnknownTags })?.code;
      if (back !== undefined && convert.sameVueMarkup(source, back)) return output;
      result.left.push({ file: name, reason: 'The BraceML does not compile back to the same template' });
    } catch (error) {
      const message = (error as Error).message.split('\n')[0];
      const at = error instanceof convert.UnsupportedError ? `:${lineOf(source, error.offset)}` : '';
      result.left.push({ file: `${name}${at}`, reason: message });
    }
    return null;
  };
}

async function angularConverter(result: MigrateResult, allowUnknownTags: boolean | string[]): Promise<Convert> {
  let convert: typeof import('@braceml/convert/angular');
  try {
    convert = await import('@braceml/convert/angular');
  } catch {
    throw new Error("braceml migrate needs '@angular/compiler' to be installed next to @braceml/cli, as it is in an Angular project.");
  }
  return (source, file, name) => {
    try {
      const output = convert.angularToBraceml(source);
      if (output === null) {
        result.skipped++;
        return null;
      }
      if (convert.sameAngularMarkup(source, compileAngular(output, { filename: file, allowUnknownTags }))) return output;
      result.left.push({ file: name, reason: 'The BraceML does not compile back to the same template' });
    } catch (error) {
      const message = (error as Error).message.split('\n')[0];
      const at = error instanceof convert.UnsupportedError ? `:${lineOf(source, error.offset)}` : '';
      result.left.push({ file: `${name}${at}`, reason: message });
    }
    return null;
  };
}

async function reactConverter(result: MigrateResult, allowUnknownTags: boolean): Promise<Convert> {
  const { reactToBraceml, sameReactCode } = await import('@braceml/convert/react');
  return (source, file, name) => {
    try {
      const output = reactToBraceml(source, { filename: file });
      if (output === null) {
        result.skipped++;
        return null;
      }
      // offsets are in the file as read with \n line ends
      const text = source.replace(/\r\n/g, '\n');
      const left = output.left.map(({ offset, reason }) => ({ file: `${name}:${lineOf(text, offset)}`, reason }));
      if (!output.converted && !output.parts) {
        result.left.push(...left);
        return null;
      }
      const back = transformBraceML(output.code, file, { allowUnknownTags })?.code;
      if (back === undefined || !sameReactCode(source, back, file)) {
        result.left.push({ file: name, reason: 'The BraceML does not compile back to the same code' });
        return null;
      }
      result.left.push(...left);
      result.ands += output.ands;
      result.parts += output.parts;
      return output.code;
    } catch (error) {
      result.left.push({ file: name, reason: (error as Error).message.split('\n')[0] });
      return null;
    }
  };
}

/** What to add to the project by hand, as `migrate` doesn't edit its configuration. */
export function setupSteps(root: string): string[] {
  const manifest = existsSync(join(root, 'package.json')) ? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) : {};
  const deps = { ...manifest.dependencies, ...manifest.devDependencies };
  const steps = frameworkSteps(root);
  // svelte-check can't read a BraceML block, so the project's check script fails after the migration
  if (projectKind(root) === 'svelte' && 'svelte-check' in deps) {
    steps.splice(-1, 0, "In package.json scripts: replace svelte-check with braceml check (npm install -D @braceml/cli); svelte-check can't read BraceML blocks");
  }
  if ('eslint-plugin-svelte' in deps) {
    steps.splice(-1, 0, "In eslint.config, for .svelte files turn off svelte/valid-compile and no-unused-vars (and @typescript-eslint/no-unused-vars): ESLint can't read BraceML blocks; braceml check reports compile and type errors");
  }
  if ('prettier' in deps) steps.splice(-1, 0, "npm install -D @braceml/prettier-plugin and add it last in Prettier's plugins");
  return steps;
}

function frameworkSteps(root: string): string[] {
  const find = (...names: string[]) => names.find((f) => existsSync(join(root, f)));
  if (projectKind(root) === 'react') {
    const config = find('vite.config.js', 'vite.config.mjs', 'vite.config.ts') ?? 'vite.config';
    const { dependencies, devDependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const translated = ['i18next', 'react-i18next', 'react-intl', '@formatjs/intl', '@lingui/core'].some((d) => d in { ...dependencies, ...devDependencies });
    return [
      'npm install @braceml/react && npm install -D @braceml/cli',
      `In ${config}: import { braceml } from '@braceml/react/vite' and add braceml() to plugins, before react()`,
      'npx braceml check --unused   (type-checks templates; turn off noUnusedLocals and no-unused-vars for them)',
      ...(translated ? ['Before extracting messages: npx braceml copy-jsx src, and extract from .braceml/extract. Extractors miss messages in templates and may delete translations'] : []),
      'npx braceml agents   (so AI tools know the syntax)',
    ];
  }
  if (projectKind(root) === 'angular') {
    return [
      'npm install -D @braceml/cli',
      "In package.json scripts: 'braceml build src -t angular' before 'ng serve' and 'ng build', and 'braceml build src -t angular --watch' while you work",
      'The new x.component.braceml files are the source from now on; braceml build rewrites each x.component.html, so stop editing the .html files (and consider git-ignoring them)',
      'npx braceml check   (type-checks templates with ngc)',
      'npx braceml agents   (so AI tools know the syntax)',
    ];
  }
  if (projectKind(root) === 'vue') {
    const config = find('vite.config.js', 'vite.config.mjs', 'vite.config.ts') ?? 'vite.config';
    return [
      'npm install -D @braceml/vue @braceml/cli',
      `In ${config}: import { braceml } from '@braceml/vue/vite' and add braceml() to plugins, before vue()`,
      'npx braceml check   (type-checks templates with vue-tsc)',
      'npx braceml agents   (so AI tools know the syntax)',
    ];
  }
  const config = find('svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts', 'vite.config.js', 'vite.config.ts');
  return [
    'npm install -D @braceml/svelte',
    `In ${config ?? 'svelte.config.js'}: import { braceml } from '@braceml/svelte' and add braceml() to preprocess, before vitePreprocess()`,
    'npx braceml agents   (so AI tools know the syntax)',
  ];
}

/** The leftovers' reasons with how often each comes up, most frequent first. A quoted name and a trailing position don't split a group. */
export function groupReasons(left: { reason: string }[]): { count: number; reason: string }[] {
  const counts = new Map<string, number>();
  for (const { reason } of left) {
    const key = reason
      .replace(/(\s*\([^()]*:\d+(:\d+)?\))+\s*$/, '')
      .replace(/^((?:Unknown element|Duplicate attribute) '[^']*')\..*$/s, '$1')
      .replace(/(?<!\w)'[^']*?'(?!\w)/g, "'\u2026'");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([reason, count]) => ({ count, reason })).sort((a, b) => b.count - a.count);
}
