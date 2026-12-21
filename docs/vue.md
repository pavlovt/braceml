# Using BraceML with Vue

This guide shows how to write Vue 3 single-file components in BraceML. You keep your `.vue`
files, with `<script setup>` and `<style>` exactly as they are, and only the markup
changes:

```vue
<script setup>
defineProps({ items: Array });
</script>

<template lang="braceml">
  ul {
    each items as item (item.id) {
      li '{item.name}'
    }
  }
</template>

<style scoped>
li { list-style: square; }
</style>
```

A Vite plugin from `@braceml/vue` turns the `<template lang="braceml">` block into Vue
markup before the Vue plugin reads the file. Nothing is compiled in the browser.

## Setup

You need Vue 3.3 or later and Vite. These steps are the same for a plain Vite app and for
any framework built on Vite's Vue plugin.

### 1. Install the plugin

```sh
npm i -D @braceml/vue
```

### 2. Add it to `vite.config.js`

```js
import vue from '@vitejs/plugin-vue';
import { braceml } from '@braceml/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [braceml(), vue()],
});
```

The plugin always runs before the Vue plugin, whatever the order in the list.

### 3. Use it in a component

```vue
<script setup>
import { ref } from 'vue';
const count = ref(0);
</script>

<template lang="braceml">
  button onclick={() => count++} 'Clicked {count} times'
</template>
```

Restart the dev server after changing `vite.config.js`. After that, hot reload works as
usual.

BraceML only applies inside the template block, so you can convert a project one
component at a time. Files without a block are left untouched.

### 4. Optional: editor support

The [VS Code extension](../editors/vscode) highlights `<template lang="braceml">` blocks in
`.vue` files and works alongside the official Vue extension. It also shows errors while
you type, using the Vue rules, completes elements, attributes and blocks, and can format
templates. The `template-braceml` snippet inserts an empty block.

With `braceml.forwardExpressions` turned on (it is off by default), completion and hover inside an
expression, such as `user.` in `p '{user.name}'`, come from
the Vue extension: the BraceML extension compiles the file into `.braceml-check/`, the
copy `braceml check` uses, asks the Vue extension about the same place in the compiled
file, and maps the answer back. The copy has its own `.gitignore`; to hide it in the
Explorer too, add `"files.exclude": { "**/.braceml-check": true }` to your settings.
It is off by default because the copy is indexed by other extensions too, which slows a large project down.

## Writing components

The [language reference](language.md) covers the full syntax. This section covers what
you'll use most in Vue.

### Elements, text and expressions

Text is always quoted, and expressions in text go inside the quotes. They become Vue
interpolation:

```svelte braceml
h1.title 'Hello {user.name}'
a.button href="/users/{user.id}" 'Profile'
img src={user.avatar} alt="{user.name}'s avatar"
```

```html
<h1 class="title">Hello {{ user.name }}</h1>
<a class="button" :href="`/users/${user.id}`">Profile</a>
<img :src="user.avatar" :alt="`${user.name}'s avatar`">
```

Refs are unwrapped in templates, as in plain Vue, so write `count`, not `count.value`.

`{` opens an expression only right after `=`, so it is fine to pass objects and functions:

```svelte braceml
Chart options={{ legend: false, axis: { x: 'time' } }}
```

Use `tag(` with no space before the `(` to spread attributes over several lines:

```svelte braceml
button.btn(
  type=button
  disabled={!ready}
  onclick={save}
) 'Save'
```

A `{` in BraceML text always starts an expression. A `{{` that closes nowhere is printed as the entities
`&#123;&#123;`, so Vue shows it as it is. To print literal braces, for example
inside `v-pre`, write the entities: `span v-pre '&#123;&#123; raw &#125;&#125;'` shows
`{{ raw }}`.

### Text next to inline elements

For a sentence with inline elements, put the markup in the string:

```svelte braceml
p 'Hello <strong>{name}</strong>, welcome.'
```

You can also put each piece on its own line. The quotes decide the spaces, so this prints
`Hello <strong>…</strong>, welcome.` with no space before the comma:

```svelte braceml
p {
  'Hello '
  strong '{name}'
  ', welcome.'
}
```

### Props, state and events

Everything reactive stays in `<script setup>`. The template refers to it by name:

```vue
<script setup>
import { computed, ref } from 'vue';

const props = defineProps({ label: String });
const emit = defineEmits(['save']);
const value = ref('');
const empty = computed(() => value.value.trim() === '');
</script>

<template lang="braceml">
  form onsubmit={(e) => { e.preventDefault(); emit('save', value); }} {
    label.field {
      '{label}'
      input bind:value={value}
    }
    button type=submit disabled={empty} 'Save'
  }
</template>
```

### Attributes and directives

BraceML's own attributes become Vue bindings:

| BraceML                       | Vue                                      |
|-------------------------------|------------------------------------------|
| `.a.b` or `class="a b"`       | `class="a b"`                            |
| `disabled={busy}`             | `:disabled="busy"`                       |
| `href="/users/{id}"`          | ``:href="`/users/${id}`"``               |
| `onclick={save}`              | `@click="save"`                          |
| `online={x}` on a component   | `:online="x"`, a prop                    |
| `{...props}`                  | `v-bind="props"`                         |
| `class={c}`                   | `:class="c"`, next to the static classes |
| `class:on={a}` `class:off={b}`| `:class="{ on: a, off: b }"`             |
| `style:color={c}`             | `:style="{ color: c }"`                  |
| `bind:value={v}`              | `v-model="v"` (also `bind:checked`, `bind:group`) |
| `bind:open={v}` on a component| `v-model:open="v"`                       |
| `bind:this={el}`              | `ref="el"`                               |

`on` + a lower-case name is an event on an HTML element, whatever the name. On a component it is an event only when
the rest is the name of a DOM event (`onclick`, `oninput`, `onkeydown`, …); any other name is a prop, so `Badge online={x}`
passes the prop `online` and `Dialog onsave={f}` the prop `onsave`, which Vue does not read as the listener of `save`:
`braceml lint` (and the Vite plugin's `warn`) says so for every such name on a component, since `online` and `onsave` look
alike. For a custom event of a component, write Vue's own `@save="f"`. The list of DOM event names is the same as the Angular
target's (`DOM_EVENTS` in `@braceml/core`).

`bind:value="user.name"` and `bind:value="{user.name}"` mean `bind:value={user.name}`. A `:class` with no value (Vue 3.4's
shorthand for the variable `class`) can't join `class:` directives or `class={…}`: write `:class="value"`.

Vue's own syntax passes through as you write it, with all its modifiers: `@click.prevent`,
`@keyup.enter`, `:x.camel`, `:[attr]`, `v-model.trim`, `v-show`, `v-once`, `v-memo`,
`v-pre`, `v-cloak` and your own directives:

```svelte braceml
input.search(
  v-model.trim="query"
  ref=field
  v-focus
  @keyup.enter="search"
  :class="{ active: open }"
)
```

### Components and slots

A tag that starts with an upper-case letter is a component. Import it in
`<script setup>` as usual. Children become the component's default slot:

```vue
<!-- Card.vue -->
<script setup>
defineProps({ title: String });
</script>

<template lang="braceml">
  section.card {
    h2 '{title}'
    @render children()
  }
</template>
```

```vue
<script setup>
import Card from './Card.vue';
</script>

<template lang="braceml">
  Card title="Welcome" {
    p 'Glad you are here.'
  }
</template>
```

A snippet that is a direct child of a component becomes a named slot, and its parameters
become slot props:

```svelte braceml
DataTable rows={rows} {
  snippet header() {
    th 'Name'
  }
  snippet row(item) {
    td '{item.name}'
  }
}
```

```html
<DataTable :rows="rows">
  <template #header>
    <th>Name</th>
  </template>
  <template #row="{ item }">
    <td>{{ item.name }}</td>
  </template>
</DataTable>
```

In the component, `@render` prints a slot:

| BraceML                          | Vue                                   |
|----------------------------------|---------------------------------------|
| `@render children()`             | `<slot />`                            |
| `@render row(item)`              | `<slot name="row" v-bind="{ item }" />` |

Slot props are matched by name, so `@render row(item)` passes `item`, and the snippet's
parameter must also be called `item`. Arguments must be variable names. A snippet named
`children` becomes `#default`.

For fallback content, slot props of another shape, a slot name with a dash or a dynamic one, a conditional
slot, a slot of a lower-case component or `v-slot` on the component itself, write Vue's own syntax.
`braceml migrate` writes these forms for a Vue file:

```svelte braceml
slot name=footer {
  p 'Default footer'
}
List v-slot="{ item }" {
  p '{item}'
}
Board {
  template #item="{ element: bucket }" {
    p '{bucket}'
  }
}
```

### Blocks

Vue puts control flow on elements. When a branch is exactly one element, the directive
goes on it; otherwise the branch is wrapped in a `<template>`:

```svelte braceml
if user {
  p 'Hi {user.name}'
} else {
  h2 'Welcome'
  p 'Sign in to continue'
}
```

```html
<p v-if="user">Hi {{ user.name }}</p>
<template v-else>
  <h2>Welcome</h2>
  <p>Sign in to continue</p>
</template>
```

| BraceML                          | Vue                                   |
|----------------------------------|---------------------------------------|
| `if a { … } else if b { … } else { … }` | `v-if`, `v-else-if`, `v-else`  |
| `each xs as x, i (x.id) { … }`   | `v-for="(x, i) in xs"` and `:key="x.id"` |
| `each xs as x { … } else { … }`  | `v-for`, then a `v-if` that the collection is empty for the `else` branch |
| `each 10 as n { … }`             | `v-for="n in 10"`                     |
| `each obj as value, key { … }`   | `v-for="(value, key) in obj"`         |
| `switch s { … }`                 | a `v-if` chain                        |
| `key k { el }`                   | `:key="k"` on the element             |
| `@html raw`                      | `v-html="raw"` on the parent          |

```svelte braceml
ul {
  each orders as order (order.id) {
    li '{order.name}: {order.price * order.quantity}'
  } else {
    li.muted 'No orders yet'
  }
}
```

- An `each` with an `else` branch reads the collection once, into `$each`, in a `<template v-for>` that holds the loop and
  the `else`, and checks that it is empty with its `length`, its `size` (a `Map` or a `Set`), its keys (an object) or its
  value (a number). A generator, another iterator, or an iterable with no `length` or `size` is made an array first, so it
  is walked once and the `else` shows only when it gave nothing.
  The array is made with `[].concat(Array.from(…))`, not a cast, which a template without `lang="ts"` could not read: `[]` is
  typed `never[]`, so an array keeps its item type and `u` in `each users as u (u.name)` is a `User` for `vue-tsc`.
- Array and object patterns work: `each rows as [id, name]`, `each rows as { id, name }`. For three aliases over an object, write
  `v-for="(value, key, index) in obj"` yourself.
- A `key` block must hold exactly one element.
- `@html` must be the only child of an HTML element.
- Tags starting with `@` run to the end of the line.

### Special elements

Vue's built-in components are written like any other component, and `component` is a
known tag:

```svelte braceml
Transition name=fade {
  p v-if="show" 'Hello'
}
KeepAlive > component :is="view"
Teleport to=body > .modal 'Saved'
```

`component is={view}` prints `<component :is="view">`, and so does `svelte:element this={tag}`; `svelte:element this="h{level}"`
prints ``<component :is="`h${level}`">``.
`braceml migrate` converts `<component :is="view">` to `component is={view}`.

### Not supported

These have no Vue template equivalent and are errors: `await` (use `<Suspense>` with an
async component), `@const` (use a `computed`), `@debug`, `{@attach}` and `use:` (use a
custom directive), `transition:` (use `<Transition>`), other `svelte:` elements,
`doctype`, and a snippet that isn't a direct child of a component (make it a component).

### Styles

`<style>` is untouched, so `scoped`, `module` and `lang="scss"` keep working. Classes from
selectors are ordinary `class` attributes, so scoped styles apply to them:

```vue
<template lang="braceml">
  p.muted 'Nothing here yet'
</template>

<style scoped>
.muted { color: #888; }
</style>
```

## Plugin options

| Option             | Default     | Meaning                                       |
|--------------------|-------------|-----------------------------------------------|
| `lang`             | `'braceml'` | The `lang` value that marks a template block. |
| `indent`           | two spaces  | Indentation of the generated markup.          |
| `allowUnknownTags` | `false`     | Accept any lower-case tag name.               |

```js
braceml({ allowUnknownTags: true });
```

Leave `allowUnknownTags` off if you can. The check is what catches `p {name}`. Custom
elements don't need it, because names with a hyphen are always accepted, and neither do
Vue's built-ins: write `Transition` and `KeepAlive` as components, and `component` is a
known tag. `braceml check --allow-unknown-tags` does the same for the check, for a project that sets it.
A component written in lower case (`<reminders>`) is an unknown element too: `braceml migrate --allow-unknown-tags`
converts a file that has one, and doesn't rename it.

## Compiling without the plugin

The CLI converts a standalone template file to Vue markup, which suits one-off conversion:

```sh
npx @braceml/cli list.braceml -t vue
```

From code, use `compileVue`, which takes the same `indent` and `allowUnknownTags` options
plus `filename`, or `transformVue` from `@braceml/vue/vite` for a whole `.vue` file:

```js
import { compileVue } from '@braceml/vue';

const markup = compileVue("p 'Hello {name}'"); // <p>Hello {{ name }}</p>
```

## Troubleshooting

**`uses lang braceml for template, however it is not installed`.** The BraceML plugin
isn't running. Add `braceml()` to `vite.config.js` and restart the dev server.

**`Unknown element 'name'`.** You most likely wrote an expression without quotes:
`p {name}`. Write `p '{name}'`. Tag names with typos give the same error.

**`A snippet is only supported as a direct child of a component`.** Vue has no local
templates. Move the markup into a component, or into a slot of the component that renders
it.

**`'@render' arguments must be variable names`.** Slot props are passed by name. Declare
the value first, for example with a `computed`, and pass that name.

**A prop turned into a child element.** `Card {title}` compiles to a `Card` containing an
empty `<title>`, because `{` opens the children block in an element head. Write
`Card title={title}`.

**`input ' Name'` is an error.** Void elements can't have a body. Put the text on its own
line:

```svelte braceml
label {
  input type=checkbox
  ' Name'
}
```

**A class with a dot has no effect.** `.w-1.5` compiles to two classes, `w-1` and `5`.
Use `class="w-1.5"`, which merges with selector classes. With Tailwind, run
`braceml classes` and add its list as an `@source` (see the Tailwind section of the
[language guide](language.md#tailwind)), because Tailwind reads only the last class of a selector.

**A multi-line head fails.** Remove any space before the `(`: `input(`, not `input (`.

**An error points at the wrong place.** BraceML errors use the line numbers of your `.vue`
file. The plugin also returns a source map, so Vue's errors and debuggers point at your
template too.

## Type-checking

`vue-tsc` doesn't run Vite plugins, so it can't read a `<template lang="braceml">` block.
`braceml check` from `@braceml/cli` runs it on a copy of the project in which each block is
compiled, and reports every error at its line and column in the BraceML source:

```sh
npm install -D @braceml/cli vue-tsc typescript
npx braceml check            # in a project that depends on vue
npx braceml check --watch    # check again when a file changes
```

```text
src/App.vue:60:14
Error: Property 'remainig' does not exist on type '…'. (ts2339)

vue-tsc found 1 error and 0 warnings in 1 file
```

- Templates are type-checked in components with `<script setup lang="ts">`, as with
  `vue-tsc` on plain templates. Props declared with `defineProps<{ … }>()` are checked
  where the component is used.
- The copy is in `.braceml-check/` in the project, with its own `.gitignore`.
- If the project uses `vitest`, add `.braceml-check` to its `test.exclude` (`exclude: [...configDefaults.exclude,
  '**/.braceml-check/**']`, `configDefaults` from `vitest/config`): vitest doesn't read `.gitignore`, so it runs the
  tests copied into the folder too. The first run prints this note.
- In a workspace (pnpm, npm or yarn), a package your project imports through a link in `node_modules`
  that has BraceML templates gets a `.braceml-check/` of its own, and the project's copy reads that
  one. Errors in its templates are reported at its own files.
- A `tsconfig.json` with `references`, as create-vue writes it, is checked with
  `vue-tsc --build`; any other with `vue-tsc --noEmit`.
- A BraceML syntax error is reported as an error too, and the script is still checked.

In `package.json`, replace the usual `type-check` script with `"check": "braceml check"`.

## Migrating an existing project

`npx braceml migrate src` converts every `.vue` file under `src` and prints what to add to
`vite.config`. A file is written only when the BraceML compiles back to the same template; the
others are listed with the reason. See the [language guide](language.md#migrating-a-vue-project).

## Limitations

- Vite only. There is no webpack or Vue CLI integration yet.
- Vue's language tools don't read the BraceML block. In VS Code, completion and hover in
  expressions come from the Vue extension, asked about a compiled copy; other editors get
  none. Type errors come from `braceml check`.
- Templates must be in `<template lang="braceml">` blocks. `.braceml` files can't be
  imported as components.

## In an Astro site

Vue islands in Astro are compiled by `@astrojs/vue` with Vite, so add the plugin to Astro's
`vite.plugins`. It runs before the Vue plugin on its own (`enforce: 'pre'`):

```js
// astro.config.mjs
import vue from '@astrojs/vue';
import { braceml } from '@braceml/vue/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({ integrations: [vue()], vite: { plugins: [braceml()] } });
```

[examples/astro-islands](../examples/astro-islands) has a Svelte, a Vue and a React island.

## A complete app

[examples/todo-vue](../examples/todo-vue) is a todo app in Vue 3 with a list, a form with
`v-model`, and a component that renders a named slot.
[examples/todo-angular](../examples/todo-angular),
[examples/todo-svelte](../examples/todo-svelte) and
[examples/todo-react](../examples/todo-react) are the same app in the other frameworks.
