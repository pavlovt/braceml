import { parse } from './parser.js';
import { findTemplates } from './templates.js';
import type { FileKind } from './templates.js';
import { walk } from './walk.js';

/** Words of a class list that are plain class names: `{…}` and `$` are expression text. */
function words(list: string, out: Set<string>): void {
  for (const word of list.split(/\s+/)) if (word && !/[{}$]/.test(word)) out.add(word);
}

/** The text of every string literal in an expression, split into words. */
function literals(expression: string, out: Set<string>): void {
  for (let i = 0; i < expression.length; i++) {
    const quote = expression[i];
    if (quote !== "'" && quote !== '"' && quote !== '`') continue;
    let end = i + 1;
    while (end < expression.length && expression[end] !== quote) end += expression[end] === '\\' ? 2 : 1;
    words(expression.slice(i + 1, end), out);
    i = end;
  }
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
          else if (a.value) words(a.value, found);
        }
      }
    });
  }
  return [...found].sort();
}
