// The docs page is prerendered, so this runs at build time only: the browser gets coloured HTML and none of
// Shiki. BraceML has no grammar in Shiki, so the VS Code extension's is used.
import { createHighlighter, type LanguageRegistration } from 'shiki';
import braceml from '../../../../editors/vscode/syntaxes/braceml.tmLanguage.json';

// a fence names its language; a language used in docs/language.md that is missing here stops the build
const highlighter = await createHighlighter({
	themes: ['github-light', 'github-dark'],
	langs: [
		'css',
		'html',
		'js',
		'markdown',
		'shellscript',
		'svelte',
		{ ...(braceml as unknown as LanguageRegistration), name: 'braceml' },
	],
});

/**
 * Code as a `<pre>` block with highlighted tokens. Both themes are in the HTML as CSS variables, and layout.css
 * picks one. The info of a fence may hold two words: `svelte braceml` is BraceML. Without one it is plain text.
 */
export function highlight(code: string, info = ''): string {
	const words = info.split(/\s+/);
	const lang = words.includes('braceml') ? 'braceml' : words[0] || 'text';
	return highlighter.codeToHtml(code, {
		lang,
		themes: { light: 'github-light', dark: 'github-dark' },
		defaultColor: false,
	});
}
