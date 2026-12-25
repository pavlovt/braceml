import { Marked } from 'marked';
import source from '../../../../docs/language.md?raw';
import type { PageServerLoad } from './$types';
import { docLink } from '../../lib/docs-link';
import { highlight } from '../../lib/server/highlight';

function slug(text: string): string {
	return text
		.toLowerCase()
		.replace(/<[^>]+>/g, '')
		.replace(/[^\p{L}\p{N}\s-]/gu, '')
		.trim()
		.replace(/\s+/g, '-');
}

export const load: PageServerLoad = () => {
	// two headings with the same text get `-2`, `-3`, … so ids stay unique (the table of contents is a keyed each)
	const used = new Set<string>();
	function uniqueId(text: string): string {
		const base = slug(text);
		let id = base;
		for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
		used.add(id);
		return id;
	}
	const toc: { id: string; text: string; depth: number }[] = [];
	const marked = new Marked({
		renderer: {
			code({ text, lang }) {
				return highlight(text, lang);
			},
			heading({ tokens, depth, text }) {
				const id = uniqueId(text);
				if (depth === 2 || depth === 3) toc.push({ id, text, depth });
				return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
			},
			link({ href, tokens }) {
				return docLink(href, this.parser.parseInline(tokens));
			},
		},
	});
	const html = marked.parse(source, { async: false });
	const description =
		'The BraceML language guide: elements, attributes, text, components, control flow and how it compiles to HTML, Svelte 5, React, Angular, Vue and Astro.';
	return { html, toc, description };
};
