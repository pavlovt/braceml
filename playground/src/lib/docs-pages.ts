/** where the site is published: the URLs in llms.txt, the Markdown copies and the link tags are absolute */
export const siteUrl = 'https://pavlovt.github.io/braceml';

/**
 * The documentation, in the order of its navigation: the language guide, which is the /docs/ page, and the setup guides
 * for each framework. `file` is in docs/ in the repo; `page` is the name of its Markdown copy, /docs/<page>.md.
 */
export const docPages = [
	{
		page: 'index',
		file: 'language.md',
		name: 'Language',
		description:
			'The BraceML language guide: elements, attributes, text, components, control flow and how it compiles to HTML, Svelte 5, React, Angular, Vue and Astro.',
	},
	{
		page: 'svelte',
		file: 'svelte.md',
		name: 'Svelte',
		description: 'Setting up BraceML templates in Svelte and SvelteKit: the preprocessor, type checking, linting and editors.',
	},
	{
		page: 'react',
		file: 'react.md',
		name: 'React',
		description: 'Writing React markup in BraceML: the Vite plugin, the tagged template in .jsx and .tsx files and type checking.',
	},
	{
		page: 'angular',
		file: 'angular.md',
		name: 'Angular',
		description: 'Using BraceML for Angular component templates: building .braceml files, what each construct becomes and type checking.',
	},
	{
		page: 'vue',
		file: 'vue.md',
		name: 'Vue',
		description: 'Writing Vue single-file component templates in BraceML: the Vite plugin, slots, directives and type checking.',
	},
	{
		page: 'astro',
		file: 'astro.md',
		name: 'Astro',
		description: 'Using BraceML in .astro files: the integration, what each construct becomes and what Astro does not allow.',
	},
	{
		page: 'server',
		file: 'server.md',
		name: 'Express, NestJS, Hono, Eleventy',
		description: 'Rendering .braceml views on a server with Express, NestJS, Hono or Eleventy, and what the renderer trusts.',
	},
];

export const markdownUrl = (page: string) => `${siteUrl}/docs/${page}.md`;
