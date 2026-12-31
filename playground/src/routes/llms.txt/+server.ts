import { llmsIndex } from '../../lib/server/llms';

export const prerender = true;
// the file is llms.txt, not llms.txt/index.html
export const trailingSlash = 'never';

export const GET = () => new Response(llmsIndex(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
