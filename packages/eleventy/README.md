# @braceml/eleventy

An [Eleventy](https://www.11ty.dev/) 3 plugin for [BraceML](https://github.com/pavlovt/braceml)
pages and layouts.

For AI coding agents: the BraceML reference is in `node_modules/@braceml/eleventy/dist/llms.txt`; `npx @braceml/cli agents` adds it to your AGENTS.md.

```sh
npm i -D @braceml/eleventy
```

```js
// eleventy.config.js
import braceml from '@braceml/eleventy';

export default (eleventyConfig) => {
  eleventyConfig.addPlugin(braceml);
};
```

A `.braceml` layout prints the page with `@html content`. Upper-case tags such as `Card`
are components found in `_includes`. See the
[server guide](https://github.com/pavlovt/braceml/blob/main/docs/server.md).
