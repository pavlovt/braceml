/**
 * Completion and hover inside BraceML expressions in .svelte and .vue files: the request
 * goes to the Svelte or Vue extension, at the same place in the compiled copy of the
 * file, and the ranges in the answer are mapped back.
 */
import { CompletionItem, CompletionList, Hover, Position, Range, Uri, commands, workspace } from 'vscode';
import type { CompletionContext, Disposable, MarkdownString, MarkedString, TextDocument } from 'vscode';
import { forward, notListed, sameCode, updated } from './mirror.js';
import type { Forwarded } from './mirror.js';

/**
 * The requests that provideCompletion makes itself, by file and position. Another request for the file,
 * from typing on while an earlier one is still being answered, is at another position and is answered.
 */
const asking = new Set<string>();
const askingKey = (document: TextDocument, position: Position) => `${document.uri.toString()}@${position.line}:${position.character}`;

const enabled = () => workspace.getConfiguration('braceml').get<boolean>('forwardExpressions', false);
const allowUnknownTags = () => workspace.getConfiguration('braceml').get<boolean>('allowUnknownTags', false);

/** the compiled copy of `document`, open and up to date, and the place to ask at; null to answer as usual */
async function target(document: TextDocument, position: Position): Promise<{ uri: Uri; at: Position; found: Forwarded } | null> {
  if (!enabled() || document.uri.scheme !== 'file') return null;
  let found: Forwarded | null;
  try {
    found = forward(document.uri.fsPath, document.getText(), document.offsetAt(position), { allowUnknownTags: allowUnknownTags() });
  } catch {
    // a template that doesn't compile has no copy to ask; diagnostics say why
    return null;
  }
  if (!found) return null;
  const uri = Uri.file(found.file);
  const copy = await workspace.openTextDocument(uri);
  await loaded(copy, found.code);
  return { uri, at: new Position(found.line, found.character), found };
}

/** VS Code reloads an open document when its file changes; wait for that, but not for long */
function loaded(copy: TextDocument, code: string): Promise<void> {
  // the compiled file can mix line ends, which an open document has made one kind
  if (sameCode(copy.getText(), code)) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(finish, 1500);
    const listener = workspace.onDidChangeTextDocument(({ document }) => {
      if (document === copy && sameCode(copy.getText(), code)) finish();
    });
    function finish() {
      clearTimeout(timer);
      listener.dispose();
      done();
    }
  });
}

/** a range in the copy as a range in the original, or undefined when either end doesn't map */
function back(document: TextDocument, found: Forwarded, range: Range | undefined): Range | undefined {
  if (!range) return undefined;
  const start = found.toSource(range.start.line, range.start.character);
  const end = found.toSource(range.end.line, range.end.character);
  if (start === null || end === null || end < start) return undefined;
  return new Range(document.positionAt(start), document.positionAt(end));
}

export async function provideCompletion(
  document: TextDocument,
  position: Position,
  context: CompletionContext,
): Promise<CompletionList | null> {
  const key = askingKey(document, position);
  // asked below for the items other extensions give the original file: add nothing to them
  if (asking.has(key)) return new CompletionList([]);
  const t = await target(document, position);
  if (!t) return null;
  asking.add(key);
  let list: CompletionList | undefined;
  let original: CompletionList | undefined;
  try {
    [list, original] = await Promise.all([
      commands.executeCommand<CompletionList>('vscode.executeCompletionItemProvider', t.uri, t.at, context.triggerCharacter),
      commands.executeCommand<CompletionList>('vscode.executeCompletionItemProvider', document.uri, position, context.triggerCharacter),
    ]);
  } finally {
    asking.delete(key);
  }
  const items = notListed(list?.items ?? [], original?.items ?? []).map((item) => {
    const copy = new CompletionItem(item.label, item.kind);
    Object.assign(copy, item);
    const range = item.range;
    if (range instanceof Range) copy.range = back(document, t.found, range);
    else if (range) {
      const inserting = back(document, t.found, range.inserting);
      const replacing = back(document, t.found, range.replacing);
      copy.range = inserting && replacing ? { inserting, replacing } : undefined;
    }
    // edits elsewhere in the copy, such as an added import, don't map to the BraceML block
    copy.additionalTextEdits = undefined;
    copy.textEdit = undefined;
    return copy;
  });
  return new CompletionList(items, list?.isIncomplete);
}

export async function provideHover(document: TextDocument, position: Position): Promise<Hover | null> {
  const t = await target(document, position);
  if (!t) return null;
  const hovers = await commands.executeCommand<Hover[]>('vscode.executeHoverProvider', t.uri, t.at);
  if (!hovers?.length) return null;
  const contents: (MarkdownString | MarkedString)[] = hovers.flatMap((h) => h.contents);
  return new Hover(contents, back(document, t.found, hovers[0].range));
}

/** keeps the copy in step with saved files, so the checker sees what other files export */
export function watchSaves(): Disposable {
  return workspace.onDidSaveTextDocument((document) => {
    if (document.uri.scheme === 'file') updated(document.uri.fsPath);
  });
}
