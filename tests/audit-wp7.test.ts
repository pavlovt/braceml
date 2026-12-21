import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docLink } from '../playground/src/lib/docs-link.js';
import { previewWebviewOptions } from '../editors/vscode/src/preview-options.js';

// WP7 of the 2026-12-20 audit (S8, S9)
describe('release.yml', () => {
  const yml = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = yml.indexOf('\n  publish:');
  const publish = yml.slice(start);

  it('has a publish job', () => {
    expect(start).toBeGreaterThan(0);
  });

  it('installs with --ignore-scripts in the publish job', () => {
    const installs = publish.split('\n').filter((l) => /pnpm install/.test(l));
    expect(installs.length).toBeGreaterThan(0);
    for (const line of installs) expect(line).toContain('--ignore-scripts');
  });

  it('runs no build, test or lifecycle script before publishing', () => {
    const runs = publish.split('\n').filter((l) => /^\s*-?\s*run:/.test(l));
    for (const line of runs) expect(line).not.toMatch(/pnpm (run |build|test|typecheck|rebuild|exec|dlx)|npm (run|rebuild)|node /);
    expect(publish).not.toMatch(/\bprepare\b|\bprepublish\b/);
  });
});

describe('the playground docs page', () => {
  it('refuses a javascript: link and prints its text', () => {
    expect(docLink('javascript:alert(1)', 'x')).toBe('x');
    expect(docLink('JaVaScript:alert(1)', 'x')).toBe('x');
    expect(docLink('data:text/html,<b>', 'x')).toBe('x');
  });

  it('escapes the URL', () => {
    expect(docLink('https://a.test/?q="><script>&x=1', 't')).toBe('<a href="https://a.test/?q=&quot;&gt;&lt;script&gt;&amp;x=1">t</a>');
  });

  it('points a relative link into the repo and keeps same-page links', () => {
    expect(docLink('server.md', 't')).toBe('<a href="https://github.com/pavlovt/braceml/blob/main/docs/server.md">t</a>');
    expect(docLink('#x', 't')).toBe('<a href="#x">t</a>');
  });
});

describe('the vscode preview webview', () => {
  it('can read no local folder', () => {
    expect(previewWebviewOptions.localResourceRoots).toEqual([]);
  });
  it('is the option set preview.ts passes', () => {
    const src = readFileSync(new URL('../editors/vscode/src/preview.ts', import.meta.url), 'utf8');
    expect(src).toContain('previewWebviewOptions');
    expect(src).not.toMatch(/localResourceRoots\s*:\s*\[[^\]]/);
  });
});
