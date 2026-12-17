import { BraceMLError, findTemplates, parse, printMarkup, walk } from '@braceml/core';
import { printJsx } from '@braceml/react/compiler';
import { printAstro } from '@braceml/astro';
import { angularDialect } from '@braceml/angular';
import { compileHtmlModule } from '@braceml/html';
import { vueDialect } from '@braceml/vue';
import type { Template } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { DiagnosticSeverity } from 'vscode-languageserver';
import type { Diagnostic } from 'vscode-languageserver';
import { documentKind, findRegions } from './regions.js';
import type { Region } from './regions.js';

export interface DiagnosticOptions {
  allowUnknownTags?: boolean;
}

interface Problem {
  message: string;
  start: number;
  end: number;
  severity: DiagnosticSeverity;
}

export function getDiagnostics(document: TextDocument, options: DiagnosticOptions = {}): Diagnostic[] {
  const diagnostics = findRegions(document).flatMap((region) =>
    checkRegion(region, options).map((p) => ({
      range: { start: document.positionAt(region.fileOffset(p.start)), end: document.positionAt(region.fileOffset(p.end)) },
      severity: p.severity,
      source: 'braceml',
      message: p.message,
    })),
  );
  // findRegions skips a block with no end tag; strict reading says where it opens
  try {
    findTemplates(document.getText(), documentKind(document), { strict: true });
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    const end = document.getText().indexOf('>', err.offset) + 1;
    diagnostics.push({
      range: { start: document.positionAt(err.offset), end: document.positionAt(end || err.offset + 9) },
      severity: DiagnosticSeverity.Error,
      source: 'braceml',
      message: 'The <template lang="braceml"> block is never closed',
    });
  }
  return diagnostics;
}

function checkRegion({ source, target }: Region, options: DiagnosticOptions): Problem[] {
  const errors: BraceMLError[] = [];
  let ast;
  try {
    ast = parse(source, { allowUnknownTags: options.allowUnknownTags, errors });
  } catch (err) {
    // an error the parser can't recover from ends the file
    if (!(err instanceof BraceMLError)) throw err;
    return [...errors, err].map((e) => toProblem(source, e));
  }
  if (errors.length > 0) return [...errors.map((err) => toProblem(source, err)), ...lint(ast, source)];
  try {
    // the printer rejects things the parser accepts, such as a void element with a body
    if (target === 'react') printJsx(ast, { source });
    else if (target === 'astro') printAstro(ast, { source });
    else if (target === 'vue') printMarkup(ast, { target: vueDialect(ast), source });
    else if (target === 'angular') printMarkup(ast, { target: angularDialect(ast), source });
    else if (target === 'braceml' && startsWithProps(ast)) {
      // a component or view for the html target: it declares its names with @props
      compileHtmlModule(source, { allowUnknownTags: options.allowUnknownTags });
    } else {
      // a .braceml file is checked as svelte, but may also be an html page that starts with a doctype
      const children = target === 'braceml' ? ast.children.filter((n) => n.type !== 'Doctype') : ast.children;
      printMarkup({ ...ast, children }, { target: 'svelte', source });
    }
    return lint(ast, source);
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    return [toProblem(source, err)];
  }
}

function startsWithProps(ast: Template): boolean {
  const first = ast.children.find((n) => n.type !== 'Comment');
  return first?.type === 'Special' && first.kind === 'props';
}

function toProblem(source: string, err: BraceMLError): Problem {
  const word = wordRange(source, err.offset);
  const { start } = word;
  const end = err.endOffset !== undefined && err.endOffset > start ? Math.min(err.endOffset, source.length) : word.end;
  return { message: err.reason, start, end, severity: DiagnosticSeverity.Error };
}

/** Code that compiles without an error but doesn't do what it looks like it does. */
function lint(ast: Template, source: string): Problem[] {
  const problems: Problem[] = [];
  walk(ast, (node) => {
    if (node.type !== 'Element') return;

    const only = node.children?.length === 1 ? node.children[0] : undefined;
    if (
      only?.type === 'Element' &&
      only.children === null &&
      only.attributes.length === 0 &&
      source[only.loc.start - 1] === '{' &&
      source[only.loc.end] === '}'
    ) {
      problems.push({
        message: `'{${only.name}}' opens a children block, so this is a <${only.name}> child. For a prop, write ${only.name}={${only.name}}.`,
        start: only.loc.start - 1,
        end: only.loc.end + 1,
        severity: DiagnosticSeverity.Warning,
      });
    }

    node.classes.forEach((name, i) => {
      if (i === 0 || !/^\d/.test(name)) return;
      const text = `${node.classes[i - 1]}.${name}`;
      const at = source.indexOf(`.${text}`, node.loc.start);
      if (at === -1) return;
      problems.push({
        message: `This reads as two classes, '${node.classes[i - 1]}' and '${name}'. For a class with a dot, write class="${text}".`,
        start: at + 1,
        end: at + 1 + text.length,
        severity: DiagnosticSeverity.Warning,
      });
    });
  });
  return problems;
}

/** the word at `offset`, or one character when there is no word */
function wordRange(source: string, offset: number): { start: number; end: number } {
  const start = Math.min(offset, Math.max(source.length - 1, 0));
  const word = /^[\w:-]+/.exec(source.slice(start, start + 64));
  return { start, end: Math.min(start + (word ? word[0].length : 1), source.length) };
}
