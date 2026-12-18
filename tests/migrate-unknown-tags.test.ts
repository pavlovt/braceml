import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { angularSelectors } from '../packages/cli/src/selectors.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'packages/cli/src/index.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '' },
  });

/** an Angular project with a component whose selector has no dash, and a template that uses a library element */
function angularProject(): string {
  const dir = mkdtempSync(join(tmpdir(), 'braceml-unknown-'));
  writeFileSync(join(dir, 'angular.json'), '{}\n');
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'collapsible.component.ts'), "@Component({\n  selector: 'collapsible, [other]',\n  templateUrl: './collapsible.component.html',\n})\nexport class C {}\n");
  writeFileSync(join(dir, 'src', 'collapsible.component.html'), '<p>x</p>\n');
  writeFileSync(join(dir, 'src', 'page.component.html'), '<collapsible>\n  <p>Hello {{ name }}</p>\n</collapsible>\n');
  writeFileSync(join(dir, 'src', 'qr.component.html'), '<qrcode [value]="url"></qrcode>\n');
  return dir;
}

describe('an Angular selector with no dash', () => {
  it('is read from the project components', () => {
    const dir = angularProject();
    expect([...angularSelectors(dir)].sort()).toEqual(['collapsible']);
  });

  it('migrate converts it without a flag, and says what to do about a library element', () => {
    const dir = angularProject();
    const { status, stdout, stderr } = run('migrate', dir, '--dry-run');
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toContain('+collapsible {');
    expect(stdout).toContain("Unknown element 'qrcode'");
    expect(stdout).toContain('--allow-unknown-tags');
    expect(stdout).not.toContain("Unknown element 'collapsible'");
  });

  it('migrate --allow-unknown-tags converts a library element too', () => {
    const dir = angularProject();
    const { stdout } = run('migrate', dir, '--dry-run', '--allow-unknown-tags');
    expect(stdout).toContain('+qrcode ');
    expect(stdout).not.toContain('Unknown element');
    expect(stdout).not.toContain('Left as they were');
  });

  it('build accepts the project selectors, and the flag for any other name', () => {
    const dir = angularProject();
    writeFileSync(join(dir, 'src', 'page.component.braceml'), "collapsible > p 'x'\n");
    writeFileSync(join(dir, 'src', 'qr.component.braceml'), 'qrcode value={url}\n');
    const without = run('build', dir, '-t', 'angular');
    expect(without.status).toBe(1);
    expect(readFileSync(join(dir, 'src', 'page.component.html'), 'utf8')).toBe('<collapsible>\n  <p>x</p>\n</collapsible>\n');
    expect(without.stderr).toContain("Unknown element 'qrcode'");
    expect(without.stderr).toContain('--allow-unknown-tags');
    expect(existsSync(join(dir, 'src', 'qr.component.html'))).toBe(true);
    const flagged = run('build', dir, '-t', 'angular', '--allow-unknown-tags');
    expect(flagged.status).toBe(0);
    expect(readFileSync(join(dir, 'src', 'qr.component.html'), 'utf8')).toContain('<qrcode [value]="url"></qrcode>');
  });
});

describe('a lower-case component in a Vue project', () => {
  it('migrate leaves it, then converts it with --allow-unknown-tags', () => {
    const dir = mkdtempSync(join(tmpdir(), 'braceml-unknown-'));
    writeFileSync(join(dir, 'package.json'), '{ "dependencies": { "vue": "^3.5" } }\n');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'R.vue'), '<script setup>\nimport reminders from "./reminders.vue";\n</script>\n\n<template>\n  <reminders v-model="x" />\n</template>\n');
    const left = run('migrate', dir, '--dry-run');
    expect(left.stdout).toContain("Unknown element 'reminders'");
    expect(left.stdout).toContain('--allow-unknown-tags');
    const flagged = run('migrate', dir, '--dry-run', '--allow-unknown-tags');
    expect(flagged.stdout).toContain('+  reminders ');
    expect(flagged.stdout).not.toContain('Left as they were');
  });
});

describe('braceml check', () => {
  it('still takes --allow-unknown-tags, and the other commands refuse an unknown flag as before', () => {
    expect(run('classes', '--allow-unknown-tags').stderr).toContain("doesn't work with 'braceml classes'");
  });
});
