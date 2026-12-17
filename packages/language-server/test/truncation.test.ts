import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { BraceMLError, format, parse } from '@braceml/core';
import { getDiagnostics } from '../src/index.js';

// Someone typing leaves a template cut off at every offset in turn. The parser, the formatter and the
// language server may report an error there, but none of them may crash.
// Every fixture is under a kilobyte, so each one is cut at every offset.

const root = fileURLToPath(new URL('../../../spec/fixtures/', import.meta.url));

describe.each(readdirSync(root))('truncated fixture %s', (name) => {
  const input = readFileSync(join(root, name, 'input.braceml'), 'utf8');
  const cuts = Array.from({ length: input.length + 1 }, (_, i) => input.slice(0, i));

  // With `errors`, the parser records what is wrong and goes on, as the language server needs. It is
  // stricter than "throws only a BraceMLError": a parse that throws there ends the diagnostics at the
  // first error, which is what an unclosed `/*` did before.
  it('parse with an errors list returns, and its errors are inside the text', () => {
    for (const source of cuts) {
      const errors: BraceMLError[] = [];
      try {
        parse(source, { allowUnknownTags: true, errors });
      } catch (err) {
        throw new Error(`cut at ${source.length}: ${String(err)}`, { cause: err });
      }
      for (const error of errors) {
        expect(error.offset, `cut at ${source.length}`).toBeGreaterThanOrEqual(0);
        expect(error.offset, `cut at ${source.length}`).toBeLessThanOrEqual(source.length);
      }
    }
  });

  it('diagnostics never throw and stay inside the text', () => {
    for (const source of cuts) {
      const document = TextDocument.create('file:///a.braceml', 'braceml', 1, source);
      let diagnostics;
      try {
        diagnostics = getDiagnostics(document, { allowUnknownTags: true });
      } catch (err) {
        throw new Error(`cut at ${source.length}: ${String(err)}`, { cause: err });
      }
      for (const { range } of diagnostics) {
        const start = document.offsetAt(range.start);
        const end = document.offsetAt(range.end);
        // offsetAt clamps a position that is outside the text, so a round trip shows one
        expect(document.positionAt(start), `cut at ${source.length}`).toEqual(range.start);
        expect(document.positionAt(end), `cut at ${source.length}`).toEqual(range.end);
        expect(start, `cut at ${source.length}`).toBeLessThanOrEqual(end);
      }
    }
  });

  it('a cut that parses without errors formats, and formatting twice changes nothing', () => {
    for (const source of cuts) {
      const errors: BraceMLError[] = [];
      try {
        parse(source, { allowUnknownTags: true, keepComments: true, errors });
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        continue;
      }
      if (errors.length > 0) continue;
      // format throws when its own check finds that the output means something else
      const once = format(source);
      expect(format(once), `cut at ${source.length}`).toBe(once);
    }
  });
});
