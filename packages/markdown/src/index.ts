import { markdownCodeMarks, protectMarkdownCode, splitInterpolation, unprotectMarkdownCode, type Attribute, type Loc, type MarkdownConverter, type Node } from '@braceml/core';
import MarkdownIt from 'markdown-it';
import type { Options } from 'markdown-it';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type ChildNode = DefaultTreeAdapterMap['childNode'];

export interface MarkdownOptions extends Options {
  /** configure the markdown-it instance, for example `(md) => md.use(footnote)` */
  setup?: (md: MarkdownIt) => void;
}

/**
 * What stands for an `{expr}` while markdown-it runs is `MARK`, an index and `MARK`: letters and digits pass through
 * markdown-it unchanged, also in URLs. The text must not be able to spell it, in any way a decoder reads: a character
 * reference (`&#98;`), a percent code, a backslash. So the converter does not guess the decoders. It converts the
 * text twice, once with `MARK` and once with `PROBE`, a mark of other letters, and counts how often each index comes
 * back in the decoded result (text, comments, attribute values and names). The two counts are the same for every
 * index unless the text itself spells a placeholder (or a decoder damages one), since the two conversions differ only
 * in the letters of the mark; if they differ, both marks grow by one letter and the text is converted again.
 * `MARK` and `PROBE` have no letter in common and neither can be cut at a border, so a placeholder can't be
 * made of text on one side and an expression on the other.
 */
const BASE_MARK = 'bRaCeMl';
const BASE_PROBE = 'DdFfFf';
/** the most conversions of one text: one more than the text can spell a longer mark for, which the second one already beats */
const ATTEMPTS = 4;

/** `base`, made longer with `fill` while the text holds it, in any case (parse5 lower-cases a tag) */
function longerMark(base: string, fill: string, source: string, start = 0): string {
  const lower = source.toLowerCase();
  let mark = base + fill.repeat(start);
  while (lower.includes(mark.toLowerCase())) mark += fill;
  return mark;
}

/** every string of a parsed fragment the output is made of: text, comments, and the names and values of attributes */
function decodedStrings(nodes: ChildNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if ('value' in n) out.push(n.value);
    else if ('data' in n) out.push(n.data);
    else if ('tagName' in n) {
      out.push(n.tagName);
      for (const a of n.attrs) out.push(a.prefix ? `${a.prefix}:${a.name}` : a.name, a.value);
      decodedStrings(n.childNodes, out);
    }
  }
  return out;
}

/** how many times each expression index is in `strings` as a placeholder of `mark` */
function placeholderCounts(strings: string[], mark: string): Map<number, number> {
  const re = new RegExp(`${mark}(\\d+)${mark}`, 'gi');
  const counts = new Map<number, number>();
  for (const s of strings) for (const m of s.matchAll(re)) counts.set(+m[1], (counts.get(+m[1]) ?? 0) + 1);
  return counts;
}

const sameCounts = (a: Map<number, number>, b: Map<number, number>) => a.size === b.size && [...a].every(([n, c]) => b.get(n) === c);

/** the length of the longest run of `base` and `fill`s in `strings`, in `fill`s: `-1` when `base` is not in them */
function longestRun(strings: string[], base: string, fill: string): number {
  let longest = -1;
  for (const m of strings.join('\n').toLowerCase().matchAll(new RegExp(`${base.toLowerCase()}(${fill.toLowerCase()}*)`, 'g'))) longest = Math.max(longest, m[1].length);
  return longest;
}

const BLOCK = new Set(
  'address article aside blockquote caption dd details dialog div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul'.split(' '),
);
/** an empty value means true for these, and React would read `disabled=""` as false */
const BOOLEAN = new Set('checked disabled hidden multiple open readonly required selected'.split(' '));

/** text as it is written in a template: no tags, no entities and no expressions of its own */
const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/ /g, '&nbsp;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');

/**
 * A converter for the `markdown` option of the compilers: every `md` text is read as full
 * CommonMark with tables and strikethrough, by markdown-it. A multi-line text becomes blocks;
 * a text on one line becomes inline elements, with no paragraph around it. `{expr}` stays an
 * expression, also in a link URL, and is literal text in code. An expression must close on the
 * line it starts on. Raw HTML passes through.
 */
export function markdown(options: MarkdownOptions = {}): MarkdownConverter {
  const { setup, ...settings } = options;
  const md = new MarkdownIt({ html: true, ...settings });
  // markdown-it prints <s>; GitHub and the built-in inline parser print <del>
  md.renderer.rules.s_open = () => '<del>';
  md.renderer.rules.s_close = () => '</del>';
  setup?.(md);

  return (text, block) => {
    const expressions: string[] = [];
    // the braces of code are hidden as two characters the text doesn't hold, such as the glyphs of an icon font
    const marks = markdownCodeMarks(text.value);
    const unprotect = (value: string) => unprotectMarkdownCode(value, marks);
    /** the braces hidden in code, as they are in raw text */
    const rawBraces = (value: string) => unprotectMarkdownCode(value, marks, true);
    // a line is a list of text and of the index of an expression
    const lines = protectMarkdownCode(text.value, true, marks)
      .split('\n')
      .map((line) => splitInterpolation(line).map((part) => (part.kind === 'text' ? part.value : expressions.push(part.value) - 1)));
    /** the text with `mark` for each expression, converted and parsed */
    const convertWith = (mark: string): ChildNode[] => {
      const masked = lines.map((line) => line.map((part) => (typeof part === 'string' ? part : `${mark}${part}${mark}`)).join('')).join('\n');
      return parseFragment(block ? md.render(masked) : md.renderInline(masked)).childNodes;
    };

    // find the marks the text can't spell, as the comment at `BASE_MARK` says
    let grow = 0;
    let growProbe = 0;
    let MARK = '';
    let tree: ChildNode[] = [];
    for (let attempt = 1; ; attempt++) {
      MARK = longerMark(BASE_MARK, 'x', text.value, grow);
      const probe = longerMark(BASE_PROBE, 'f', text.value, growProbe);
      tree = convertWith(MARK);
      const real = decodedStrings(tree);
      const other = decodedStrings(convertWith(probe));
      if (sameCounts(placeholderCounts(real, MARK), placeholderCounts(other, probe)) && !other.join('\n').toLowerCase().includes(MARK.toLowerCase())) break;
      if (attempt === ATTEMPTS) throw new Error(`The Markdown text spells an expression's placeholder ('${BASE_MARK}0${BASE_MARK}' or a character reference for it) so that it can't be told from an expression`);
      const both = [...real, ...other];
      grow = Math.max(grow + 1, longestRun(both, BASE_MARK, 'x') + 1);
      growProbe = Math.max(growProbe + 1, longestRun(both, BASE_PROBE, 'f') + 1);
    }
    const PLACEHOLDER = new RegExp(`${MARK}(\\d+)${MARK}`, 'g');
    // the spans of the text's `{…}` codes, when they are the ones masked above
    const locs = text.expressionLocs?.length === expressions.length ? text.expressionLocs : undefined;
    let used: number[] = [];
    const restore = (value: string) =>
      value.replace(PLACEHOLDER, (_match, n: string) => {
        used.push(+n);
        return `{${expressions[+n]}}`;
      });
    /** the spans of the expressions `value` has after the last call of `restore`, when each one still is an expression */
    const spans = (value: string): { expressionLocs?: Loc[] } => {
      const found = used;
      used = [];
      const count = splitInterpolation(value).filter((p) => p.kind === 'expression').length;
      return locs && found.length && count === found.length ? { expressionLocs: found.map((n) => locs[n]) } : {};
    };
    const { loc } = text;

    /** the text of a `script` or `style` as raw text, as BraceML's own element has it: `{x}` is not an expression, and a closing tag can't be in it */
    const rawText = (name: string, children: ChildNode[]): Node => {
      used = [];
      const value = rawBraces(restore(children.map((n) => ('value' in n ? n.value : '')).join('')));
      if (value.toLowerCase().includes(`</${name}`)) {
        const hiding = used.find((n) => expressions[n].toLowerCase().includes(`</${name}`));
        throw Object.assign(new Error(`Text inside '${name}' can't contain '</${name}'. Write '<\\/${name}' in a string`), { offset: hiding === undefined ? undefined : locs?.[hiding]?.start });
      }
      return { type: 'Text', value, raw: true, loc };
    };

    const convert = (children: ChildNode[], code: boolean, pre: boolean): Node[] =>
      children.flatMap((child, i): Node[] => {
        if ('value' in child) {
          let value = child.value;
          if (!pre) {
            // the line breaks markdown-it puts between blocks are not text
            if (!value.trim() && value.includes('\n') && (isBlock(children[i - 1]) || isBlock(children[i + 1]))) return [];
            value = value.replace(/[ \t]*\n\s*/g, ' ');
          }
          // in code the braces of an expression are literal too
          used = [];
          const restored = unprotect(code ? escape(restore(value)) : restore(escape(value)));
          return [{ type: 'Text', value: restored, ...spans(restored), loc }];
        }
        if ('data' in child) return [{ type: 'Comment', value: rawBraces(restore(child.data.trim())), loc }];
        if (!('tagName' in child)) return [];

        const name = child.tagName;
        // markdown-it read `<{url}>` as a tag, and the value would be lost; parse5 lower-cases the placeholder
        const placeholder = new RegExp(`^${MARK}(\\d+)${MARK}$`, 'i').exec(name);
        if (placeholder) {
          const n = +placeholder[1];
          throw Object.assign(new Error(`An expression can't follow '<' in Markdown text. Write a link as [text]({${expressions[n]}})`), { offset: locs?.[n]?.start });
        }
        const attributes = child.attrs.map((a): Attribute => {
          const attribute = a.prefix ? `${a.prefix}:${a.name}` : a.name;
          // parse5 lower-cases a name, so the placeholder in it has lost its case: it is an error like `<{x}`, not an attribute of its own
          const inName = new RegExp(`${MARK}(\\d+)${MARK}`, 'i').exec(attribute);
          if (inName) {
            const n = +inName[1];
            throw Object.assign(new Error(`An expression can't be an attribute name in Markdown text. Write an attribute as name={${expressions[n]}}`), { offset: locs?.[n]?.start });
          }
          // an interpolated value is a string in the JavaScript targets, which decode no entity: `&` stays as written
          const amp = a.value.includes(MARK) ? a.value : a.value.replace(/&/g, '&amp;');
          used = [];
          const value = a.value === '' && BOOLEAN.has(attribute) ? null : unprotect(restore(amp.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')));
          return { kind: 'static', name: attribute, value, ...(value === null ? {} : spans(value)), loc };
        });
        const nodes =
          name === 'script' || name === 'style'
            ? [rawText(name, child.childNodes)]
            : convert(child.childNodes, code || name === 'code' || name === 'pre', pre || name === 'pre' || name === 'textarea');
        return [{ type: 'Element', name, component: false, id: null, classes: [], attributes, children: nodes, loc }];
      });

    return convert(tree, false, false);
  };
}

function isBlock(node: ChildNode | undefined): boolean {
  return !!node && 'tagName' in node && BLOCK.has(node.tagName);
}
