const repo = 'https://github.com/pavlovt/braceml/blob/main/docs/';

/** the `<a>` for a link in language.md: relative links point into the repo, only http(s), mailto and `#` become links */
export function docLink(href: string, text: string): string {
	// links in language.md are relative to docs/ in the repo
	let url: string;
	try {
		url = /^(https?:|#|mailto:)/i.test(href) ? href : new URL(href, repo).href;
	} catch {
		return text;
	}
	// anything else (`javascript:`, `data:`) is printed as text
	if (!/^(https?:|mailto:|#)/i.test(url)) return text;
	return `<a href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}">${text}</a>`;
}
