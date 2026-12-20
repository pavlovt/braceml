import { Marked } from 'marked';
import source from '../../../../docs/language.md?raw';
import type { PageLoad } from './$types';

const repo = 'https://github.com/pavlovt/braceml/blob/main/docs/';

function slug(text: string): string {
	return text
		.toLowerCase()
		.replace(/<[^>]+>/g, '')
		.replace(/[^\p{L}\p{N}\s-]/gu, '')
		.trim()
		.replace(/\s+/g, '-');
}

export const load: PageLoad = () => {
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
			heading({ tokens, depth, text }) {
				const id = uniqueId(text);
				if (depth === 2 || depth === 3) toc.push({ id, text, depth });
				return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
			},
			link({ href, tokens }) {
				// links in language.md are relative to docs/ in the repo
				const url = /^(https?:|#|mailto:)/.test(href) ? href : new URL(href, repo).href;
				const text = this.parser.parseInline(tokens);
				// only http(s), mailto and same-page links become links; anything else is printed as text
				if (!/^(https?:|mailto:|#)/i.test(url)) return text;
				return `<a href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}">${text}</a>`;
			},
		},
	});
	const html = marked.parse(source, { async: false });
	const description =
		'The BraceML language guide: elements, attributes, text, components, control flow and how it compiles to HTML, Svelte 5, React, Angular, Vue and Astro.';
	return { html, toc, description };
};
