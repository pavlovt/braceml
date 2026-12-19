import { BraceMLError, diagnose, findTemplates, printMarkup } from '@braceml/core';
import { printJsx } from '@braceml/react/compiler';
import { printAstro } from '@braceml/astro';
import { angularDialect } from '@braceml/angular';
import { compileHtmlModule } from '@braceml/html';
import { vueDialect } from '@braceml/vue';
import type { Diagnostic as CoreDiagnostic, Template } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { DiagnosticSeverity } from 'vscode-languageserver';
import type { Diagnostic } from 'vscode-languageserver';
import { documentKind, findRegions } from './regions.js';
import type { Region } from './regions.js';

export interface DiagnosticOptions {
  allowUnknownTags?: boolean;
}

export function getDiagnostics(document: TextDocument, options: DiagnosticOptions = {}): Diagnostic[] {
  const diagnostics = findRegions(document).flatMap((region) =>
    checkRegion(region, options).map((p) => ({
      range: { start: document.positionAt(region.fileOffset(p.start)), end: document.positionAt(region.fileOffset(p.end)) },
      severity: p.severity === 'error' ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning,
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

function checkRegion({ source, target }: Region, options: DiagnosticOptions): CoreDiagnostic[] {
  return diagnose(source, { allowUnknownTags: options.allowUnknownTags, target, print: printer(target, source, options) });
}

/**
 * the printer of the target, to find what only it rejects, such as a void element with a body. `braceml lint` has the
 * same code, in packages/cli/src/lint-command.ts: keep them alike. It also takes `-t html` and a `markdown` option.
 */
function printer(target: Region['target'], source: string, options: DiagnosticOptions): (ast: Template) => unknown {
  return (ast) => {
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
  };
}

function startsWithProps(ast: Template): boolean {
  const first = ast.children.find((n) => n.type !== 'Comment');
  return first?.type === 'Special' && first.kind === 'props';
}
