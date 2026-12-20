#!/usr/bin/env node
import { BraceMLError, formatTemplates } from '@braceml/core';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { createConnection, ProposedFeatures, TextDocuments, TextDocumentSyncKind } from 'vscode-languageserver/node';
import { getCodeActions } from './actions.js';
import { getCompletions } from './completion.js';
import { getDiagnostics } from './diagnostics.js';
import type { DiagnosticOptions } from './diagnostics.js';
import { safely } from './guard.js';
import {
  InvalidNameError,
  getDefinition,
  getDocumentSymbols,
  getFoldingRanges,
  getReferences,
  getRename,
  prepareRename,
} from './features.js';
import { getHover } from './hover.js';
import { documentKind } from './regions.js';

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
/** what the client passed at the start; the settings it sends later are laid over it */
let initial: DiagnosticOptions = {};
let options: DiagnosticOptions = {};

/** runs a feature for a request: what it throws is logged, and the request answers with `fallback` */
const guarded = <T>(name: string, fallback: T, fn: () => T, rethrow?: (err: unknown) => boolean): T =>
  safely(name, fallback, fn, (message) => connection.console.error(message), rethrow);

function validate(document: TextDocument): void {
  connection.sendDiagnostics({ uri: document.uri, diagnostics: guarded('Diagnostics', [], () => getDiagnostics(document, options)) });
}

connection.onInitialize(({ initializationOptions }) => {
  initial = initializationOptions ?? {};
  options = initial;
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      // '.' asks for members inside expressions, which the extension forwards to the Svelte or Vue extension
      completionProvider: { triggerCharacters: ['@', '=', '.'] },
      hoverProvider: true,
      documentFormattingProvider: true,
      definitionProvider: true,
      referencesProvider: true,
      renameProvider: { prepareProvider: true },
      documentSymbolProvider: true,
      foldingRangeProvider: true,
      codeActionProvider: { codeActionKinds: ['quickfix'] },
    },
  };
});

connection.onDidChangeConfiguration(({ settings }) => {
  options = { ...initial, ...settings?.braceml };
  documents.all().forEach(validate);
});

documents.onDidChangeContent(({ document }) => validate(document));
documents.onDidClose(({ document }) => connection.sendDiagnostics({ uri: document.uri, diagnostics: [] }));

connection.onCompletion(({ textDocument, position }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Completion', [], () => getCompletions(document, position)) : [];
});

connection.onHover(({ textDocument, position }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Hover', null, () => getHover(document, position)) : null;
});

connection.onDefinition(({ textDocument, position }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Definition', null, () => getDefinition(document, position)) : null;
});

connection.onReferences(({ textDocument, position, context }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('References', [], () => getReferences(document, position, context.includeDeclaration)) : [];
});

connection.onPrepareRename(({ textDocument, position }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Prepare rename', null, () => prepareRename(document, position)) : null;
});

connection.onRenameRequest(({ textDocument, position, newName }) => {
  const document = documents.get(textDocument.uri);
  // a name that is not one is refused to the user; any other error is a bug
  return document ? guarded('Rename', null, () => getRename(document, position, newName), (err) => err instanceof InvalidNameError) : null;
});

connection.onDocumentSymbol(({ textDocument }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Document symbols', [], () => getDocumentSymbols(document)) : [];
});

connection.onFoldingRanges(({ textDocument }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Folding ranges', [], () => getFoldingRanges(document)) : [];
});

connection.onCodeAction(({ textDocument, context }) => {
  const document = documents.get(textDocument.uri);
  return document ? guarded('Code actions', [], () => getCodeActions(document, context.diagnostics)) : [];
});

connection.onDocumentFormatting(({ textDocument, options: { tabSize, insertSpaces } }) => {
  const document = documents.get(textDocument.uri);
  if (!document) return [];
  try {
    const indent = insertSpaces ? ' '.repeat(tabSize) : '\t';
    const newText = formatTemplates(document.getText(), documentKind(document), { indent });
    const end = document.positionAt(document.getText().length);
    return [{ range: { start: { line: 0, character: 0 }, end }, newText }];
  } catch (err) {
    // the file doesn't parse, and diagnostics already say why
    if (err instanceof BraceMLError) return [];
    // a failed request shows the user an error pop-up: log the bug and leave the file as it is
    connection.console.error(`Formatting failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return [];
  }
});

documents.listen(connection);
connection.listen();
