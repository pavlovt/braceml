import type { Attribute, ElementNode, Loc, Template } from './ast.js';
import { DOM_EVENTS } from './dom-events.js';
import { BraceMLError, codeFrame, positionAt, withOthers } from './errors.js';
import { parse } from './parser.js';
import type { ParseOptions } from './parser.js';
import { walkCode } from './scan.js';
import { walk } from './walk.js';

/** A problem in a template: an error that stops it compiling, or a warning about code that compiles into something else than it looks like. */
export interface Diagnostic {
  message: string;
  severity: 'error' | 'warning';
  /** 0-based offsets into the source: the code the problem is about */
  start: number;
  end: number;
  /** where `start` is, 1-based */
  line: number;
  column: number;
}

/** `braceml` is a .braceml file with no target of its own, such as a server view */
export type LintTarget = 'react' | 'angular' | 'svelte' | 'vue' | 'astro' | 'html' | 'braceml';

export interface LintOptions {
  /** The target the template is for. Only `react`, `angular` and `vue` change what is warned about. Without one, a template is linted as for any other. */
  target?: LintTarget;
}

/** HTML's boolean attributes, and others that are written with no value: `input type=checkbox checked` is fine */
const VALUELESS = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'capture',
  'checked',
  'contenteditable',
  'controls',
  'crossorigin',
  'default',
  'defer',
  'disabled',
  'disablepictureinpicture',
  'disableremoteplayback',
  'download',
  'formnovalidate',
  'hidden',
  'inert',
  'ismap',
  'itemscope',
  'loop',
  'multiple',
  'muted',
  'nomodule',
  'noshade',
  'novalidate',
  'nowrap',
  'open',
  'playsinline',
  'popover',
  'readonly',
  'required',
  'reversed',
  'sandbox',
  'selected',
  'shadowrootclonable',
  'shadowrootdelegatesfocus',
  'shadowrootserializable',
  'spellcheck',
  'translate',
  'webkitdirectory',
]);

/** a React name that the other targets pass on as it is, and the HTML attribute it stands for */
const JSX_NAMES: Record<string, string> = { className: 'class', htmlFor: 'for' };

function diagnostic(source: string, severity: Diagnostic['severity'], message: string, start: number, end: number): Diagnostic {
  return { message, severity, start, end, ...positionAt(source, start) };
}

/**
 * Warnings about code that compiles without an error but doesn't do what it looks like it does: a word of
 * text that reads as an attribute, `title=My page`, a filter written with `|`, a class with a dot in it.
 * `ast` is `parse(source)`, without the `keepComments` option.
 */
export function lint(ast: Template, source: string, options: LintOptions = {}): Diagnostic[] {
  const found: Diagnostic[] = [];
  const warn = (message: string, start: number, end: number) => found.push(diagnostic(source, 'warning', message, start, end));
  const pipes = options.target !== 'angular';
  const react = options.target === 'react';

  /** a single `|` before a name in the code at `loc`, which is a filter written the Angular way */
  const checkPipes = (loc: Loc | undefined) => {
    if (!pipes || !loc) return;
    const code = source.slice(loc.start, loc.end);
    walkCode(code, 0, (i, depth) => {
      if (code[i] !== '|' || depth !== 0 || code[i - 1] === '|' || code[i + 1] === '|' || code[i + 1] === '=') return;
      const name = /^\s*([A-Za-z_$][\w$]*)/.exec(code.slice(i + 1));
      // a constant, `READ | WRITE`, is a bitwise OR
      if (!name || /^[A-Z][A-Z0-9_$]*$/.test(name[1])) return;
      // a union in a TypeScript type, `x as A | B` or `Array<A | B>`
      if (/\b(?:as|satisfies)\b|<[^>]*$/.test(code.slice(0, i))) return;
      warn(
        `A filter is written \`body -> truncate(10)\`, not with a pipe: \`x | ${name[1]}\` is a bitwise OR.`,
        loc.start + i,
        loc.start + i + 1 + name[0].length,
      );
    });
  };

  const checkAttributes = (node: ElementNode) => {
    node.attributes.forEach((attribute: Attribute, i) => {
      if (attribute.kind === 'expression') checkPipes(attribute.expressionLoc);
      else if (attribute.kind === 'static') attribute.expressionLocs?.forEach(checkPipes);
      if (attribute.kind !== 'static' && attribute.kind !== 'expression') return;
      // a synthetic attribute, such as one that Markdown makes, has no name at its position
      if (!source.startsWith(attribute.name, attribute.loc.start)) return;
      const { name } = attribute;

      // `Dialog onsave={f}` is the prop `onsave`, not the event `save`: only `on` + a DOM event name is an event on a component
      if (attribute.kind === 'expression' && /^on[a-z]+$/.test(name) && !DOM_EVENTS.has(name.slice(2))) {
        if (options.target === 'vue' && node.component) {
          warn(
            `'${name}' is a prop of <${node.name}> in the vue target, not the event '${name.slice(2)}': only 'on' + the name of a DOM event (onclick) is an event. For the event, write @${name.slice(2)}={handler}.`,
            attribute.loc.start,
            attribute.loc.start + name.length,
          );
        } else if (options.target === 'angular' && node.name.includes('-') && !node.name.startsWith('ng-')) {
          warn(
            `'${name}' is an input of <${node.name}> in the angular target, not the output '${name.slice(2)}': only 'on' + the name of a DOM event (onclick) is an event. For the output, write (${name.slice(2)})="handler($event)".`,
            attribute.loc.start,
            attribute.loc.start + name.length,
          );
        }
      }

      if (!node.component && !react && Object.hasOwn(JSX_NAMES, name)) {
        warn(`'${name}' is the React name. Write '${JSX_NAMES[name]}' for an attribute outside React.`, attribute.loc.start, attribute.loc.start + name.length);
      }
      if (attribute.kind !== 'static' || node.component || attribute.value !== null) return;

      if (/^[A-Z]/.test(name)) {
        warn(
          `Text must be quoted: '${name}' is read as an attribute of <${node.name}>, not as text. Write ${node.name} '${name} …'.`,
          attribute.loc.start,
          attribute.loc.end,
        );
        return;
      }

      // `title=My page` is title="My" and an attribute `page`; a custom element takes any attribute, such as `sl-button pill`
      if (node.name.includes('-')) return;
      const before = node.attributes[i - 1];
      if (before?.kind !== 'static' || before.value === null || !/^[a-z]+$/.test(name) || VALUELESS.has(name)) return;
      // in a group, a line break separates attributes: `type=text` and `custom` on two lines are two attributes
      if (/[\r\n]/.test(source.slice(before.loc.end, attribute.loc.start))) return;
      const equals = before.loc.start + before.name.length;
      if (!source.startsWith('=', equals) || /['"]/.test(source[equals + 1] ?? '')) return;
      warn(
        `'${name}' is read as an attribute of its own, after the unquoted value '${before.value}'. A value with a space is quoted: ${before.name}="${before.value} ${name}".`,
        attribute.loc.start,
        attribute.loc.end,
      );
    });
  };

  walk(ast, (node) => {
    if (node.type === 'Text') {
      node.expressionLocs?.forEach(checkPipes);
      return;
    }
    if (node.type !== 'Element') return;
    checkAttributes(node);

    const only = node.children?.length === 1 ? node.children[0] : undefined;
    if (
      only?.type === 'Element' &&
      // `{.box}` and `{Icon}` are an element with a selector and a component, not an attribute that was meant
      !only.component &&
      source.slice(only.loc.start, only.loc.end) === only.name &&
      only.children === null &&
      only.attributes.length === 0 &&
      source[only.loc.start - 1] === '{' &&
      source[only.loc.end] === '}'
    ) {
      warn(
        `'{${only.name}}' opens a children block, so this is a <${only.name}> child. For a prop, write ${only.name}={${only.name}}.`,
        only.loc.start - 1,
        only.loc.end + 1,
      );
    }

    // the classes of the selector, in order: each is searched for after the one before it, and only in the selector
    let from = node.loc.start;
    const selectorEnd = node.syntax?.selectorEnd ?? node.loc.start;
    node.classes.forEach((name, i) => {
      if (i === 0 || !/^\d/.test(name)) return;
      const text = `${node.classes[i - 1]}.${name}`;
      const at = source.indexOf(`.${text}`, from);
      if (at === -1 || at + 1 + text.length > selectorEnd) return;
      from = at + 1 + node.classes[i - 1].length;
      warn(`This reads as two classes, '${node.classes[i - 1]}' and '${name}'. For a class with a dot, write class="${text}".`, at + 1, at + 1 + text.length);
    });
  });
  return found;
}

/**
 * `parse`, except that when the source has several errors the one it throws is the first, with the others in its
 * message and in `others`. For a Vite plugin, which shows one error.
 */
export function parseAll(source: string, options: ParseOptions = {}): Template {
  const errors: BraceMLError[] = [];
  let ast: Template | undefined;
  try {
    ast = parse(source, { ...options, errors });
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    errors.push(err);
  }
  if (errors.length === 0) return ast!;
  throw withOthers(errors[0], errors.slice(1));
}

export interface DiagnoseOptions extends Pick<LintOptions, 'target'> {
  /** accept any lower-case tag name, as the project's compiler does */
  allowUnknownTags?: ParseOptions['allowUnknownTags'];
  filename?: string;
  /** the converter for `md` texts, as the `markdown` option of `parse` */
  markdown?: ParseOptions['markdown'];
  /**
   * Prints `ast` for the target and throws a BraceMLError for what only the printer rejects, such as a void element
   * with a body. The target's printer goes here: core has none of them.
   */
  print?: (ast: Template) => unknown;
}

/**
 * Every problem of `source`: the errors the parser finds, or else the error `print` finds, with the warnings of
 * `lint` when the parser recovered or `print` passed. Throws what is not a BraceMLError.
 */
export function diagnose(source: string, options: DiagnoseOptions = {}): Diagnostic[] {
  const errors: BraceMLError[] = [];
  let ast: Template;
  try {
    ast = parse(source, { filename: options.filename, markdown: options.markdown, allowUnknownTags: options.allowUnknownTags, errors });
  } catch (err) {
    // an error the parser can't recover from ends the file
    if (!(err instanceof BraceMLError)) throw err;
    return [...errors, err].map((e) => errorDiagnostic(source, e));
  }
  if (errors.length > 0) return [...errors.map((e) => errorDiagnostic(source, e)), ...lint(ast, source, { target: options.target })];
  try {
    options.print?.(ast);
  } catch (err) {
    if (!(err instanceof BraceMLError)) throw err;
    return [errorDiagnostic(source, err)];
  }
  return lint(ast, source, { target: options.target });
}

function errorDiagnostic(source: string, err: BraceMLError): Diagnostic {
  const start = Math.min(err.offset, Math.max(source.length - 1, 0));
  // the word at the error, or one character when there is no word
  const word = /^[\w:-]+/.exec(source.slice(start, start + 64));
  const wordEnd = Math.min(start + (word ? word[0].length : 1), source.length);
  const end = err.endOffset !== undefined && err.endOffset > start ? Math.min(err.endOffset, source.length) : wordEnd;
  return diagnostic(source, 'error', err.reason, start, end);
}

/** the message, `(file:line:column)` and a code frame, as a BraceMLError prints them */
export function formatDiagnostic(d: Diagnostic, source: string, filename?: string): string {
  return `${d.message} (${filename ? filename + ':' : ''}${d.line}:${d.column})\n\n${codeFrame(source, d.start, d.end)}`;
}
