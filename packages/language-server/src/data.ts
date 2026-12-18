/** Completion and hover content. */

export const SVELTE_ELEMENTS = ['body', 'boundary', 'document', 'element', 'head', 'options', 'self', 'window'].map(
  (name) => `svelte:${name}`,
);

export interface Keyword {
  label: string;
  snippet: string;
  /** shown on hover */
  doc: string;
}

export const BLOCKS: Keyword[] = [
  {
    label: 'if',
    snippet: 'if ${1:condition} {\n\t$0\n}',
    doc: 'Renders its children when the condition is true.\n\n```braceml\nif a { } else if b { } else { }\n```\n\nSvelte: `{#if a}…{:else if b}…{:else}…{/if}`',
  },
  {
    label: 'each',
    snippet: 'each ${1:items} as ${2:item} (${3:$2.id}) {\n\t$0\n}',
    doc: 'Renders its children once per item. An `else` block runs when the list is empty.\n\n```braceml\neach items as item, i (item.id) { } else { }\n```\n\nSvelte: `{#each items as item, i (item.id)}…{/each}`',
  },
  {
    label: 'await',
    snippet: 'await ${1:promise} {\n\t$2\n} then ${3:value} {\n\t$0\n}',
    doc: 'Renders different children while a promise is pending, resolved or rejected.\n\n```braceml\nawait promise { } then value { } catch error { }\n```\n\nSvelte: `{#await promise}…{:then value}…{:catch error}…{/await}`',
  },
  {
    label: 'key',
    snippet: 'key ${1:value} {\n\t$0\n}',
    doc: 'Destroys and recreates its children when the value changes.\n\n```braceml\nkey value { }\n```\n\nSvelte: `{#key value}…{/key}`',
  },
  {
    label: 'snippet',
    snippet: 'snippet ${1:name}(${2:args}) {\n\t$0\n}',
    doc: 'Declares reusable markup. Render it with `@render`.\n\n```braceml\nsnippet row(user) { }\n```\n\nSvelte: `{#snippet row(user)}…{/snippet}`',
  },
  {
    label: 'switch',
    snippet: "switch ${1:value} {\n\tcase ${2:'a'} {\n\t\t$0\n\t}\n\tdefault {\n\t}\n}",
    doc: "Renders the first case whose value equals the subject (`===`), or `default`.\n\n```braceml\nswitch status { case 'ok' { } case 'error', 'offline' { } default { } }\n```\n\nSvelte: an `{#if}` chain",
  },
  {
    label: 'defer',
    snippet: 'defer on ${1:viewport} {\n\t$0\n} placeholder {\n}',
    doc: "Angular only: loads its children later. `placeholder`, `loading` and `error` branches follow it.\n\n```braceml\ndefer on viewport { } placeholder minimum 500ms { } loading { } error { }\n```\n\nAngular: `@defer (on viewport) {…}`",
  },
  {
    label: 'doctype',
    snippet: 'doctype ${1:html}',
    doc: 'Prints a document type declaration. Runs to the end of the line. HTML only.\n\n```braceml\ndoctype html\n```\n\nHTML: `<!DOCTYPE html>`',
  },
];

export const CONTINUATIONS: Record<string, string> = {
  placeholder: 'Angular `@placeholder`: shown before a `defer` block loads.',
  loading: 'Angular `@loading`: shown while a `defer` block loads.',
  error: "Angular `@error`: shown when a `defer` block can't load.",
  else: 'Runs when the `if` conditions are false, or when an `each` list is empty.',
  then: 'Runs when the `await` promise resolves.\n\nSvelte: `{:then value}`',
  catch: 'Runs when the `await` promise rejects.\n\nSvelte: `{:catch error}`',
  case: 'A `switch` case. Runs when one of its comma-separated values equals the subject (`===`).',
  default: 'Runs when no `switch` case matches. It must be the last case.',
};

export const SPECIALS: Keyword[] = [
  {
    label: 'render',
    snippet: 'render ${1:name}($2)',
    doc: 'Renders a snippet. Runs to the end of the line.\n\nSvelte: `{@render name(args)}`',
  },
  {
    label: 'html',
    snippet: 'html ${1:raw}',
    doc: 'Inserts raw HTML without escaping. Runs to the end of the line.\n\nSvelte: `{@html raw}`',
  },
  {
    label: 'const',
    snippet: 'const ${1:name} = ${2:value}',
    doc: 'Declares a constant inside a block. Runs to the end of the line.\n\nSvelte: `{@const name = value}`. On the svelte target `@const x = $derived(…)` prints `{const x = $derived(…)}` (Svelte 5.56).',
  },
  {
    label: 'props',
    snippet: 'props ${1:name}',
    doc: "Declares what a component takes, as the first line of its `.braceml` file: `@props title, items = [], ...rest`. A name may have a type after `as`, which `braceml check` uses: `title as string, items as Item[] = []`; `name?` is optional. Over several lines after a comma. Html target and server rendering only.",
  },
  {
    label: 'preview',
    snippet: 'preview { $1 }',
    doc: 'Sample data for `braceml preview`: `@preview { title: \'Laptop\' }`, an object or an array of them. Top level only; no target prints it.',
  },
  {
    label: 'debug',
    snippet: 'debug ${1:value}',
    doc: 'Logs a value when it changes. Runs to the end of the line.\n\nSvelte: `{@debug value}`',
  },
];

export const GLOBAL_ATTRIBUTES = ['class', 'id', 'style', 'title', 'role', 'tabindex', 'hidden', 'lang', 'dir', 'aria-label', 'aria-hidden'];

export const TAG_ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'target', 'rel', 'download'],
  audio: ['src', 'controls', 'autoplay', 'loop', 'muted'],
  button: ['type', 'disabled', 'name', 'value'],
  form: ['action', 'method', 'enctype', 'novalidate'],
  iframe: ['src', 'title', 'width', 'height', 'loading'],
  img: ['src', 'alt', 'width', 'height', 'loading'],
  input: ['type', 'name', 'value', 'placeholder', 'required', 'disabled', 'readonly', 'checked', 'min', 'max', 'step', 'pattern', 'autocomplete'],
  label: ['for'],
  link: ['rel', 'href', 'as'],
  meta: ['name', 'content', 'charset', 'property'],
  option: ['value', 'selected', 'disabled'],
  script: ['src', 'type', 'async', 'defer'],
  select: ['name', 'required', 'disabled', 'multiple'],
  td: ['colspan', 'rowspan'],
  textarea: ['name', 'placeholder', 'rows', 'cols', 'required', 'disabled', 'readonly'],
  th: ['colspan', 'rowspan', 'scope'],
  video: ['src', 'poster', 'controls', 'autoplay', 'loop', 'muted', 'width', 'height'],
};

export const BOOLEAN_ATTRIBUTES = new Set(['async', 'autoplay', 'checked', 'controls', 'defer', 'disabled', 'download', 'hidden', 'loop', 'multiple', 'muted', 'novalidate', 'readonly', 'required', 'selected']);

export const EVENTS = ['onclick', 'oninput', 'onchange', 'onsubmit', 'onkeydown', 'onkeyup', 'onfocus', 'onblur', 'onmouseenter', 'onmouseleave'];

export const DIRECTIVES: { label: string; snippet: string }[] = [
  { label: 'bind:value', snippet: 'bind:value={$1}' },
  { label: 'bind:checked', snippet: 'bind:checked={$1}' },
  { label: 'bind:this', snippet: 'bind:this={$1}' },
  { label: 'class:', snippet: 'class:${1:name}={$2}' },
  { label: 'style:', snippet: 'style:${1:property}={$2}' },
  { label: 'use:', snippet: 'use:${1:action}' },
  { label: 'transition:', snippet: 'transition:${1:name}' },
  { label: '{@attach}', snippet: '{@attach ${1:fn}}' },
];

export const ATTRIBUTE_VALUES: Record<string, string[]> = {
  'a.target': ['_blank', '_self', '_parent', '_top'],
  'button.type': ['button', 'submit', 'reset'],
  'form.method': ['GET', 'POST', 'dialog'],
  'iframe.loading': ['lazy', 'eager'],
  'img.loading': ['lazy', 'eager'],
  'input.type': ['text', 'email', 'password', 'number', 'search', 'tel', 'url', 'checkbox', 'radio', 'date', 'time', 'file', 'hidden', 'range', 'color', 'submit'],
};
