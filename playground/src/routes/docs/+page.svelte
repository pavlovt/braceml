<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { toggleMode } from 'mode-watcher';
	import SiteDocs from '#lib/components/SiteDocs.svelte';
	import { docPages, markdownUrl, siteUrl } from '../../lib/docs-pages';
	import { baseLocale, getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// setup guides for each framework, on GitHub; the first page is this one
	const guides = docPages.slice(1);

	const languageNames: Record<string, string> = { en: 'English', bg: 'Български' };
	let groups = $derived([
		{
			title: m.docs_contents(),
			links: data.toc.map((entry) => ({ href: `#${entry.id}`, label: entry.text, sub: entry.depth === 3 })),
		},
		{
			title: m.docs_guides(),
			links: guides.map((guide) => ({
				href: `https://github.com/pavlovt/braceml/blob/main/docs/${guide.file}`,
				label: guide.name,
			})),
		},
		{
			title: 'BraceML',
			search: false,
			links: [
				{ href: localizeHref(resolve('/')), label: m.nav_playground() },
				{ href: localizeHref(resolve('/convert')), label: m.nav_convert() },
				{ href: 'https://github.com/pavlovt/braceml', label: 'GitHub' },
			],
		},
	]);
	let languages = $derived(
		locales.map((locale) => ({
			code: locale,
			name: languageNames[locale] ?? locale,
			href: localizeHref(page.url.pathname, { locale }),
			current: locale === getLocale(),
		})),
	);
</script>

<template lang="braceml">
	svelte:head {
		title '{m.docs_title()} · BraceML'
		link rel=alternate type="text/markdown" href={markdownUrl('index')}
		link rel=describedby type="text/plain" href="{siteUrl}/llms.txt" title="llms.txt"
	}

	SiteDocs project=braceml name=BraceML groups={groups} languages={languages} themeLabel={m.toggle_theme()} onToggle={toggleMode} {
		if getLocale() !== baseLocale {
			p class="muted small" lang={getLocale()} '{m.docs_english_only()}'
		}
		div lang=en {
			@html data.html
		}
		p class=small {
			a href=https://github.com/pavlovt/braceml/edit/main/docs/language.md '{m.edit_on_github()}'
		}
	}
</template>
