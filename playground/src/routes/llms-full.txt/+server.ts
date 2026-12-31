import { llmsFull } from '../../lib/server/llms';

export const prerender = true;
export const trailingSlash = 'never';

export const GET = () => new Response(llmsFull(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
