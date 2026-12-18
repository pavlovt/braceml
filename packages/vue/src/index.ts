import { copyAt, expressionCopier, parse, printMarkup, quoteAttr, singleQuote, sourceCursor, splitInterpolation, splitList, splitSnippetSignature, switchToIf, walk } from '@braceml/core';
import type { Attribute, ElementNode, MarkupContext, MarkdownConverter, MarkupDialect, Node, SnippetBlock, Template } from '@braceml/core';

export interface CompileVueOptions {
  filename?: string;
  /** indentation unit, default two spaces */
  indent?: string;
  /** accept any lower-case tag name (default false) */
  allowUnknownTags?: boolean;
  /** reads `md` texts as full Markdown: `markdown()` from `@braceml/markdown` */
  markdown?: MarkdownConverter;
}

/** Compiles BraceML to a Vue 3 template. */
export function compileVue(source: string, options: CompileVueOptions = {}): string {
  const ast = parse(source, { filename: options.filename, allowUnknownTags: options.allowUnknownTags, markdown: options.markdown });
  return printMarkup(ast, { target: vueDialect(ast), source, filename: options.filename, indent: options.indent });
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Vue's own attribute syntax, which passes through unchanged */
const VUE_ATTRIBUTE = /^(@|:|v-|#)/;

/** Svelte directives with no Vue equivalent, and what to write instead */
const DIRECTIVE_HINTS: Record<string, string> = {
  on: 'Write onclick={handler}',
  use: 'Use a custom directive (v-name)',
  transition: 'Use <Transition>',
  in: 'Use <Transition>',
  out: 'Use <Transition>',
  animate: 'Use <TransitionGroup>',
  let: 'Use a snippet with parameters',
};

const NAME = "'vue'";

/** marks an expression as copied from the source, when tracking; see `sourceCursor` */
type Copy = (expression: string) => string;
const asIs: Copy = (expression) => expression;

/** `{{ expr }}` for each expression in text */
function text(value: string, copy: Copy): string {
  return splitInterpolation(value)
    .map((p) => (p.kind === 'expression' ? `{{ ${copy(p.value.trim())} }}` : p.value))
    .join('');
}

/** a quoted value as a JavaScript expression: `/u/{id}` → `` `/u/${id}` `` */
function literal(value: string, copy: Copy = asIs): string {
  const parts = splitInterpolation(value);
  if (parts.length === 1 && parts[0].kind === 'expression') return copy(parts[0].value.trim());
  if (parts.every((p) => p.kind === 'text')) return singleQuote(value);
  const body = parts
    .map((p) => (p.kind === 'expression' ? `\${${copy(p.value.trim())}}` : p.value.replace(/[\\`]|\$(?=\{)/g, (c) => '\\' + c)))
    .join('');
  return '`' + body + '`';
}

const hasExpression = (value: string) => splitInterpolation(value).some((p) => p.kind === 'expression');

/** an object key, quoted unless it is an identifier */
const key = (name: string) => (IDENTIFIER.test(name) ? name : `'${name}'`);

/** `row(a, b)` as the name and its parameter list */
function snippetParts(signature: string): [string, string[]] {
  const { name, params } = splitSnippetSignature(signature);
  return [name, splitList(params)];
}

/** expressions and object entries for a :class or :style binding */
function binding(expressions: string[], entries: string[]): string | null {
  const items = [...expressions];
  if (entries.length) items.push(`{ ${entries.join(', ')} }`);
  if (items.length === 0) return null;
  return items.length === 1 ? items[0] : `[${items.join(', ')}]`;
}

/** `name: value` for an attribute that is a plain prop in Vue, to put in the object a `v-bind` takes; null for any other */
function plainEntry(ctx: MarkupContext, a: Attribute): string | null {
  if (!('name' in a)) return null;
  const name = a.name.startsWith(':') ? a.name.slice(1) : a.name;
  // a directive (`v-if`, `v-show`, …) is not a prop: inside the object Vue would pass it on as one and drop it
  if (!/^[A-Za-z][\w-]*$/.test(name) || /^(on[a-z]+|key|ref|is)$/.test(name) || name.startsWith('v-')) return null;
  if (a.kind === 'expression') return `${key(name)}: ${copyAt(ctx, a.expression, a.expressionLoc)}`;
  if (a.kind !== 'static') return null;
  if (a.value === null) return a.name === name ? `${key(name)}: ''` : null;
  if (a.name !== name) return `${key(name)}: ${a.value}`;
  return `${key(name)}: ${literal(a.value, expressionCopier(ctx, a.value, a.expressionLocs))}`;
}

/** The Vue dialect for one template; it needs the template to know which snippets are component children. */
export function vueDialect(ast: Template): MarkupDialect {
  const slots = new Set<SnippetBlock>();
  // text that Vue shows as it is, so a `{{ … }}` printed there would be seen on the page
  const verbatim = new Set<Node>();
  walk(ast, (node) => {
    if (node.type !== 'Element') return;
    if (node.component) {
      for (const child of node.children ?? []) if (child.type === 'Snippet') slots.add(child);
    }
    if (node.attributes.some((a) => 'name' in a && a.name === 'v-pre')) walk(node.children ?? [], (child) => void verbatim.add(child));
  });

  const unsupported = (ctx: MarkupContext, what: string, offset: number, hint?: string): never =>
    ctx.fail(`${what} is not supported by the ${NAME} target${hint ? `. ${hint}` : ''}`, offset);

  /** nodes with a directive: on the element when there is exactly one, otherwise on a <template> */
  const withDirective = (ctx: MarkupContext, nodes: Node[], depth: number, extra: string[]): string[] => {
    const [only] = nodes;
    const free = (el: ElementNode) =>
      !el.attributes.some((a) => 'name' in a && /^(v-if|v-else|v-else-if|v-for|key|:key)$/.test(a.name));
    if (nodes.length === 1 && only.type === 'Element' && free(only)) return ctx.printElement(only, depth, extra);
    const pad = ctx.pad(depth);
    return [`${pad}<template ${extra.join(' ')}>`, ...ctx.printNodes(nodes, depth + 1), `${pad}</template>`];
  };

  const attribute = (ctx: MarkupContext, el: ElementNode, a: Attribute): string | null => {
    const printed = attributeBody(ctx, el, a);
    if (printed === null) return null;
    // `title={x}` prints `:title="x"`; the mark goes on the name, where a checker reports a prop
    const prefix = 'name' in a && printed.startsWith(`:${a.name}`) ? ':' : '';
    return prefix + ctx.mark(a.loc.start) + printed.slice(prefix.length);
  };

  const attributeBody = (ctx: MarkupContext, el: ElementNode, a: Attribute): string | null => {
    const copy = (expression: string) => copyAt(ctx, expression, a.kind === 'static' ? undefined : a.expressionLoc);
    if (a.kind === 'spread') return `v-bind=${quoteAttr(copy(a.expression))}`;
    if (a.kind === 'attach') return unsupported(ctx, "'{@attach}'", a.loc.start, 'Use a custom directive (v-name)');
    const { name } = a;
    const expression = a.kind === 'expression' ? copy(a.expression) : null;

    if (VUE_ATTRIBUTE.test(name)) {
      if (expression !== null) return `${name}=${quoteAttr(expression)}`;
      return a.kind === 'static' && a.value !== null ? `${name}=${quoteAttr(a.value)}` : name;
    }
    if (el.name === 'svelte:element' && name === 'this') {
      return expression !== null ? `:is=${quoteAttr(expression)}` : `is=${quoteAttr(a.kind === 'static' ? (a.value ?? '') : '')}`;
    }

    const colon = name.indexOf(':');
    if (colon !== -1) {
      const prefix = name.slice(0, colon);
      const rest = name.slice(colon + 1);
      if (prefix === 'bind') {
        const raw = a.kind === 'expression' ? a.expression : rest;
        const value = expression ?? rest;
        if (rest === 'this') {
          if (!IDENTIFIER.test(raw)) ctx.fail(`'bind:this' needs a variable name in the ${NAME} target`, a.loc.start);
          return `ref=${quoteAttr(value)}`;
        }
        if (['value', 'checked', 'group'].includes(rest)) return `v-model=${quoteAttr(value)}`;
        if (el.component) return `v-model:${rest}=${quoteAttr(value)}`;
        return unsupported(ctx, `'${name}'`, a.loc.start, `Write :${rest}="${raw}" and an event handler`);
      }
      if (Object.hasOwn(DIRECTIVE_HINTS, prefix)) return unsupported(ctx, `'${name}'`, a.loc.start, DIRECTIVE_HINTS[prefix]);
    }

    if (expression !== null) {
      if (/^on[a-z]+$/.test(name)) return `@${name.slice(2)}=${quoteAttr(expression)}`;
      return `:${name}=${quoteAttr(expression)}`;
    }
    if (a.kind !== 'static' || a.value === null) return name;
    if (hasExpression(a.value)) return `:${name}=${quoteAttr(literal(a.value, expressionCopier(ctx, a.value, a.expressionLocs)))}`;
    return `${name}=${quoteAttr(a.value)}`;
  };

  return {
    name: 'vue',

    selfClosing: (el, inSvg) => el.component || inSvg,

    elementName(el, ctx) {
      if (el.name === 'svelte:element') return 'component';
      if (el.name.includes(':')) unsupported(ctx, `<${el.name}>`, el.loc.start);
      return el.name;
    },

    printText(value, node, ctx) {
      if (verbatim.has(node) && hasExpression(value)) {
        ctx.fail(`'{…}' is not supported inside 'v-pre' in the ${NAME} target. Write &#123; and &#125; for braces`, node.loc.start);
      }
      return text(value, expressionCopier(ctx, value, node.expressionLocs));
    },

    innerHtml: (expression, node, ctx) => `v-html=${quoteAttr(copyAt(ctx, expression, node.expressionLoc))}`,

    printAttributes(el, ctx) {
      const parts: string[] = [];
      if (el.id !== null) parts.push(`id=${quoteAttr(el.id)}`);

      // class and class:name merge into class and :class; style and style:name into style and :style
      const classes = [...el.classes];
      const classExpressions: string[] = [];
      const classEntries: string[] = [];
      let emptyClass = false;
      const styles: string[] = [];
      const styleExpressions: string[] = [];
      const styleEntries: string[] = [];
      const rest: Attribute[] = [];

      for (const a of el.attributes) {
        if (!('name' in a)) {
          rest.push(a);
          continue;
        }
        const value = a.kind === 'expression' ? a.expression : a.value;
        const copy = (expression: string) => copyAt(ctx, expression, a.kind === 'static' ? undefined : a.expressionLoc);
        const quoted = (v: string) => literal(v, expressionCopier(ctx, v, a.kind === 'static' ? a.expressionLocs : undefined));
        // Vue's own :class and :style join the same binding, as Vue rejects two of them on one element
        const own = /^(?:v-bind)?:(class|style)$/.exec(a.name)?.[1];
        if (own && (a.kind === 'expression' || a.value)) {
          (own === 'class' ? classExpressions : styleExpressions).push(a.kind === 'expression' ? copy(a.expression) : a.value!);
        } else if (a.name === 'class') {
          if (a.kind === 'expression') classExpressions.push(copy(a.expression));
          else if (a.value && hasExpression(a.value)) classExpressions.push(quoted(a.value));
          else if (a.value) classes.push(a.value);
          // a prop the component receives as '', where an element renders the same without it
          else if (a.value === '' && el.component) emptyClass = true;
        } else if (a.name.startsWith('class:')) {
          const name = a.name.slice('class:'.length);
          classEntries.push(`${key(name)}: ${a.kind === 'expression' ? copy(a.expression) : a.value === null ? name : quoted(a.value)}`);
        } else if (a.name === 'style') {
          if (a.kind === 'expression') styleExpressions.push(copy(a.expression));
          else if (a.value && hasExpression(a.value)) styleExpressions.push(quoted(a.value));
          else if (a.value) styles.push(a.value);
        } else if (a.name.startsWith('style:')) {
          const name = a.name.slice('style:'.length);
          styleEntries.push(`${key(name)}: ${a.kind === 'expression' ? copy(a.expression) : value === null ? name : quoted(a.value!)}`);
        } else rest.push(a);
      }

      if (classes.length) parts.push(`class=${quoteAttr(classes.join(' '))}`);
      else if (emptyClass) parts.push('class=""');
      const classBinding = binding(classExpressions, classEntries);
      if (classBinding) parts.push(`:class=${quoteAttr(classBinding)}`);
      // Vue merges a spread's style with the element's, the later one winning. As in Svelte, a style written
      // after a spread wins over it, and style: directives always do: those are printed after the spread
      const firstSpread = el.attributes.findIndex((a) => a.kind === 'spread');
      const lastSpread = el.attributes.reduce((last, a, i) => (a.kind === 'spread' ? i : last), -1);
      const styleAt = el.attributes.findIndex((a) => 'name' in a && /^(?:style|(?:v-bind)?:style)$/.test(a.name) && rest.every((r) => r !== a));
      const later = new Map<number, string[]>();
      const put = (index: number, part: string) => void (index === -1 ? parts.push(part) : later.set(index, [...(later.get(index) ?? []), part]));
      const afterSpread = firstSpread !== -1 && styleAt > firstSpread;
      if (styles.length) put(afterSpread ? styleAt : -1, `style=${quoteAttr(styles.join('; '))}`);
      const styleBinding = binding(styleExpressions, styleEntries);
      if (styleBinding) put(firstSpread !== -1 && (afterSpread || styleEntries.length > 0) ? Math.max(styleAt, lastSpread) : -1, `:style=${quoteAttr(styleBinding)}`);

      // Vue rejects two v-bind on one element: the spreads print as one object, with the plain attributes between
      // them inside it, so that the later one still wins
      const spreads = el.attributes.filter((a) => a.kind === 'spread');
      const merged = new Set<Attribute>();
      let mergedSpread = '';
      if (spreads.length > 1) {
        const entries: string[] = [];
        for (const a of el.attributes.slice(el.attributes.indexOf(spreads[0]), el.attributes.indexOf(spreads[spreads.length - 1]) + 1)) {
          if (a.kind === 'spread') entries.push(`...${copyAt(ctx, a.expression, a.expressionLoc)}`);
          else if (rest.includes(a)) {
            const entry = plainEntry(ctx, a);
            if (!entry) continue;
            entries.push(entry);
          } else continue;
          merged.add(a);
        }
        mergedSpread = ctx.mark(spreads[0].loc.start) + `v-bind=${quoteAttr(`{ ${entries.join(', ')} }`)}`;
      }

      for (const [i, a] of el.attributes.entries()) {
        if (merged.has(a)) {
          if (a === spreads[0]) parts.push(mergedSpread);
        } else if (rest.includes(a)) {
          const printed = attribute(ctx, el, a);
          if (printed) parts.push(printed);
        }
        parts.push(...(later.get(i) ?? []));
      }
      return parts;
    },

    printBlock(node, depth, ctx) {
      const pad = ctx.pad(depth);
      switch (node.type) {
        case 'Doctype':
          return unsupported(ctx, "'doctype'", node.loc.start, 'Put it in index.html');

        case 'If':
          return node.branches.flatMap((b, i) => {
            const directive = i === 0 ? `v-if=${quoteAttr(copyAt(ctx, b.test!, b.testLoc))}` : b.test !== null ? `v-else-if=${quoteAttr(copyAt(ctx, b.test, b.testLoc))}` : 'v-else';
            return withDirective(ctx, b.children, depth, [directive]);
          });

        case 'Switch':
          return this.printBlock(switchToIf(node, (t, loc) => copyAt(ctx, t, loc)), depth, ctx);

        case 'Each': {
          // the header's parts in source order: collection, pattern, index, key
          const copy = node.headerLoc ? sourceCursor(ctx, node.headerLoc.start, node.headerLoc.end) : (t: string) => t;
          const collection = copy(node.collection);
          const pattern = node.pattern ? copy(node.pattern) : '$item';
          const index = node.index && copy(node.index);
          const keyed = node.key !== null ? copy(node.key) : null;
          const alias = index ? `(${pattern}, ${index})` : IDENTIFIER.test(node.pattern || '$item') ? pattern : `(${pattern})`;
          // v-for over an object loops over its values, so an array-like such as `{ length: 3 }` becomes an array
          const list = node.collection.startsWith('{') ? `Array.from(${collection})` : collection;
          const extra = [`v-for=${quoteAttr(`${alias} in ${list}`)}`];
          if (keyed !== null) extra.push(`:key=${quoteAttr(keyed)}`);
          const out = withDirective(ctx, node.children, depth, extra);
          if (node.fallback) {
            // the collection starts the header
            const marked = node.headerLoc ? ctx.copy(node.collection, node.headerLoc.start, node.headerLoc.end) : node.collection;
            const c = /^[\w$.]+$/.test(node.collection) ? marked : `(${marked})`;
            // v-for also loops over numbers, iterables and objects, which have no length
            // Object() is typed any, so vue-tsc accepts reading both names from any kind of collection
            const size = `typeof ${c} === 'number' ? ${c} : Object(${c}).length ?? Object(${c}).size ?? Object.keys(Object(${c})).length`;
            out.push(...withDirective(ctx, node.fallback, depth, [`v-if=${quoteAttr(`!(${size})`)}`]));
          }
          return out;
        }

        case 'Key': {
          const [only, ...others] = node.children.filter((n) => n.type !== 'Comment');
          if (only?.type !== 'Element' || others.length) {
            return ctx.fail(`A 'key' block must contain exactly one element in the ${NAME} target`, node.loc.start);
          }
          return ctx.printElement(only, depth, [`:key=${quoteAttr(copyAt(ctx, node.expression, node.expressionLoc))}`]);
        }

        case 'Defer':
          return unsupported(ctx, "'defer' block", node.loc.start, 'It is Angular\'s. Use defineAsyncComponent');

        case 'Await':
          return unsupported(ctx, "'await' block", node.loc.start, 'Use <Suspense> with an async component');

        case 'Snippet': {
          const [name, params] = snippetParts(node.signature);
          if (splitSnippetSignature(node.signature).generics !== null) {
            ctx.fail(`A generic snippet is not supported by the ${NAME} target. Remove '<…>' from '${name}'`, node.loc.start);
          }
          if (!slots.has(node)) {
            ctx.fail(
              `A snippet is only supported as a direct child of a component in the ${NAME} target. Move '${name}' into a component`,
              node.loc.start,
            );
          }
          const bad = params.find((p) => !IDENTIFIER.test(p));
          if (bad) ctx.fail(`Snippet parameter '${bad}' is not supported by the ${NAME} target. Use plain names`, node.loc.start);
          // the name, then the parameters, so a parameter named like the snippet is not taken for it
          const copy = node.signatureLoc ? sourceCursor(ctx, node.signatureLoc.start, node.signatureLoc.end) : (t: string) => t;
          const copiedName = copy(name);
          const slot = name === 'children' ? 'default' : copiedName;
          const props = params.length ? `=${quoteAttr(`{ ${params.map(copy).join(', ')} }`)}` : '';
          return [`${pad}<template #${slot}${props}>`, ...ctx.printNodes(node.children, depth + 1), `${pad}</template>`];
        }

        case 'Special':
          switch (node.kind) {
            case 'render': {
              const call = /^([A-Za-z_$][\w$]*)\s*(\?\.)?\s*\(([\s\S]*)\)$/.exec(node.expression.trim());
              if (!call) return ctx.fail(`'@render ${node.expression}' must call a snippet by name in the ${NAME} target`, node.loc.start);
              const [, name, , list] = call;
              const args = splitList(list);
              const bad = args.find((arg) => !IDENTIFIER.test(arg));
              if (bad) {
                ctx.fail(
                  `'@render' arguments must be variable names in the ${NAME} target, because they become slot props of the same name. Use '@const' for '${bad}'`,
                  node.loc.start,
                );
              }
              // the name, then the arguments, so an argument named like the snippet is not taken for it
              const copy = node.expressionLoc ? sourceCursor(ctx, node.expressionLoc.start, node.expressionLoc.end) : (t: string) => t;
              const copiedName = copy(name);
              const attrs = [];
              if (name !== 'children') attrs.push(`name=${quoteAttr(copiedName)}`);
              if (args.length) attrs.push(`v-bind=${quoteAttr(`{ ${args.map(copy).join(', ')} }`)}`);
              return [`${pad}<slot${attrs.map((a) => ' ' + a).join('')} />`];
            }
            case 'html':
              return ctx.fail(`'@html' must be the only child of an HTML element in the ${NAME} target`, node.loc.start);
            case 'const':
              return unsupported(ctx, "'@const'", node.loc.start, 'Use a computed value in <script setup>');
            case 'props':
              return unsupported(ctx, "'@props'", node.loc.start, 'Declare props with defineProps in <script setup>');
            case 'debug':
              return unsupported(ctx, "'@debug'", node.loc.start);
            // the parser leaves `@preview` out of the AST
            case 'preview':
              return [];
          }
      }
    },
  };
}
