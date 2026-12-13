/** The copy of a project that `braceml check` runs svelte-check, vue-tsc or tsc on, with every BraceML template compiled. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { BraceMLError, findTemplates, originalOffset, positionAt } from '@braceml/core';
import type { MarkdownConverter, Segment } from '@braceml/core';
import { compileSvelteFile } from '@braceml/svelte';
import { transformBraceML } from '@braceml/react/vite';
import { transformVue } from '@braceml/vue/vite';
import type { ProjectKind } from './check.js';

/**
 * Where the copy goes, in the project root. svelte-check skips every file under
 * node_modules, so it can't go there; a `.gitignore` inside keeps it out of git.
 */
export const MIRROR = '.braceml-check';

/** directories never copied: dependencies, VCS, build output, `braceml copy-jsx`'s output and the mirror itself */
export const SKIP = new Set(['node_modules', '.git', 'build', 'dist', '.braceml', MIRROR]);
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

/** the kinds checked through a compiled copy of the project */
type MirrorKind = Exclude<ProjectKind, 'angular'>;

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

/** where the checker's positions are in the BraceML source */
export interface SourceMapper {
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
