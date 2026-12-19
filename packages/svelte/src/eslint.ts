import { BraceMLError, originalOffset, positionAt } from '@braceml/core';
import type { Segment } from '@braceml/core';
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

interface Compiled {
  source: string;
  segments: Segment[][];
}

/**
 * ESLint processor for `.svelte` files with `<template lang="braceml">` blocks. `eslint-plugin-svelte` can't read a
 * block, so the processor gives ESLint a copy of the file in which each block is compiled to Svelte markup, and moves
 * every message back to its line and column in the BraceML source. A BraceML syntax error is reported as an error of
 * the rule `braceml/syntax`, and the file isn't linted then. A file with no block is linted as it is. Fixes and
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
  const state = new Map<string, Compiled | BraceMLError>();
  return {
    meta: { name: '@braceml/svelte' },
    supportsAutofix: false,
    preprocess(text: string, filename: string): (string | { text: string; filename: string })[] {
      let result: ReturnType<typeof compileSvelteFile>;
      try {
        result = compileSvelteFile(text, { ...options, filename });
      } catch (err) {
        if (!(err instanceof BraceMLError)) throw err;
        state.set(filename, err);
        return [];
      }
      if (!result) return [text];
      state.set(filename, { source: text, segments: result.segments });
      // the name makes ESLint read the copy with the config of `**/*.svelte`
      return [{ text: result.code, filename: '0.svelte' }];
    },
    postprocess(messages: LintMessage[][], filename: string): LintMessage[] {
      const entry = state.get(filename);
      state.delete(filename);
      if (entry instanceof BraceMLError) {
        return [{ ruleId: 'braceml/syntax', severity: 2, message: entry.message, line: entry.line, column: entry.column }];
      }
      const all = messages.flat();
      if (!entry) return all;
      const back = (line: number | undefined, column: number | undefined) => {
        if (line === undefined || column === undefined) return null;
        const offset = originalOffset(entry.segments, line - 1, column - 1);
        return offset === null ? null : positionAt(entry.source, offset);
      };
      return all.map(({ fix: _fix, suggestions: _suggestions, ...message }) => {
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
    },
  };
}

export const processor = createProcessor();
