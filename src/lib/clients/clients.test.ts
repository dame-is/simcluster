import { describe, expect, it } from 'vitest';
import {
	CLIENT_GROUPS,
	CLIENTS,
	clientById,
	DEFAULT_CLIENT,
	EVERY_APP,
	FEATURED,
	FEATURED_CLIENTS,
	isClient,
	linkIn,
	profileIn
} from './clients.ts';

const DID = 'did:plc:2cxgdrgtsmrbqnjkwyplmp43';

describe('the list of apps', () => {
	it('has bsky.app, and Aturi’s page last', () => {
		expect(CLIENTS.some((c) => c.id === DEFAULT_CLIENT)).toBe(true);
		expect(CLIENTS.at(-1)?.id).toBe(EVERY_APP);
		expect(CLIENT_GROUPS.at(-1)?.name).toBe('Pick each time');
	});

	it('names each app and its address', () => {
		for (const client of CLIENTS) {
			expect(client.name).not.toBe('');
			expect(client.host).toMatch(/^[a-z0-9.-]+\.[a-z]+$/);
		}
		expect(clientById(DEFAULT_CLIENT).host).toBe('bsky.app');
	});

	it('lists the featured apps first, in their order', () => {
		// Parfait is waiting for the catalog to list it; until then it is skipped.
		expect(FEATURED_CLIENTS.map((c) => c.id)).toEqual(
			FEATURED.filter((id) => id !== 'parfait' || isClient(id))
		);
		expect(FEATURED_CLIENTS.map((c) => c.id).slice(0, 5)).toEqual([
			'bluesky',
			'blacksky',
			'impro',
			'anisota',
			'mu'
		]);
		expect(FEATURED_CLIENTS.at(-1)?.id).toBe('lea');
	});

	it('keeps each group together, after the featured apps', () => {
		const order = [...FEATURED_CLIENTS, ...CLIENT_GROUPS.flatMap((g) => g.clients)].map(
			(c) => c.id
		);
		expect(order).toEqual(CLIENTS.map((c) => c.id));
		expect(CLIENT_GROUPS.flatMap((g) => g.clients).some((c) => c.featured)).toBe(false);
		expect(new Set(CLIENT_GROUPS.map((g) => g.name)).size).toBe(CLIENT_GROUPS.length);
	});

	it('writes the headings in sentence case, keeping Bluesky’s capital', () => {
		expect(clientById(DEFAULT_CLIENT).group).toBe('Bluesky clients');
		for (const group of CLIENT_GROUPS)
			expect(group.name.slice(1)).not.toMatch(/\s(?!Bluesky)\p{Lu}/u);
	});

	it('falls back to bsky.app for an id it does not know', () => {
		expect(clientById('nowhere').id).toBe(DEFAULT_CLIENT);
		expect(clientById(null).id).toBe(DEFAULT_CLIENT);
		expect(isClient('nowhere')).toBe(false);
		expect(isClient(DEFAULT_CLIENT)).toBe(true);
	});
});

describe('profileIn', () => {
	it('links to a profile by DID', () => {
		expect(profileIn(DEFAULT_CLIENT, DID)).toBe(`https://bsky.app/profile/${DID}`);
		for (const client of CLIENTS) expect(profileIn(client.id, DID)).toContain(DID);
	});
});

describe('linkIn', () => {
	const post = 'https://bsky.app/profile/prer.at/post/3juvy5vpxv72s';
	const profile = 'https://bsky.app/profile/mods.ver.ooo';

	it('leaves a link as it is for bsky.app', () => {
		expect(linkIn(DEFAULT_CLIENT, post)).toBe(post);
		expect(linkIn(DEFAULT_CLIENT, profile)).toBe(profile);
	});

	it('moves a post or a profile to the app chosen', () => {
		const other = CLIENTS.find((c) => c.id !== DEFAULT_CLIENT && c.id !== EVERY_APP)!;
		expect(linkIn(other.id, post)).toContain(other.host);
		expect(linkIn(other.id, post)).toContain('3juvy5vpxv72s');
		expect(linkIn(other.id, profile)).toContain('mods.ver.ooo');
	});

	it('leaves what the catalog cannot carry whole', () => {
		const other = CLIENTS.find((c) => c.id !== DEFAULT_CLIENT)!.id;
		const feed = 'https://bsky.app/profile/ritchie.bsky.social/feed/simcluster-1-thinking';
		const pack = 'https://bsky.app/starter-pack/kaidav.is/3n4y7zmsdui2m';
		expect(linkIn(other, feed)).toBe(feed);
		expect(linkIn(other, pack)).toBe(pack);
		expect(linkIn(other, 'https://example.com/profile/x')).toBe('https://example.com/profile/x');
		expect(linkIn(other, 'not a url')).toBe('not a url');
	});
});
