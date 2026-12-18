import { protectMarkdownCode, splitInterpolation, unprotectMarkdownCode, type Attribute, type Loc, type MarkdownConverter, type Node } from '@braceml/core';
import MarkdownIt from 'markdown-it';
import type { Options } from 'markdown-it';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type ChildNode = DefaultTreeAdapterMap['childNode'];

export interface MarkdownOptions extends Options {
  /** configure the markdown-it instance, for example `(md) => md.use(footnote)` */
  setup?: (md: MarkdownIt) => void;
}

/** stands for an `{expr}` while markdown-it runs: letters and digits pass through it unchanged, also in URLs */
const MARK = 'bRaCeMl';
const PLACEHOLDER = new RegExp(`${MARK}(\\d+)${MARK}`, 'g');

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
    let before = '';
    const masked = protectMarkdownCode(text.value, true)
      .split('\n')
      .map((line) =>
        splitInterpolation(line)
          .map((part) => {
            if (part.kind === 'text') {
              before = part.value;
              return part.value;
            }
            // markdown-it would read the placeholder as a tag name, and the value would be lost
            if (/(?:^|[^\\])<$/.test(before)) throw Object.assign(new Error(`An expression can't follow '<' in Markdown text. Write a link as [text]({${part.value}})`), { offset: text.expressionLocs?.[expressions.length]?.start });
            before = '';
            return `${MARK}${expressions.push(part.value) - 1}${MARK}`;
          })
          .join(''),
      )
      .join('\n');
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
          const restored = unprotectMarkdownCode(code ? escape(restore(value)) : restore(escape(value)));
          return [{ type: 'Text', value: restored, ...spans(restored), loc }];
        }
        if ('data' in child) return [{ type: 'Comment', value: child.data.trim(), loc }];
        if (!('tagName' in child)) return [];

        const name = child.tagName;
        if (name === 'script' || name === 'style') code = true;
        const attributes = child.attrs.map((a): Attribute => {
          const attribute = a.prefix ? `${a.prefix}:${a.name}` : a.name;
          // an interpolated value is a string in the JavaScript targets, which decode no entity: `&` stays as written
          const amp = a.value.includes(MARK) ? a.value : a.value.replace(/&/g, '&amp;');
          used = [];
          const value = a.value === '' && BOOLEAN.has(attribute) ? null : unprotectMarkdownCode(restore(amp.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;')));
          return { kind: 'static', name: attribute, value, ...(value === null ? {} : spans(value)), loc };
        });
        const nodes =
          name === 'script' || name === 'style'
            ? child.childNodes.map((n): Node => ({ type: 'Text', value: restore('value' in n ? n.value : ''), raw: true, loc }))
            : convert(child.childNodes, code || name === 'code' || name === 'pre', pre || name === 'pre' || name === 'textarea');
        return [{ type: 'Element', name, component: false, id: null, classes: [], attributes, children: nodes, loc }];
      });

    const html = block ? md.render(masked) : md.renderInline(masked);
    return convert(parseFragment(html).childNodes, false, false);
  };
}

function isBlock(node: ChildNode | undefined): boolean {
  return !!node && 'tagName' in node && BLOCK.has(node.tagName);
}
