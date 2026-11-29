/**
 * `braceml check`: runs svelte-check on a copy of a Svelte project in which every
 * `<template lang="braceml">` block is compiled, and reports each diagnostic at the
 * BraceML source. svelte-check doesn't run preprocessors, so on the project itself it
 * reports one parse error per file with a BraceML block.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { BraceMLError, originalOffset, positionAt } from '@braceml/core';
import type { Segment } from '@braceml/core';
import { compileSvelteFile } from '@braceml/svelte';

/**
 * Where the copy goes, in the project root. svelte-check skips every file under
 * node_modules, so it can't go there; a `.gitignore` inside keeps it out of git.
 */
export const MIRROR = '.braceml-check';

/** directories never copied: dependencies, VCS, build output and the mirror itself */
const SKIP = new Set(['node_modules', '.git', 'build', 'dist', MIRROR]);
const SKIP_PATHS = [join('.svelte-kit', 'output')];
/** the tsconfig braceml check writes in the copy of a SvelteKit project */
const KIT_TSCONFIG = 'tsconfig.braceml.json';
const TEMPLATE = /<template\b[^>]*\blang=["']braceml["'][^>]*>[\s\S]*?<\/template>/g;

export interface CheckOptions {
  watch?: boolean;
  /** extra arguments passed to svelte-check, such as --threshold error */
  args?: string[];
  log?: (line: string) => void;
}

interface Mirrored {
  /** the original text, for line and column of mapped offsets */
  source: string;
  /** set when the file had a BraceML block */
  segments: Segment[][] | null;
}

interface Diagnostic {
  type: 'ERROR' | 'WARNING';
  filename: string;
  start: { line: number; character: number };
  message: string;
  code?: string | number;
  source?: string;
}

/**
 * The nearest directory at or above `from` with a svelte.config.js, or with a package.json
 * that depends on svelte or @sveltejs/kit (SvelteKit 3 can keep its config in vite.config).
 */
export function findProjectRoot(from: string): string | null {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (['svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts'].some((f) => existsSync(join(dir, f)))) return dir;
    if (existsSync(join(dir, 'package.json'))) {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
      if ('svelte' in deps || '@sveltejs/kit' in deps) return dir;
    }
    if (dirname(dir) === dir) return null;
  }
}

class Mirror {
  readonly dir: string;
  readonly files = new Map<string, Mirrored>();
  /** BraceML errors found while compiling, reported like svelte-check's own */
  readonly compileErrors = new Map<string, BraceMLError>();

  constructor(readonly root: string) {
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
          if (!SKIP.has(entry.name) && !SKIP_PATHS.includes(rel)) walk(path);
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

  /** brings one file up to date; returns true when the mirror changed */
  update(rel: string): boolean {
    // the copy has its own .gitignore, which ignores all of it
    if (rel === '.gitignore') return false;
    const from = join(this.root, rel);
    if (!existsSync(from)) {
      this.remove(rel);
      return true;
    }
    // a watcher also reports directories; their files are reported on their own
    if (!statSync(from).isFile()) return false;
    const to = join(this.dir, rel);
    const text = readFileSync(from);
    let output: string | Buffer = text;
    let segments: Segment[][] | null = null;
    this.compileErrors.delete(rel);
    if (rel.endsWith('.svelte')) {
      const source = text.toString('utf8');
      try {
        const compiled = compileSvelteFile(source, { filename: from });
        if (compiled) {
          output = compiled.code;
          segments = compiled.segments;
        }
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        this.compileErrors.set(rel, err);
        // check the script without the broken template; blank lines keep the line numbers
        output = source.replace(TEMPLATE, (block) => block.replace(/[^\n]/g, ''));
      }
      this.files.set(rel, { source, segments });
    } else {
      this.files.set(rel, { source: '', segments: null });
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

  /** a svelte-check position in the mirror as a 1-based line and column in the original file */
  position(rel: string, line: number, character: number): { line: number; column: number } {
    const file = this.files.get(rel);
    if (file?.segments) {
      const offset = originalOffset(file.segments, line, character);
      if (offset !== null) return positionAt(file.source, offset);
    }
    return { line: line + 1, column: character + 1 };
  }
}

function svelteCheckBin(root: string): string {
  try {
    const require = createRequire(join(root, 'package.json'));
    return join(dirname(require.resolve('svelte-check/package.json')), 'bin', 'svelte-check');
  } catch {
    throw new Error("braceml check needs svelte-check. Install it in the project: npm install -D svelte-check");
  }
}

/** svelte-kit sync writes the generated types the project's tsconfig extends */
function svelteKitSync(root: string): void {
  try {
    const require = createRequire(join(root, 'package.json'));
    const pkg = require.resolve('@sveltejs/kit/package.json');
    const bin = JSON.parse(readFileSync(pkg, 'utf8')).bin?.['svelte-kit'] ?? 'svelte-kit.js';
    spawnSync(process.execPath, [join(dirname(pkg), bin), 'sync'], { cwd: root, stdio: 'ignore' });
  } catch {
    // not a SvelteKit project
  }
}

/**
 * Checks the project at `root`. Resolves with svelte-check's exit code, or, with `watch`,
 * keeps running.
 */
export function check(root: string, options: CheckOptions = {}): Promise<number> {
  const log = options.log ?? ((line: string) => console.log(line));
  const bin = svelteCheckBin(root);
  svelteKitSync(root);
  const mirror = new Mirror(root);
  mirror.sync();

  const args = [bin, '--workspace', mirror.dir, '--output', 'machine-verbose', ...(options.args ?? [])];
  if (existsSync(join(mirror.dir, 'tsconfig.json'))) {
    let tsconfig = join(mirror.dir, 'tsconfig.json');
    if (existsSync(join(mirror.dir, '.svelte-kit', 'types'))) {
      // SvelteKit's generated tsconfig (in .svelte-kit, or in node_modules/$app with Kit 3) may
      // point rootDirs at the project, so `./$types` would not resolve in the copy
      tsconfig = join(mirror.dir, KIT_TSCONFIG);
      const rootDirs = ['.', './.svelte-kit/types'];
      writeFileSync(tsconfig, JSON.stringify({ extends: './tsconfig.json', compilerOptions: { rootDirs } }, null, 2) + '\n');
    }
    args.push('--tsconfig', tsconfig);
  }
  if (options.watch) args.push('--watch', '--preserveWatchOutput');

  const relPath = (name: string) => (name.startsWith(mirror.dir) ? relative(mirror.dir, name) : name.split('/').join(sep));
  const print = (type: 'Error' | 'Warn', file: string, line: number, column: number, message: string) => {
    log(`${join(root, file)}:${line}:${column}`);
    log(`${type}: ${message}\n`);
  };

  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: mirror.dir, stdio: ['ignore', 'pipe', 'inherit'] });
    child.on('error', fail);
    let errors = 0;
    let warnings = 0;
    const files = new Set<string>();
    createInterface({ input: child.stdout }).on('line', (line) => {
      const body = line.replace(/^\d+ /, '');
      if (body.startsWith('START')) {
        errors = warnings = 0;
        files.clear();
        // BraceML errors keep svelte-check from seeing the template, so they come first
        for (const [rel, err] of mirror.compileErrors) {
          errors++;
          files.add(rel);
          print('Error', rel, err.line, err.column, `${err.reason} (braceml)`);
        }
        return;
      }
      if (body.startsWith('COMPLETED')) {
        log(`svelte-check found ${errors} error${errors === 1 ? '' : 's'} and ${warnings} warning${warnings === 1 ? '' : 's'}` +
          (files.size ? ` in ${files.size} file${files.size === 1 ? '' : 's'}` : ''));
        return;
      }
      if (!body.startsWith('{')) return;
      const d = JSON.parse(body) as Diagnostic;
      const rel = relPath(d.filename);
      const { line: l, column } = mirror.position(rel, d.start.line, d.start.character);
      if (d.type === 'ERROR') errors++;
      else warnings++;
      files.add(rel);
      print(d.type === 'ERROR' ? 'Error' : 'Warn', rel, l, column, `${d.message} (${d.source ?? 'svelte'}${d.code !== undefined && d.code !== -1 ? `:${d.code}` : ''})`);
    });
    child.on('close', (code) => done((code ?? 1) || (mirror.compileErrors.size ? 1 : 0)));

    if (options.watch) {
      watch(root, { recursive: true }, (_event, name) => {
        if (!name) return;
        const rel = name.toString();
        const top = rel.split(/[\\/]/)[0];
        if (SKIP.has(top) || SKIP_PATHS.some((p) => rel.startsWith(p))) return;
        mirror.update(rel);
      });
    }
  });
}
