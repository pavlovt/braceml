// What each target does with each construct of the language reference, section 4 and the directives of section 2.2.
// A cell is `ok` or the message of the BraceMLError the target gives. tests/support.test.ts compiles every snippet
// for every target and checks the cell; `pnpm support:update` writes the table into docs/language.md.

/** `html` is `compileHtml`, a static page; `render` is `compileHtmlFunction`, a render function that reads data */
export const targetNames = ['html', 'render', 'svelte', 'react', 'angular', 'vue', 'astro'] as const;
export type TargetName = (typeof targetNames)[number];

export interface Row {
  construct: string;
  /** the language reference section it comes from */
  section: string;
  source: string;
  /** a target that is left out is `ok` */
  cells: Partial<Record<TargetName, string>>;
}

export const rows: Row[] = [
  {
    construct: 'if, else if, else',
    section: '4.1',
    source: `if a {
  p 'x'
} else if b {
  p 'y'
} else {
  p 'z'
}`,
    cells: {
      html: "'if' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'each',
    section: '4.2',
    source: `ul {
  each xs as x {
    li '{x}'
  }
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'each with index and key',
    section: '4.2',
    source: `ul {
  each xs as x, i (x.id) {
    li '{i}'
  }
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'each with else',
    section: '4.2',
    source: `ul {
  each xs as x {
    li '{x}'
  } else {
    li 'none'
  }
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'each with an object pattern',
    section: '4.2',
    source: `ul {
  each xs as { id, name } {
    li '{name}'
  }
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
      angular: "'@for' can't destructure '{ id, name }' in the 'angular' target. Write 'each xs as item' and '@const' inside the loop",
    },
  },
  {
    construct: 'each with an array pattern',
    section: '4.2',
    source: `ul {
  each xs as [id, name] {
    li '{name}'
  }
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
      angular: "'@for' can't destructure '[id, name]' in the 'angular' target. Write 'each xs as item' and '@const' inside the loop",
    },
  },
  {
    construct: 'each without as',
    section: '4.2',
    source: `each xs, i {
  hr
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'each over an array-like',
    section: '4.2',
    source: `each { length: 3 }, i {
  hr
}`,
    cells: {
      html: "'each' block is not supported by the 'html' target",
      angular: "'@for' needs an array or other iterable in the 'angular' target. Make '{ length: 3 }' an array in the component, e.g. 'rows = Array.from({ length: 3 })'",
    },
  },
  {
    construct: 'await with then and catch',
    section: '4.3',
    source: `await p {
  p 'wait'
} then v {
  p '{v}'
} catch e {
  p '{e}'
}`,
    cells: {
      html: "'await' block is not supported by the 'html' target",
      angular: "'await' block is not supported by the 'angular' target. Use '@if (promise | async; as value)' in an Angular template",
      vue: "'await' block is not supported by the 'vue' target. Use <Suspense> with an async component",
    },
  },
  {
    construct: 'await then',
    section: '4.3',
    source: `await p then v {
  p '{v}'
}`,
    cells: {
      html: "'await' block is not supported by the 'html' target",
      angular: "'await' block is not supported by the 'angular' target. Use '@if (promise | async; as value)' in an Angular template",
      vue: "'await' block is not supported by the 'vue' target. Use <Suspense> with an async component",
    },
  },
  {
    construct: 'key',
    section: '4.4',
    source: `key v {
  p 'x'
}`,
    cells: {
      html: "'key' block is not supported by the 'html' target",
      astro: "'key' block is not supported by the 'astro' target. Astro renders once, on the server",
    },
  },
  {
    construct: 'snippet',
    section: '4.5',
    source: `snippet row(x) {
  td '{x}'
}`,
    cells: {
      html: "'snippet' block is not supported by the 'html' target",
      vue: "A snippet is only supported as a direct child of a component in the 'vue' target. Move 'row' into a component",
    },
  },
  {
    construct: 'snippet in a component',
    section: '4.5',
    source: `Card {
  snippet row(x) {
    td '{x}'
  }
}`,
    cells: {
      html: "'snippet' block is not supported by the 'html' target",
      angular: '<Card> is a component. Angular templates use its selector, such as <app-card>',
    },
  },
  {
    construct: 'generic snippet',
    section: '4.5',
    source: `snippet row<T>(x: T) {
  td '{x}'
}`,
    cells: {
      html: "'snippet' block is not supported by the 'html' target",
      angular: "A generic snippet is not supported by the 'angular' target. Remove '<…>' from 'row'",
      vue: "A generic snippet is not supported by the 'vue' target. Remove '<…>' from 'row'",
      astro: "A generic snippet is not supported by the 'astro' target. Remove '<…>' from 'row'",
    },
  },
  {
    construct: '@render',
    section: '4.6',
    source: '@render row(a)',
    cells: {
      html: "'@render' is not supported by the 'html' target",
      angular: "'@render row(…)' needs a snippet named 'row' in this template, so the 'angular' target can match its arguments to the parameters by name",
    },
  },
  {
    construct: '@html',
    section: '4.6',
    source: 'div > @html raw',
    cells: {
      html: "'@html' is not supported by the 'html' target",
    },
  },
  {
    construct: '@const',
    section: '4.6',
    source: `if a {
  @const b = 1
  p '{b}'
}`,
    cells: {
      html: "'if' block is not supported by the 'html' target",
      vue: "'@const' is not supported by the 'vue' target. Use a computed value in <script setup>",
    },
  },
  {
    construct: '@const with a rune',
    section: '4.6',
    source: `@const b = $derived(a * 2)
p '{b}'`,
    cells: {
      html: "'@const' is not supported by the 'html' target",
      render: "'$derived' in '@const' is not supported by the 'html' target. Write '@const name = value' without it",
      react: "'$derived' in '@const' is not supported by the 'react' target. Write '@const name = value' without it",
      angular: "'$derived' in '@const' is not supported by the 'angular' target. Write '@const name = value' without it",
      vue: "'@const' is not supported by the 'vue' target. Use a computed value in <script setup>",
      astro: "'$derived' in '@const' is not supported by the 'astro' target. Write '@const name = value' without it",
    },
  },
  {
    construct: '@debug',
    section: '4.6',
    source: `@debug a
p 'x'`,
    cells: {
      html: "'@debug' is not supported by the 'html' target",
      angular: "'@debug' is not supported by the 'angular' target",
      vue: "'@debug' is not supported by the 'vue' target",
      astro: "'@debug' is not supported by the 'astro' target",
    },
  },
  {
    construct: 'switch',
    section: '4.7',
    source: `switch s {
  case 'a', 'b' {
    p 'x'
  }
  default {
    p 'y'
  }
}`,
    cells: {
      html: "'switch' block is not supported by the 'html' target",
    },
  },
  {
    construct: 'defer',
    section: '4.8',
    source: `defer on viewport {
  p 'x'
} placeholder {
  p 'y'
}`,
    cells: {
      html: "'defer' block is not supported by the 'html' target. It is Angular's",
      render: "'defer' block is not supported by the html target. It is Angular's",
      svelte: "'defer' block is not supported by the 'svelte' target. It is Angular's",
      react: "'defer' block is not supported by the 'react' target. It is Angular's",
      vue: "'defer' block is not supported by the 'vue' target. It is Angular's. Use defineAsyncComponent",
      astro: "'defer' block is not supported by the 'astro' target. It is Angular's",
    },
  },
  {
    construct: '@props',
    section: '4.9',
    source: `@props a, b = 1
p '{a}'`,
    cells: {
      html: "'@props' is not supported by the 'html' target. It needs a render function: use compileHtmlFunction or --module",
      svelte: "'@props' is not supported by the 'svelte' target. Declare props with $props() in <script>",
      react: "'@props' is not supported by the 'react' target. Declare them as the component's parameters",
      angular: "'@props' is not supported by the 'angular' target. Declare them with input() in the component class",
      vue: "'@props' is not supported by the 'vue' target. Declare props with defineProps in <script setup>",
      astro: "'@props' is not supported by the 'astro' target. Read them from Astro.props in the frontmatter",
    },
  },
  {
    construct: '@preview',
    section: '4.10',
    source: `@preview { a: 1 }
p '{a}'`,
    cells: {},
  },
  {
    construct: 'class: directive',
    section: '2.2',
    source: "p class:on={x} 'a'",
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
    },
  },
  {
    construct: 'style: directive',
    section: '2.2',
    source: "p style:color={c} 'a'",
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
    },
  },
  {
    construct: 'style: directive with |important',
    section: '2.2',
    source: "p style:color|important={c} 'a'",
    cells: {
      html: "The '|important' modifier of 'style:color|important' is only supported by the svelte target",
      react: "The '|important' modifier of 'style:color|important' is only supported by the svelte target",
      angular: "The '|important' modifier of 'style:color|important' is only supported by the svelte target",
      vue: "The '|important' modifier of 'style:color|important' is only supported by the svelte target",
      astro: "The '|important' modifier of 'style:color|important' is only supported by the svelte target",
    },
  },
  {
    construct: 'bind:value',
    section: '2.2',
    source: 'input bind:value={v}',
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
      render: "'bind:' directives can't be rendered to HTML",
      react: "'bind:value' is not supported by the 'react' target. Use a value prop and an onChange handler",
      angular: `'bind:value' is not supported by the 'angular' target. Write [(ngModel)]="v"`,
      astro: "'bind:value' is not supported by the 'astro' target. Astro markup is rendered on the server only. Use an island for two-way binding",
    },
  },
  {
    construct: 'onclick={fn}',
    section: '2.2',
    source: "button onclick={fn} 'a'",
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
      render: "Event handlers can't be rendered to HTML. Attach 'onclick' in client-side code.",
      angular: `'onclick={…}' is not supported by the 'angular' target. Write (click)="fn($event)"`,
      astro: "'onclick={…}' is not supported by the 'astro' target. Astro markup is rendered on the server only. Use a <script> or an island",
    },
  },
  {
    construct: 'use: action',
    section: '2.2',
    source: 'div use:act',
    cells: {
      render: "'use:' directives can't be rendered to HTML",
      react: "'use:act' is not supported by the 'react' target. Use a ref",
      angular: "'use:act' is not supported by the 'angular' target. Use an attribute directive",
      vue: "'use:act' is not supported by the 'vue' target. Use a custom directive (v-name)",
      astro: "'use:act' is not supported by the 'astro' target. Astro markup is rendered on the server only. Use a <script> or an island",
    },
  },
  {
    construct: 'transition:',
    section: '2.2',
    source: 'div transition:fade',
    cells: {
      render: "'transition:' directives can't be rendered to HTML",
      react: "'transition:fade' is not supported by the 'react' target. Use CSS or an animation library",
      angular: "'transition:fade' is not supported by the 'angular' target. Use Angular animations",
      vue: "'transition:fade' is not supported by the 'vue' target. Use <Transition>",
    },
  },
  {
    construct: '{@attach fn}',
    section: '2.2',
    source: 'div {@attach fn}',
    cells: {
      html: "'{@attach}' is not supported by the 'html' target",
      render: "'{@attach}' is not supported by the html target",
      angular: "'{@attach}' is not supported by the 'angular' target. Use an attribute directive",
      vue: "'{@attach}' is not supported by the 'vue' target. Use a custom directive (v-name)",
      astro: "'{@attach}' is not supported by the 'astro' target. Astro markup is rendered on the server only. Use a <script> or an island",
    },
  },
  {
    construct: 'a spread',
    section: '2.2',
    source: 'div {...props}',
    cells: {
      html: "A spread attribute is not supported by the 'html' target",
      angular: "A spread attribute is not supported by the 'angular' target. Bind each input on its own",
    },
  },
  {
    construct: 'an attribute shorthand',
    section: '2.2',
    source: 'img({src} {alt})',
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
    },
  },
  {
    construct: 'a filter',
    section: '3.5',
    source: "p '{a -> f}'",
    cells: {},
  },
  {
    construct: 'a component',
    section: '2.1',
    source: 'Card title="x"',
    cells: {
      angular: '<Card> is a component. Angular templates use its selector, such as <app-card>',
    },
  },
  {
    construct: 'a member component',
    section: '2.1',
    source: "Tabs.Root > Tabs.Item 'x'",
    cells: {
      angular: '<Tabs.Root> is a component. Angular templates use its selector, such as <app-tabs-root>',
    },
  },
  {
    construct: 'svelte:element',
    section: '2.1',
    source: "svelte:element this={tag} 'x'",
    cells: {
      html: "An {expression} attribute value is not supported by the 'html' target",
      angular: "<svelte:element> is not supported by the 'angular' target",
    },
  },
  {
    construct: 'doctype',
    section: '2.5',
    source: `doctype html
html {
  body
}`,
    cells: {
      svelte: "'doctype' is not supported by the 'svelte' target. Put it in app.html.",
      react: "'doctype' is not supported by the 'react' target",
      angular: "'doctype' is not supported by the 'angular' target. Put it in index.html",
      vue: "'doctype' is not supported by the 'vue' target. Put it in index.html",
    },
  },
];

/** The markdown table that docs/language.md holds between the support markers. */
export function supportTable(): string {
  const header = ['Construct', 'Section', ...targetNames];
  const lines = [
    `| ${header.join(' | ')} |`,
    `|${header.map((_, i) => (i < 2 ? '---' : ':---:')).join('|')}|`,
    ...rows.map((row) => `| ${[`\`${row.construct}\``, row.section, ...targetNames.map((t) => (t in row.cells ? 'error' : 'ok'))].join(' | ')} |`),
  ];
  return lines.join('\n');
}

/** The whole block, markers included, so that a script and a test can swap it. */
export function supportBlock(): string {
  return `<!-- support:start -->\n${supportTable()}\n<!-- support:end -->`;
}
