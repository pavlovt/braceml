import { describe, expect, it } from 'vitest';
import { braceml as astro } from '@braceml/astro/vite';
import { braceml as react } from '@braceml/react/vite';
import { braceml as vue } from '@braceml/vue/vite';

const reactSource = "import { braceml } from '@braceml/react';\nexport const A = () => braceml`\n  p 'x'\n`;\n";
const vueSource = '<template lang="braceml">\n  p \'x\'\n</template>\n';
const astroSource = '---\n---\n<template lang="braceml">\n  p \'x\'\n</template>\n';

/** the transform hook of a plugin, whether it is a function or an object with a handler */
function transformOf(plugin: any): (code: string, id: string) => unknown {
  const hook = plugin.transform;
  return typeof hook === 'function' ? hook : hook.handler;
}

describe('the Vite plugins and node_modules', () => {
  const cases = [
    ['react', react, reactSource, 'a.jsx'],
    ['vue', vue, vueSource, 'a.vue'],
    ['astro', astro, astroSource, 'a.astro'],
  ] as const;

  it.each(cases)('%s leaves a file under node_modules alone, with / or \\ in the path', (_name, make, source, file) => {
    const transform = transformOf(make());
    for (const id of [`/p/node_modules/x/${file}`, `C:\\p\\node_modules\\x\\${file}`]) expect(transform(source, id)).toBeNull();
  });

  it.each(cases)('%s still compiles a folder whose name only contains node_modules', (_name, make, source, file) => {
    const transform = transformOf(make());
    for (const dir of ['my_node_modules_x', 'node_modules.bak']) {
      expect(transform(source, `/p/${dir}/${file}`)).not.toBeNull();
      expect(transform(source, `C:\\p\\${dir}\\${file}`)).not.toBeNull();
    }
  });
});
