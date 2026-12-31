import { error } from '@sveltejs/kit';
import { docPages } from '../../../lib/docs-pages';
import { markdown } from '../../../lib/server/llms';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;
export const trailingSlash = 'never';

export const entries: EntryGenerator = () => docPages.map(({ page }) => ({ page }));

export const GET: RequestHandler = ({ params }) => {
	const doc = docPages.find((entry) => entry.page === params.page);
	if (!doc) error(404);
	return new Response(markdown(doc.file), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
};
