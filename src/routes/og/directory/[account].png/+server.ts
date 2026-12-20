import { error } from '@sveltejs/kit';
import { dev } from '$app/env';
import { accountCard } from '#lib/og/cards.ts';
import { renderCard, SHADE, shadeNamed } from '#lib/og/render.ts';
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
	const shade = dev ? shadeNamed(url.searchParams.get('shade')) : SHADE;
	return new Response(renderCard(accountCard(member), shade) as BodyInit, {
		headers: { 'content-type': 'image/png' }
	});
};
