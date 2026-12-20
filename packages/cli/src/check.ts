/**
 * `braceml check`: type-checks a project's BraceML templates with the project's own
 * checker. svelte-check and vue-tsc don't run preprocessors, so they run on a copy of
 * the project in which every `<template lang="braceml">` block is compiled; in a React
 * project, tsc runs on a copy with every braceml`…` template compiled. Angular reads
 * the `.component.html` files `braceml build` writes, so ngc runs on the project itself. In a
 * server project, whose views are `.braceml` files, tsc runs on a copy that has each view as TypeScript.
 * Each diagnostic is reported at the BraceML source.
 */
import { spawn, spawnSync } from 'node:child_process';
import type { StdioOptions } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { BraceMLError, originalOffset, positionAt } from '@braceml/core';
import type { MarkdownConverter, Segment } from '@braceml/core';
import { compileAngularWithMap } from '@braceml/angular';
import { Mirror, parseJsonc, readJson, SERVER_TSCONFIG, SKIP, type SourceMapper } from './mirror.js';
import { lintSource } from './lint.js';
import { angularSelectors } from './selectors.js';

export { MIRROR, Mirror } from './mirror.js';

export type ProjectKind = 'svelte' | 'vue' | 'react' | 'angular' | 'server';

export interface CheckOptions {
  watch?: boolean;
  /** extra arguments passed to the checker as they are; svelte-check takes `--threshold` and `--fail-on-warnings` this way too */
  args?: string[];
  /** svelte-check's `--threshold`; the other checkers have no warnings to leave out */
  threshold?: string;
  /** a warning also fails the check, as svelte-check's `--fail-on-warnings` makes it */
  failOnWarnings?: boolean;
  log?: (line: string) => void;
  /** reads `md` texts as full Markdown, as the project's build does */
  markdown?: MarkdownConverter;
  /** React projects: also report unused names, which the project's own tsc can't judge */
  unused?: boolean;
  /** accepts any lower-case tag name, as the project's compiler does */
  allowUnknownTags?: boolean;
  /** server projects: the folders a component `Name` is looked up in, as `Name.braceml`; default: `views/`, or the folder of the file */
  components?: string[];
  /** called with each warning about a template that compiles but may not do what it says; default: the message on stderr */
  warn?: (message: string) => void;
}

function dependencies(dir: string): Record<string, string> | null {
  if (!existsSync(join(dir, 'package.json'))) return null;
  const pkg = readJson(join(dir, 'package.json'));
  return { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
}

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

/** what kind of project `dir` is, or null when it is none braceml check knows */
export function projectKind(dir: string): ProjectKind | null {
  if (existsSync(join(dir, 'angular.json'))) return 'angular';
  if (['svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts'].some((f) => existsSync(join(dir, f)))) return 'svelte';
  const deps = dependencies(dir);
  if (!deps) return null;
  // SvelteKit 3 can keep its config in vite.config, so a dependency is enough
  if ('svelte' in deps || '@sveltejs/kit' in deps) return 'svelte';
  if ('vue' in deps) return 'vue';
  if ('react' in deps) return 'react';
  // a server renders its views with one of these; a framework's own project is checked as that framework
  if (['@braceml/html', '@braceml/express', '@braceml/eleventy'].some((name) => name in deps)) return 'server';
  return null;
}

/** the nearest directory at or above `from` that is a Svelte, Vue, React, Angular or server project */
export function findProjectRoot(from: string): string | null {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (projectKind(dir)) return dir;
    if (dirname(dir) === dir) return null;
  }
}

/** counts and prints diagnostics in svelte-check's human format, at their BraceML position */
class Report {
  private errors = 0;
  private warnings = 0;
  private readonly files = new Set<string>();

  constructor(
    private readonly mirror: SourceMapper,
    private readonly tool: string,
    private readonly log: (line: string) => void,
  ) {}

  /** starts a run; BraceML errors keep the checker from seeing a template, so they come first */
  start(): void {
    this.errors = this.warnings = 0;
    this.files.clear();
    for (const [rel, err] of this.mirror.compileErrors) this.print('Error', rel, err.line, err.column, `${err.reason} (braceml)`);
    for (const child of this.mirror.linked ?? []) {
      for (const [rel, err] of child.compileErrors) this.print('Error', join(child.root, rel), err.line, err.column, `${err.reason} (braceml)`);
    }
  }

  /** a diagnostic at a 0-based line and character of a file in the mirror */
  add(error: boolean, name: string, line: number, character: number, message: string): void {
    const at = this.mirror.locate(name, line, character);
    this.print(error ? 'Error' : 'Warn', at.rel, at.line, at.column, message);
  }

  summary(): void {
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const files = this.files.size ? ` in ${plural(this.files.size, 'file')}` : '';
    this.log(`${this.tool} found ${plural(this.errors, 'error')} and ${plural(this.warnings, 'warning')}${files}`);
  }

  get failed(): boolean {
    return this.errors > 0;
  }

  /** true when a warning was reported */
  get warned(): boolean {
    return this.warnings > 0;
  }

  private print(type: 'Error' | 'Warn', rel: string, line: number, column: number, message: string): void {
    if (type === 'Error') this.errors++;
    else this.warnings++;
    this.files.add(rel);
    this.log(`${isAbsolute(rel) ? rel : join(this.mirror.root, rel)}:${line}:${column}`);
    this.log(`${type}: ${message}\n`);
  }
}

/** the path of a package's bin, resolved from the project */
function bin(root: string, pkg: string, name: string, install: string): string {
  try {
    const require = createRequire(join(root, 'package.json'));
    const manifest = require.resolve(`${pkg}/package.json`);
    const bins = JSON.parse(readFileSync(manifest, 'utf8')).bin;
    return join(dirname(manifest), typeof bins === 'string' ? bins : bins[name]);
  } catch {
    throw new Error(`braceml check needs ${pkg} in this project. Install it: npm install -D ${install}`);
  }
}

/** svelte-kit sync writes the generated types the project's tsconfig extends */
function svelteKitSync(root: string): void {
  try {
    spawnSync(process.execPath, [bin(root, '@sveltejs/kit', 'svelte-kit', ''), 'sync'], { cwd: root, stdio: 'ignore' });
  } catch {
    // not a SvelteKit project
  }
}

/**
 * Copies the `$app/env/*` types that `svelte-kit sync` wrote in the project to the copy at `dir`, when the project has them
 * and the copy's differ. Returns true when it wrote the file.
 */
export function copyKitEnvTypes(root: string, dir: string): boolean {
  const from = join(root, 'node_modules', '$app', 'types', 'env.d.ts');
  if (!existsSync(from)) return false;
  const to = join(dir, 'node_modules', '$app', 'types', 'env.d.ts');
  const text = readFileSync(from);
  // not written again when it is the same, which would make the checker in watch mode check again
  if (existsSync(to) && text.equals(readFileSync(to))) return false;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  return true;
}

/** runs a checker on the mirror and feeds each line of its output to `onLine` */
function run(cwd: string, args: string[], onLine: (line: string) => void, stderr = false): Promise<number | null> {
  return new Promise((done, fail) => {
    const stdio: StdioOptions = ['ignore', 'pipe', stderr ? 'pipe' : 'inherit'];
    const child = spawn(process.execPath, args, { cwd, stdio, env: { ...process.env, FORCE_COLOR: '0' } });
    // ngc prints its diagnostics to stderr
    if (stderr) createInterface({ input: child.stderr! }).on('line', onLine);
    // a checker in watch mode would outlive braceml check
    const stop = () => child.kill();
    process.on('exit', stop);
    child.on('error', fail);
    createInterface({ input: child.stdout! }).on('line', onLine);
    child.on('close', (code) => {
      process.off('exit', stop);
      done(code);
    });
  });
}

interface SvelteCheckDiagnostic {
  type: 'ERROR' | 'WARNING';
  filename: string;
  start: { line: number; character: number };
  message: string;
  code?: string | number;
  source?: string;
}

async function checkSvelte(mirror: Mirror, report: Report, options: CheckOptions): Promise<number> {
  const args = [bin(mirror.root, 'svelte-check', 'svelte-check', 'svelte-check'), '--workspace', mirror.dir, '--output', 'machine-verbose'];
  if (options.threshold) args.push('--threshold', options.threshold);
  if (options.failOnWarnings) args.push('--fail-on-warnings');
  args.push(...(options.args ?? []));
  if (existsSync(join(mirror.dir, 'tsconfig.json'))) args.push('--tsconfig', join(mirror.dir, 'tsconfig.json'));
  if (options.watch) args.push('--watch', '--preserveWatchOutput');

  const code = await run(mirror.dir, args, (line) => {
    const body = line.replace(/^\d+ /, '');
    if (body.startsWith('START')) report.start();
    else if (body.startsWith('COMPLETED')) report.summary();
    else if (body.startsWith('{')) {
      const d = JSON.parse(body) as SvelteCheckDiagnostic;
      const source = `${d.source ?? 'svelte'}${d.code !== undefined && d.code !== -1 ? `:${d.code}` : ''}`;
      report.add(d.type === 'ERROR', d.filename, d.start.line, d.start.character, `${d.message} (${source})`);
    }
  });
  return code ?? 1;
}

/** `src/App.vue(12,5): error TS2552: Cannot find name 'x'.` */
const TSC_DIAGNOSTIC = /^(.+?)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$/;

/** runs vue-tsc, or tsc in a React project */
async function checkTsc(mirror: Mirror, checker: string, report: Report, options: CheckOptions, project?: string): Promise<number> {
  let tsconfig: any = null;
  if (!project && existsSync(join(mirror.dir, 'tsconfig.json'))) {
    try {
      tsconfig = parseJsonc(readFileSync(join(mirror.dir, 'tsconfig.json'), 'utf8'));
    } catch (err) {
      throw new Error(`Can't read '${join(mirror.root, 'tsconfig.json')}': ${(err as Error).message}`);
    }
  }
  // create-vue and create-vite projects split the config into references and check them with
  // --build, which tsc wants as its first argument
  const mode = project ? ['-p', project, '--noEmit'] : tsconfig?.references ? ['--build', '--force'] : ['--noEmit'];
  const args = [checker, ...mode, '--pretty', 'false'];
  args.push(...(options.args ?? []));
  if (options.watch) args.push('--watch', '--preserveWatchOutput');

  // a diagnostic's message can go on over the next lines, which are indented
  let pending: [boolean, string, number, number, string] | null = null;
  const flush = () => {
    if (pending) report.add(...pending);
    pending = null;
  };
  // in watch mode the checker says "Starting compilation" itself, and the errors of the templates come with that
  if (!options.watch) report.start();
  const code = await run(mirror.dir, args, (line) => {
    const d = TSC_DIAGNOSTIC.exec(line);
    if (d) {
      flush();
      pending = [d[4] === 'error', d[1], Number(d[2]) - 1, Number(d[3]) - 1, `${d[6]} (${d[5].toLowerCase()})`];
    } else if (pending && /^\s/.test(line) && line.trim()) {
      pending[4] = pending[4].replace(/ \(ts\d+\)$/, (code) => `\n${line.trim()}${code}`);
    } else {
      flush();
      if (/Starting (incremental )?compilation/.test(line)) report.start();
      else if (/Found \d+ errors?/.test(line)) report.summary();
      // a mistake in the setup, with no file to point at
      else if (/^error TS\d+: /.test(line)) (options.log ?? console.log)(line);
    }
  });
  flush();
  if (!options.watch) report.summary();
  // tsc exits with 2 when it found errors; braceml check exits with 1, as for svelte-check
  return code !== 0 || report.failed || (options.failOnWarnings && report.warned) ? 1 : 0;
}

/** every x.component.braceml under the project, as its BraceML source and the template's source map */
class AngularTemplates implements SourceMapper {
  readonly compileErrors = new Map<string, BraceMLError>();
  private readonly linted = new Map<string, string>();
  private readonly maps = new Map<string, { braceml: string; source: string; segments: Segment[][] }>();

  constructor(
    readonly root: string,
    private readonly markdown?: MarkdownConverter,
    private readonly allowUnknownTags?: boolean | readonly string[],
    private readonly warn?: (message: string) => void,
  ) {}

  /** writes x.component.html next to each x.component.braceml, as `braceml build` does */
  build(): void {
    this.compileErrors.clear();
    this.maps.clear();
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!SKIP.has(entry.name) && !entry.name.startsWith('.')) walk(path);
        } else if (entry.name.endsWith('.component.braceml')) {
          const braceml = relative(this.root, path);
          const source = readFileSync(path, 'utf8');
          try {
            const { code, segments } = compileAngularWithMap(source, { filename: path, markdown: this.markdown, allowUnknownTags: this.allowUnknownTags });
            // every template is built again on a change: its warnings are printed once for a source
            if (this.warn && this.linted.get(path) !== source) {
              this.linted.set(path, source);
              lintSource(source, path, 'angular', { markdown: this.markdown, allowUnknownTags: this.allowUnknownTags }, this.warn);
            }
            const html = path.replace(/\.braceml$/, '.html');
            if (!existsSync(html) || readFileSync(html, 'utf8') !== code) writeFileSync(html, code);
            this.maps.set(relative(this.root, html), { braceml, source, segments });
          } catch (err) {
            if (!(err instanceof BraceMLError)) throw err;
            this.compileErrors.set(braceml, err);
          }
        }
      }
    };
    walk(this.root);
  }

  locate(name: string, line: number, character: number): { rel: string; line: number; column: number } {
    const rel = relative(this.root, isAbsolute(name) ? name : join(this.root, name));
    const map = this.maps.get(rel);
    const offset = map ? originalOffset(map.segments, line, character) : null;
    if (!map || offset === null) return { rel, line: line + 1, column: character + 1 };
    return { rel: map.braceml, ...positionAt(map.source, offset) };
  }
}

/** the tsconfig the Angular build uses, from angular.json */
function angularTsconfig(root: string): string {
  const config = readJson(join(root, 'angular.json'));
  for (const project of Object.values<{ architect?: { build?: { options?: { tsConfig?: string } } } }>(config.projects ?? {})) {
    const tsconfig = project.architect?.build?.options?.tsConfig;
    if (tsconfig) return tsconfig;
  }
  return existsSync(join(root, 'tsconfig.app.json')) ? 'tsconfig.app.json' : 'tsconfig.json';
}

/** `src/app/app.component.html:12:23 - error TS2322: Type 'string' is not assignable…` */
const NGC_DIAGNOSTIC = /^(\S.*?):(\d+):(\d+) - (error|warning) ((?:TS|NG)-?\d+): (.*)$/;
const ANSI = /\x1b\[[0-9;]*m/g;

async function checkAngular(templates: AngularTemplates, report: Report, options: CheckOptions): Promise<number> {
  const ngc = bin(templates.root, '@angular/compiler-cli', 'ngc', '@angular/compiler-cli');
  const args = [ngc, '-p', angularTsconfig(templates.root), '--noEmit', ...(options.args ?? [])];
  const once = async () => {
    templates.build();
    report.start();
    const other: string[] = [];
    // the message of a diagnostic goes on over the indented lines after it, up to the blank line before the code frame
    let pending: [boolean, string, number, number, string] | null = null;
    let message = false;
    const flush = () => {
      if (pending) report.add(...pending);
      pending = null;
    };
    const code = await run(templates.root, args, (line) => {
      const text = line.replace(ANSI, '');
      const d = NGC_DIAGNOSTIC.exec(text);
      if (d) {
        flush();
        pending = [d[4] === 'error', d[1], Number(d[2]) - 1, Number(d[3]) - 1, `${d[6]} (${d[5].toLowerCase()})`];
        message = true;
      } else if (pending && message && /^\s/.test(text) && text.trim()) {
        pending[4] = pending[4].replace(/ \((?:ts|ng)-?\d+\)$/, (code) => `\n${text.trim()}${code}`);
      } else {
        message = false;
        if (text.trim()) other.push(text);
      }
    }, true);
    flush();
    // ngc failed with nothing to point at, such as a tsconfig error: say what it said
    if (code !== 0 && !report.failed) for (const line of other) (options.log ?? console.log)(line);
    report.summary();
    return code !== 0 || report.failed || (options.failOnWarnings && report.warned) ? 1 : 0;
  };
  if (!options.watch) return once();

  // ngc has no watch mode that reads the templates again, so the whole check runs again on a
  // change. The watcher starts first, so a change during the first run isn't missed.
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve(0);
  watch(templates.root, { recursive: true }, (_event, name) => {
    const rel = name?.toString() ?? '';
    if (!/\.(braceml|ts|json)$/.test(rel) || SKIP.has(rel.split(/[\\/]/)[0])) return;
    clearTimeout(timer);
    timer = setTimeout(() => (running = running.then(once)), 200);
  });
  running = once();
  return new Promise(() => {});
}

/**
 * Checks the project at `root`. Resolves with the checker's exit code, or, with `watch`,
 * keeps running.
 */
export function check(root: string, options: CheckOptions = {}): Promise<number> {
  // what the project's files get wrong (a package.json that is not JSON) is an error of the promise, not a throw
  try {
    return checkProject(root, options);
  } catch (err) {
    return Promise.reject(err);
  }
}

function checkProject(root: string, options: CheckOptions): Promise<number> {
  const log = options.log ?? ((line: string) => console.log(line));
  const warn = options.warn ?? ((message: string) => console.error(`Warning: ${message}\n`));
  const kind = projectKind(root);
  if (!kind) return Promise.reject(new Error(`'${root}' is not a Svelte, Vue, React, Angular or server project.`));
  if (options.unused && kind !== 'react') return Promise.reject(new Error('--unused is for React projects.'));
  if (kind === 'angular') {
    const templates = new AngularTemplates(root, options.markdown, options.allowUnknownTags || angularSelectors(root), warn);
    return checkAngular(templates, new Report(templates, 'ngc', log), options);
  }
  if (kind === 'svelte') svelteKitSync(root);
  const mirror = new Mirror(root, kind, options.markdown, options.unused, options.allowUnknownTags, false, options.components?.map((dir) => resolve(dir)), warn);
  mirror.sync();
  if (mirror.created && 'vitest' in (dependencies(root) ?? {}) && [...mirror.files.keys()].some((rel) => TEST_FILE.test(rel))) {
    log(
      "Note: vitest also runs the tests copied into .braceml-check/. Unless test.include leaves it out, add it to test.exclude: exclude: [...configDefaults.exclude, '**/.braceml-check/**'] (configDefaults from 'vitest/config').",
    );
  }
  mirror.link();
  // svelte-check 4.8 resolves the copy's vite.config, so Kit syncs the copy, but only `svelte-kit sync` writes the types of
  // $app/env/*. link() removes what it doesn't know under node_modules, so this comes after it
  if (kind === 'svelte') copyKitEnvTypes(root, mirror.dir);
  // tsc has no inputs to check, and says so as an error
  if (kind === 'server' && !options.watch && ![...mirror.files.keys()].some((rel) => /(?<!\.component)\.braceml$/.test(rel))) {
    log('No .braceml views found: nothing to check.');
    return Promise.resolve(0);
  }
  if (options.watch) {
    // a change to src/env.ts makes Kit write new types for $app/env/*, which the copy needs too
    const onChange =
      kind === 'svelte'
        ? (rel: string) => {
            if (/^src[\\/]env\.[cm]?[jt]s$/.test(rel)) svelteKitSync(root);
            copyKitEnvTypes(root, mirror.dir);
          }
        : undefined;
    for (const copy of [mirror, ...mirror.linked]) copy.watch(copy === mirror ? onChange : undefined);
  }
  const tool = kind === 'svelte' ? 'svelte-check' : kind === 'vue' ? 'vue-tsc' : 'tsc';
  const report = new Report(mirror, tool, log);
  const result =
    kind === 'svelte'
      ? checkSvelte(mirror, report, options)
      : checkTsc(mirror, kind === 'vue' ? bin(root, 'vue-tsc', 'vue-tsc', 'vue-tsc typescript') : bin(root, 'typescript', 'tsc', 'typescript'), report, options, kind === 'server' ? SERVER_TSCONFIG : undefined);
  return result.then((code) => code || ([mirror, ...mirror.linked].some((copy) => copy.compileErrors.size) ? 1 : 0));
}
