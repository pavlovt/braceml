import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import oniguruma from 'vscode-oniguruma';
import vsctm from 'vscode-textmate';
import type { BraceMLError } from '@braceml/core';
import { parse, walk } from '@braceml/core';

// tests/grammar.test.ts has the hand-written cases of the TextMate grammar. The audit found it broken for
// `p 'Use { to open'`, backtick blocks and a backtick in a JSX injection, which a check over the fixtures would have
// caught. Three things can be checked with no reference output: no string that ends its line goes on in the next, the
// scopes are back to the root at the end of the file, and an element that starts a line has the scope of its kind.

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../spec/fixtures/', import.meta.url));
const grammarPath = new URL('../editors/vscode/syntaxes/braceml.tmLanguage.json', import.meta.url);

/** Fixtures the checks don't apply to, as `fixture`, with the reason. */
const exceptions: Record<string, string> = {};

// VS Code gives the grammar its JavaScript; here a stand-in that reads what decides where an expression ends: strings and comments
const JS_STUB = vsctm.parseRawGrammar(
  JSON.stringify({
    scopeName: 'source.js',
    patterns: [
      { name: 'string.quoted.single.js', match: "'(?:[^'\\\\\\n]|\\\\.)*'" },
      { name: 'string.quoted.double.js', match: '"(?:[^"\\\\\\n]|\\\\.)*"' },
      { name: 'string.template.js', match: '`(?:[^`\\\\]|\\\\.)*`' },
      { name: 'comment.line.js', match: '//.*$' },
      { name: 'comment.block.js', begin: '/\\*', end: '\\*/' },
    ],
  }),
  'stub.json',
);

let grammar: vsctm.IGrammar;
beforeAll(async () => {
  await oniguruma.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer).catch(() => {});
  const registry = new vsctm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (s: string[]) => new oniguruma.OnigScanner(s),
      createOnigString: (s: string) => new oniguruma.OnigString(s),
    }),
    loadGrammar: async (scope: string) =>
      scope === 'source.braceml'
        ? vsctm.parseRawGrammar(readFileSync(grammarPath, 'utf8'), grammarPath.pathname)
        : scope === 'source.js'
          ? JS_STUB
          : null,
  });
  grammar = (await registry.loadGrammar('source.braceml'))!;
});

/** a string that is closed at the end of its line, or not at all: a text in `'` or `"`, an attribute value */
const SINGLE_LINE_STRING = /^string\.quoted\.(?:single\.|double\.)?braceml$/;

/** the kind of an element by how it starts, which says what its first token should be */
const kindOf = (first: string) => (/[A-Z]/.test(first) ? 'component' : /[a-z]/.test(first) ? 'tag' : first === '.' ? 'class' : first === '#' ? 'id' : 'other');

const fixtures = readdirSync(root).filter((name) => !(name in exceptions));
const tokenized = new Map<string, { scopes: string[][]; end: string[] }>();

function tokenize(name: string, input: string) {
  const hit = tokenized.get(name);
  if (hit) return hit;
  let state = vsctm.INITIAL;
  const scopes: string[][] = [];
  for (const line of input.split('\n')) {
    const r = grammar.tokenizeLine(line, state);
    scopes.push(r.tokens.map((t) => t.scopes.join(' ')));
    state = r.ruleStack;
  }
  const end = grammar.tokenizeLine('', state).tokens[0].scopes;
  const result = { scopes, end };
  tokenized.set(name, result);
  return result;
}

describe.each(fixtures)('grammar and fixture %s', (name) => {
  const input = readFileSync(join(root, name, 'input.braceml'), 'utf8');

  it('has no string that goes on past the end of its line', () => {
    const lines = tokenize(name, input).scopes;
    const wrong = lines.flatMap((tokens, i) => (i > 0 && SINGLE_LINE_STRING.test(tokens[0]?.split(' ').pop() ?? '') ? [i + 1] : []));
    expect(wrong, 'lines that start inside a single-line string').toEqual([]);
  });

  it('is back at the root scope at the end of the file', () => {
    expect(tokenize(name, input).end).toEqual(['source.braceml']);
  });
});

describe('the scope of an element that starts a line', () => {
  it('is the same for every element of a kind', () => {
    const byKind = new Map<string, Map<string, string[]>>();
    for (const name of fixtures) {
      const input = readFileSync(join(root, name, 'input.braceml'), 'utf8');
      const errors: BraceMLError[] = [];
      let ast;
      try {
        ast = parse(input, { allowUnknownTags: true, errors, filename: 'input.braceml' });
      } catch {
        continue;
      }
      const lines = input.split('\n');
      const starts = new Set<number>();
      let offset = 0;
      for (const line of lines) {
        starts.add(offset);
        offset += line.length + 1;
      }
      const tokens = tokenize(name, input).scopes;
      walk(ast, (node) => {
        if (node.type !== 'Element' || !starts.has(node.loc.start)) return;
        const line = input.slice(0, node.loc.start).split('\n').length - 1;
        const kinds = byKind.get(kindOf(input[node.loc.start])) ?? new Map<string, string[]>();
        const scope = tokens[line][0];
        kinds.set(scope, [...(kinds.get(scope) ?? []), `${name}:${line + 1}`]);
        byKind.set(kindOf(input[node.loc.start]), kinds);
      });
    }
    expect(byKind.size).toBeGreaterThan(1);
    const split = [...byKind].filter(([, scopes]) => scopes.size > 1).map(([kind, scopes]) => ({ kind, scopes: Object.fromEntries(scopes) }));
    expect(split).toEqual([]);
  });
});
