import { constRuneError, copyAt, expressionCopier, joinWithMap, parseAll, printMarkup, printMarkupTracked, quoteAttr, singleQuote, sourceCursor, splitInterpolation, splitList, splitSnippetSignature, switchToIf, walk, walkCode } from '@braceml/core';
import type { Attribute, ElementNode, Loc, MarkupContext, MarkdownConverter, MarkupDialect, Node, Template } from '@braceml/core';

export interface CompileAngularOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false), or only the names in a list: a project's own selectors */
  allowUnknownTags?: boolean | readonly string[];
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/** Compiles BraceML to an Angular 17+ template (`@let` needs Angular 18.1). */
export function compileAngular(source: string, options: CompileAngularOptions = {}): string {
  const ast = parseAll(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printMarkup(ast, { target: angularDialect(ast), source, filename: options.filename, indent: options.indent });
}

/**
 * Like compileAngular, with a source map. `segments` maps each position of the template
 * back to the BraceML source, with `originalOffset` from `@braceml/core`.
 */
export function compileAngularWithMap(source: string, options: CompileAngularOptions = {}) {
  const ast = parseAll(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  const printed = printMarkupTracked(ast, { target: angularDialect(ast), source, filename: options.filename, indent: options.indent });
  return joinWithMap(source, [printed], options.filename);
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Angular's own binding syntax, which passes through unchanged */
const ANGULAR_ATTRIBUTE = /^(\[|\(|\*|#|@|let-)/;

/** Svelte directives with no Angular equivalent, and what to write instead */
const DIRECTIVE_HINTS: Record<string, string> = {
  on: "Write (click)=\"handler($event)\"",
  use: 'Use an attribute directive',
  transition: 'Use Angular animations',
  in: 'Use Angular animations',
  out: 'Use Angular animations',
  animate: 'Use Angular animations',
  let: "Use let- on an ng-template",
};

const NAME = "'angular'";

/**
 * an i18n ICU message such as `{count, plural, =0 {none} other {many}}`, which Angular reads itself: any expression
 * (`items().length`, `a?.b`, `f(x, y)`), then `plural`, `select` or `selectordinal`, each after a comma outside brackets
 */
function isIcu(code: string): boolean {
  const comma = walkCode(code, 0, (i, depth) => (code[i] === ',' && depth === 0 ? true : undefined)).end;
  return comma > 0 && comma < code.length && /^\s*(plural|select|selectordinal)\s*,/.test(code.slice(comma + 1));
}

/** a comma outside brackets, strings, template literals, comments and regexes */
const hasTopLevelComma = (code: string): boolean => walkCode(code, 0, (i, depth) => (code[i] === ',' && depth === 0 ? true : undefined)).end < code.length;

/**
 * The names of the events of the DOM. `on` + one of them on a component is an event, which Angular writes `(name)`;
 * `online` is `on` + `line`, so an input. Angular's own list (`allKnownEventsOfElement` of its DomElementSchemaRegistry,
 * kept in step by tests/angular-audit.test.ts) and the events that list lacks.
 */
const DOM_EVENTS = new Set(
  (
    'abort afterprint animationend animationiteration animationstart auxclick beforecopy beforecut beforeinput beforematch beforepaste beforeprint ' +
    'beforetoggle beforeunload beforexrselect begin blur cancel canplay canplaythrough change click close contentvisibilityautostatechange ' +
    'contextlost contextmenu contextrestored copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange ' +
    'emptied encrypted end ended enterpictureinpicture error focus formdata fullscreenchange fullscreenerror gotpointercapture hashchange input ' +
    'invalid keydown keypress keyup languagechange leavepictureinpicture load loadeddata loadedmetadata loadstart location lostpointercapture ' +
    'message messageerror mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup mousewheel mozfullscreenchange mozfullscreenerror ' +
    'mozpointerlockchange mozpointerlockerror offline online pagehide pageshow paste pause play playing pointercancel pointerdown pointerenter ' +
    'pointerleave pointermove pointerout pointerover pointerrawupdate pointerup popstate progress promptaction promptdismiss ratechange ' +
    'rejectionhandled repeat reset resize scroll scrollend search securitypolicyviolation seeked seeking select selectionchange selectstart ' +
    'slotchange stalled storage submit suspend timeupdate toggle transitioncancel transitionend transitionrun transitionstart unhandledrejection ' +
    'unload validationstatuschange volumechange waiting waitingforkey webglcontextcreationerror webglcontextlost webglcontextrestored ' +
    'webkitanimationend webkitanimationiteration webkitanimationstart webkitfullscreenchange webkitfullscreenerror webkittransitionend wheel ' +
    // not in Angular's list
    'animationcancel compositionend compositionstart compositionupdate devicemotion deviceorientation focusin focusout gamepadconnected ' +
    'gamepaddisconnected loadend orientationchange pointerlockchange pointerlockerror readystatechange touchcancel touchend touchmove touchstart ' +
    'visibilitychange'
  ).split(' '),
);

/**
 * HTML attributes that an element has no property of that name for, in Angular's DOM schema: the property is spelled
 * with capitals (`colspan` and `colSpan`) or the schema lacks it (`role`, `list`). `[colspan]` is NG8002 for them,
 * `[attr.colspan]` is not. Names the schema maps (`for`, `readonly`, `tabindex`, `formaction`) are not here: `[for]` is
 * `htmlFor` for Angular. A name that is no attribute, such as a directive's input (`ngModel`, `tooltip`), stays `[x]`.
 * tests/angular-audit.test.ts asks the schema for every element, so a name with a property on some element fails there.
 */
const ATTRIBUTE_ONLY = new Set(
  (
    'role accesskey alink allowfullscreen allowpaymentrequest bgcolor capture cellpadding cellspacing choff codebase codetype ' +
    'colspan contenteditable controlslist crossorigin datetime dirname disablepictureinpicture disableremoteplayback elementtiming enterkeyhint ' +
    'fetchpriority formenctype formmethod formnovalidate formtarget frameborder imagesizes imagesrcset inputmode is ismap itemid itemprop ' +
    'itemref itemscope itemtype list longdesc marginheight marginwidth maxlength minlength nohref nomodule noresize noshade novalidate nowrap ' +
    'playsinline popovertarget popovertargetaction referrerpolicy rowspan scrollamount scrolldelay truespeed usemap valign valuetype vlink'
  ).split(' '),
);

/** marks an expression as copied from the source, when tracking; see `sourceCursor` */
type Copy = (expression: string) => string;

/** `Hi {name}` as Angular text, with the characters Angular 17+ reserves escaped */
function text(value: string, copy: Copy): string {
  return splitInterpolation(value)
    .map((p) =>
      p.kind === 'expression'
        ? isIcu(p.value)
          ? `{${copy(p.value)}}`
          : `{{ ${copy(p.value.trim())} }}`
        : p.value.replace(/[{}@]/g, (c) => ({ '{': '&#123;', '}': '&#125;', '@': '&#64;' })[c]!),
    )
    .join('');
}

/** a quoted attribute value with `{expr}` parts as Angular interpolation */
function interpolated(value: string, copy: Copy): string {
  return splitInterpolation(value)
    .map((p) => (p.kind === 'expression' ? `{{ ${copy(p.value.trim())} }}` : p.value))
    .join('');
}

const hasExpression = (value: string) => splitInterpolation(value).some((p) => p.kind === 'expression');

/** `row(a, b)` as the name and its parameter list */
function snippetParts(signature: string): [string, string] {
  const { name, params } = splitSnippetSignature(signature);
  return [name, params];
}

/** an upper-case name as a selector: `UserCard` → `app-user-card` */
function selector(name: string): string {
  return 'app-' + name.replace(/\./g, '').replace(/(?<=[a-z0-9])([A-Z])/g, '-$1').toLowerCase();
}

/** the lists of nodes inside a node: the children of an element, the branches of an `if`, the cases of a `switch` */
function childLists(node: Node): Node[][] {
  const lists: Node[][] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      if (value.length > 0 && value.every((item) => typeof item?.type === 'string')) lists.push(value as Node[]);
      else value.forEach(visit);
    } else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) if (key !== 'loc' && key !== 'attributes') visit(item);
    }
  };
  for (const [key, item] of Object.entries(node)) if (key !== 'loc' && key !== 'attributes') visit(item);
  return lists;
}

/** The Angular dialect for one template; it needs the template to match `@render` arguments to snippet parameters. */
export function angularDialect(ast: Template): MarkupDialect {
  // the parameters of every snippet by name, for a @render whose own scope has none of that name
  const snippets = new Map<string, string[]>();
  walk(ast, (node) => {
    if (node.type === 'Snippet') {
      const [name, params] = snippetParts(node.signature);
      snippets.set(name, splitList(params));
    }
  });
  // a snippet is seen by the nodes next to it and inside them, and the innermost of a name wins, as in Svelte
  const seen = new Map<Node, Map<string, string[]>>();
  const scope = (nodes: Node[], outer: Map<string, string[]>) => {
    const visible = new Map(outer);
    for (const node of nodes) {
      if (node.type !== 'Snippet') continue;
      const [name, params] = snippetParts(node.signature);
      visible.set(name, splitList(params));
    }
    for (const node of nodes) {
      if (node.type === 'Special' && node.kind === 'render') seen.set(node, visible);
      for (const list of childLists(node)) scope(list, visible);
    }
  };
  scope(ast.children, new Map());

  const unsupported = (ctx: MarkupContext, what: string, offset: number, hint?: string): never =>
    ctx.fail(`${what} is not supported by the ${NAME} target${hint ? `. ${hint}` : ''}`, offset);

  const attribute = (ctx: MarkupContext, el: ElementNode, a: Attribute): string | null => {
    const printed = attributeBody(ctx, el, a);
    if (printed === null) return null;
    // `title={x}` prints `[title]="x"`; the mark goes on the name, where a checker reports a property
    const prefix = 'name' in a && printed.startsWith(`[${a.name}]`) ? '[' : '';
    return prefix + ctx.mark(a.loc.start) + printed.slice(prefix.length);
  };

  const attributeBody = (ctx: MarkupContext, el: ElementNode, a: Attribute): string | null => {
    const copy = (expression: string) => copyAt(ctx, expression, a.kind === 'static' ? undefined : a.expressionLoc);
    const quoted = (v: string) => interpolated(v, expressionCopier(ctx, v, a.kind === 'static' ? a.expressionLocs : undefined));
    if (a.kind === 'spread') return unsupported(ctx, 'A spread attribute', a.loc.start, 'Bind each input on its own');
    if (a.kind === 'attach') return unsupported(ctx, "'{@attach}'", a.loc.start, 'Use an attribute directive');
    const { name } = a;
    const expression = a.kind === 'expression' ? copy(a.expression) : null;
    const value = a.kind === 'static' ? a.value : null;

    if (ANGULAR_ATTRIBUTE.test(name)) {
      return expression === null ? (value === null ? name : `${name}=${quoteAttr(value)}`) : `${name}=${quoteAttr(expression)}`;
    }

    const colon = name.indexOf(':');
    if (colon !== -1) {
      const prefix = name.slice(0, colon);
      const rest = name.slice(colon + 1);
      if (prefix === 'class' || prefix === 'style') {
        if (expression !== null) return `[${prefix}.${rest}]=${quoteAttr(expression)}`;
        if (value === null) return `[${prefix}.${rest}]=${quoteAttr(rest)}`;
        // class:on="{x}" is class:on={x}, as in Svelte and the other targets
        const [only, ...more] = splitInterpolation(value);
        if (prefix === 'class' && only?.kind === 'expression' && more.length === 0) {
          return `[class.${rest}]=${quoteAttr(expressionCopier(ctx, value, a.kind === 'static' ? a.expressionLocs : undefined)(only.value.trim()))}`;
        }
        if (prefix === 'style') {
          if (hasExpression(value)) return `style.${rest}=${quoteAttr(quoted(value))}`;
          return `[style.${rest}]=${quoteAttr(singleQuote(value))}`;
        }
        return unsupported(ctx, `A quoted '${name}' value`, a.loc.start, `Write ${name}={condition}`);
      }
      if (prefix === 'bind') {
        const bound = a.kind === 'expression' ? a.expression : rest;
        const hint =
          rest === 'this'
            ? 'Use a template reference variable such as #el'
            : ['value', 'checked', 'group'].includes(rest)
              ? `Write [(ngModel)]="${bound}"`
              : `Write [(${rest})]="${bound}"`;
        return unsupported(ctx, `'${name}'`, a.loc.start, hint);
      }
      if (Object.hasOwn(DIRECTIVE_HINTS, prefix)) return unsupported(ctx, `'${name}'`, a.loc.start, DIRECTIVE_HINTS[prefix]);
    }

    // a component is written by its selector, which has a dash; ng-container and ng-content are elements
    const component = el.name.includes('-') && !el.name.startsWith('ng-');
    // aria-*, data-* and SVG attributes are attributes, not properties, and so are the HTML attributes Angular's DOM schema
    // has no property of that name for: `[colspan]` is NG8002 on a td. A component's inputs are always `[x]`
    const target = (/-/.test(name) && !el.name.includes('-')) || ctx.inSvg || (!component && ATTRIBUTE_ONLY.has(name)) ? `attr.${name}` : name;
    if (expression !== null) {
      // on a component, `online` and `once` are inputs; only `on` + the name of a DOM event is an event
      if (/^on[a-z]+$/.test(name) && (!component || DOM_EVENTS.has(name.slice(2)))) {
        const raw = (a as { expression: string }).expression.trim();
        const handler = /^[\w$.]+$/.test(raw) ? raw : 'handler';
        return unsupported(ctx, `'${name}={…}'`, a.loc.start, `Write (${name.slice(2)})="${handler}($event)"`);
      }
      return `[${target}]=${quoteAttr(expression)}`;
    }
    if (value === null) return name;
    if (hasExpression(value)) return `${target}=${quoteAttr(quoted(value))}`;
    return `${name}=${quoteAttr(value)}`;
  };

  return {
    name: 'angular',

    selfClosing: (el) => el.name === 'ng-container' || el.name === 'ng-content',

    elementName(el, ctx) {
      if (el.component) {
        ctx.fail(`<${el.name}> is a component. Angular templates use its selector, such as <${selector(el.name)}>`, el.loc.start);
      }
      if (el.name.includes(':')) unsupported(ctx, `<${el.name}>`, el.loc.start);
      return el.name;
    },

    printText: (value, node, ctx) => text(value, expressionCopier(ctx, value, node.expressionLocs)),

    innerHtml: (expression, node, ctx) => `[innerHTML]=${quoteAttr(copyAt(ctx, expression, node.expressionLoc))}`,

    printAttributes(el, ctx) {
      const parts: string[] = [];
      if (el.id !== null) parts.push(`id=${quoteAttr(el.id)}`);

      // selector classes and a static class merge; a class={…} binding sits next to them
      const statics = [...el.classes];
      let binding: string | null = null;
      for (const a of el.attributes) {
        if (!('name' in a) || a.name !== 'class') continue;
        if (a.kind === 'expression') binding = ctx.mark(a.loc.start) + `[class]=${quoteAttr(copyAt(ctx, a.expression, a.expressionLoc))}`;
        else if (a.value) statics.push(hasExpression(a.value) ? interpolated(a.value, expressionCopier(ctx, a.value, a.expressionLocs)) : a.value);
      }
      if (statics.length) parts.push(`class=${quoteAttr(statics.join(' '))}`);
      if (binding) parts.push(binding);

      for (const a of el.attributes) {
        if ('name' in a && a.name === 'class') continue;
        const printed = attribute(ctx, el, a);
        if (printed) parts.push(printed);
      }
      return parts;
    },

    printBlock(node, depth, ctx) {
      const pad = ctx.pad(depth);
      const body = (nodes: Parameters<MarkupContext['printBody']>[0]) => ctx.printBody(nodes, depth + 1);
      switch (node.type) {
        case 'Doctype':
          return unsupported(ctx, "'doctype'", node.loc.start, 'Put it in index.html');

        case 'If': {
          const out: string[] = [];
          node.branches.forEach((b, i) => {
            if (i === 0) out.push(`${pad}@if (${copyAt(ctx, b.test!, b.testLoc)}) {`);
            else if (b.test !== null) out.push(`${pad}} @else if (${copyAt(ctx, b.test, b.testLoc)}) {`);
            else out.push(`${pad}} @else {`);
            out.push(...body(b.children));
          });
          out.push(`${pad}}`);
          return out;
        }

        case 'Switch': {
          // @case takes one value, so a case with several becomes an @if chain
          if (node.cases.some((c) => c.tests !== null && c.tests.length > 1)) {
            return this.printBlock(switchToIf(node, (t, loc) => copyAt(ctx, t, loc)), depth, ctx);
          }
          const inner = ctx.pad(depth + 1);
          const out = [`${pad}@switch (${copyAt(ctx, node.subject, node.subjectLoc)}) {`];
          for (const c of node.cases) {
            out.push(c.tests === null ? `${inner}@default {` : `${inner}@case (${copyAt(ctx, c.tests[0], c.testsLoc)}) {`);
            out.push(...ctx.printBody(c.children, depth + 2), `${inner}}`);
          }
          out.push(`${pad}}`);
          return out;
        }

        case 'Each': {
          const pattern = node.pattern || '$item';
          if (!IDENTIFIER.test(pattern)) {
            ctx.fail(
              `'@for' can't destructure '${pattern}' in the ${NAME} target. Write 'each ${node.collection} as item' and '@const' inside the loop`,
              node.loc.start,
            );
          }
          if (node.collection.startsWith('{')) {
            ctx.fail(
              `'@for' needs an array or other iterable in the ${NAME} target. Make '${node.collection}' an array in the component, e.g. 'rows = Array.from(${node.collection})'`,
              node.loc.start,
            );
          }
          // Angular requires track; like Svelte, an each without a key is keyed by position
          // the header's parts in source order: collection, pattern, index, key
          const copy = node.headerLoc ? sourceCursor(ctx, node.headerLoc.start, node.headerLoc.end) : (t: string) => t;
          const collection = copy(node.collection);
          const item = node.pattern ? copy(pattern) : pattern;
          const indexName = node.index && node.index !== '$index' ? copy(node.index) : null;
          const track = node.key === null || node.key === node.index ? '$index' : copy(node.key);
          const index = indexName !== null ? `; let ${indexName} = $index` : '';
          const loop = `${item} of ${collection}`;
          const out = [`${pad}@for (${loop}; track ${track}${index}) {`, ...body(node.children)];
          if (node.fallback) out.push(`${pad}} @empty {`, ...body(node.fallback));
          out.push(`${pad}}`);
          return out;
        }

        case 'Await':
          return unsupported(ctx, "'await' block", node.loc.start, "Use '@if (promise | async; as value)' in an Angular template");

        case 'Defer': {
          const header = (word: string, value: string | null, loc: Loc | undefined) => (value ? `${pad}} @${word} (${copyAt(ctx, value, loc)}) {` : `${pad}} @${word} {`);
          const out = [node.trigger ? `${pad}@defer (${copyAt(ctx, node.trigger, node.triggerLoc)}) {` : `${pad}@defer {`, ...body(node.children)];
          for (const word of ['placeholder', 'loading', 'error'] as const) {
            const branch = node[word];
            if (branch) out.push(header(word, branch.params, branch.paramsLoc), ...body(branch.children));
          }
          out.push(`${pad}}`);
          return out;
        }

        case 'Key':
          // Angular has no key, but a loop over one item recreates its content when the item changes
          return [`${pad}@for ($key of [${copyAt(ctx, node.expression, node.expressionLoc)}]; track $key) {`, ...body(node.children), `${pad}}`];

        case 'Snippet': {
          const [name, params] = snippetParts(node.signature);
          if (splitSnippetSignature(node.signature).generics !== null) {
            ctx.fail(`A generic snippet is not supported by the ${NAME} target. Remove '<…>' from '${name}'`, node.loc.start);
          }
          const names = splitList(params);
          const bad = names.find((p) => !IDENTIFIER.test(p));
          if (bad) {
            ctx.fail(`Snippet parameter '${bad}' is not supported by the ${NAME} target. Use plain names`, node.loc.start);
          }
          // the name, then the parameters, so a parameter named like the snippet is not taken for it
          const copy = node.signatureLoc ? sourceCursor(ctx, node.signatureLoc.start, node.signatureLoc.end) : (t: string) => t;
          const copiedName = copy(name);
          const lets = names.map((p) => ` let-${copy(p)}="${p}"`).join('');
          return [`${pad}<ng-template #${copiedName}${lets}>`, ...body(node.children), `${pad}</ng-template>`];
        }

        case 'Special':
          switch (node.kind) {
            case 'const': {
              const rune = constRuneError(node.expression, 'angular');
              if (rune) ctx.fail(rune, node.loc.start);
              if (!/^[A-Za-z_$][\w$]*\s*=/.test(node.expression)) {
                ctx.fail(`'@let' can't destructure in the ${NAME} target. Declare one name per '@const'`, node.loc.start);
              }
              if (hasTopLevelComma(node.expression)) {
                return unsupported(ctx, "A '@const' with several declarations", node.loc.start, "Declare one name per '@const'");
              }
              return [`${pad}@let ${copyAt(ctx, node.expression, node.expressionLoc)};`];
            }
            case 'render': {
              const call = /^([A-Za-z_$][\w$]*)\s*(\?\.)?\s*\(([\s\S]*)\)$/.exec(node.expression.trim());
              if (!call) {
                return ctx.fail(`'@render ${node.expression}' must call a snippet by name in the ${NAME} target`, node.loc.start);
              }
              const [, name, , list] = call;
              const args = splitList(list);
              if (name === 'children') {
                if (args.length) ctx.fail("'@render children()' takes no arguments in the 'angular' target", node.loc.start);
                return [`${pad}<ng-content />`];
              }
              // the name, then the arguments, so an argument named like the snippet is not taken for it
              const copy = node.expressionLoc ? sourceCursor(ctx, node.expressionLoc.start, node.expressionLoc.end) : (t: string) => t;
              const copiedName = copy(name);
              if (args.length === 0) return [`${pad}<ng-container *ngTemplateOutlet=${quoteAttr(copiedName)} />`];
              const params = seen.get(node)?.get(name) ?? snippets.get(name);
              if (!params) {
                return ctx.fail(
                  `'@render ${name}(…)' needs a snippet named '${name}' in this template, so the ${NAME} target can match its arguments to the parameters by name`,
                  node.loc.start,
                );
              }
              if (args.length > params.length) {
                ctx.fail(`Snippet '${name}' takes ${params.length} argument(s), not ${args.length}`, node.loc.start);
              }
              const context = args.map((arg, i) => `${params[i]}: ${copy(arg)}`).join(', ');
              return [`${pad}<ng-container *ngTemplateOutlet=${quoteAttr(`${copiedName}; context: { ${context} }`)} />`];
            }
            case 'html':
              return ctx.fail(`'@html' must be the only child of an HTML element in the ${NAME} target`, node.loc.start);
            case 'debug':
              return unsupported(ctx, "'@debug'", node.loc.start);
            case 'props':
              return unsupported(ctx, "'@props'", node.loc.start, 'Declare them with input() in the component class');
            // the parser leaves `@preview` out of the AST
            case 'preview':
              return [];
          }
      }
    },
  };
}
