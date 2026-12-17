import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fixtureOptions, targets } from './targets.js';

const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));

/**
 * Fixtures whose output differs when the input has CRLF line ends, as `fixture/target`, with the reason. Every
 * other fixture gives the same output (line ends aside), so a CRLF bug fails here on Linux, not only on Windows.
 */
const crlfDifferences: Record<string, string> = {};
const crlf = (text: string) => text.replace(/\r?\n/g, '\r\n');
const lf = (text: string) => text.replace(/\r\n/g, '\n');

describe.each(readdirSync(root))('fixture %s', (name) => {
  const dir = join(root, name);
  const input = readFileSync(join(dir, 'input.braceml'), 'utf8');

  for (const [target, { compile, check }] of Object.entries(targets)) {
    const expectedFile = join(dir, `expected.${target}`);
    const errorFile = join(dir, `error.${target}.txt`);

    if (existsSync(expectedFile)) {
      it(`${target}: matches expected output`, () => {
        expect(compile(input, fixtureOptions(dir))).toBe(readFileSync(expectedFile, 'utf8'));
      });
      const known = crlfDifferences[`${name}/${target}`];
      it(`${target}: ${known ? 'differs' : 'is the same'} with CRLF line ends${known ? `: ${known}` : ''}`, () => {
        const output = lf(compile(crlf(input), fixtureOptions(dir)));
        if (known) expect(output).not.toBe(lf(readFileSync(expectedFile, 'utf8')));
        else expect(output).toBe(lf(readFileSync(expectedFile, 'utf8')));
      });
      // <target>.no-check marks output the target's own compiler can't take, such as Vue syntax
      if (check && !existsSync(join(dir, `${target}.no-check`))) {
        it(`${target}: ${check.description}`, async () => {
          // throws, or rejects, when the output isn't valid
          await check.run(readFileSync(expectedFile, 'utf8'), dir, name);
        });
      }
    }
    if (existsSync(errorFile)) {
      it(`${target}: fails with the expected error`, () => {
        const message = readFileSync(errorFile, 'utf8').trim();
        expect(() => compile(input, fixtureOptions(dir))).toThrow(message);
      });
      it(`${target}: fails with the same error with CRLF line ends`, () => {
        const message = readFileSync(errorFile, 'utf8').trim();
        expect(() => compile(crlf(input), fixtureOptions(dir))).toThrow(message);
      });
    }
  }
});
