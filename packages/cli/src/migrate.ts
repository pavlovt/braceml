import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { compileSvelteFile } from '@braceml/svelte';
import { findProjectRoot, projectKind } from './check.js';

export interface MigrateOptions {
  /** print what would change and write nothing */
  dryRun?: boolean;
  log?: (line: string) => void;
}

export interface MigrateResult {
  converted: string[];
  /** files left as they were, and why */
  left: { file: string; reason: string }[];
  skipped: number;
}

/** The files `braceml migrate` reads, relative to nothing: absolute paths, sorted. */
function svelteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return ['node_modules', 'build', 'dist'].includes(entry.name) || entry.name.startsWith('.') ? [] : svelteFiles(path);
      }
      return entry.name.endsWith('.svelte') ? [path] : [];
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
 * Converts the Svelte templates under `dir` to BraceML, in place. A file is written only when
 * the BraceML compiles back to the markup it came from; any other file is left alone and listed.
 */
export async function migrate(dir: string, options: MigrateOptions = {}): Promise<MigrateResult> {
  const log = options.log ?? (() => {});
  const root = findProjectRoot(dir);
  if (!root || projectKind(root) !== 'svelte') {
    throw new Error(`No Svelte project (svelte.config.js, or a package.json that depends on svelte) found in '${dir}' or above it. braceml migrate reads Svelte projects only so far.`);
  }
  if (!options.dryRun && dirtyTree(root)) {
    throw new Error('The working tree has uncommitted changes. Commit or stash them first, so the migration is one change to review, or use --dry-run.');
  }

  let convert: typeof import('@braceml/convert/svelte');
  try {
    convert = await import('@braceml/convert/svelte');
  } catch {
    throw new Error("braceml migrate needs 'svelte' to be installed next to @braceml/cli, as it is in a Svelte project.");
  }

  const result: MigrateResult = { converted: [], left: [], skipped: 0 };
  for (const file of svelteFiles(dir)) {
    const name = relative(root, file).replace(/\\/g, '/');
    const source = readFileSync(file, 'utf8');
    let output: string | null;
    try {
      output = convert.svelteToBraceml(source);
      if (output === null) {
        result.skipped++;
        continue;
      }
      const back = compileSvelteFile(output, { filename: file })?.code;
      if (back === undefined || !convert.sameSvelteMarkup(source, back)) {
        const spacing = back !== undefined && convert.differOnlyInTextSpacing(source, back);
        result.left.push({
          file: name,
          reason: spacing
            ? 'Text sits right against an element with no space, and BraceML would put a space there'
            : 'The BraceML does not compile back to the same markup',
        });
        continue;
      }
    } catch (error) {
      const message = (error as Error).message.split('\n')[0];
      const at = error instanceof convert.UnsupportedError ? `:${source.slice(0, error.offset).split('\n').length}` : '';
      result.left.push({ file: `${name}${at}`, reason: message });
      continue;
    }
    result.converted.push(name);
    if (options.dryRun) log(`--- ${name}\n${output}`);
    else writeFileSync(file, output);
  }
  return result;
}

/** What to add to the project by hand, as `migrate` doesn't edit its configuration. */
export function setupSteps(root: string): string[] {
  const steps: string[] = [];
  const config = ['svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts', 'vite.config.js', 'vite.config.ts'].find((f) => existsSync(join(root, f)));
  steps.push('npm install -D @braceml/svelte');
  steps.push(
    `In ${config ?? 'svelte.config.js'}: import { braceml } from '@braceml/svelte' and add braceml() to preprocess, before vitePreprocess()`,
  );
  steps.push('npx braceml agents   (so AI tools know the syntax)');
  return steps;
}
