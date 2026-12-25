// Colours the compiled output in the playground. The output changes as you type, so unlike the docs page this runs in
// the browser: Shiki and a target's grammar are fetched the first time its tab is opened.
import type { HighlighterCore } from 'shiki/core';
import type { Target } from './compile.js';

const languages = {
	html: { lang: 'html', grammar: () => import('shiki/langs/html.mjs') },
	svelte: { lang: 'svelte', grammar: () => import('shiki/langs/svelte.mjs') },
	// the react target prints JSX
	react: { lang: 'tsx', grammar: () => import('shiki/langs/tsx.mjs') },
	vue: { lang: 'vue', grammar: () => import('shiki/langs/vue.mjs') },
	angular: { lang: 'angular-html', grammar: () => import('shiki/langs/angular-html.mjs') },
	astro: { lang: 'astro', grammar: () => import('shiki/langs/astro.mjs') },
} satisfies Record<Target, unknown>;

let core: Promise<HighlighterCore> | undefined;

async function createCore(): Promise<HighlighterCore> {
	const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
		import('shiki/core'),
		import('shiki/engine/javascript'),
	]);
	return createHighlighterCore({
		themes: [import('shiki/themes/github-light.mjs'), import('shiki/themes/github-dark.mjs')],
		langs: [],
		engine: createJavaScriptRegexEngine(),
	});
}

/**
 * Loads what a target's output needs and returns a function that colours it. The result is a `<pre>` block as HTML,
 * with the code escaped by Shiki. Both themes are in it as CSS variables, and layout.css picks one.
 */
export async function loadHighlighter(target: Target): Promise<(code: string) => string> {
	const { lang, grammar } = languages[target];
	core ??= createCore();
	const highlighter = await core;
	await highlighter.loadLanguage(grammar());
	return (code) =>
		highlighter.codeToHtml(code, {
			lang,
			themes: { light: 'github-light', dark: 'github-dark' },
			defaultColor: false,
			// a very long line stays plain rather than holding up typing
			tokenizeMaxLineLength: 2000,
		});
}
