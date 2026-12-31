// Runs after `vite build`: fails if a documentation page is missing from llms.txt, if a URL of the site in llms.txt has
// no file in the build, or if the docs page does not point to them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const build = join(import.meta.dirname, '..', 'build');
const site = 'https://pavlovt.github.io/braceml';
const read = (file) => readFileSync(join(build, file), 'utf8');

const index = read('llms.txt');
const listed = [...index.split('\n## Docs\n')[1].matchAll(/^- \[[^\]]+\]\(([^)]+)\): /gm)].map((match) => match[1]);
const problems = [];

for (const [, url] of index.matchAll(/\]\((https:\/\/pavlovt\.github\.io\/[^)#]*)/g)) {
	const file = url.startsWith(`${site}/`) ? url.slice(site.length + 1) : '';
	if (!file || !existsSync(join(build, file))) problems.push(`llms.txt: ${url} is not in the build`);
}

// the pages of the documentation: the docs page and the guides that its navigation links to
const html = read('docs/index.html');
const nav = /<nav class="docs-side"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
const guides = [...nav.matchAll(/href="https:\/\/github\.com\/pavlovt\/braceml\/blob\/main\/docs\/([\w-]+)\.md"/g)];
if (!guides.length) problems.push('docs/index.html: the navigation links to no guide');
const pages = new Set(['index', ...guides.map((match) => match[1]).filter((page) => page !== 'language')]);
// every Markdown copy is a page too
for (const file of readdirSync(join(build, 'docs'))) if (file.endsWith('.md')) pages.add(file.slice(0, -3));

const full = read('llms-full.txt');
for (const page of pages) {
	const url = `${site}/docs/${page}.md`;
	if (!listed.includes(url)) problems.push(`llms.txt: the page "${page}" is missing`);
	if (!full.includes(`\nSource: ${url}\n`)) problems.push(`llms-full.txt: the page "${page}" is missing`);
}

for (const tag of [
	`<link rel="alternate" type="text/markdown" href="${site}/docs/index.md"`,
	`<link rel="describedby" type="text/plain" href="${site}/llms.txt" title="llms.txt"`,
]) {
	if (!html.includes(tag)) problems.push(`docs/index.html: no ${tag}>`);
}

if (problems.length) {
	console.error(problems.join('\n'));
	process.exit(1);
}
console.log(`llms.txt: ${listed.length} documentation pages, all in the build`);
