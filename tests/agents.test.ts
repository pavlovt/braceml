import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SECTION_TARGETS, SHARED_HEADINGS, claudeNote, detectTargets, filterReference, updateAgents, writeAgents } from '../packages/cli/src/agents.js';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('updateAgents', () => {
  const marked = '<!-- braceml:start -->\nREF\n<!-- braceml:end -->\n';

  it('creates the section when there is no AGENTS.md', () => {
    expect(updateAgents(undefined, 'REF\n')).toBe(marked);
  });

  it('appends the section after existing instructions', () => {
    expect(updateAgents('# Rules\n\n- Use pnpm.\n', 'REF')).toBe(`# Rules\n\n- Use pnpm.\n\n${marked}`);
  });

  it('replaces only the marked section', () => {
    const file = `# Rules\n\n<!-- braceml:start -->\nOLD\n<!-- braceml:end -->\n\n## More\n`;
    expect(updateAgents(file, 'REF')).toBe(`# Rules\n\n${marked}\n## More\n`);
  });

  it('is idempotent', () => {
    const once = updateAgents('# Rules\n', 'REF');
    expect(updateAgents(once, 'REF')).toBe(once);
  });
});

it('AGENTS.md has the current docs/llms.txt (run `pnpm agents:update`)', () => {
  const agents = read('AGENTS.md').replace(/\r\n/g, '\n');
  const reference = read('docs/llms.txt').replace(/\r\n/g, '\n');
  expect(updateAgents(agents, reference)).toBe(agents);
});

describe('filterReference', () => {
  const reference = read('docs/llms.txt').replace(/\r\n/g, '\n');
  const headings = (text: string) => [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);

  it('maps every heading of docs/llms.txt to the shared text or a target', () => {
    const known = [...SHARED_HEADINGS, ...Object.keys(SECTION_TARGETS)];
    expect(headings(reference).filter((h) => !known.includes(h))).toEqual([]);
    expect(known.filter((h) => !headings(reference).includes(h))).toEqual([]);
  });

  it('keeps everything without targets', () => {
    expect(filterReference(reference, [])).toBe(reference);
  });

  it('keeps the shared sections and only the named target sections', () => {
    const out = headings(filterReference(reference, ['vue']));
    expect(out).toEqual([...headings(reference).filter((h) => SHARED_HEADINGS.includes(h) || SECTION_TARGETS[h] === 'vue')]);
    expect(out).toContain('In a .vue file');
    expect(out).not.toContain('In a .svelte file');
    expect(out).not.toContain('On a server (Express, NestJS, Hono, Eleventy)');
  });

  it('treats html as server and keeps several targets in order', () => {
    const out = headings(filterReference(reference, ['html', 'react']));
    expect(out).toContain('On a server (Express, NestJS, Hono, Eleventy)');
    expect(out.indexOf('In a .jsx or .tsx file')).toBeLessThan(out.indexOf('On a server (Express, NestJS, Hono, Eleventy)'));
    expect(out).not.toContain('In a .vue file');
  });

  it('rejects an unknown target', () => {
    expect(() => filterReference(reference, ['rails'])).toThrow(/rails/);
  });
});

describe('detectTargets', () => {
  it('reads the @braceml packages of dependencies and devDependencies', () => {
    const pkg = JSON.stringify({ dependencies: { '@braceml/svelte': '^1' }, devDependencies: { '@braceml/express': '^1', vite: '^5' } });
    expect(detectTargets(pkg)).toEqual(['svelte', 'server']);
  });

  it('finds nothing without a package.json, with bad JSON or without @braceml packages', () => {
    expect(detectTargets(undefined)).toEqual([]);
    expect(detectTargets('{')).toEqual([]);
    expect(detectTargets('{"dependencies":{"react":"1"}}')).toEqual([]);
  });
});

describe('claudeNote', () => {
  const note = "CLAUDE.md doesn't mention AGENTS.md: add '@AGENTS.md' to it for Claude Code.";
  it('is printed when CLAUDE.md has no @AGENTS.md line', () => {
    expect(claudeNote('# Notes\n')).toBe(note);
  });
  it('is not printed when it has the line, or there is no CLAUDE.md', () => {
    expect(claudeNote('# Notes\n@AGENTS.md\n')).toBeUndefined();
    expect(claudeNote('@AGENTS.md\r\n')).toBeUndefined();
    expect(claudeNote(undefined)).toBeUndefined();
  });
});

describe('filterReference with CRLF line endings (audit 12-20 WP18)', () => {
  const lf = read('docs/llms.txt').replace(/\r\n/g, '\n');
  const crlf = lf.replace(/\n/g, '\r\n');

  it('filters by target as it does for LF, only the line endings differ', () => {
    const out = filterReference(crlf, ['vue']);
    expect(out).toBe(filterReference(lf, ['vue']).replace(/\n/g, '\r\n'));
    expect(out).toContain('## In a .vue file');
    expect(out).not.toContain('## In a .svelte file');
  });
});

describe('writeAgents (audit 12-20 WP18)', () => {
  const reference = read('docs/llms.txt');
  const temp = () => mkdtempSync(join(tmpdir(), 'braceml-agents-'));

  it('braceml agents CLAUDE.md does not say that CLAUDE.md lacks @AGENTS.md', () => {
    const dir = temp();
    const lines: string[] = [];
    writeAgents(join(dir, 'CLAUDE.md'), reference, [], (line) => lines.push(line));
    expect(lines).toEqual([`Created ${join(dir, 'CLAUDE.md')}`]);
  });

  it('still says it for AGENTS.md when CLAUDE.md lacks the line', () => {
    const dir = temp();
    writeFileSync(join(dir, 'CLAUDE.md'), '# Notes\n');
    const lines: string[] = [];
    writeAgents(join(dir, 'AGENTS.md'), reference, [], (line) => lines.push(line));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("CLAUDE.md doesn't mention AGENTS.md");
  });

  it('filters by --target when the reference has CRLF line endings', () => {
    const dir = temp();
    writeAgents(join(dir, 'AGENTS.md'), reference.replace(/\r?\n/g, '\r\n'), ['vue'], () => {});
    const text = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    expect(text).toContain('## In a .vue file');
    expect(text).not.toContain('## In a .svelte file');
  });

  it('rejects an unknown target before it writes', () => {
    const dir = temp();
    expect(() => writeAgents(join(dir, 'AGENTS.md'), reference, ['rails'], () => {})).toThrow(/Unknown target 'rails'/);
  });
});
