import { VOID_ELEMENTS } from '@braceml/core';
import type { TextDocument } from 'vscode-languageserver-textdocument';
import { CodeActionKind } from 'vscode-languageserver';
import type { CodeAction, Diagnostic, TextEdit } from 'vscode-languageserver';

/**
 * Quick fixes for the common mistakes in docs/llms.txt, offered on the diagnostics the parser
 * and printer report for them:
 *
 * - `p {x}` (an unknown element `x`): quote it, `p '{x}'`;
 * - `img {src}` or `Card {title}`: an attribute, `src={src}`, or the group shorthand `img({src})`;
 * - `input ' Name'` (a void element with text): move the text onto its own line.
 */
export function getCodeActions(document: TextDocument, diagnostics: Diagnostic[]): CodeAction[] {
  return diagnostics.filter((d) => d.source === 'braceml').flatMap((d) => fixesFor(document, d));
}

function fixesFor(document: TextDocument, diagnostic: Diagnostic): CodeAction[] {
  const { line } = diagnostic.range.start;
  const lineStart = document.offsetAt({ line, character: 0 });
  const text = document.getText({ start: { line, character: 0 }, end: { line: line + 1, character: 0 } }).replace(/\r?\n$/, '');
  const action = (title: string, edits: TextEdit[], isPreferred = false): CodeAction => ({
    title,
    kind: CodeActionKind.QuickFix,
    diagnostics: [diagnostic],
    isPreferred,
    edit: { changes: { [document.uri]: edits } },
  });
  const edit = (start: number, end: number, newText: string): TextEdit => ({
    range: { start: document.positionAt(lineStart + start), end: document.positionAt(lineStart + end) },
    newText,
  });

  const message = typeof diagnostic.message === 'string' ? diagnostic.message : diagnostic.message.value;
  if (message.includes('void element and cannot have children')) {
    // `input ' Name'`: the text is meant to follow the element
    const m = /^(\s*)(\S.*?)(\s+)((['"]).*\5)\s*$/.exec(text);
    if (!m) return braceFixes();
    const at = m[1].length + m[2].length;
    return [action('Move the text onto its own line', [edit(at, text.length, `\n${m[1]}${m[4]}`)], true)];
  }
  if (message.startsWith('Unknown element') || message.includes('opens a children block')) return braceFixes();
  return [];

  /** `head {name}` at the end of the line */
  function braceFixes(): CodeAction[] {
    const m = /^(\s*)(\S.*?)\s*\{\s*([A-Za-z_$][\w$]*)\s*\}\s*$/.exec(text);
    if (!m) return [];
    const [, indent, head, name] = m;
    const open = text.indexOf('{', indent.length + head.length);
    const close = text.indexOf('}', open);
    const isComponent = /^[A-Z]/.test(head);
    const hasAttributes = /\s/.test(head.trim());
    const tagName = /^[\w-]+/.exec(head)?.[0] ?? '';
    const asAttribute = isComponent || hasAttributes || VOID_ELEMENTS.has(tagName.toLowerCase());
    const actions = [
      action(`Quote it as text: '{${name}}'`, [edit(open, close + 1, `'{${name}}'`)], !asAttribute),
      action(`Pass it as an attribute: ${name}={${name}}`, [edit(open, close + 1, `${name}={${name}}`)], asAttribute),
    ];
    // `img alt=x {src}` → `img(alt=x {src})`; only when the head has no group already
    const tag = /^[\w.#:-]+/.exec(head)?.[0];
    if (tag && !head.includes('(')) {
      const rest = head.slice(tag.length).trim();
      const group = `${tag}(${rest ? `${rest} ` : ''}{${name}})`;
      actions.push(action(`Use the shorthand in a group: ${group}`, [edit(indent.length, close + 1, group)]));
    }
    return actions;
  }
}
