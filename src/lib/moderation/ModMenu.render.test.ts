import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import {
	COLLECTIONS,
	GRAIN,
	MODERATE_SCOPES,
	RAINSHARE,
	REDTHAT,
	ROOMS_SPACE
} from '#lib/atproto/config.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import ModMenu from './ModMenu.svelte';

/** The "…" beside something someone wrote: who can report it, and who can have the group hide it. */

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';

/** The menu on something of `by`'s: in the rooms, or at `space` where that is given. */
function menu(collection: string, by = ADA, space?: string) {
	const props = {
		collection,
		id: `${by}/1`,
		by: { id: by, name: 'Someone' },
		what: 'this',
		...(space ? { uri: `${space}/${by}/${collection}/1` } : {})
	};
	return render(ModMenu, { props }).body;
}

const standing = (actions: string[], labelSpaces: string[] = []) => ({
	member: true,
	confirmed: true,
	roles: ['member'],
	actions,
	labelSpaces,
	request: null
});

beforeEach(() => {
	vi.spyOn(store, 'me', 'get').mockReturnValue({ id: ME, name: 'Me' });
	group.standing = standing([]);
});
afterEach(() => {
	vi.restoreAllMocks();
	group.standing = null;
	account.groupSession = null;
	account.groupScope = '';
});

const PLACES: [string, string, string | undefined][] = [
	['a line in the chat', COLLECTIONS.message, undefined],
	['a note on the whiteboard', COLLECTIONS.note, undefined],
	['a member’s icebreaker question', COLLECTIONS.question, undefined],
	['a post on redth.at', REDTHAT.collections.post, REDTHAT.space],
	['an album in Photos', GRAIN.collections.gallery, GRAIN.space],
	['a comment on an album', GRAIN.collections.comment, GRAIN.space],
	['an ask on Rainshare', RAINSHARE.collections.seed, RAINSHARE.space],
	['work turned in on Rainshare', RAINSHARE.collections.delivery, RAINSHARE.space]
];

it.each(PLACES)('lets a member report %s, and not hide it', (_, collection, space) => {
	const body = menu(collection, ADA, space);
	expect(body).toContain('Report…');
	expect(body).not.toContain('Hide for everyone');
});

it.each(PLACES)('offers Hide on %s to whoever the host lets label there', (_, c, space) => {
	const here = space ?? ROOMS_SPACE;
	group.standing = standing(['label'], [here]);
	const body = menu(c, ADA, space);
	expect(body).toContain('Report…');
	expect(body).toContain('Hide for everyone');
	const others = [ROOMS_SPACE, REDTHAT.space, GRAIN.space, RAINSHARE.space].filter(
		(one) => one !== here
	);
	group.standing = standing(['label'], others);
	expect(menu(c, ADA, space)).not.toContain('Hide for everyone');
});

it('says there is more to come where hiding means signing in as the group, or again', () => {
	const album = () => menu(GRAIN.collections.gallery, ADA, GRAIN.space);
	group.standing = standing(['label']);
	expect(album()).toContain('Hide for everyone…');
	account.groupSession = {} as typeof account.groupSession;
	expect(album()).not.toContain('Hide for everyone…');
	// Signed in as the group before the site asked for labels in Photos.
	account.groupScope = MODERATE_SCOPES.slice(0, 4).join(' ');
	expect(album()).toContain('Hide for everyone…');
	expect(menu(COLLECTIONS.message)).not.toContain('Hide for everyone…');
	account.groupScope = MODERATE_SCOPES.join(' ');
	expect(album()).not.toContain('Hide for everyone…');
});

it('has nothing to report on what someone wrote themself, or for someone signed out', () => {
	expect(menu(COLLECTIONS.message, ME)).not.toContain('button');
	vi.spyOn(store, 'me', 'get').mockReturnValue(null);
	expect(menu(COLLECTIONS.message)).not.toContain('button');
});
