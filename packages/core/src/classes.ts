import { splitInterpolation } from './interpolation.js';
import { parse } from './parser.js';
import { walkCode } from './scan.js';
import { findTemplates } from './templates.js';
import type { FileKind } from './templates.js';
import { walk } from './walk.js';

/** Words of a class list that are plain class names: `{…}` and `$` are expression text. */
function words(list: string, out: Set<string>): void {
  for (const word of list.split(/\s+/)) if (word && !/[{}$]/.test(word)) out.add(word);
}

/**
 * The text of every string literal in an expression, split into words. A template literal gives its
 * text with `{}` in place of each hole, and its holes are read too. Comments and regex literals give nothing.
 */
function literals(expression: string, out: Set<string>): void {
  walkCode(expression, 0, () => false, {
    literal(kind, start, end, holes) {
      if (kind === 'string') words(expression.slice(start + 1, end - 1), out);
      else if (kind === 'template') {
        let text = '';
        let from = start + 1;
        for (const [open, close] of holes) {
          text += expression.slice(from, open - 2) + '{}';
          from = close + 1;
          literals(expression.slice(open, close), out);
        }
        words(text + expression.slice(from, end - 1), out);
      }
    },
  });
}

/**
 * Every class name a file's BraceML templates write: selector classes (`.card.flex`), a static
 * `class`, the strings in `class={…}` and the names of `class:x` directives. Tailwind's scanner
 * reads only the last class of a selector chain, so a build writes these to a file for it.
 * A template that doesn't parse adds nothing.
 */
export function classNames(text: string, kind: FileKind): string[] {
  const found = new Set<string>();
  for (const { source } of findTemplates(text, kind)) {
    let ast;
    try {
      ast = parse(source, { allowUnknownTags: true });
    } catch {
      continue;
    }
    walk(ast, (node) => {
      if (node.type !== 'Element') return;
      for (const c of node.classes) found.add(c);
      for (const a of node.attributes) {
        if (a.kind === 'spread' || a.kind === 'attach') continue;
        if (a.name.startsWith('class:')) found.add(a.name.slice(6));
        else if (a.name === 'class') {
          if (a.kind === 'expression') literals(a.expression, found);
          else if (a.value) {
            let text = '';
            for (const part of splitInterpolation(a.value)) {
              if (part.kind === 'text') text += part.value;
              else {
                text += '{}';
                literals(part.value, found);
              }
            }
            words(text, found);
          }
        }
      }
    });
  }
  return [...found].sort();
}
