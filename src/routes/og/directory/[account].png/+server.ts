import { error } from '@sveltejs/kit';
import { dev } from '$app/env';
import { accountCard } from '#lib/og/cards.ts';
import { LOOK, lookNamed, renderCard } from '#lib/og/render.ts';
import { world } from '#lib/og/world.ts';
import type { EntryGenerator, RequestHandler } from './$types';

// The share card's picture for each account's page in the Directory: one
// for every account in the saved graph, drawn when the site is built.
export const prerender = true;

export const entries: EntryGenerator = () =>
	world().directory.members.map((member) => ({ account: member.slug }));

export const GET: RequestHandler = ({ params, url }) => {
	const member = world().bySlug.get(params.account.toLowerCase());
	if (!member) error(404, 'No such account');
	const look = dev ? lookNamed(url.searchParams.get('look')) : LOOK;
	return new Response(renderCard(accountCard(member), look) as BodyInit, {
		headers: { 'content-type': 'image/png' }
	});
};
