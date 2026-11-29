# @braceml/astro

Use [BraceML](https://github.com/pavlovt/braceml) in Astro components.

```sh
npm i -D @braceml/astro
```

`compileAstro(source)` compiles BraceML to the markup of an `.astro` component, the part after the
frontmatter:

```js
import { compileAstro } from '@braceml/astro';

compileAstro(`ul { each posts as post { li > a href="/blog/{post.slug}" '{post.title}' } }`);
// <ul>
//   {posts.map((post) => (
//     <li>
//       <a href={`/blog/${post.slug}`}>{post.title}</a>
//     </li>
//   ))}
// </ul>
```

Blocks become expressions, `class` and `class:name` become `class:list`, `@html` becomes
`<Fragment set:html>`, `await` an async expression Astro awaits, and `@render` a `<slot>`. Astro's own
directives (`client:*`, `set:*`, `is:*`, `transition:*`) pass through. See the
[language guide](https://github.com/pavlovt/braceml/blob/main/docs/language.md).
