import { describe, expect, it } from 'vitest';
import { targets } from './targets.js';

// AGENTS.md: a name that comes from data is looked up with `Object.hasOwn`. A template name that is also an
// Object.prototype member (`constructor`, `toString`) must behave like any other unknown name, in every target.
// Each template is compiled with such a name and with a harmless one, and the results must match, apart from the name.

const NAMES = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
/** a name of the same shape that is not an Object.prototype member: `__proto__` becomes `__zzzzz__` */
const harmless = (name: string) => name.replace(/[a-z]/gi, 'z');

const templates: Record<string, (name: string) => string> = {
  attribute: (n) => `p ${n}="x" 'a'`,
  directive: (n) => `p ${n}:x={y} 'a'`,
  'class name': (n) => `p.${n} 'a'`,
  filter: (n) => `p '{v -> ${n}}'`,
  event: (n) => `button on${n.toLowerCase()}={f} 'a'`,
  'component attribute': (n) => `Card ${n}="x"`,
};

function run(target: string, source: string, name: string): string {
  let result: string;
  try {
    result = targets[target].compile(source, { filename: 'input.braceml' });
  } catch (error) {
    result = `error: ${(error as Error).message}`;
  }
  // the name, in any case, and a position, which depends on the length of the name
  return result.replace(new RegExp(name, 'gi'), 'NAME').replace(/:\d+:\d+/g, '');
}

describe('a name that is an Object.prototype member', () => {
  for (const [target] of Object.entries(targets)) {
    for (const [what, template] of Object.entries(templates)) {
      for (const name of NAMES) {
        it(`${target}: as ${what} (${name}) is like any other name`, () => {
          expect(run(target, template(name), name)).toBe(run(target, template(harmless(name)), harmless(name)));
        });
      }
    }
  }
});
