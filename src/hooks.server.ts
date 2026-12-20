/**
 * Every page gets its share card here: the tags that say what a link to it
 * shows when it is posted somewhere (src/lib/og/tags.ts), written into the
 * page's head as the site is built.
 *
 * It is done here and not in each page's <svelte:head> because the pages
 * are drawn in the browser (src/routes/+layout.ts), and what reads a link
 * reads the page as it is served. Only pages get them: the pictures and
 * the other files the site serves pass through untouched.
 */

import type { Handle } from '@sveltejs/kit/hooks';
import { cardFor } from '#lib/og/cards.ts';
import { shareTags, withTags } from '#lib/og/tags.ts';
import { world } from '#lib/og/world.ts';

export const handle: Handle = ({ event, resolve }) => {
	const card = cardFor(event.url.pathname, world().bySlug);
	if (!card) return resolve(event);
	// The site is served from the root of its origin, as signing in already needs it to be (vite.config.ts).
	const tags = shareTags(card, __SITE_ORIGIN__ ?? '');
	return resolve(event, { transformPageChunk: ({ html }) => withTags(html, tags) });
};
