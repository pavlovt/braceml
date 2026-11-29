# @braceml/prettier-plugin

Formats BraceML with [Prettier](https://prettier.io): `.braceml` files, and the templates in
`.svelte`, `.vue`, `.astro`, `.jsx` and `.tsx` files.

```sh
npm i -D prettier @braceml/prettier-plugin
```

```json
{
  "plugins": ["@braceml/prettier-plugin"]
}
```

It uses Prettier's `tabWidth`, `useTabs` and `printWidth` options. Templates are formatted as
`braceml fmt` formats them, so the two agree.

## Templates in other files

| file | what formats the rest of the file |
|---|---|
| `.vue` | Prettier itself |
| `.jsx`, `.tsx` | Prettier itself; `` braceml`…` `` templates in files that import `@braceml/react` |
| `.svelte` | `prettier-plugin-svelte` |
| `.astro` | `prettier-plugin-astro` |

For `.svelte` and `.astro` files, install that plugin too and list `@braceml/prettier-plugin`
**after** it. Prettier uses the last plugin that handles a file, and this plugin hands everything
but the BraceML templates to the one before it:

```json
{
  "plugins": ["prettier-plugin-svelte", "prettier-plugin-astro", "@braceml/prettier-plugin"]
}
```

The templates are formatted before Prettier reprints the file. If Prettier changes the
indentation around a `` braceml` `` template, the template keeps its old indentation until the
next run.

## Sorting Tailwind classes

With [prettier-plugin-tailwindcss](https://github.com/tailwindlabs/prettier-plugin-tailwindcss)
0.7 or later in the config, classes in BraceML are sorted in Tailwind's order as well:

- selector classes: `.p-4.flex` becomes `.flex.p-4` (an `#id` stays where it is);
- `class="p-4 flex"`;
- string literals in `class={…}`: `class={['p-4 flex', on && 'mt-2 block']}`,
  `class={{ 'p-4 flex': x }}`, `class={cn('p-4 flex', …)}`. A literal with `{` in it, such as a
  template literal with `${…}`, is left alone.

`class:name={…}` directives and text aren't sorted. The `tailwindStylesheet` (Tailwind 4) and
`tailwindConfig` (Tailwind 3) options are read as the Tailwind plugin reads them. List the
Tailwind plugin before this one:

```json
{
  "plugins": ["prettier-plugin-svelte", "prettier-plugin-tailwindcss", "@braceml/prettier-plugin"],
  "tailwindStylesheet": "./src/app.css"
}
```

Without the Tailwind plugin nothing is sorted.
