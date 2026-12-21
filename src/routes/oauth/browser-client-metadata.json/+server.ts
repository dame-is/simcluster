import { json } from '@sveltejs/kit';
import { webClientMetadata } from '#lib/atproto/client-metadata.ts';

// The browser client's document (src/lib/atproto/client-metadata.ts), written
// once, when the site is built, for the address it is built for.
export const prerender = true;

export function GET() {
	// A build with no public address (a local one) has no web client to describe:
	// it signs in as a loopback client, which needs no document.
	if (!__SITE_ORIGIN__) return json({ note: 'This build has no public address to sign in at.' });
	return json(webClientMetadata(__SITE_ORIGIN__));
}
