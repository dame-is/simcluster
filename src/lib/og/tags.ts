/**
 * The tags that tell another site what to show for a link to a page: the
 * Open Graph ones, which Bluesky, Mastodon, Discord, Slack and the rest
 * read, and the one X wants beside them.
 *
 * They have to be in the page as it is served. The site draws itself in
 * the browser (src/routes/+layout.ts), and nothing that reads a link runs
 * the page first, so src/hooks.server.ts writes these into each page's
 * head when the site is built.
 *
 * Pure, so it can be tested without a browser.
 */

import { SITE_NAME } from '#lib/site.ts';
import type { Card } from './cards.ts';
import { H, W } from './draw.ts';

const escaped = (value: string) =>
	value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Where a card's picture is served, from the site's root. */
export const imagePath = (card: Card) => `/og/${encodeURI(card.image)}.png`;

/**
 * A card's tags, as they are written into its page's head. `root` is what
 * comes before an address on the site: its origin where that is known, so
 * the picture's address is a whole one, which is what most readers of
 * these tags want. Without one the addresses start at the site's root, and
 * the page's own address is left out, since it would say nothing.
 */
export function shareTags(card: Card, root: string): string {
	const whole = /^https?:\/\//.test(root);
	const tags: [string, string, string][] = [
		['property', 'og:site_name', SITE_NAME],
		['property', 'og:type', 'website'],
		['property', 'og:title', card.title],
		['property', 'og:description', card.description],
		...(whole
			? [['property', 'og:url', root + encodeURI(card.path)] as [string, string, string]]
			: []),
		['property', 'og:image', root + imagePath(card)],
		['property', 'og:image:type', 'image/png'],
		['property', 'og:image:width', String(W)],
		['property', 'og:image:height', String(H)],
		['property', 'og:image:alt', card.alt],
		['name', 'twitter:card', 'summary_large_image'],
		['name', 'twitter:image:alt', card.alt]
	];
	return tags
		.map(([kind, name, content]) => `<meta ${kind}="${name}" content="${escaped(content)}" />`)
		.join('\n\t\t');
}

/** A page with a card's tags written into its head. A page without a head is left as it is. */
export const withTags = (html: string, tags: string) =>
	html.includes('</head>') ? html.replace('</head>', `\t${tags}\n\t</head>`) : html;
