// The docs as plain text for AI tools (https://llmstxt.org): an index, every page in one file and a Markdown copy of
// each page, all built from docs/ at build time.
import reference from '../../../../docs/llms.txt?raw';
import { docPages, markdownUrl, siteUrl } from '../docs-pages';

const repo = 'https://github.com/pavlovt/braceml/blob/main/docs/';

const sources = import.meta.glob<string>('../../../../docs/*.md', { query: '?raw', import: 'default', eager: true });

/** a link relative to docs/ points to the Markdown copy of a page that has one, or else into the repo */
function absolute(href: string): string {
	if (/^([a-z][a-z0-9+.-]*:|#)/i.test(href)) return href;
	const url = new URL(href, repo);
	const target = docPages.find((doc) => url.href === repo + doc.file + url.hash);
	return target ? markdownUrl(target.page) + url.hash : url.href;
}

/** the Markdown of a page; links in code blocks and code spans are examples and stay as they are */
export function markdown(file: string): string {
	const source = sources[`../../../../docs/${file}`];
	if (source === undefined) throw new Error(`docs/${file} does not exist`);
	return source
		.replace(/\r\n/g, '\n')
		.replace(
			/(^ *(`{3,}|~{3,})[\s\S]*?^ *\2|(`+)(?:(?!\3)[^\n])+\3)|\]\(([^)\s]+)\)/gm,
			(match, code, _fence, _ticks, href) => (code ? match : `](${absolute(href)})`),
		);
}

const title = (file: string) => /^# (.+)$/m.exec(markdown(file))?.[1] ?? file;

export function llmsIndex(): string {
	const lines = docPages.map((doc) => `- [${title(doc.file)}](${markdownUrl(doc.page)}): ${doc.description}`);
	// the size is said, as a tool may not be able to load all of the file
	const size = Math.round(new TextEncoder().encode(llmsFull()).length / 1000);
	const full = `- [Every page in one file](${siteUrl}/llms-full.txt): ${size} KB`;
	return `${reference.replace(/\r\n/g, '\n').trimEnd()}\n\n## Docs\n\n${lines.join('\n')}\n\n## Optional\n\n${full}\n`;
}

export function llmsFull(): string {
	return docPages
		.map((doc) => {
			const body = markdown(doc.file).replace(/^# .+\n+/, '');
			return `# ${title(doc.file)}\n\nSource: ${markdownUrl(doc.page)}\n\n${body.trimEnd()}\n`;
		})
		.join('\n');
}
