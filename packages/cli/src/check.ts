/**
 * `braceml check`: type-checks a project's BraceML templates with the project's own
 * checker. svelte-check and vue-tsc don't run preprocessors, so they run on a copy of
 * the project in which every `<template lang="braceml">` block is compiled; in a React
 * project, tsc runs on a copy with every braceml`…` template compiled. Angular reads
 * the `.component.html` files `braceml build` writes, so ngc runs on the project itself.
 * Each diagnostic is reported at the BraceML source.
 */
import { spawn, spawnSync } from 'node:child_process';
import type { StdioOptions } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { BraceMLError, findTemplates, originalOffset, positionAt } from '@braceml/core';
import type { MarkdownConverter, Segment } from '@braceml/core';
import { compileAngularWithMap } from '@braceml/angular';
import { compileSvelteFile } from '@braceml/svelte';
import { transformBraceML } from '@braceml/react/vite';
import { transformVue } from '@braceml/vue/vite';

/**
 * Where the copy goes, in the project root. svelte-check skips every file under
 * node_modules, so it can't go there; a `.gitignore` inside keeps it out of git.
 */
export const MIRROR = '.braceml-check';

/** directories never copied: dependencies, VCS, build output, `braceml copy-jsx`'s output and the mirror itself */
const SKIP = new Set(['node_modules', '.git', 'build', 'dist', '.braceml', MIRROR]);
const SKIP_PATHS = [join('.svelte-kit', 'output')];
/** in the copy of a SvelteKit project, the project's own tsconfig.json, which the copy's extends */
const KIT_TSCONFIG = 'tsconfig.project.json';

/** the file without its BraceML blocks, which keep their line breaks */
function blankTemplates(source: string, kind: 'svelte' | 'vue'): string {
  let output = '';
  let last = 0;
  for (const t of findTemplates(source, kind)) {
    output += source.slice(last, t.open) + source.slice(t.open, t.close).replace(/[^\n]/g, '');
    last = t.close;
  }
  return output + source.slice(last);
}

export type ProjectKind = 'svelte' | 'vue' | 'react' | 'angular';
/** the kinds checked through a compiled copy of the project */
type MirrorKind = Exclude<ProjectKind, 'angular'>;

export interface CheckOptions {
  watch?: boolean;
  /** extra arguments passed to the checker, such as svelte-check's --threshold error */
  args?: string[];
  log?: (line: string) => void;
  /** reads `md` texts as full Markdown, as the project's build does */
  markdown?: MarkdownConverter;
  /** React projects: also report unused names, which the project's own tsc can't judge */
  unused?: boolean;
}

interface Mirrored {
  /** the original text, for line and column of mapped offsets */
  source: string;
  /** set when the file had a BraceML block */
  segments: Segment[][] | null;
}

/** the file types each kind compiles, and how */
type Compile = (
  source: string,
  filename: string,
  markdown?: MarkdownConverter,
  allowUnknownTags?: boolean,
) => { code: string; segments: Segment[][] } | null;
const COMPILERS: Record<MirrorKind, { files: RegExp; compile: Compile }> = {
  svelte: { files: /\.svelte$/, compile: (source, filename, markdown, allowUnknownTags) => compileSvelteFile(source, { filename, markdown, allowUnknownTags }) },
  vue: { files: /\.vue$/, compile: (source, filename, markdown, allowUnknownTags) => transformVue(source, filename, { markdown, allowUnknownTags }) },
  react: { files: /\.[jt]sx$/, compile: compileReactFile },
};

/** the name `braceml` is imported under from @braceml/react */
const TAG_IMPORT = /\bimport\s*\{[^}]*?\bbraceml\b(?:\s+as\s+([\w$]+))?[^}]*\}\s*from\s*['"]@braceml\/react['"]/;

function compileReactFile(
  source: string,
  filename: string,
  markdown?: MarkdownConverter,
  allowUnknownTags?: boolean,
): { code: string; segments: Segment[][] } | null {
  let compiled: ReturnType<typeof transformBraceML>;
  try {
    compiled = transformBraceML(source, filename, { markdown, allowUnknownTags });
  } catch (err) {
    // JavaScript that doesn't parse is tsc's to report, in the file as it is
    if (err instanceof SyntaxError) return null;
    throw err;
  }
  if (!compiled) return null;
  // the templates are gone, so nothing else uses the tag: without this, noUnusedLocals reports it
  const tag = TAG_IMPORT.exec(source);
  const code = tag ? `${compiled.code}\nvoid ${tag[1] ?? 'braceml'};\n` : compiled.code;
  return { code, segments: compiled.segments };
}

const TSCONFIG = /(^|[\\/])tsconfig[^\\/]*\.json$/;

const SOURCE = /\.([cm]?[jt]sx?|svelte|vue)$/;
/** a relative module in `from '…'`, `import('…')`, `require('…')` or `/// <reference path="…" />` */
const SPECIFIER = /((?:\bfrom|\bimport|\brequire)\s*\(?\s*|<reference\s+path=)(['"])(\.\.?\/[^'"\n]*)\2/g;

/**
 * The copy is one folder deeper than the project, so an import that leaves the project, as in a
 * monorepo, takes one more `../`.
 */
function repointImports(code: string, root: string, folder: string): string {
  return code.replace(SPECIFIER, (all, before: string, quote: string, path: string) =>
    relative(root, resolve(folder, path)).startsWith('..') ? `${before}${quote}../${path}${quote}` : all,
  );
}

function dependencies(dir: string): Record<string, string> | null {
  if (!existsSync(join(dir, 'package.json'))) return null;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
}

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
  return null;
}

/** the nearest directory at or above `from` that is a Svelte, Vue, React or Angular project */
export function findProjectRoot(from: string): string | null {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (projectKind(dir)) return dir;
    if (dirname(dir) === dir) return null;
  }
}

/** where the checker's positions are in the BraceML source */
interface SourceMapper {
  readonly root: string;
  /** BraceML errors found while compiling, by file relative to the root */
  readonly compileErrors: Map<string, BraceMLError>;
  /** a file the checker named, and a 0-based position in it, as a file and 1-based position in the source */
  locate(name: string, line: number, character: number): { rel: string; line: number; column: number };
}

export class Mirror implements SourceMapper {
  readonly dir: string;
  readonly files = new Map<string, Mirrored>();
  /** BraceML errors found while compiling, reported like the checker's own */
  readonly compileErrors = new Map<string, BraceMLError>();

  constructor(
    readonly root: string,
    private readonly kind: MirrorKind,
    private readonly markdown?: MarkdownConverter,
    private readonly unused = false,
    /** accepts any lower-case tag name, as the project's compiler does */
    readonly allowUnknownTags = false,
  ) {
    this.dir = join(root, MIRROR);
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(join(this.dir, '.gitignore'), '# written by braceml check\n*\n');
  }

  /** copies the project, compiling BraceML blocks; returns the paths whose output changed */
  sync(): string[] {
    const seen = new Set<string>();
    const changed: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        const rel = relative(this.root, path);
        if (entry.isDirectory()) {
          // only at the root: src/routes/build is a route, not build output
          if (!(dir === this.root && SKIP.has(entry.name)) && !SKIP_PATHS.includes(rel)) walk(path);
        } else if (entry.isFile()) {
          seen.add(rel);
          if (this.update(rel)) changed.push(rel);
        }
      }
    };
    walk(this.root);
    // files left from an earlier run whose source is gone
    const stale = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return stale(path);
        const rel = relative(this.dir, path);
        return rel === '.gitignore' || rel === KIT_TSCONFIG || seen.has(rel) ? [] : [rel];
      });
    for (const rel of stale(this.dir)) this.remove(rel);
    return changed;
  }

  /** brings a file, or the files of a folder, up to date; returns true when the mirror changed */
  update(rel: string): boolean {
    try {
      return this.refresh(rel);
    } catch (err) {
      // the file went away after it was seen, which a watcher can't avoid
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      this.remove(rel);
      return true;
    }
  }

  private refresh(rel: string): boolean {
    // the copy has its own .gitignore, which ignores all of it
    if (rel === '.gitignore') return false;
    const from = join(this.root, rel);
    if (!existsSync(from)) {
      this.remove(rel);
      return true;
    }
    const stat = statSync(from);
    if (stat.isDirectory()) {
      // a watcher reports a folder that appears or moves in, not the files in it
      if (SKIP.has(rel) || SKIP_PATHS.includes(rel)) return false;
      let changed = false;
      for (const name of readdirSync(from)) if (this.update(join(rel, name))) changed = true;
      return changed;
    }
    if (!stat.isFile()) return false;
    // a file copied as is is up to date when its copy has its size and was written after it,
    // which saves reading every asset of the project again
    if (!COMPILERS[this.kind].files.test(rel) && !TSCONFIG.test(rel)) {
      const copy = statSync(join(this.dir, rel), { throwIfNoEntry: false });
      if (copy?.isFile() && copy.size === stat.size && copy.mtimeMs >= stat.mtimeMs) {
        this.files.set(rel, { source: '', segments: null });
        return false;
      }
    }
    return this.write(rel, readFileSync(from));
  }

  /**
   * Writes the copy of one file from `text`, which may be an editor's unsaved content;
   * returns true when the mirror changed. `files` then holds its segments.
   */
  write(rel: string, text: Buffer): boolean {
    const from = join(this.root, rel);
    let to = join(this.dir, rel);
    if (rel === 'tsconfig.json' && existsSync(join(this.root, '.svelte-kit', 'types'))) {
      // SvelteKit's generated tsconfig (in .svelte-kit, or in node_modules/$app with Kit 3) may
      // point rootDirs at the project, so `./$types` would not resolve in the copy. Its own
      // tsconfig.json, which svelte-check and editors read, extends the project's with rootDirs
      // pointing at the copy.
      to = join(this.dir, KIT_TSCONFIG);
      const rootDirs = ['.', './.svelte-kit/types'];
      writeFileSync(join(this.dir, 'tsconfig.json'), JSON.stringify({ extends: `./${KIT_TSCONFIG}`, compilerOptions: { rootDirs } }, null, 2) + '\n');
    }
    let output: string | Buffer = text;
    let segments: Segment[][] | null = null;
    const { files, compile } = COMPILERS[this.kind];
    const source = files.test(rel) ? text.toString('utf8') : null;
    if (TSCONFIG.test(rel)) output = copiedTsconfig(text, this.root, dirname(from), dirname(to), this.unused);
    // the editor asks again on every hover, mostly about text that was compiled already
    if (source !== null && this.files.get(rel)?.source === source && existsSync(to)) return false;
    this.compileErrors.delete(rel);
    if (source !== null) {
      try {
        const compiled = compile(source, from, this.markdown, this.allowUnknownTags);
        if (compiled) {
          output = compiled.code;
          segments = compiled.segments;
        }
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        this.compileErrors.set(rel, err);
        // check the script without the broken template; blank lines keep the line numbers.
        // A React template is part of the script, so the whole file goes unchecked
        output = this.kind === 'react' ? `// @ts-nocheck\n${source}` : blankTemplates(source, this.kind);
      }
      this.files.set(rel, { source, segments });
    } else {
      this.files.set(rel, { source: '', segments: null });
    }
    if (SOURCE.test(rel)) {
      const code = output.toString();
      const repointed = repointImports(code, this.root, dirname(from));
      if (repointed !== code) output = repointed;
    }
    if (existsSync(to) && readFileSync(to).equals(Buffer.from(output))) return false;
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, output);
    return true;
  }

  /** removes a file, or a directory with everything in it */
  remove(rel: string): void {
    for (const map of [this.files, this.compileErrors]) {
      for (const key of [...map.keys()]) if (key === rel || key.startsWith(rel + sep)) map.delete(key);
    }
    rmSync(join(this.dir, rel), { force: true, recursive: true });
  }

  /** a 0-based position in the mirror as a 1-based line and column in the original file */
  position(rel: string, line: number, character: number): { line: number; column: number } {
    const file = this.files.get(rel);
    if (file?.segments) {
      const offset = originalOffset(file.segments, line, character);
      if (offset !== null) return positionAt(file.source, offset);
    }
    return { line: line + 1, column: character + 1 };
  }

  locate(name: string, line: number, character: number): { rel: string; line: number; column: number } {
    const path = isAbsolute(name) ? name : join(this.dir, name);
    const rel = relative(this.dir, path);
    // a file outside the copy, such as one of a monorepo's, keeps its own path
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return { rel: path, line: line + 1, column: character + 1 };
    return { rel, ...this.position(rel, line, character) };
  }

  /** keeps the copy up to date while the checker watches it */
  watch(): void {
    watch(this.root, { recursive: true }, (_event, name) => {
      if (!name) return;
      const rel = name.toString();
      const top = rel.split(/[\\/]/)[0];
      if (SKIP.has(top) || SKIP_PATHS.some((p) => rel.startsWith(p))) return;
      this.update(rel);
    });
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

/** JSON with comments and trailing commas, as tsconfig.json allows */
function parseJsonc(text: string): any {
  let out = '';
  // where the last comma outside a string went in `out`, while only whitespace follows it
  let comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      out += text.slice(start, i + 1);
      comma = -1;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
    } else {
      if ((c === '}' || c === ']') && comma !== -1) out = out.slice(0, comma) + out.slice(comma + 1);
      if (c === ',') comma = out.length;
      else if (!/\s/.test(c)) comma = -1;
      out += c;
    }
  }
  return JSON.parse(out);
}

/**
 * A tsconfig as the copy needs it. The copy is one folder deeper than the project, so a relative
 * path that leaves the project, as in a monorepo, takes one more `../`. The copy has no
 * node_modules, so a path into it, through `baseUrl` or `paths`, goes to the project's.
 */
function copiedTsconfig(text: Buffer, root: string, folder: string, copy: string, unused: boolean): string | Buffer {
  let config: any;
  try {
    config = parseJsonc(text.toString('utf8'));
  } catch {
    return text; // tsc says what is wrong with it
  }
  let changed = unused;
  const repoint = (value: unknown, from: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => repoint(item, from));
    // a package name, as `extends` may have, is not a path
    if (typeof value !== 'string' || !/^\.\.?(\/|$)/.test(value)) return value;
    if (!relative(root, resolve(from, value)).startsWith('..')) return value;
    changed = true;
    return `../${value}`;
  };
  const options = config.compilerOptions ?? {};
  // `paths` are relative to `baseUrl`, or to the tsconfig without one. A baseUrl that leaves the
  // project is repointed itself, and the paths follow it
  const pathsFolder = join(folder, options.baseUrl ?? '.');
  const fields: [any, string[], string][] = [
    [config, ['extends', 'include', 'exclude', 'files'], folder],
    [options, ['baseUrl', 'typeRoots', 'rootDirs'], folder],
    ...(config.references ?? []).map((reference: object): [object, string[], string] => [reference, ['path'], folder]),
    ...(relative(root, pathsFolder).startsWith('..') ? [] : [[options.paths, Object.keys(options.paths ?? {}), pathsFolder] as [any, string[], string]]),
  ];
  for (const [object, keys, from] of fields) {
    for (const key of keys) if (object?.[key] !== undefined) object[key] = repoint(object[key], from);
  }
  // the paths written here are relative to the copy, so they come after the ones above
  const base: string = options.baseUrl ?? '.';
  const modules = join(folder, base, 'node_modules');
  if (!relative(root, modules).startsWith('..') && existsSync(modules)) {
    const to = relative(join(copy, base), modules).split(sep).join('/');
    for (const [key, targets] of Object.entries<string[]>(options.paths ?? {})) {
      options.paths[key] = targets.map((target) => target.replace(/^(\.\/)?node_modules\//, `${to}/`));
      changed ||= targets.some((target, i) => target !== options.paths[key][i]);
    }
    // a config that inherits `paths` is left alone: setting them here would replace those
    if (options.baseUrl !== undefined && (options.paths || !config.extends)) {
      options.paths = { 'node_modules/*': [`${to}/*`], ...options.paths };
      changed = true;
    }
  }
  if (unused) config.compilerOptions = { ...options, noUnusedLocals: true };
  return changed ? JSON.stringify(config, null, 2) + '\n' : text;
}

/** runs vue-tsc, or tsc in a React project */
async function checkTsc(mirror: Mirror, checker: string, report: Report, options: CheckOptions): Promise<number> {
  let tsconfig: any = null;
  if (existsSync(join(mirror.dir, 'tsconfig.json'))) {
    try {
      tsconfig = parseJsonc(readFileSync(join(mirror.dir, 'tsconfig.json'), 'utf8'));
    } catch (err) {
      throw new Error(`Can't read '${join(mirror.root, 'tsconfig.json')}': ${(err as Error).message}`);
    }
  }
  // create-vue and create-vite projects split the config into references and check them with
  // --build, which tsc wants as its first argument
  const mode = tsconfig?.references ? ['--build', '--force'] : ['--noEmit'];
  const args = [checker, ...mode, '--pretty', 'false'];
  args.push(...(options.args ?? []));
  if (options.watch) args.push('--watch', '--preserveWatchOutput');

  // a diagnostic's message can go on over the next lines, which are indented
  let pending: [boolean, string, number, number, string] | null = null;
  const flush = () => {
    if (pending) report.add(...pending);
    pending = null;
  };
  report.start();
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
  return code !== 0 || report.failed ? 1 : 0;
}

/** every x.component.braceml under the project, as its BraceML source and the template's source map */
class AngularTemplates implements SourceMapper {
  readonly compileErrors = new Map<string, BraceMLError>();
  private readonly maps = new Map<string, { braceml: string; source: string; segments: Segment[][] }>();

  constructor(
    readonly root: string,
    private readonly markdown?: MarkdownConverter,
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
            const { code, segments } = compileAngularWithMap(source, { filename: path, markdown: this.markdown });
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
  const config = JSON.parse(readFileSync(join(root, 'angular.json'), 'utf8'));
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
    const code = await run(templates.root, args, (line) => {
      const text = line.replace(ANSI, '');
      const d = NGC_DIAGNOSTIC.exec(text);
      if (d) report.add(d[4] === 'error', d[1], Number(d[2]) - 1, Number(d[3]) - 1, `${d[6]} (${d[5].toLowerCase()})`);
      else if (text.trim()) other.push(text);
    }, true);
    // ngc failed with nothing to point at, such as a tsconfig error: say what it said
    if (code !== 0 && !report.failed) for (const line of other) (options.log ?? console.log)(line);
    report.summary();
    return code !== 0 || report.failed ? 1 : 0;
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
  const log = options.log ?? ((line: string) => console.log(line));
  const kind = projectKind(root);
  if (!kind) return Promise.reject(new Error(`'${root}' is not a Svelte, Vue, React or Angular project.`));
  if (options.unused && kind !== 'react') return Promise.reject(new Error('--unused is for React projects.'));
  if (kind === 'angular') {
    const templates = new AngularTemplates(root, options.markdown);
    return checkAngular(templates, new Report(templates, 'ngc', log), options);
  }
  if (kind === 'svelte') svelteKitSync(root);
  const mirror = new Mirror(root, kind, options.markdown, options.unused);
  mirror.sync();
  if (options.watch) mirror.watch();
  const tool = kind === 'svelte' ? 'svelte-check' : kind === 'vue' ? 'vue-tsc' : 'tsc';
  const report = new Report(mirror, tool, log);
  const result =
    kind === 'svelte'
      ? checkSvelte(mirror, report, options)
      : checkTsc(mirror, kind === 'vue' ? bin(root, 'vue-tsc', 'vue-tsc', 'vue-tsc typescript') : bin(root, 'typescript', 'tsc', 'typescript'), report, options);
  return result.then((code) => code || (mirror.compileErrors.size ? 1 : 0));
}
