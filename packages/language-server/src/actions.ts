import { VOID_ELEMENTS, parse } from '@braceml/core';
import type { BraceMLError } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { CodeActionKind } from 'vscode-languageserver';
import type { CodeAction, Diagnostic, TextEdit } from 'vscode-languageserver';
import { findRegions } from './regions.js';
import type { Region } from './regions.js';

/**
 * Quick fixes for the common mistakes in docs/llms.txt, offered on the diagnostics the parser
 * and printer report for them:
 *
 * - `p {x}` (an unknown element `x`): quote it, `p '{x}'`;
 * - `img {src}` or `Card {title}`: an attribute, `src={src}`, or the group shorthand `img({src})`;
 * - `input ' Name'` (a void element with text): move the text onto its own line.
 *
 * A fix is read from the line of the diagnostic inside its template block, never from the file around it, and is offered
 * only when the template it leaves has no error that the template didn't have.
 */
export function getCodeActions(document: TextDocument, diagnostics: Diagnostic[]): CodeAction[] {
  const regions = diagnostics.some((d) => d.source === 'braceml') ? findRegions(document) : [];
  return diagnostics.filter((d) => d.source === 'braceml').flatMap((d) => fixesFor(document, regions, d));
}

/** a change in the source of a template, by offset */
interface Change {
  start: number;
  end: number;
  newText: string;
}

const BRACE = /\{\s*([A-Za-z_$][\w$]*)\s*\}/g;

function fixesFor(document: TextDocument, regions: Region[], diagnostic: Diagnostic): CodeAction[] {
  const offset = document.offsetAt(diagnostic.range.start);
  const region = regions.find((r) => offset >= r.start && offset <= r.end);
  if (!region) return [];
  const { source } = region;
  const at = region.sourceOffset(offset);
  const lineStart = source.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = source.indexOf('\n', at) === -1 ? source.length : source.indexOf('\n', at);
  const line = source.slice(lineStart, lineEnd).replace(/\r$/, '');
  /** where the diagnostic is on the line */
  const column = at - lineStart;

  const change = (start: number, end: number, newText: string): Change => ({ start: lineStart + start, end: lineStart + end, newText });
  const action = (title: string, changes: Change[], isPreferred = false): CodeAction | null => {
    if (!parses(source, changes)) return null;
    const edits: TextEdit[] = changes.map((c) => ({
      range: { start: document.positionAt(region.fileOffset(c.start)), end: document.positionAt(region.fileOffset(c.end)) },
      newText: c.newText,
    }));
    return { title, kind: CodeActionKind.QuickFix, diagnostics: [diagnostic], isPreferred, edit: { changes: { [document.uri]: edits } } };
  };
  const found = (actions: (CodeAction | null)[]): CodeAction[] => actions.filter((a): a is CodeAction => a !== null);

  const message = typeof diagnostic.message === 'string' ? diagnostic.message : diagnostic.message.value;
  if (message.includes('void element and cannot have children')) return voidFix();
  if (message.startsWith('Unknown element') || message.includes('opens a children block')) return braceFixes();
  return [];

  /** `input ' Name'`: the text is meant to follow the element, which has to be the first on its line */
  function voidFix(): CodeAction[] {
    const m = /^(\s*)(\S.*?)(\s+)((['"`]).*\5)\s*$/.exec(line);
    if (!m || column !== m[1].length) return [];
    // `input > 'x'` has the text as its child: the `>` goes with it
    const head = m[2].replace(/\s*>$/, '');
    const from = m[1].length + head.length;
    const to = m[1].length + m[2].length + m[3].length;
    return found([action('Move the text onto its own line', [change(from, to, `\n${m[1]}`)], true)]);
  }

  /** the `{name}` the diagnostic is at */
  function braceFixes(): CodeAction[] {
    const m = [...line.matchAll(BRACE)].find((b) => column >= b.index && column <= b.index + b[0].length);
    if (!m) return [];
    const name = m[1];
    const open = m.index;
    const close = open + m[0].length;
    const head = line.slice(0, open).trimEnd();
    const indent = /^\s*/.exec(line)![0].length;
    // the element the brace belongs to is the last one in the head: `li > p`, or `ul { li`
    const element = head.slice(Math.max(head.lastIndexOf('{'), head.lastIndexOf('>')) + 1).trim();
    const isComponent = /^[A-Z]/.test(element);
    const hasAttributes = /\s/.test(element);
    const asAttribute = isComponent || hasAttributes || VOID_ELEMENTS.has((/^[\w-]+/.exec(element)?.[0] ?? '').toLowerCase());
    const actions = [
      action(`Quote it as text: '{${name}}'`, [change(open, close, `'{${name}}'`)], !asAttribute),
      action(`Pass it as an attribute: ${name}={${name}}`, [change(open, close, `${name}={${name}}`)], asAttribute),
    ];
    // `img alt=x {src}` → `img(alt=x {src})`; only for the first element of the line, with no group or block before the
    // brace and nothing after it
    const tag = /^[\w.#:-]+/.exec(head.trim())?.[0];
    if (tag && !/[>(]|(?<!=)\{/.test(head) && line.slice(close).trim() === '') {
      const tagEnd = indent + tag.length;
      const afterTag = head.slice(tagEnd);
      const rest = afterTag.trim();
      const restStart = tagEnd + afterTag.length - afterTag.trimStart().length;
      const group = `${tag}(${rest ? `${rest} ` : ''}{${name}})`;
      actions.push(action(`Use the shorthand in a group: ${group}`, [change(tagEnd, rest ? restStart : open, '('), change(close, close, ')')]));
    }
    return found(actions);
  }
}

/** true when the source with the changes has no error that it didn't have before */
function parses(source: string, changes: Change[]): boolean {
  let fixed = source;
  for (const { start, end, newText } of [...changes].sort((a, b) => b.start - a.start)) fixed = fixed.slice(0, start) + newText + fixed.slice(end);
  const before = errorMessages(source);
  for (const [message, count] of errorMessages(fixed)) if (count > (before.get(message) ?? 0)) return false;
  return true;
}

/** the errors the parser finds in a template, by message, with how many there are */
function errorMessages(source: string): Map<string, number> {
  const errors: BraceMLError[] = [];
  const counts = new Map<string, number>();
  const count = (message: string) => counts.set(message, (counts.get(message) ?? 0) + 1);
  try {
    parse(source, { errors });
  } catch (err) {
    count(err instanceof Error ? err.message : String(err));
  }
  for (const { message } of errors) count(message);
  return counts;
}
