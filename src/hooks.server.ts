/**
 * Every page gets its share card here: the tags that say what a link to it
 * shows when it is posted somewhere (src/lib/og/tags.ts), written into the
 * page's head as the site is built. It is done here and not in each page's
 * <svelte:head> because the pages are drawn in the browser
 * (src/routes/+layout.ts), and what reads a link reads the page as it is
 * served.
 *
 * Every page also asks for the site's two faces from the start, which SvelteKit
 * leaves out unless told: found by way of the stylesheet they come late, and
 * the first words change face in front of the reader. And its stylesheets are
 * moved to under the splash, so that the splash doesn't wait for them
 * (src/lib/ui/sheets.ts).
 */

import type { Handle, ResolveOptions } from '@sveltejs/kit/hooks';
import { cardFor } from '#lib/og/cards.ts';
import { shareTags, withTags } from '#lib/og/tags.ts';
import { world } from '#lib/og/world.ts';
import { sheetsUnderSplash } from '#lib/ui/sheets.ts';

/** Scripts and stylesheets, as SvelteKit does by itself, and the two faces for Latin letters. */
const preload: ResolveOptions['preload'] = ({ type, path }) =>
	type === 'js' || type === 'css' || (type === 'font' && path.includes('-latin-wght-'));

export const handle: Handle = ({ event, resolve }) => {
	const card = cardFor(event.url.pathname, world().bySlug);
	if (!card) {
		return resolve(event, {
			preload,
			transformPageChunk: ({ html }) => sheetsUnderSplash(html)
		});
	}
	// The site is served from the root of its origin, as signing in already needs it to be (vite.config.ts).
	const tags = shareTags(card, __SITE_ORIGIN__ ?? '');
	return resolve(event, {
		preload,
		transformPageChunk: ({ html }) => sheetsUnderSplash(withTags(html, tags))
	});
};
