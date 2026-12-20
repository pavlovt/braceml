import { BraceMLError, originalOffset, positionAt } from '@braceml/core';
import type { Diagnostic, Segment } from '@braceml/core';
import { compileSvelteFile } from './index.js';
import type { BraceMLPreprocessorOptions } from './index.js';

/** the part of an ESLint message the processor reads and moves */
export interface LintMessage {
  ruleId?: string | null;
  severity: number;
  message: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  fix?: unknown;
  suggestions?: unknown;
  [key: string]: unknown;
}

/** what preprocess knows of a file until its postprocess: the text of the file, and what came of it */
type Entry = { source: string; error: BraceMLError } | { source: string; segments: Segment[][]; warnings: Diagnostic[] };

/** the place of an offset range of `source`, as an ESLint message has it */
function span(source: string, start: number, end: number | undefined) {
  const from = positionAt(source, start);
  const to = end !== undefined && end > start ? positionAt(source, end) : null;
  return { line: from.line, column: from.column, ...(to ? { endLine: to.line, endColumn: to.column } : {}) };
}

/**
 * ESLint processor for `.svelte` files with `<template lang="braceml">` blocks. `eslint-plugin-svelte` can't read a
 * block, so the processor gives ESLint a copy of the file in which each block is compiled to Svelte markup, and moves
 * every message back to its line and column in the BraceML source. A BraceML syntax error is reported as an error of
 * the rule `braceml/syntax` (each error of the file is a message), and the file isn't linted then. What `braceml lint`
 * warns about in a template is a warning of the rule `braceml/lint`. A file with no block is linted as it is. Fixes and
 * suggestions are dropped, since their offsets are in the copy.
 *
 * ```js
 * // eslint.config.js
 * import { processor } from '@braceml/svelte/eslint';
 * export default [{ files: ['**\/*.svelte'], processor }];
 * ```
 */
export function createProcessor(options: BraceMLPreprocessorOptions = {}) {
  // by file name, from preprocess to postprocess of the same run
  const state = new Map<string, Entry>();
  return {
    meta: { name: '@braceml/svelte' },
    supportsAutofix: false,
    preprocess(text: string, filename: string): string[] {
      // whatever an earlier run of this file left, such as one that stopped before postprocess
      state.delete(filename);
      let result: ReturnType<typeof compileSvelteFile>;
      try {
        result = compileSvelteFile(text, { ...options, filename });
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        state.set(filename, { source: text, error: err });
        return [];
      }
      if (!result) return [text];
      state.set(filename, { source: text, segments: result.segments, warnings: result.warnings });
      // a string, not `{ text, filename }`: ESLint lints a string under the name of the file, and with its config (which
      // has this processor already), while an object is a file of its own name, in a folder named like this file
      return [result.code];
    },
    postprocess(messages: LintMessage[][], filename: string): LintMessage[] {
      const entry = state.get(filename);
      state.delete(filename);
      const all = messages.flat();
      if (!entry) return all;
      const { source } = entry;
      if ('error' in entry) {
        const { error } = entry;
        return [error, ...(error.others ?? [])].map((e) => ({
          ruleId: 'braceml/syntax',
          severity: 2,
          message: e.reason,
          ...span(source, e.offset, e.endOffset),
        }));
      }
      const back = (line: number | undefined, column: number | undefined) => {
        if (line === undefined || column === undefined) return null;
        const offset = originalOffset(entry.segments, line - 1, column - 1, source);
        return offset === null ? null : positionAt(source, offset);
      };
      const moved = all.map(({ fix: _fix, suggestions: _suggestions, ...message }) => {
        const start = back(message.line, message.column);
        const end = back(message.endLine, message.endColumn);
        if (start) {
          message.line = start.line;
          message.column = start.column;
        }
        // an end that maps before the start would make ESLint underline nothing
        if (end && start && (end.line > start.line || (end.line === start.line && end.column >= start.column))) {
          message.endLine = end.line;
          message.endColumn = end.column;
        } else {
          delete message.endLine;
          delete message.endColumn;
        }
        return message;
      });
      const warnings = entry.warnings.map((w) => ({
        ruleId: 'braceml/lint',
        severity: 1,
        message: w.message,
        ...span(source, w.start, w.end),
      }));
      return [...moved, ...warnings];
    },
  };
}

export const processor = createProcessor();
