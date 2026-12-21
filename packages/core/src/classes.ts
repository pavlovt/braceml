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

const KEY = /[A-Za-z_$][\w$]*/y;
/** the characters after which `{`, `[` or `(` still holds class values (not an index, a block or a function body) */
const VALUE_START = new Set(['', '(', '[', ',', '?', ':', '&', '|']);

/**
 * The unquoted keys of the objects in class position, as clsx reads them: `{ flex: on, hidden }` gives
 * `flex` and `hidden`. Class position is the expression itself and what is nested in it by `[…]`, `(…)`
 * and `{…}` after an operator, a comma or an opening bracket: arrays, call arguments, the branches of a
 * ternary. An index (`sizes[…]`), a spread, a computed key and a number are not keys. Quoted keys are
 * read as strings, with the other literals.
 */
function keys(expression: string, out: Set<string>, hole = false): void {
  // one entry per open bracket: its character and whether its content is class values
  const stack: { open: string; classy: boolean }[] = [{ open: '', classy: true }];
  let prev = '';
  let skipTo = 0;
  walkCode(expression, 0, (i) => {
    if (i < skipTo) return;
    const c = expression[i];
    const top = stack[stack.length - 1];
    if (c === '(' || c === '[' || c === '{') {
      stack.push({ open: c, classy: top.classy && top.open !== '{' && ((VALUE_START.has(prev) && !(hole && prev === '')) || (c === '(' && /[\w$]/.test(prev))) });
    } else if ((c === ')' || c === ']' || c === '}') && stack.length > 1) stack.pop();
    else if (top.open === '{' && top.classy && (prev === '{' || prev === ',') && /[A-Za-z_$]/.test(c)) {
      KEY.lastIndex = i;
      const end = i + (KEY.exec(expression)?.[0].length ?? 1);
      let j = end;
      while (/\s/.test(expression[j] ?? '')) j++;
      if (expression[j] === ':' || expression[j] === ',' || expression[j] === '}') out.add(expression.slice(i, end));
      skipTo = end;
      prev = expression[end - 1];
      return;
    }
    if (!/\s/.test(c)) prev = c;
  }, {
    literal(kind) {
      if (kind !== 'comment') prev = 'L';
    },
  });
}

/**
 * The text of every string literal in an expression, split into words. A template literal gives its
 * text with `{}` in place of each hole, and its holes are read too. Comments and regex literals give nothing.
 */
function literals(expression: string, out: Set<string>, kind: 'class' | 'hole' | 'text' = 'class'): void {
  if (kind !== 'text') keys(expression, out, kind === 'hole');
  walkCode(expression, 0, () => false, {
    literal(kind, start, end, holes) {
      if (kind === 'string') words(expression.slice(start + 1, end - 1), out);
      else if (kind === 'template') {
        let text = '';
        let from = start + 1;
        for (const [open, close] of holes) {
          text += expression.slice(from, open - 2) + '{}';
          from = close + 1;
          literals(expression.slice(open, close), out, 'hole');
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
                literals(part.value, found, 'text');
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
