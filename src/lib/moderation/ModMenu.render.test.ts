import { render } from 'svelte/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COLLECTIONS, GRAIN, RAINSHARE, REDTHAT } from '#lib/atproto/config.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import ModMenu from './ModMenu.svelte';

/** The "…" beside something someone wrote: who can report it, and where the group can hide it. */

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

const standing = (actions: string[]) => ({
	member: true,
	confirmed: true,
	roles: ['member'],
	actions,
	labelSpaces: [],
	request: null
});

beforeEach(() => {
	vi.spyOn(store, 'me', 'get').mockReturnValue({ id: ME, name: 'Me' });
	group.standing = standing([]);
});
afterEach(() => {
	vi.restoreAllMocks();
	group.standing = null;
});

const PLACES: [string, string, string | undefined, boolean][] = [
	['a line in the chat', COLLECTIONS.message, undefined, true],
	['a note on the whiteboard', COLLECTIONS.note, undefined, true],
	['a member’s icebreaker question', COLLECTIONS.question, undefined, true],
	['a post on redth.at', REDTHAT.collections.post, REDTHAT.space, true],
	['an album in Photos', GRAIN.collections.gallery, GRAIN.space, false],
	['an ask on Rainshare', RAINSHARE.collections.seed, RAINSHARE.space, false]
];

it.each(PLACES)('lets a member report %s, and not hide it', (_, collection, space) => {
	const body = menu(collection, ADA, space);
	expect(body).toContain('Report…');
	expect(body).not.toContain('Hide for everyone');
});

it.each(PLACES)('offers whoever moderates Hide on %s only where it works', (_, c, space, hides) => {
	group.standing = standing(['label']);
	const body = menu(c, ADA, space);
	expect(body).toContain('Report…');
	expect(body.includes('Hide for everyone')).toBe(hides);
});

it('has nothing to report on what someone wrote themself, or for someone signed out', () => {
	expect(menu(COLLECTIONS.message, ME)).not.toContain('button');
	vi.spyOn(store, 'me', 'get').mockReturnValue(null);
	expect(menu(COLLECTIONS.message)).not.toContain('button');
});
