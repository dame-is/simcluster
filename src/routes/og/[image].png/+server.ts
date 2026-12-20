import { error } from '@sveltejs/kit';
import { dev } from '$app/env';
import { CARDS, cardForImage } from '#lib/og/cards.ts';
import { LOOK, lookNamed, renderCard } from '#lib/og/render.ts';
import type { EntryGenerator, RequestHandler } from './$types';

// The share card's picture for Home, each room and each page that is not an
// account's: drawn once, when the site is built (docs/share-cards.md).
export const prerender = true;

export const entries: EntryGenerator = () =>
	CARDS.filter((card) => !card.image.includes('/')).map((card) => ({ image: card.image }));

export const GET: RequestHandler = ({ params, url }) => {
	const card = cardForImage(params.image);
	if (!card) error(404, 'No such card');
	// While the site is being worked on, ?look=tile-dark shows a card in another look.
	const look = dev ? lookNamed(url.searchParams.get('look')) : LOOK;
	return new Response(renderCard(card, look) as BodyInit, {
		headers: { 'content-type': 'image/png' }
	});
};
