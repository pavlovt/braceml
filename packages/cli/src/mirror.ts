/**
 * The copy of a project that `braceml check` runs svelte-check, vue-tsc or tsc on, with every BraceML template compiled. In a
 * server project the views are the templates: each `x.braceml` becomes `x.braceml.ts`.
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, watch, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { BraceMLError, findTemplates, originalOffset, positionAt } from '@braceml/core';
import type { MarkdownConverter, Segment } from '@braceml/core';
import { checkPropsName, compileHtmlCheck } from '@braceml/html';
import type { ComponentResolver } from '@braceml/html';
import { componentResolver } from '@braceml/html/node';
import { compileSvelteFile } from '@braceml/svelte';
import { transformBraceML } from '@braceml/react/vite';
import { transformVue } from '@braceml/vue/vite';
import type { ProjectKind } from './check.js';
import { lintSource } from './lint.js';

/**
 * Where the copy goes, in the project root. svelte-check skips every file under
 * node_modules, so it can't go there; a `.gitignore` inside keeps it out of git.
 */
export const MIRROR = '.braceml-check';

/** directories never copied: dependencies, VCS, build output, `braceml copy-jsx`'s output and the mirror itself */
export const SKIP = new Set(['node_modules', '.git', 'build', 'dist', '.braceml', MIRROR]);
/** a linked package's `exports` may point into its build output, so that is copied */
const SKIP_LINKED = new Set(['node_modules', '.git', '.braceml', MIRROR]);
const SKIP_PATHS = [join('.svelte-kit', 'output')];
/** in the copy of a SvelteKit project, the project's own tsconfig.json, which the copy's extends */
const KIT_TSCONFIG = 'tsconfig.project.json';
/** in the copy of a server project, the config tsc runs with: the project's own, extended to cover the views */
export const SERVER_TSCONFIG = 'tsconfig.braceml.json';
/** the views of a server project; a `.component.braceml` is Angular's */
const SERVER_FILES = /(?<!\.component)\.braceml$/;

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

/** the kinds checked through a compiled copy of the project */
type MirrorKind = Exclude<ProjectKind, 'angular'>;

/** the files of the project that have BraceML in them */
const ownFiles = (kind: MirrorKind): RegExp => (kind === 'server' ? SERVER_FILES : COMPILERS[kind].files);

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
  warn?: (message: string) => void,
) => { code: string; segments: Segment[][] } | null;
const COMPILERS: Record<Exclude<MirrorKind, 'server'>, { files: RegExp; compile: Compile }> = {
  svelte: { files: /\.svelte$/, compile: (source, filename, markdown, allowUnknownTags, warn) => compileSvelteFile(source, { filename, markdown, allowUnknownTags, warn }) },
  vue: { files: /\.vue$/, compile: (source, filename, markdown, allowUnknownTags, warn) => transformVue(source, filename, { markdown, allowUnknownTags, warn }) },
  react: { files: /\.[jt]sx$/, compile: compileReactFile },
};

/** the name `braceml` is imported under from @braceml/react */
const TAG_IMPORT = /\bimport\s*\{[^}]*?\bbraceml\b(?:\s+as\s+([\w$]+))?[^}]*\}\s*from\s*['"]@braceml\/react['"]/;

function compileReactFile(
  source: string,
  filename: string,
  markdown?: MarkdownConverter,
  allowUnknownTags?: boolean,
  warn?: (message: string) => void,
): { code: string; segments: Segment[][] } | null {
  let compiled: ReturnType<typeof transformBraceML>;
  try {
    compiled = transformBraceML(source, filename, { markdown, allowUnknownTags, warn });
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

/** where the checker's positions are in the BraceML source */
export interface SourceMapper {
  readonly root: string;
  /** BraceML errors found while compiling, by file relative to the root */
  readonly compileErrors: Map<string, BraceMLError>;
  /** the copies of the linked workspace packages this one imports, and theirs */
  readonly linked?: readonly SourceMapper[];
  /** a file the checker named, and a 0-based position in it, as a file and 1-based position in the source */
  locate(name: string, line: number, character: number): { rel: string; line: number; column: number };
}

/**
 * `lstat`, or `stat`, of a path of the copy; undefined when nothing is there. That includes a path under what is a
 * file, which `throwIfNoEntry` covers on Windows but Linux and macOS report as ENOTDIR
 */
function statOf(path: string, read: typeof lstatSync | typeof statSync = lstatSync) {
  try {
    return read(path, { throwIfNoEntry: false });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOTDIR') throw err;
    return undefined;
  }
}

export class Mirror implements SourceMapper {
  readonly dir: string;
  readonly files = new Map<string, Mirrored>();
  /** BraceML errors found while compiling, reported like the checker's own */
  readonly compileErrors = new Map<string, BraceMLError>();
  /** the copies of the linked workspace packages with BraceML that this project imports, and theirs */
  readonly linked: Mirror[] = [];
  private readonly skip: Set<string>;
  /** the source of each server view that was linted */
  private readonly linted = new Map<string, string>();
  /** true when this run made the folder, so that a note about it is printed once */
  readonly created: boolean;

  constructor(
    readonly root: string,
    private readonly kind: MirrorKind,
    private readonly markdown?: MarkdownConverter,
    private readonly unused = false,
    /** accepts any lower-case tag name, as the project's compiler does */
    readonly allowUnknownTags = false,
    /** the copy of a workspace package another project imports, which also keeps its build output */
    private readonly isLinked = false,
    /** a server project: where a component is looked up; default `views/`, or the folder of the file */
    private readonly components: string[] = [],
    /** called with each warning about a template that compiles; none without it */
    private readonly warn?: (message: string) => void,
  ) {
    this.skip = isLinked ? SKIP_LINKED : SKIP;
    this.dir = join(root, MIRROR);
    this.created = !existsSync(this.dir);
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
          if (!(dir === this.root && this.skip.has(entry.name)) && !SKIP_PATHS.includes(rel)) walk(path);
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
        const rel = relative(this.dir, path);
        // the links to the copies of linked packages
        if (rel === 'node_modules') return [];
        if (entry.isDirectory()) return stale(path);
        return rel === '.gitignore' || rel === KIT_TSCONFIG || (this.kind === 'server' && rel === SERVER_TSCONFIG) || seen.has(this.original(rel)) ? [] : [this.original(rel)];
      });
    for (const rel of stale(this.dir)) this.remove(rel);
    if (this.kind === 'server') this.writeServerTsconfig();
    return changed;
  }

  /** the file of the project a file of the copy comes from: `x.braceml.ts` is a view's copy */
  private original(rel: string): string {
    return this.kind === 'server' && rel.endsWith('.braceml.ts') && SERVER_FILES.test(rel.slice(0, -3)) ? rel.slice(0, -3) : rel;
  }

  /** where the copy of a file is: a view is written as TypeScript */
  private copyOf(rel: string): string {
    return join(this.dir, this.kind === 'server' && SERVER_FILES.test(rel) ? `${rel}.ts` : rel);
  }

  /**
   * The config tsc runs a server project's copy with: the project's tsconfig.json, which doesn't include the views,
   * with the options that would report what the views' generated code isn't written to satisfy, and only the views
   * (and what they import) to check
   */
  private writeServerTsconfig(): void {
    const own = join(this.dir, 'tsconfig.json');
    let extend = false;
    if (existsSync(own)) {
      let config: any;
      try {
        config = parseJsonc(readFileSync(own, 'utf8'));
      } catch (err) {
        throw new Error(`Can't read '${join(this.root, 'tsconfig.json')}': ${(err as Error).message}`);
      }
      // a config that only points at others has no options to follow: the defaults do
      extend = !(Array.isArray(config.files) && config.files.length === 0 && config.references && !config.compilerOptions);
    }
    const defaults = { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler' };
    const text =
      JSON.stringify(
        {
          ...(extend && { extends: './tsconfig.json' }),
          compilerOptions: {
            ...(!extend && defaults),
            noEmit: true,
            skipLibCheck: true,
            rootDir: '.',
            composite: false,
            declaration: false,
            emitDeclarationOnly: false,
            allowUnreachableCode: true,
            allowUnusedLabels: true,
            noImplicitAny: false,
            noUnusedLocals: false,
            noUnusedParameters: false,
            noUncheckedIndexedAccess: false,
            noPropertyAccessFromIndexSignature: false,
            useUnknownInCatchVariables: false,
          },
          // the project's own `files` and `exclude` are about its code, and `exclude` may leave out the views
          files: [],
          include: ['**/*.braceml.ts'],
          exclude: ['node_modules'],
        },
        null,
        2,
      ) + '\n';
    const at = join(this.dir, SERVER_TSCONFIG);
    if (!existsSync(at) || readFileSync(at, 'utf8') !== text) writeFileSync(at, text);
  }

  /** a view as TypeScript, with the components it finds, which are in the project, as the types its calls are checked against */
  private compileServer(source: string, from: string): { code: string; segments: Segment[][] } {
    const views = join(this.root, 'views');
    const eleventy = this.eleventyIncludes();
    const dirs = this.components.length ? this.components : eleventy ? [eleventy] : existsSync(views) ? [views] : null;
    const resolveComponent: ComponentResolver = (name, importer) => {
      let found: ReturnType<ComponentResolver>;
      try {
        found = componentResolver(dirs ?? dirname(importer ?? from))(name, importer);
      } catch (err) {
        // a name that is a path, or a file that leads out of its folder: the view has an error, which is reported as one
        if (err instanceof BraceMLError) throw err;
        throw new BraceMLError((err as Error).message, source, 0, from);
      }
      if (!found?.filename) return null;
      // the copy has the files of the project, except what is skipped
      const rel = relative(this.root, found.filename);
      return rel.startsWith('..') || isAbsolute(rel) || this.skip.has(rel.split(sep)[0]) ? null : found;
    };
    // an Eleventy page starts with front matter, which is data and not BraceML; spaces keep every offset
    if (eleventy !== null) source = source.replace(/^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?=\r?\n|$)/, (front) => front.replace(/[^\r\n]/g, ' '));
    const compiled = compileHtmlCheck(source, { filename: from, markdown: this.markdown, allowUnknownTags: this.allowUnknownTags, resolveComponent });
    // a view compiles again when another view comes or goes: its warnings are printed once for a source
    if (this.warn && this.linted.get(from) !== source) {
      this.linted.set(from, source);
      lintSource(source, from, 'html', { markdown: this.markdown, allowUnknownTags: this.allowUnknownTags }, this.warn);
    }
    return compiled;
  }

  /**
   * In an Eleventy project, the `_includes` folder of the input folder, where its components are; null in any other.
   * The input folder is read from the Eleventy config, and is the project's own without one.
   */
  private eleventyIncludes(): string | null {
    const manifest = join(this.root, 'package.json');
    if (!existsSync(manifest)) return null;
    const pkg = readJson(manifest);
    if (!Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).includes('@braceml/eleventy')) return null;
    let input = '.';
    for (const name of ['eleventy.config.js', 'eleventy.config.mjs', 'eleventy.config.cjs', '.eleventy.js']) {
      const config = join(this.root, name);
      const found = existsSync(config) ? /\binput\s*:\s*(['"])([^'"]+)\1/.exec(readFileSync(config, 'utf8')) : null;
      if (found) {
        input = found[2];
        break;
      }
    }
    return join(this.root, input, '_includes');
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
    // a link is not copied, as `sync` reads it: not a file and not a folder. A linked workspace package is not
    // mirrored here: it has a mirror of its own, which the copy's node_modules links to (see `link`)
    const stat = lstatSync(from);
    if (stat.isSymbolicLink()) {
      if (!this.skip.has(rel) && !SKIP_PATHS.includes(rel)) this.remove(rel);
      return false;
    }
    if (stat.isDirectory()) {
      // a watcher reports a folder that appears or moves in, not the files in it
      if (this.skip.has(rel) || SKIP_PATHS.includes(rel)) return false;
      // a file that this folder took the place of is not a file any more
      let changed = this.clearFile(rel);
      for (const name of readdirSync(from)) if (this.update(join(rel, name))) changed = true;
      return changed;
    }
    if (!stat.isFile()) return false;
    // a file copied as is is up to date when its copy has its size and was written after it,
    // which saves reading every asset of the project again. The same time is not after: file times are coarse,
    // and a source written again right after it was copied can have the time of its copy
    if (!ownFiles(this.kind).test(rel) && !TSCONFIG.test(rel)) {
      const copy = statOf(join(this.dir, rel), statSync);
      if (copy?.isFile() && copy.size === stat.size && copy.mtimeMs > stat.mtimeMs) {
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
    let to = this.copyOf(rel);
    // a folder of the copy where this file now is is from before the project changed
    if (statOf(to)?.isDirectory()) this.remove(rel);
    if (rel === 'tsconfig.json' && existsSync(join(this.root, '.svelte-kit', 'types'))) {
      // SvelteKit's generated tsconfig (in .svelte-kit, or in node_modules/$app with Kit 3) may
      // point rootDirs at the project, so `./$types` would not resolve in the copy. Its own
      // tsconfig.json, which svelte-check and editors read, extends the project's with rootDirs
      // pointing at the copy.
      to = join(this.dir, KIT_TSCONFIG);
      const rootDirs = ['.', './.svelte-kit/types'];
      // Kit warns when this tsconfig.json doesn't extend $app/tsconfig, as the project's does
      let project: any;
      try {
        project = parseJsonc(text.toString('utf8'));
      } catch {
        // tsc says what is wrong with it
      }
      const extended = [project?.extends].flat();
      const base = extended.includes('$app/tsconfig') ? ['$app/tsconfig', `./${KIT_TSCONFIG}`] : `./${KIT_TSCONFIG}`;
      writeFileSync(join(this.dir, 'tsconfig.json'), JSON.stringify({ extends: base, compilerOptions: { rootDirs } }, null, 2) + '\n');
    }
    let output: string | Buffer = text;
    let segments: Segment[][] | null = null;
    const files = ownFiles(this.kind);
    const source = files.test(rel) ? text.toString('utf8') : null;
    if (TSCONFIG.test(rel)) output = copiedTsconfig(text, this.root, dirname(from), dirname(to), this.unused);
    // the editor asks again on every hover, mostly about text that was compiled already
    if (source !== null && this.files.get(rel)?.source === source && existsSync(to)) return false;
    this.compileErrors.delete(rel);
    if (source !== null) {
      try {
        const compiled = this.kind === 'server' ? this.compileServer(source, from) : COMPILERS[this.kind].compile(source, from, this.markdown, this.allowUnknownTags, this.warn);
        if (compiled) {
          output = compiled.code;
          segments = compiled.segments;
        }
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        this.compileErrors.set(rel, err);
        // check the script without the broken template; blank lines keep the line numbers.
        // A React template is part of the script, so the whole file goes unchecked
        // A view that doesn't compile is left to its own error: the views that use it still find its props type
        output =
          this.kind === 'server'
            ? `// @ts-nocheck\nexport type ${checkPropsName(from)} = any;\nexport function render(...args: any[]): any {}\n`
            : this.kind === 'react'
              ? `// @ts-nocheck\n${source}`
              : blankTemplates(source, this.kind);
      }
      this.files.set(rel, { source, segments });
    } else {
      this.files.set(rel, { source: '', segments: null });
    }
    if (SOURCE.test(rel) || (this.kind === 'server' && SERVER_FILES.test(rel))) {
      const code = output.toString();
      const repointed = repointImports(code, this.root, dirname(from));
      if (repointed !== code) output = repointed;
    }
    // a file of the copy where a folder of this one has to be is from before the project changed
    if (existsSync(to) && readFileSync(to).equals(Buffer.from(output))) return false;
    this.clearParents(to);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, output);
    return true;
  }

  /** the copy and the record of a file that is a folder now */
  private clearFile(rel: string): boolean {
    const to = this.copyOf(rel);
    const stat = statOf(to);
    if (!stat || stat.isDirectory()) return false;
    this.remove(rel);
    return true;
  }

  /** removes what is a file in the copy where a folder of `to` has to be */
  private clearParents(to: string): void {
    for (let dir = dirname(to); dir !== this.dir && dir.startsWith(this.dir); dir = dirname(dir)) {
      const stat = statOf(dir);
      if (stat && !stat.isDirectory()) rmSync(dir, { force: true });
    }
  }

  /** removes a file, or a directory with everything in it */
  remove(rel: string): void {
    for (const map of [this.files, this.compileErrors]) {
      for (const key of [...map.keys()]) if (key === rel || key.startsWith(rel + sep)) map.delete(key);
    }
    // `force` doesn't cover a path under a file, so what isn't there is left alone
    const copies = [join(this.dir, rel), ...(this.kind === 'server' && SERVER_FILES.test(rel) ? [this.copyOf(rel)] : [])];
    for (const copy of copies) if (statOf(copy)) rmSync(copy, { force: true, recursive: true });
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
    const rel = this.original(relative(this.dir, path));
    const outside = rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
    // a linked package's copy is reached through the copy's node_modules, or by its own path
    if ((outside || rel.split(sep)[0] === 'node_modules') && this.linked.length) {
      let real = path;
      try {
        real = realpathSync(path);
      } catch {
        // not a file on disk
      }
      for (const child of this.linked) {
        const own = relative(child.dir, real);
        if (own !== '..' && !own.startsWith(`..${sep}`) && !isAbsolute(own)) return { rel: join(child.root, own), ...child.position(own, line, character) };
      }
    }
    // a file outside the copy, such as one of a monorepo's, keeps its own path
    if (outside) return { rel: path, line: line + 1, column: character + 1 };
    return { rel, ...this.position(rel, line, character) };
  }

  /**
   * Makes the workspace packages this project imports, which are linked into its node_modules
   * and have BraceML templates, readable as compiled: each gets a copy of its own, and the
   * copy's node_modules links to it. `known` has the copies made so far.
   */
  link(known = new Map<string, Mirror>()): void {
    // a server project's views are its own: a package it imports has no views to check
    if (this.kind === 'server') return;
    known.set(realpathSync(this.root), this);
    const manifest = join(this.root, 'package.json');
    const pkg = existsSync(manifest) ? readJson(manifest) : {};
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies });
    const modules = join(this.dir, 'node_modules');
    const wanted = new Map<string, Mirror>();
    for (const name of names) {
      const real = linkedPackage(this.root, name);
      if (!real) continue;
      let child = known.get(real);
      if (!child) {
        if (!hasTemplates(real, this.kind)) continue;
        child = new Mirror(real, this.kind, this.markdown, false, this.allowUnknownTags, true, [], this.warn);
        known.set(real, child);
        child.sync();
        child.link(known);
      }
      wanted.set(name, child);
    }
    this.linked.length = 0;
    for (const child of wanted.values()) for (const copy of [child, ...child.linked]) if (copy !== this && !this.linked.includes(copy)) this.linked.push(copy);
    const targets = new Map([...wanted].map(([name, child]) => [name, child.dir]));
    if (this.isLinked) {
      // the checker may reach this copy through the link in another project's copy, and then looks
      // for its packages next to it, not in the package's own node_modules
      for (const name of names) {
        const at = join(this.root, 'node_modules', ...name.split('/'));
        if (!targets.has(name) && existsSync(at)) targets.set(name, realpathSync(at));
      }
    }
    for (const [name, target] of targets) {
      const at = join(modules, ...name.split('/'));
      if (existsSync(at) && realpathSync(at) === target) continue;
      // removes the link, not the folder it points to
      rmSync(at, { force: true, recursive: true });
      mkdirSync(dirname(at), { recursive: true });
      symlinkSync(target, at, 'junction');
    }
    // links of an earlier run to packages this one no longer imports
    if (!existsSync(modules)) return;
    for (const entry of readdirSync(modules)) {
      const names = entry.startsWith('@') ? readdirSync(join(modules, entry)).map((n) => `${entry}/${n}`) : [entry];
      for (const name of names) if (!targets.has(name)) rmSync(join(modules, ...name.split('/')), { force: true, recursive: true });
    }
  }

  /** keeps the copy up to date while the checker watches it; `onChange` is called with the path of each change that was copied */
  watch(onChange?: (rel: string) => void): void {
    watch(this.root, { recursive: true }, (_event, name) => {
      if (!name) return;
      const rel = name.toString();
      const top = rel.split(/[\\/]/)[0];
      if (this.skip.has(top) || SKIP_PATHS.some((p) => rel.startsWith(p))) return;
      const known = this.files.has(rel);
      this.update(rel);
      // a view compiled before its component was there left a call unchecked, and one compiled before it went has an import that fails
      if (this.kind === 'server' && SERVER_FILES.test(rel) && known !== this.files.has(rel)) {
        for (const [file, copy] of this.files) if (SERVER_FILES.test(file)) copy.source = '\0';
        this.sync();
      }
      onChange?.(rel);
    });
  }
}

/** where a package that `root` imports is linked from, when that is a workspace package: not a copy in a package store */
function linkedPackage(root: string, name: string): string | null {
  for (let dir = root; ; dir = dirname(dir)) {
    const at = join(dir, 'node_modules', ...name.split('/'));
    const stat = lstatSync(at, { throwIfNoEntry: false });
    if (stat) {
      if (!stat.isSymbolicLink()) return null;
      // a link whose target is gone is no package
      let real: string;
      try {
        real = realpathSync(at);
      } catch {
        return null;
      }
      return real.split(sep).includes('node_modules') ? null : real;
    }
    if (dirname(dir) === dir) return null;
  }
}

/** true when a source file of the project has a BraceML template */
function hasTemplates(dir: string, kind: Exclude<MirrorKind, 'server'>): boolean {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_LINKED.has(entry.name) && hasTemplates(path, kind)) return true;
    } else if (entry.isFile() && ownFiles(kind).test(entry.name)) {
      if (findTemplates(readFileSync(path, 'utf8'), kind === 'react' ? 'jsx' : kind).length) return true;
    }
  }
  return false;
}

/** a JSON file, or an Error that names it and says what is wrong */
export function readJson(path: string): any {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`Can't read '${path}': ${(err as Error).message.split('\n')[0]}`);
  }
}

/** JSON with comments and trailing commas, as tsconfig.json allows */
export function parseJsonc(text: string): any {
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
