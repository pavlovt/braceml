import { format } from './format.js';
import type { FormatOptions } from './format.js';
import { BraceMLError } from './errors.js';
import { templateBodyEnd } from './parser.js';
import { walkCode } from './scan.js';

export type FileKind = 'braceml' | 'svelte' | 'vue' | 'astro' | 'jsx';

/** BraceML source inside a file. */
export interface TemplateRegion {
  /** offset of the first BraceML character */
  start: number;
  /** offset after the last character, in the file */
  end: number;
  /** In a .jsx or .tsx file, a backtick, a backslash and `${` are escaped in the file and not here. */
  source: string;
  /** offset of the whole block: `<template` or the tag of a tagged template */
  open: number;
  /** offset after the whole block: after `</template>` or the closing backtick */
  close: number;
  /** the opening tag's attributes other than `lang`, as written: `' setup'` */
  attributes: string;
  /** the offset in the file of an offset in `source` */
  fileOffset(offset: number): number;
  /** the offset in `source` of an offset in the file */
  sourceOffset(offset: number): number;
}

export interface FindTemplatesOptions {
  /** the `lang` of a `<template>` that holds BraceML, default `braceml` */
  lang?: string;
  /** throw a BraceMLError for a `<template lang="braceml">` without `</template>` */
  strict?: boolean;
  filename?: string;
}

const JSX_TAG = /braceml\s*`/y;
const CLOSE = '</template>';

/** The kind of file a name refers to, or null if it can't hold BraceML. */
export function fileKind(filename: string): FileKind | null {
  if (filename.endsWith('.braceml')) return 'braceml';
  if (filename.endsWith('.svelte')) return 'svelte';
  if (filename.endsWith('.vue')) return 'vue';
  if (filename.endsWith('.astro')) return 'astro';
  if (/\.[jt]sx$/.test(filename)) return 'jsx';
  return null;
}

function region(start: number, end: number, source: string, open: number, close: number, attributes = ''): TemplateRegion {
  return { start, end, source, open, close, attributes, fileOffset: (o) => start + o, sourceOffset: (f) => f - start };
}

/**
 * .braceml files are one region; other files have one per template. In a .svelte, .vue or .astro
 * file, a block ends at the first `</template>` where a node could start, and a block inside an
 * HTML comment, a `<script>`, a `<style>` or an Astro frontmatter is not one.
 */
export function findTemplates(text: string, kind: FileKind, options: FindTemplatesOptions = {}): TemplateRegion[] {
  if (kind === 'braceml') return [region(0, text.length, text, 0, text.length)];
  if (kind === 'jsx') return jsxTemplates(text);

  const lang = (options.lang ?? 'braceml').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // the name ends at whitespace, `/` or `>`: `<template-card>` is a custom element
  const tag = /<template(?=[\s/>])/y;
  // the quotes of the value match, and the name is `lang`, not `data-lang`
  const langAttr = new RegExp(`^([\\s\\S]*)(?<=\\s)lang=(["'])${lang}\\2([\\s\\S]*)$`);
  // a tag of one case only: `<Script>` is a component and `<style-guide>` a custom element; one that
  // is not finished (`<script` above a line) ends at the next `<` outside a quoted value, which may hold
  // `<` and `>`, as in `generics="T extends Record<string, unknown>"`
  const raw = /<(script|style|SCRIPT|STYLE)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/y;
  const ends: Record<string, RegExp> = { '!--': /-->/g, script: /<\/script/gi, style: /<\/style/gi };
  // where a search for an end found none, so that it is not repeated from a later offset
  const none = new Map<RegExp, number>();
  const find = (re: RegExp, from: number): number => {
    if (from >= (none.get(re) ?? Infinity)) return -1;
    re.lastIndex = from;
    const at = re.exec(text)?.index ?? -1;
    if (at === -1) none.set(re, from);
    return at;
  };
  // the `>` that ends a `<template` tag. It is kept for the tags before it, so that a run of tags
  // with no `>`, or with one far on, is read once and not for each tag
  let gtFrom = Infinity;
  let gt = -1;
  /** a `<template lang="braceml">` tag at an offset: where it ends, and its other attributes */
  const openerAt = (lt: number): { end: number; attributes: string } | null => {
    tag.lastIndex = lt;
    if (!tag.test(text)) return null;
    if (lt < gtFrom || lt > gt) {
      gtFrom = lt;
      const at = text.indexOf('>', lt);
      gt = at === -1 ? Infinity : at;
    }
    if (gt === Infinity) return null;
    const m = langAttr.exec(text.slice(lt + 9, gt));
    return m && { end: gt + 1, attributes: m[1] + m[3] };
  };
  const regions: TemplateRegion[] = [];
  let budget = 4 * text.length;
  let i = 0;
  // an Astro file's frontmatter is JavaScript
  if (kind === 'astro' && /^---[ \t]*\r?\n/.test(text)) {
    const m = /\r?\n---[ \t]*(\r?\n|$)/.exec(text.slice(3));
    if (m) i = 3 + m.index + m[0].length;
  }
  for (;;) {
    const lt = text.indexOf('<', i);
    if (lt === -1) return regions;
    // an unclosed comment, script or style is passed over by its opening tag alone
    if (text.startsWith('<!--', lt)) {
      const e = find(ends['!--'], lt + 4);
      i = e === -1 ? lt + 4 : e + 3;
      continue;
    }
    raw.lastIndex = lt;
    const r = raw.exec(text);
    if (r) {
      const e = find(ends[r[1].toLowerCase()], raw.lastIndex);
      i = e === -1 ? raw.lastIndex : e;
      continue;
    }
    const m = openerAt(lt);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const start = m.end;
    const first = text.indexOf(CLOSE, start);
    if (first === -1) {
      // an opener in the middle of a line is text, as in `{'<template lang="braceml">'}`
      const begins = /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', lt - 1) + 1, lt));
      if (options.strict && begins) {
        const tagText = text.slice(lt, start).replace(/\s+/g, ' ');
        throw new BraceMLError(`Missing '${CLOSE}' for '${tagText}'`, text, lt, options.filename);
      }
      return regions;
    }
    // the body is parsed up to the next opener only, so a broken one isn't read to the end of the file
    let limit = text.indexOf('<template', first);
    while (limit !== -1 && !openerAt(limit)) limit = text.indexOf('<template', limit + 1);
    if (limit === -1) limit = text.length;
    let end = templateBodyEnd(text.slice(0, limit), start);
    // an opener inside the body, as in an html text, cut the parse short: read on, but only within a
    // budget, so that many broken blocks, each read to the end of the file, aren't quadratic
    if (end === -1 && limit < text.length && budget > 0) {
      budget -= text.length - start;
      end = templateBodyEnd(text, start);
    }
    // a body that doesn't parse up to a `</template>` ends at the first one, as it did before
    if (end === -1) end = first;
    regions.push(region(start, end, text.slice(start, end), lt, end + CLOSE.length, m.attributes));
    i = end + CLOSE.length;
  }
}

function jsxTemplates(text: string): TemplateRegion[] {
  if (!text.includes('@braceml/react')) return [];
  const regions: TemplateRegion[] = [];
  scanJsx(text, 0, text.length, regions);
  return regions;
}

/**
 * The tagged templates in the JavaScript of `text` from `from` to `to`: not those inside a string, a comment,
 * a regex or the text of a template literal, but those inside its `${…}` holes. A lone quote in JSX text
 * ends the walk as an unclosed string: it goes on after the quote. An apostrophe inside a word and a
 * backtick after a word and a space are text, not the start of a literal (see `jsxOpensLiteral`).
 */
function scanJsx(text: string, from: number, to: number, regions: TemplateRegion[]): void {
  let at = from;
  while (at < to) {
    let open = -1;
    let start = -1;
    const r = walkCode(
      text,
      at,
      (i) => {
        if (text[i] !== 'b' || /\w/.test(text[i - 1] ?? '')) return;
        JSX_TAG.lastIndex = i;
        const m = JSX_TAG.exec(text);
        if (!m) return;
        open = i;
        start = i + m[0].length;
        return true;
      },
      {
        to,
        opensLiteral: (i) => jsxOpensLiteral(text, i),
        literal(kind, _start, _end, holes) {
          if (kind === 'template') for (const [a, b] of holes) scanJsx(text, a, b, regions);
        },
      },
    );
    if (open === -1) {
      if (!r.unclosed) return;
      at = r.end + 1;
      continue;
    }
    const region = jsxRegion(text, open, start);
    regions.push(region);
    at = region.close;
  }
}

const BEFORE_LITERAL = new Set(['return', 'case', 'typeof', 'in', 'of', 'yield', 'await', 'delete', 'void', 'throw', 'else', 'do', 'new', 'instanceof', 'default', 'braceml']);

/**
 * Whether the quote or the backtick at `i` opens a literal, or is a character of JSX text. JavaScript has a
 * string after a word only when the word is a keyword (`return'x'`): in `It's {x}` the apostrophe is text, and
 * a string started there would end at the next quote, inside a template. A backtick after a word and a space
 * (`Use a ` mark`) is text for the same reason, but one right after a word is a tag (`braceml`…``).
 */
function jsxOpensLiteral(text: string, i: number): boolean {
  let j = i - 1;
  const spaced = /\s/.test(text[j] ?? '');
  if (text[i] === '`' && !spaced) return true;
  while (j >= 0 && /\s/.test(text[j])) j--;
  if (j < 0 || !/[\w$]/.test(text[j])) return true;
  let s = j;
  while (s > 0 && /[\w$]/.test(text[s - 1])) s--;
  const word = text.slice(s, j + 1);
  // `.of'x'` is not a keyword, and a word is not text when it is a keyword
  if (BEFORE_LITERAL.has(word) && text[s - 1] !== '.') return true;
  // a quote needs the word right before it: `a 'x'` is JSX text with a quoted word, and walks as a string
  return text[i] !== '`' && spaced;
}

/** The tagged template whose tag starts at `open` and whose body at `start`, read up to the next unescaped backtick. */
function jsxRegion(text: string, open: number, start: number): TemplateRegion {
  let end = start;
  // the offsets of the backslashes of the escapes
  const escapes: number[] = [];
  while (end < text.length && text[end] !== '`') {
    if (text[end] === '\\') {
      if (/[`$\\]/.test(text[end + 1] ?? '')) escapes.push(end);
      end += 2;
    } else end++;
  }
  // a backslash at the end of the file skips a character that isn't there
  end = Math.min(end, text.length);
  const source = text.slice(start, end).replace(/\\([`$\\])/g, '$1');
  return {
    start,
    end,
    source,
    open,
    close: Math.min(end + 1, text.length),
    attributes: '',
    fileOffset(o) {
      let f = start + o;
      for (const at of escapes) {
        if (at < f) f++;
        else break;
      }
      return f;
    },
    sourceOffset: (f) => f - start - escapes.filter((at) => at < f).length,
  };
}

/** Formats the templates in a file, and leaves everything else alone. */
export function formatTemplates(text: string, kind: FileKind, options: FormatOptions = {}): string {
  const crlf = text.includes('\r\n');
  const input = crlf ? text.replace(/\r\n/g, '\n') : text;
  if (kind === 'braceml') {
    const output = format(input, options);
    return crlf ? output.replace(/\n/g, '\r\n') : output;
  }

  let output = '';
  let last = 0;
  for (const t of findTemplates(input, kind)) {
    const { start, end, source } = t;
    if (!source.trim()) continue;
    // the line as it is written out, where an earlier template on it has been indented already
    const before = output + input.slice(last, start);
    const outer = /^[ \t]*/.exec(before.slice(before.lastIndexOf('\n') + 1))![0];
    const unit = options.indent ?? '  ';
    // padding keeps error positions pointing at the file
    const padded = input.slice(0, start).replace(/[^\n]/g, ' ') + source;
    let formatted: string;
    try {
      formatted = format(padded, { ...options, baseIndent: outer + unit });
    } catch (err) {
      // an error offset counts the characters of the source, and the file has escapes in it
      if (kind === 'jsx' && err instanceof BraceMLError) {
        throw new BraceMLError(err.reason, input, t.fileOffset(err.offset - start), err.filename);
      }
      throw err;
    }
    // a template literal needs these escaped again
    const body = kind === 'jsx' ? formatted.replace(/[`\\]|\$\{/g, (m) => `\\${m}`) : formatted;
    output += `${input.slice(last, start)}\n${body}${outer}`;
    last = end;
  }
  output += input.slice(last);
  return crlf ? output.replace(/\n/g, '\r\n') : output;
}
