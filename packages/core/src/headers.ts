/** Reads the parts of block headers: `each` and `await` headers, `case` lists and snippet signatures. */
import type { EachBlock } from './ast.js';
import { skipBalanced, typeArgumentsEnd, walkCode } from './scan.js';

/** index of a whitespace-delimited word at nesting depth 0, or -1 */
export function findTopLevelWord(text: string, word: string): number {
  const r = walkCode(
    text,
    0,
    (i, depth) =>
      depth === 0 &&
      text.startsWith(word, i) &&
      (i === 0 || /\s/.test(text[i - 1])) &&
      (i + word.length === text.length || /\s/.test(text[i + word.length])),
  );
  return r.unclosed || r.end >= text.length ? -1 : r.end;
}

/** splits on commas that are not inside brackets or strings */
export function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let from = 0;
  walkCode(text, 0, (i, depth) => {
    if (text[i] === ',' && depth === 0) {
      parts.push(text.slice(from, i).trim());
      from = i + 1;
    }
  });
  parts.push(text.slice(from).trim());
  return parts;
}

function lastTopLevelComma(text: string): number {
  let found = -1;
  walkCode(text, 0, (i, depth) => {
    if (text[i] === ',' && depth === 0) found = i;
  });
  return found;
}

export function splitEachHeader(header: string): Pick<EachBlock, 'collection' | 'pattern' | 'index' | 'key'> {
  const asAt = findTopLevelWord(header, 'as');
  if (asAt === -1) {
    // Svelte 5 allows `{#each items}` / `{#each items, i}`
    const comma = lastTopLevelComma(header);
    if (comma === -1) return { collection: header, pattern: '', index: null, key: null };
    return {
      collection: header.slice(0, comma).trim(),
      pattern: '',
      index: header.slice(comma + 1).trim() || null,
      key: null,
    };
  }
  const collection = header.slice(0, asAt).trim();
  let rest = header.slice(asAt + 2).trim();
  let key: string | null = null;

  // the key is the last top-level `(` after a space or comma that closes at the end
  const open = walkCode(rest, 0, (i, depth) => {
    if (rest[i] !== '(' || depth !== 0 || i === 0 || !/[\s,]/.test(rest[i - 1])) return;
    const r = skipBalanced(rest, i);
    return !r.unclosed && r.end === rest.length;
  });
  if (open.end < rest.length && !open.unclosed) {
    key = rest.slice(open.end + 1, -1).trim();
    rest = rest.slice(0, open.end).trim();
  }

  let index: string | null = null;
  const comma = lastTopLevelComma(rest);
  if (comma !== -1) {
    index = rest.slice(comma + 1).trim() || null;
    rest = rest.slice(0, comma).trim();
  }
  return { collection, pattern: rest, index, key };
}

/** `row<T>(item: T)` → name `row`, generics `T` (or null), params `item: T` */
export function splitSnippetSignature(signature: string): { name: string; generics: string | null; params: string } {
  const lt = signature.search(/[<(]/);
  const gt = signature[lt] === '<' ? typeArgumentsEnd(signature, lt) : -1;
  const open = signature.indexOf('(', gt === -1 ? 0 : gt);
  const head = signature.slice(0, open);
  return {
    name: (lt === -1 ? head : head.slice(0, lt)).trim(),
    generics: lt === -1 || signature[lt] === '(' ? null : head.slice(lt + 1, gt === -1 ? head.lastIndexOf('>') : gt - 1).trim(),
    params: signature.slice(open + 1, signature.lastIndexOf(')')).trim(),
  };
}
