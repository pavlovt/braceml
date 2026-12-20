import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const START = '<!-- braceml:start -->';
const END = '<!-- braceml:end -->';

/**
 * Puts the BraceML reference into an AGENTS.md file (https://agents.md/) between
 * marker comments. Replaces the marked section if there is one, else appends it.
 */
export function updateAgents(existing: string | undefined, reference: string): string {
  const section = `${START}\n${reference.trim()}\n${END}\n`;
  if (!existing?.trim()) return section;
  const start = existing.indexOf(START);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) {
    const after = existing.slice(end + END.length).replace(/^\r?\n/, '');
    return existing.slice(0, start) + section + after;
  }
  return `${existing.trimEnd()}\n\n${section}`;
}

/** The `## ` sections that every project gets. */
export const SHARED_HEADINGS = ['Rules', 'Svelte ↔ BraceML', 'Check what you wrote', 'Common mistakes'];

/** The target each `## In a …` or `## On a server` section is for; a new section of docs/llms.txt needs an entry here or in SHARED_HEADINGS. */
export const SECTION_TARGETS: Record<string, string> = {
  'In a .svelte file': 'svelte',
  'In a .jsx or .tsx file': 'react',
  'In a .vue file': 'vue',
  'In an Angular component': 'angular',
  'In an .astro file': 'astro',
  'On a server (Express, NestJS, Hono, Eleventy)': 'server',
};

export const AGENT_TARGETS = ['html', 'svelte', 'react', 'angular', 'vue', 'astro', 'server'];

const PACKAGE_TARGETS: Record<string, string> = {
  '@braceml/svelte': 'svelte',
  '@braceml/react': 'react',
  '@braceml/vue': 'vue',
  '@braceml/angular': 'angular',
  '@braceml/astro': 'astro',
  '@braceml/html': 'server',
  '@braceml/express': 'server',
  '@braceml/eleventy': 'server',
};

/**
 * Keeps the text before the first `## `, the shared sections and the sections of the named targets
 * (html is server). No targets keeps everything. A section that is neither shared nor mapped is kept.
 */
export function filterReference(reference: string, targets: string[]): string {
  const bad = targets.filter((t) => !AGENT_TARGETS.includes(t));
  if (bad.length) throw new Error(`Unknown target '${bad[0]}': use ${AGENT_TARGETS.join(', ')}.`);
  if (!targets.length) return reference;
  const wanted = new Set(targets.map((t) => (t === 'html' ? 'server' : t)));
  return reference
    .split(/^(?=## )/m)
    .filter((part) => {
      const heading = /^## (.+)$/m.exec(part)?.[1];
      if (!part.startsWith('## ') || heading === undefined || !Object.hasOwn(SECTION_TARGETS, heading)) return true;
      return wanted.has(SECTION_TARGETS[heading]);
    })
    .join('');
}

/** The targets a project's package.json (its text) depends on; none if it can't be read. */
export function detectTargets(packageJson: string | undefined): string[] {
  if (packageJson === undefined) return [];
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(packageJson);
  } catch {
    return [];
  }
  const found = new Set<string>();
  for (const deps of [pkg?.dependencies, pkg?.devDependencies]) {
    for (const name of Object.keys(deps ?? {})) if (Object.hasOwn(PACKAGE_TARGETS, name)) found.add(PACKAGE_TARGETS[name]);
  }
  return [...found];
}

/** The one-line note when a CLAUDE.md (its text) doesn't import AGENTS.md. */
export function claudeNote(claudeMd: string | undefined): string | undefined {
  if (claudeMd === undefined || /^@AGENTS\.md\s*$/m.test(claudeMd)) return undefined;
  return "CLAUDE.md doesn't mention AGENTS.md: add '@AGENTS.md' to it for Claude Code.";
}

/**
 * Writes the BraceML reference into `file` (AGENTS.md by default), the targets being the ones given, or the ones the
 * project's package.json depends on, and logs what it did. Throws an Error for an unknown target.
 */
export function writeAgents(file: string, reference: string, given: string[], log: (line: string) => void): void {
  const folder = dirname(resolve(file));
  const pkg = join(folder, 'package.json');
  const targets = given.length ? given : detectTargets(existsSync(pkg) ? readFileSync(pkg, 'utf8') : undefined);
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  writeFileSync(file, updateAgents(existing, filterReference(reference, targets)));
  log(`${existing === undefined ? 'Created' : 'Updated'} ${file}`);
  const claude = join(folder, 'CLAUDE.md');
  // the file written is CLAUDE.md itself: it can't be asked to import itself
  const same = (a: string, b: string) => (process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase());
  const note = same(resolve(file), claude) ? undefined : claudeNote(existsSync(claude) ? readFileSync(claude, 'utf8') : undefined);
  if (note) log(note);
}
