import { describe, expect, it } from 'vitest';
import {
	ASK,
	CLIENT_GROUPS,
	CLIENTS,
	clientById,
	declaredName,
	DEFAULT_CLIENT,
	EVERY_APP,
	FEATURED,
	FEATURED_CLIENTS,
	isChoice,
	isClient,
	linkIn,
	linkInDeclared,
	profileIn,
	profileInDeclared,
	targetOf
} from './clients.ts';
import { clientFromWaypoint, type DeclaredClient } from './preferred-clients.ts';

const DID = 'did:plc:2cxgdrgtsmrbqnjkwyplmp43';

describe('the list of apps', () => {
	it('has bsky.app, and Aturi’s page last', () => {
		expect(CLIENTS.some((c) => c.id === DEFAULT_CLIENT)).toBe(true);
		expect(CLIENTS.at(-1)?.id).toBe(EVERY_APP);
		expect(CLIENT_GROUPS.at(-1)?.name).toBe('On Aturi’s page');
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

	it('writes the headings in sentence case, keeping the capitals of names', () => {
		expect(clientById(DEFAULT_CLIENT).group).toBe('Bluesky clients');
		for (const group of CLIENT_GROUPS)
			expect(group.name.slice(1)).not.toMatch(/\s(?!Bluesky|Aturi)\p{Lu}/u);
	});

	it('falls back to bsky.app for an id it does not know', () => {
		expect(clientById('nowhere').id).toBe(DEFAULT_CLIENT);
		expect(clientById(null).id).toBe(DEFAULT_CLIENT);
		expect(isClient('nowhere')).toBe(false);
		expect(isClient(DEFAULT_CLIENT)).toBe(true);
	});

	it('keeps asking each time as a choice, but not as an app', () => {
		expect(isChoice(ASK)).toBe(true);
		expect(isChoice(DEFAULT_CLIENT)).toBe(true);
		expect(isChoice('nowhere')).toBe(false);
		expect(isChoice(null)).toBe(false);
		expect(isClient(ASK)).toBe(false);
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

describe('targetOf', () => {
	it('reads a post and a profile, with the DID when the address has one', () => {
		expect(targetOf('https://bsky.app/profile/prer.at/post/3juvy5vpxv72s')).toEqual({
			kind: 'post',
			handle: 'prer.at',
			did: undefined,
			collection: 'app.bsky.feed.post',
			rkey: '3juvy5vpxv72s'
		});
		expect(targetOf(`https://bsky.app/profile/${DID}`)).toMatchObject({
			kind: 'profile',
			handle: DID,
			did: DID
		});
	});

	it('gives null for what another app could not show', () => {
		expect(
			targetOf('https://bsky.app/profile/ritchie.bsky.social/feed/simcluster-1-thinking')
		).toBe(null);
		expect(targetOf('https://bsky.app/starter-pack/kaidav.is/3n4y7zmsdui2m')).toBe(null);
		expect(targetOf('https://bsky.app/hashtag/simcluster')).toBe(null);
		expect(targetOf('https://example.com/profile/x')).toBe(null);
		expect(targetOf('not a url')).toBe(null);
	});
});

describe('declared apps', () => {
	const post = 'https://bsky.app/profile/prer.at/post/3juvy5vpxv72s';
	const blacksky = clientFromWaypoint('blacksky')!;

	it('opens a post and a profile in an app from the catalog', () => {
		expect(linkInDeclared(blacksky, post)).toBe(
			'https://blacksky.community/profile/prer.at/post/3juvy5vpxv72s'
		);
		expect(profileInDeclared(blacksky, DID)).toBe(`https://blacksky.community/profile/${DID}`);
	});

	it('opens them in an app the list has never heard of, from its own templates', () => {
		const own: DeclaredClient = {
			url: 'https://reader.example',
			templates: {
				profile: 'https://reader.example/u/{actor}',
				post: 'https://reader.example/u/{actor}/p/{rkey}'
			}
		};
		expect(linkInDeclared(own, post)).toBe('https://reader.example/u/prer.at/p/3juvy5vpxv72s');
		expect(profileInDeclared(own, DID)).toBe(`https://reader.example/u/${DID}`);
		expect(declaredName(own)).toBe('reader.example');
		expect(declaredName({ ...own, name: ' Reader ' })).toBe('Reader');
	});

	it('leaves a link on bsky.app when the declared app cannot show it', () => {
		const profilesOnly: DeclaredClient = {
			url: 'https://reader.example',
			templates: { profile: 'https://reader.example/u/{did}' }
		};
		expect(linkInDeclared(profilesOnly, post)).toBe(post);
		const pack = 'https://bsky.app/starter-pack/kaidav.is/3n4y7zmsdui2m';
		expect(linkInDeclared(blacksky, pack)).toBe(pack);
		const nothing: DeclaredClient = { url: 'https://reader.example' };
		expect(profileInDeclared(nothing, DID)).toBe(`https://bsky.app/profile/${DID}`);
	});
});
