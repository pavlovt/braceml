#!/usr/bin/env node
import { cpSync, existsSync, lstatSync, readdirSync, realpathSync, statSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { compileAngular, compileAngularWithMap } from '@braceml/angular';
import { compileAstro } from '@braceml/astro';
import { BraceMLError, fileKind, formatTemplates } from '@braceml/core';
import type { LintTarget, MarkdownConverter } from '@braceml/core';
import { collectClasses, writeClasses } from '@braceml/core/node';
import { htmlToBraceml } from '@braceml/convert';
import { compileHtml, compileHtmlModule } from '@braceml/html';
import type { ComponentResolver } from '@braceml/html';
import { componentResolver } from '@braceml/html/node';
import { compileReact } from '@braceml/react/compiler';
import { transformBraceML } from '@braceml/react/vite';
import { compileSvelte } from '@braceml/svelte';
import { compileVue } from '@braceml/vue';
import { writeAgents } from './agents.js';
import { check, findProjectRoot } from './check.js';
import { formatErrors, lintSource, parseErrors, templateErrors } from './lint.js';
import { fileTarget, LINT_TARGETS, lintableFiles, lintText } from './lint-command.js';
import type { LintRecord } from './lint-command.js';
import { groupReasons, migrate, setupSteps } from './migrate.js';
import { angularSelectors } from './selectors.js';
import { startPreview } from './preview.js';
import { writePreviewData } from './preview-data.js';

const HELP = `Usage: braceml <file.braceml> [options]
       braceml fmt <files...> [--check]
       braceml build <dir> -t angular [--watch] [--source-map]
       braceml lint [files or folders]    Report the errors and warnings of templates, without
                                          a project or a type checker; - reads stdin
       braceml check [dir] [--watch]      Type-check a Svelte, Vue, React, Angular or server
                                          project with svelte-check, vue-tsc, tsc or ngc
       braceml copy-jsx <dir> [-o dir]    Copy a folder with its React templates compiled
                                          to JSX, for tools that read source files
       braceml migrate [dir] [--dry-run]  Convert a Svelte, Vue, Angular or React project to BraceML
       braceml classes [dir] [-o file]    List the classes a project's templates use,
                                          for Tailwind's @source
       braceml preview <file> [options]   Show a template with sample data in a browser
       braceml convert <file.html> [options]
       braceml agents [file] [--target <name>]
                                          Add the BraceML reference to AGENTS.md

Compile options:
  -t, --target <html|svelte|react|angular|vue|astro>
                                     Output target (default: html)
  -o, --out <file>                   Write to a file instead of stdout
  --module                           With -t html: output an ES module that
                                     exports a render(data) function
  --components <dir>                 With --module: compile Name.braceml from
                                     <dir> into the module for each <Name> tag
                                     (repeat to search several directories)

Build options:
  -t angular                         Write x.component.html next to each
                                     x.component.braceml under <dir>
  --watch                            Rebuild a file when it changes
  --source-map                       Also write x.component.html.map; the HTML gets no comment
  --allow-unknown-tags               Accept any lower-case tag name (the selectors of the project's own
                                     components are accepted without it)

Lint options:
  -t, --target <html|svelte|react|angular|vue|astro>
                                     Read every file as for this target (default: from the file name;
                                     stdin: svelte)
  --json                             Print [{ file, line, column, endLine, endColumn, severity, message }]
                                     and nothing else on stdout; line and column are 1-based, in UTF-16
                                     code units; file is relative to the current folder when under it,
                                     with /
  --fail-on-warnings                 Exit 1 for a warning too
  --allow-unknown-tags               Accept any lower-case tag name
  Exit code: 1 for an error, 0 for none or warnings only, 2 for wrong use

Check options:
  --watch                            Check again when a file changes
  --threshold <error|warning>        Passed to svelte-check, like --fail-on-warnings
                                     (Svelte projects only)
  --unused                           React: also report unused names (noUnusedLocals)
  --allow-unknown-tags               Accept any lower-case tag name, as a project that sets allowUnknownTags does
  --components <dir>                 Server projects (@braceml/html, express or eleventy, with typescript): where
                                     Name.braceml is looked up, repeatable; default: views/ if it exists, else the
                                     folder of the file (Eleventy: _includes of the input folder). A component that isn't found is not checked

Copy-jsx options:
  -o, --out <dir>                    Default: .braceml/extract

Migrate options:
  --dry-run                          Print a diff of each converted file, write nothing
  --allow-unknown-tags               Accept any lower-case tag name, for a library element or a Vue component
                                     written in lower case (Angular: the project's own selectors are accepted without it)

Classes options:
  -o, --out <file>                   Default: .braceml/classes.txt
  --watch                            Write the list again when a file changes

Preview options:
  --data <file.json>                 An object of props, or an array of them; default:
                                     Name.preview.json next to the file, or its @preview;
                                     names it doesn't give get made-up values
  --write-data                       Write the made-up values to Name.preview.json to edit
                                     them (not over a file that is there)
  --components <dir>                 Where Name.braceml is looked up; default: next
                                     to the file (repeat for several)
  --css <file>                       A stylesheet to include, such as Tailwind's output
  --port <number>                    Default: any free port

Format options:
  --check                            Report unformatted files and change nothing
  --sort-classes                     Sort Tailwind classes, with the project's
                                     prettier-plugin-tailwindcss (0.7 or later)
  --tailwind-stylesheet <file>       With --sort-classes: the stylesheet (Tailwind v4)
  --tailwind-config <file>           With --sort-classes: the config (Tailwind v3)

Convert options:
  -o, --out <file>                   Write to a file instead of stdout
  --class-attribute                  Keep classes in a class attribute (for Tailwind)

Agents options:
  --target <html|svelte|react|angular|vue|astro|server>
                                     Keep only the sections for this target (repeatable; html is
                                     server); default: the @braceml packages in the package.json
                                     next to the file, else all sections

Markdown:
  --markdown                         With compile, build, lint, check, copy-jsx and preview: read md texts
                                     as full Markdown, with @braceml/markdown installed

  -h, --help                         Show this help
  -v, --version                      Show the version
`;

/** An error to print as-is, without a stack trace; `exitCode` 2 is for wrong usage. */
class CliError extends Error {
  constructor(message: string, readonly exitCode = 1) {
    super(message);
  }
}

const OPTIONS = {
  target: { type: 'string', short: 't', default: 'html' },
  out: { type: 'string', short: 'o' },
  check: { type: 'boolean' },
  'sort-classes': { type: 'boolean' },
  'tailwind-stylesheet': { type: 'string' },
  'tailwind-config': { type: 'string' },
  module: { type: 'boolean' },
  watch: { type: 'boolean' },
  'source-map': { type: 'boolean' },
  markdown: { type: 'boolean' },
  'allow-unknown-tags': { type: 'boolean' },
  data: { type: 'string' },
  'write-data': { type: 'boolean' },
  css: { type: 'string' },
  port: { type: 'string' },
  threshold: { type: 'string' },
  unused: { type: 'boolean' },
  'fail-on-warnings': { type: 'boolean' },
  json: { type: 'boolean' },
  components: { type: 'string', multiple: true },
  'class-attribute': { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} satisfies NonNullable<ParseArgsConfig['options']>;

/** The flags each command takes, besides --help and --version; `<file>` is compiling a file. */
const COMMAND_FLAGS: Record<string, string[]> = {
  '<file>': ['target', 'out', 'module', 'components', 'markdown'],
  fmt: ['check', 'sort-classes', 'tailwind-stylesheet', 'tailwind-config'],
  build: ['target', 'watch', 'source-map', 'markdown', 'allow-unknown-tags'],
  lint: ['target', 'json', 'fail-on-warnings', 'markdown', 'allow-unknown-tags'],
  check: ['watch', 'threshold', 'unused', 'fail-on-warnings', 'markdown', 'allow-unknown-tags', 'components'],
  'copy-jsx': ['out', 'markdown'],
  migrate: ['dry-run', 'allow-unknown-tags'],
  classes: ['out', 'watch'],
  preview: ['data', 'write-data', 'components', 'css', 'port', 'markdown'],
  convert: ['out', 'class-attribute'],
  agents: ['target'],
};

function parse() {
  try {
    return parseArgs({ allowPositionals: true, tokens: true, options: OPTIONS });
  } catch (err) {
    // a bad flag is a mistake in the command, not a crash: one line, no stack trace
    if (typeof (err as NodeJS.ErrnoException).code === 'string' && (err as NodeJS.ErrnoException).code!.startsWith('ERR_PARSE_ARGS_')) {
      console.error((err as Error).message);
      process.exit(2);
    }
    throw err;
  }
}

const { values, positionals, tokens } = parse();

if (values.version) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
  process.exit(0);
}

function output(text: string): void {
  if (values.out) writeFileSync(values.out, text);
  else process.stdout.write(text);
}

/** Rejects a flag that was given but belongs to another command. */
function checkFlags(command: string): void {
  const allowed = COMMAND_FLAGS[command];
  for (const token of tokens ?? []) {
    if (token.kind !== 'option' || token.name === 'help' || token.name === 'version' || allowed.includes(token.name)) continue;
    const name = command === '<file>' ? 'braceml <file>' : `braceml ${command}`;
    throw new CliError(`'--${token.name}' doesn't work with '${name}'.`, 2);
  }
}

/** Throws a CliError unless `dir` is a folder. */
function needDir(dir: string): void {
  if (!existsSync(dir)) throw new CliError(`Can't read '${dir}': directory not found.`);
  if (!statSync(dir).isDirectory()) throw new CliError(`Can't read '${dir}': not a directory.`);
}

function read(file: string): string {
  try {
    // `-` is stdin
    return readFileSync(file === '-' ? 0 : file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new CliError(`Can't read '${file}': file not found.`);
    throw err;
  }
}

type SortClasses = (lists: string[]) => string[];

const sorters = new Map<string, Promise<SortClasses>>();

/** Tailwind's class sorter for `file`, from the project it is in; one per plugin and configuration, since loading it is slow */
function classSorter(file: string): Promise<SortClasses> {
  let path: string;
  try {
    path = createRequire(resolve(file)).resolve('prettier-plugin-tailwindcss/sorter');
  } catch {
    throw new CliError("--sort-classes needs prettier-plugin-tailwindcss 0.7 or later: npm install -D prettier prettier-plugin-tailwindcss");
  }
  const setting = (name: 'tailwind-stylesheet' | 'tailwind-config') => {
    const value = values[name];
    if (value !== undefined && !existsSync(value)) throw new CliError(`Can't read '${value}': file not found.`);
    return value;
  };
  const stylesheetPath = setting('tailwind-stylesheet');
  const configPath = setting('tailwind-config');
  // without a stylesheet or config, the plugin finds one from the file's folder
  const key = JSON.stringify([path, stylesheetPath, configPath, stylesheetPath || configPath ? '' : dirname(resolve(file))]);
  let sorter = sorters.get(key);
  if (!sorter) {
    sorter = (async () => {
      const { createSorter } = await import(pathToFileURL(path).href);
      const created = await createSorter({
        filepath: resolve(file),
        stylesheetPath,
        configPath,
        // sorting only reorders: the formatter checks that every class is still there
        preserveDuplicates: true,
      });
      return (lists: string[]) => created.sortClassAttributes(lists);
    })();
    sorters.set(key, sorter);
    // a failed load is tried again for the next file
    sorter.catch(() => sorters.delete(key));
  }
  return sorter;
}

/** `markdown()` of the `@braceml/markdown` that the project of `from` has, for --markdown */
async function markdownConverter(from: string): Promise<MarkdownConverter | undefined> {
  if (!values.markdown) return undefined;
  let specifier = '@braceml/markdown';
  try {
    specifier = pathToFileURL(createRequire(resolve(from)).resolve(specifier)).href;
  } catch {
    // not in the project: the one installed next to this CLI, if there is one
  }
  try {
    const { markdown } = await import(specifier);
    return markdown();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ERR_MODULE_NOT_FOUND') throw err;
    throw new CliError('--markdown needs @braceml/markdown: npm install -D @braceml/markdown');
  }
}

/**
 * The indentation and print width that the project's Prettier configuration sets for `file`, as the
 * Prettier plugin reads them. Nothing is set when the project has no Prettier, or its configuration
 * doesn't say.
 */
async function prettierOptions(file: string): Promise<{ indent?: string; printWidth?: number }> {
  let path: string;
  try {
    path = createRequire(resolve(file)).resolve('prettier');
  } catch {
    return {};
  }
  try {
    const module = await import(pathToFileURL(path).href);
    const config = await (module.default ?? module).resolveConfig(resolve(file));
    if (!config) return {};
    return {
      indent: config.useTabs ? '\t' : config.tabWidth ? ' '.repeat(config.tabWidth) : undefined,
      printWidth: config.printWidth,
    };
  } catch (err) {
    throw new CliError(`Can't read Prettier's configuration for '${file}': ${(err as Error).message.split('\n')[0]}`);
  }
}

async function formatFiles(files: string[]): Promise<number> {
  let unformatted = 0;
  for (const file of files) {
    const kind = fileKind(file);
    if (!kind) {
      console.error(`Can't format '${file}'. Use a .braceml, .svelte, .vue, .astro, .jsx or .tsx file.`);
      return 1;
    }
    const text = read(file);
    const sortClasses = values['sort-classes'] ? await classSorter(file) : undefined;
    let formatted: string;
    try {
      formatted = formatTemplates(text, kind, { filename: file, sortClasses, ...(await prettierOptions(file)) });
    } catch (err) {
      if (!(err instanceof BraceMLError)) throw err;
      // the formatter stops at the first error; the parser finds the others
      const errors = templateErrors(text, kind, file);
      if (errors.length < 2) throw err;
      console.error(formatErrors(errors));
      return 1;
    }
    if (formatted === text) continue;
    if (values.check) {
      console.log(file);
      unformatted++;
    } else {
      writeFileSync(file, formatted);
      console.log(`Formatted ${file}`);
    }
  }
  return unformatted ? 1 : 0;
}

function compile(file: string, markdown?: MarkdownConverter): number {
  const compilers = { html: compileHtml, svelte: compileSvelte, react: compileReact, angular: compileAngular, vue: compileVue, astro: compileAstro } as const;
  const target = values.target as keyof typeof compilers;
  if (!Object.hasOwn(compilers, target)) {
    console.error(`Unknown target '${values.target}'. Use html, svelte, react, angular, vue or astro.`);
    return 1;
  }
  if (values.components && !values.module) {
    console.error('--components works only with --module.');
    return 1;
  }
  if (values.module && target !== 'html') {
    console.error('--module works only with the html target.');
    return 1;
  }
  const source = read(file);
  // the parser's errors are the same for every target: print them all, and compile only a template with none
  const errors = parseErrors(source, file, { markdown });
  if (errors.length > 1) {
    console.error(formatErrors(errors));
    return 1;
  }
  if (values.module) {
    const resolveComponent = values.components ? safeResolver(componentResolver(values.components)) : undefined;
    output(compileHtmlModule(source, { filename: file, resolveComponent, markdown }));
  } else {
    output(compilers[target](source, { filename: file, markdown }));
  }
  lintSource(source, file, target, { markdown }, printWarning);
  return 0;
}

/** a component resolver whose errors (a name that is a path, a file that leads out of its folder) are the CLI's own, not a crash */
function safeResolver(resolver: ComponentResolver): ComponentResolver {
  return (name, importer) => {
    try {
      return resolver(name, importer);
    } catch (err) {
      if (err instanceof BraceMLError || err instanceof CliError) throw err;
      throw new CliError((err as Error).message);
    }
  };
}

/** a warning goes to stderr, so that the output of a compile stays clean; the exit code is not changed by it */
function printWarning(message: string): void {
  console.error(`Warning: ${message}\n`);
}

async function lintCommand(paths: string[]): Promise<number> {
  const given = (tokens ?? []).some((t) => t.kind === 'option' && t.name === 'target');
  if (given && !LINT_TARGETS.includes(values.target!)) throw new CliError(`Unknown target '${values.target}'. Use html, svelte, react, angular, vue or astro.`, 2);
  const override = given ? (values.target as LintTarget) : undefined;
  const markdown = await markdownConverter(join(paths[0] === '-' ? '.' : paths[0] ?? '.', 'package.json'));
  const options = { markdown, allowUnknownTags: values['allow-unknown-tags'] };
  const records: LintRecord[] = [];
  const printed: string[] = [];
  const add = (r: ReturnType<typeof lintText>) => {
    records.push(...r.records);
    printed.push(...r.printed);
  };
  const files: string[] = [];
  for (const path of paths.length ? paths : ['.']) {
    if (path === '-') {
      add(lintText(read('-'), '<stdin>', 'braceml', override ?? 'svelte', options));
    } else if (!existsSync(path)) {
      throw new CliError(`Can't read '${path}': file not found.`, 2);
    } else if (statSync(path).isDirectory()) {
      files.push(...lintableFiles(path));
    } else if (fileKind(path)) {
      files.push(path);
    } else {
      throw new CliError(`Can't lint '${path}'. Use a .braceml, .svelte, .vue, .astro, .jsx or .tsx file.`, 2);
    }
  }
  for (const file of files) {
    const kind = fileKind(file)!;
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (err) {
      const { code, message } = err as NodeJS.ErrnoException;
      if (!code) throw err;
      throw new CliError(`Can't read '${file}': ${message.split(', ')[0]}.`, 2);
    }
    add(lintText(text, file, kind, override ?? fileTarget(file, kind), options));
  }
  if (values.json) console.log(JSON.stringify(records, null, 2));
  else for (const message of printed) console.error(`${message}\n`);
  const errors = records.filter((r) => r.severity === 'error').length;
  return errors || (values['fail-on-warnings'] && records.length) ? 1 : 0;
}

const UNKNOWN_ELEMENT = /^Unknown element '/;
const UNKNOWN_HINT = 'If it is a component or element the project uses, run again with --allow-unknown-tags.';

const COMPONENT_TEMPLATE =/\.component\.braceml$/;

/** every x.component.braceml under dir, skipping node_modules and dot directories */
function componentTemplates(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name.startsWith('.') ? [] : componentTemplates(path);
    return COMPONENT_TEMPLATE.test(entry.name) ? [path] : [];
  });
}

/** compiles one template next to itself; returns false and prints the error if it fails */
function buildFile(file: string, allowUnknownTags: boolean | string[], markdown?: MarkdownConverter): boolean {
  const out = file.replace(/\.braceml$/, '.html');
  try {
    const source = readFileSync(file, 'utf8');
    const errors = parseErrors(source, file, { markdown, allowUnknownTags });
    if (errors.length > 1) {
      console.error(formatErrors(errors) + (errors.some((e) => UNKNOWN_ELEMENT.test(e.reason)) ? `\n${UNKNOWN_HINT}` : ''));
      return false;
    }
    if (values['source-map']) {
      const { code, map } = compileAngularWithMap(source, { filename: file, markdown, allowUnknownTags });
      writeFileSync(out, code);
      // the names are relative to the map, which sits next to both files
      writeFileSync(`${out}.map`, JSON.stringify({ ...map, file: basename(out), sources: [basename(file)] }));
    } else {
      writeFileSync(out, compileAngular(source, { filename: file, markdown, allowUnknownTags }));
    }
    lintSource(source, file, 'angular', { markdown, allowUnknownTags }, printWarning);
    console.log(`Wrote ${out}`);
    return true;
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    console.error(err.message + (UNKNOWN_ELEMENT.test(err.message) ? `\n${UNKNOWN_HINT}` : ''));
    return false;
  }
}

/** a component whose selector has no dash is read from the project's `@Component`s; any other name needs the flag */
function build(dir: string, markdown?: MarkdownConverter): number {
  if (values.target !== 'angular') {
    console.error('braceml build works only with -t angular.');
    return 1;
  }
  needDir(dir);
  // the selectors are read again when a component comes in watch mode
  const allowed = () => values['allow-unknown-tags'] || angularSelectors(findProjectRoot(dir) ?? dir);
  // read once for all the templates, not once for each
  const allow = allowed();
  const failing = new Set(componentTemplates(dir).filter((file) => !buildFile(file, allow, markdown)));
  if (!values.watch) return failing.size ? 1 : 0;

  console.log(`Watching ${dir} for changes to .component.braceml files`);
  // one save raises several events: collect the files and build each once
  const changed = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let components = false;
  watch(dir, { recursive: true }, (_event, name) => {
    const rel = name?.toString();
    // node_modules and the folders that start with a dot (.git, .braceml-check) are not the project's templates
    if (!rel || rel.split(/[\\/]/).some((part) => part === 'node_modules' || part.startsWith('.'))) return;
    // a component that is new, or has a new selector, may be what a template that failed was missing
    const component = /\.ts$/.test(rel) && !rel.endsWith('.d.ts');
    if (!COMPONENT_TEMPLATE.test(rel) && !component) return;
    if (component) components = true;
    else changed.add(join(dir, rel));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const files = new Set(changed);
      if (components) for (const file of failing) files.add(file);
      changed.clear();
      components = false;
      const allow = allowed();
      for (const path of files) {
        if (!existsSync(path)) failing.delete(path);
        else if (buildFile(path, allow, markdown)) failing.delete(path);
        else failing.add(path);
      }
    }, 50);
  });
  return 0;
}

/** the .gitignore of a copy, which also marks it as ours to replace */
const COPY_MARK = '# written by braceml copy-jsx';

/** folders `copy-jsx` leaves out: version control, build output and dependencies */
const COPY_SKIP = ['.git', 'dist', 'build', 'node_modules'];

/** true when `path` is `dir` or under it */
const within = (path: string, dir: string) => {
  // Windows paths ignore case and take both separators
  if (process.platform === 'win32') {
    path = path.toLowerCase().replaceAll('/', sep);
    dir = dir.toLowerCase().replaceAll('/', sep);
  }
  return path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
};

/** `path` with the links of its existing part resolved; the rest, which does not exist yet, is kept as written */
function realTarget(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(realTarget(parent), basename(path));
  }
}

/** copies `dir` with every braceml`…` template compiled, for extractors and other source readers */
function copyJsx(dir: string, markdown?: MarkdownConverter): number {
  needDir(dir);
  // real paths: a source that is itself a link would otherwise be copied as a link, and the marker and the compiled
  // templates would be written through it into the real source
  const from = realpathSync.native(resolve(dir));
  const to = resolve(values.out ?? join('.braceml', 'extract'));
  if (within(realTarget(to), from) || within(from, realTarget(to))) throw new CliError(`The copy can't be inside '${dir}', or around it. Choose another folder with -o.`);
  const mark = join(to, '.gitignore');
  // the copy is deleted before it is made again, so it has to be one this command made
  if (existsSync(to) && readdirSync(to).length && !(existsSync(mark) && readFileSync(mark, 'utf8').startsWith(COPY_MARK))) {
    throw new CliError(`'${to}' is not empty and was not written by braceml copy-jsx. Choose another folder with -o.`);
  }
  try {
    rmSync(to, { recursive: true, force: true });
    // a link, to a file or to a folder, is left out: the copy holds regular files only, so what is written into it later
    // (the marker, a compiled template) can't go through one to a file outside `to`, and a link to a folder is not followed
    cpSync(from, to, { recursive: true, filter: (path) => path === from || (!COPY_SKIP.includes(basename(path)) && !lstatSync(path).isSymbolicLink()) });
    writeFileSync(mark, `${COPY_MARK}\n*\n`);
  } catch (err) {
    const { code, message } = err as NodeJS.ErrnoException;
    if (!code) throw err;
    throw new CliError(`Can't write '${to}': ${message.split(', ')[0]}.`);
  }

  let compiled = 0;
  let failed = 0;
  for (const name of readdirSync(to, { recursive: true, encoding: 'utf8' })) {
    if (!/\.[jt]sx$/.test(name)) continue;
    try {
      // errors name the source file, not the copy
      const result = transformBraceML(read(join(to, name)), join(dir, name), { markdown });
      if (!result) continue;
      writeFileSync(join(to, name), result.code);
      compiled++;
    } catch (err) {
      if (!(err instanceof BraceMLError)) throw err;
      console.error(err.message);
      failed++;
    }
  }
  console.log(`Copied ${dir} to ${values.out ?? join('.braceml', 'extract')}: ${compiled} template file${compiled === 1 ? '' : 's'} compiled.`);
  // a partial copy must not reach an extractor, which would drop the messages it can't see
  return failed ? 1 : 0;
}

function classes(dir = '.'): number {
  needDir(dir);
  const file = values.out ?? join(dir, '.braceml', 'classes.txt');
  const run = (): void => {
    const list = collectClasses(dir);
    if (writeClasses(list, file)) console.log(`Wrote ${list.length} classes to ${file}`);
  };
  run();
  if (values.watch) {
    console.log(`Watching ${dir} for changes`);
    let timer: NodeJS.Timeout | undefined;
    watch(dir, { recursive: true }, (_event, name) => {
      if (!name || fileKind(name.toString()) === null || /(^|[\\/])node_modules[\\/]/.test(name.toString())) return;
      clearTimeout(timer);
      timer = setTimeout(run, 50);
    });
  }
  return 0;
}

async function migrateProject(dir = '.'): Promise<number> {
  needDir(dir);
  const result = await migrate(dir, { dryRun: values['dry-run'], allowUnknownTags: values['allow-unknown-tags'], log: console.log }).catch((err: Error) => {
    throw new CliError(err.message);
  });
  const verb = values['dry-run'] ? 'Would convert' : 'Converted';
  console.log(`${verb} ${result.converted.length} file${result.converted.length === 1 ? '' : 's'}.`);
  if (result.skipped) console.log(`${result.skipped} had no markup, or were BraceML already.`);
  if (result.parts) {
    console.log(`${result.parts} piece${result.parts === 1 ? '' : 's'} of JSX inside trees that stay JSX became templates.`);
  }
  if (result.ands) {
    console.log(`${result.ands} \`&&\` condition${result.ands === 1 ? '' : 's'} became \`if\`, which no longer renders a falsy number such as 0.`);
  }
  if (result.left.length) {
    console.log(`\nLeft as they were (${result.left.length}):`);
    const groups = groupReasons(result.left);
    if (result.left.length > 1 && groups.length < result.left.length) {
      for (const { count, reason } of groups) console.log(`  ${String(count).padStart(4)}  ${reason}`);
      console.log('');
    }
    for (const { file, reason } of result.left) console.log(`  ${file}: ${reason}`);
    const unknown = result.left.filter(({ reason }) => UNKNOWN_ELEMENT.test(reason)).length;
    if (unknown) {
      console.log(`\n${unknown} ${unknown === 1 ? 'file was' : 'files were'} left for an element BraceML doesn't know. ${UNKNOWN_HINT}`);
    }
  }
  const root = findProjectRoot(dir);
  if (root && result.converted.length && !values['dry-run']) {
    console.log('\nTo finish, by hand:');
    for (const step of setupSteps(root)) console.log(`  ${step}`);
  }
  return 0;
}

async function preview(file: string): Promise<number> {
  const markdown = await markdownConverter(file);
  if (!existsSync(file)) throw new CliError(`Can't read '${file}': file not found.`);
  const port = values.port === undefined ? undefined : Number(values.port);
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65536)) throw new CliError(`'${values.port}' is not a port number.`);
  if (values['write-data']) {
    const { path, created } = writePreviewData(file, readFileSync(file, 'utf8'), markdown);
    console.log(created ? `Wrote sample data to ${path}. Edit it and the page reloads.` : `${path} is there already: left as it is.`);
  }
  const { url } = await startPreview({ file, data: values.data, css: values.css, components: values.components, port, markdown }).catch((err: Error) => {
    throw new CliError(err.message);
  });
  console.log(`Previewing ${file} at ${url} (Ctrl+C to stop)`);
  return 0;
}

function agents(file = 'AGENTS.md'): number {
  const given = (tokens ?? []).flatMap((t) => (t.kind === 'option' && t.name === 'target' && t.value !== undefined ? [t.value] : []));
  const reference = readFileSync(new URL('./llms.txt', import.meta.url), 'utf8');
  try {
    writeAgents(file, reference, given, console.log);
  } catch (err) {
    if (!(err as Error).message.startsWith('Unknown target')) throw err;
    throw new CliError((err as Error).message, 2);
  }
  return 0;
}

async function checkProject(dir = '.'): Promise<number> {
  needDir(dir);
  let root: string | null;
  try {
    root = findProjectRoot(dir);
  } catch (err) {
    // a package.json that is not JSON
    throw new CliError((err as Error).message);
  }
  if (!root) throw new CliError(`No Svelte, Vue, React, Angular or server project (svelte.config.js, angular.json, or a package.json that depends on svelte, vue, react, @braceml/html, @braceml/express or @braceml/eleventy) found in '${dir}' or above it.`);
  const markdown = await markdownConverter(join(root, 'package.json'));
  return check(root, { watch: values.watch, threshold: values.threshold, failOnWarnings: values['fail-on-warnings'], markdown, warn: printWarning, unused: values.unused, allowUnknownTags: values['allow-unknown-tags'], components: values.components }).catch((err: Error) => {
    throw new CliError(err.message);
  });
}

function main(): number | Promise<number> {
  const [command, ...rest] = positionals;
  const known = command !== undefined && command !== '<file>' && Object.hasOwn(COMMAND_FLAGS, command);
  if (known || positionals.length === 1) checkFlags(known ? command : '<file>');
  if (command === 'lint') return lintCommand(rest);
  if (command === 'check' && rest.length <= 1) return checkProject(rest[0]);
  if (command === 'fmt' && rest.length > 0) return formatFiles(rest);
  if (command === 'convert' && rest.length === 1) {
    output(htmlToBraceml(read(rest[0]), { classAttribute: values['class-attribute'] }));
    return 0;
  }
  if (command === 'migrate' && rest.length <= 1) return migrateProject(rest[0]);
  if (command === 'classes' && rest.length <= 1) return classes(rest[0]);
  if (command === 'copy-jsx' && rest.length === 1) return markdownConverter(join(rest[0], 'package.json')).then((md) => copyJsx(rest[0], md));
  if (command === 'agents' && rest.length <= 1) return agents(rest[0]);
  if (command === 'build' && rest.length === 1) return markdownConverter(join(rest[0], 'package.json')).then((md) => build(rest[0], md));
  if (command === 'preview' && rest.length === 1) return preview(rest[0]);
  if (positionals.length === 1 && !['fmt', 'convert', 'agents', 'build', 'check', 'classes', 'copy-jsx', 'migrate', 'preview', 'lint'].includes(command)) return markdownConverter(command).then((md) => compile(command, md));
  process.stdout.write(HELP);
  return values.help ? 0 : 1;
}

function fail(err: unknown): void {
  // an error of the file system (a path that is a file where a folder is needed, and the like) is one line, as the other user errors are
  const fs = err instanceof Error && typeof (err as NodeJS.ErrnoException).syscall === 'string' && /^E[A-Z]+$/.test((err as NodeJS.ErrnoException).code ?? '');
  if (!(fs || err instanceof BraceMLError || err instanceof CliError)) throw err;
  console.error((err as Error).message);
  process.exitCode = err instanceof CliError ? err.exitCode : 1;
}

try {
  const code = values.help ? (process.stdout.write(HELP), 0) : main();
  if (typeof code === 'number') process.exitCode = code;
  else code.then((c) => (process.exitCode = c), fail);
} catch (err) {
  fail(err);
}
