import { manifest } from '#lib/pwa/manifest.ts';

// Written once, when the site is built (src/lib/pwa/manifest.ts).
export const prerender = true;

export function GET() {
	return new Response(JSON.stringify(manifest(), null, '\t'), {
		headers: { 'content-type': 'application/manifest+json' }
	});
}
