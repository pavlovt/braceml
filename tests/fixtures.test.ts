import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { targets } from './targets.js';

const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));

describe.each(readdirSync(root))('fixture %s', (name) => {
  const dir = join(root, name);
  const input = readFileSync(join(dir, 'input.braceml'), 'utf8');

  for (const [target, { compile, check }] of Object.entries(targets)) {
    const expectedFile = join(dir, `expected.${target}`);
    const errorFile = join(dir, `error.${target}.txt`);

    if (existsSync(expectedFile)) {
      it(`${target}: matches expected output`, () => {
        expect(compile(input, { filename: 'input.braceml' })).toBe(readFileSync(expectedFile, 'utf8'));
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
        expect(() => compile(input, { filename: 'input.braceml' })).toThrow(message);
      });
    }
  }
});
