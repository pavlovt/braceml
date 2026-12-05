import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { check } from '../packages/cli/src/check.js';

// SvelteKit 3 needs Node 22.17
const [major, minor] = process.versions.node.split('.').map(Number);
const supported = major > 22 || (major === 22 && minor >= 17);

const example = fileURLToPath(new URL('../examples/sveltekit-3/', import.meta.url));
// inside the example, so the copy resolves SvelteKit 3 from its node_modules
const dir = join(example, '.check-tmp');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!supported)('braceml check on SvelteKit 3', () => {
  // vite.config.ts imports @braceml/svelte by name, so the packages have to be built
  it('resolves #lib and ./$types in the copy and reports a type error in the template', async () => {
    rmSync(dir, { recursive: true, force: true });
    for (const file of ['package.json', 'tsconfig.json', 'vite.config.ts', 'src']) {
      cpSync(join(example, file), join(dir, file), { recursive: true });
    }
    mkdirSync(join(dir, 'src', 'routes', 'other'));
    writeFileSync(join(dir, 'src', 'routes', 'other', '+page.ts'), "export const load = () => ({ title: 'x' });\n");
    writeFileSync(
      join(dir, 'src', 'routes', 'other', '+page.svelte'),
      [
        '<script lang="ts">',
        "  import UserRow from '#lib/UserRow.svelte';",
        "  import type { PageProps } from './$types';",
        '  let { data }: PageProps = $props();',
        '</script>',
        '',
        '<template lang="braceml">',
        '  ul {',
        '    UserRow user={data.title} onremove={() => {}}',
        '  }',
        '</template>',
        '',
      ].join('\n'),
    );

    const lines: string[] = [];
    const code = await check(dir, { log: (line) => lines.push(line) });
    const output = lines.join('\n');
    // data.title is a string only if ./$types resolved, and UserRow has props only if #lib did
    expect(output).toContain(`${join(dir, 'src', 'routes', 'other', '+page.svelte')}:9:13\nError: Type 'string' is not assignable to type`);
    expect(output).toContain('svelte-check found 1 error and 0 warnings in 1 file');
    expect(code).toBe(1);
  }, 120_000);
});
