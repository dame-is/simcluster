import { beforeEach, describe, expect, it, vi } from 'vitest';
import { roomById, subroomById, UNDER_CONSTRUCTION, type Room } from '#lib/rooms.ts';

// Stand-ins for who is signed in, what the group said, and how the rooms are doing.
const fake = vi.hoisted(() => ({
	account: { status: 'starting' as 'starting' | 'out' | 'in', did: null as string | null },
	group: {
		loadedFor: null as string | null,
		standing: null as { member: boolean; roles?: string[] } | null,
		error: null as string | null
	},
	store: { shared: null as object | null }
}));

vi.mock('./account.svelte.ts', () => ({ account: fake.account }));
// What is still being built, whichever the site lists at the time: Photos, a members' room,
// stands in for a room, and Music, in Create, for a page of one.
vi.mock('#lib/rooms.ts', async (actual) => ({
	...(await actual<typeof import('#lib/rooms.ts')>()),
	UNDER_CONSTRUCTION: new Set(['photos', 'music'])
}));
vi.mock('./group.svelte.ts', () => ({ group: fake.group }));
vi.mock('#lib/data/store.svelte.ts', () => ({ store: fake.store }));

const { access, building, doorBuilding, gate, isAdmin, locked, unfinished } =
	await import('./access.svelte.ts');

const room = (id: string) => roomById(id) as Room;
/** The rooms, ready or not, with any that still wait for more of their own lists. */
const rooms = (status: string, ready: boolean, error: string | null = null, waiting = ['']) => ({
	status,
	error,
	readyFor: (id: string) => ready && !waiting.includes(id)
});
/** The rooms listed as being built, less the pages of rooms that are. */
const UNBUILT = [...UNDER_CONSTRUCTION].filter((id) => roomById(id));
const ME = 'did:plc:me';

function signedIn(member: boolean | null, roles: string[] = []) {
	fake.account.status = 'in';
	fake.account.did = ME;
	fake.group.loadedFor = ME;
	fake.group.standing = member === null ? null : { member, roles };
}

beforeEach(() => {
	fake.account.status = 'starting';
	fake.account.did = null;
	fake.group.loadedFor = null;
	fake.group.standing = null;
	fake.group.error = null;
	fake.store.shared = null;
});

describe('access', () => {
	it('is checking while the sign-in is picked up, then while the group is asked', () => {
		expect(access().kind).toBe('checking');
		fake.account.status = 'in';
		fake.account.did = ME;
		expect(access().kind).toBe('checking');
	});

	it('is out when nobody is signed in', () => {
		fake.account.status = 'out';
		expect(access().kind).toBe('out');
	});

	it('tells a member from someone who is not, and says when it could not ask', () => {
		signedIn(true);
		expect(access().kind).toBe('member');
		signedIn(false);
		expect(access().kind).toBe('outsider');
		signedIn(null);
		fake.group.error = 'The group host could not be reached.';
		expect(access()).toEqual({ kind: 'unknown', error: 'The group host could not be reached.' });
	});
});

describe('gate', () => {
	it('keeps the kept rooms shut to someone signed out, and to someone not in the group', () => {
		fake.account.status = 'out';
		for (const id of ['chat', 'polls', 'arcade', 'icebreakers', 'whiteboard']) {
			expect(gate(room(id)).kind, id).toBe('out');
			expect(locked(room(id)), id).toBe(true);
		}
		signedIn(false);
		expect(gate(room('chat')).kind).toBe('outsider');
		expect(locked(room('chat'))).toBe(true);
	});

	it('lets anyone into the Feed, the Map and the Directory, signed in or not', () => {
		for (const setUp of [() => (fake.account.status = 'out'), () => signedIn(false)]) {
			setUp();
			for (const id of ['feed', 'map', 'directory']) {
				expect(gate(room(id)).kind, id).toBe('open');
				expect(locked(room(id)), id).toBe(false);
			}
		}
	});

	it('lets a member into the rooms that read public data at once', () => {
		signedIn(true);
		expect(gate(room('feed')).kind).toBe('open');
		expect(gate(room('map')).kind).toBe('open');
		expect(gate(room('directory')).kind).toBe('open');
		expect(locked(room('chat'))).toBe(false);
	});

	it('lets a member into the kept rooms once the rooms space is open to them', () => {
		signedIn(true);
		expect(gate(room('chat')).kind).toBe('opening');
		fake.store.shared = rooms('opening', false);
		expect(gate(room('chat')).kind).toBe('opening');
		// Read, but not known yet of everyone in them whether they are hidden from this member.
		fake.store.shared = rooms('live', false);
		expect(gate(room('chat')).kind).toBe('opening');
		fake.store.shared = rooms('live', true);
		expect(gate(room('polls')).kind).toBe('open');
		// A room that has closed is for whoever it was for.
		expect(gate(room('forum')).kind).toBe('open');
		// A failed read after the first still shows the room, with the error above it.
		fake.store.shared = rooms('error', true, 'Trying again.');
		expect(gate(room('polls')).kind).toBe('open');
	});

	it('opens a room as it was on the last visit, before it has been read again', () => {
		signedIn(true);
		fake.store.shared = rooms('opening', true);
		expect(gate(room('chat')).kind).toBe('open');
	});

	it('opens the chat before a room that still waits for all of a long list', () => {
		signedIn(true);
		fake.store.shared = rooms('opening', true, null, ['arcade']);
		expect(gate(room('chat')).kind).toBe('open');
		expect(gate(room('arcade')).kind).toBe('opening');
	});

	it('says when the group has no rooms space, or the sign-in may not use it', () => {
		signedIn(true);
		fake.store.shared = { status: 'missing', error: null };
		expect(gate(room('polls')).kind).toBe('closed');
		fake.store.shared = { status: 'denied', error: 'Sign in again to grant it.' };
		expect(gate(room('polls'))).toEqual({ kind: 'denied', error: 'Sign in again to grant it.' });
	});
});

describe('a room under construction', () => {
	it('is shut to a member who is not an admin, with its own reason', () => {
		signedIn(true, ['member', 'group-a']);
		expect(isAdmin()).toBe(false);
		expect(UNBUILT).toEqual(['photos']);
		for (const id of UNBUILT) {
			expect(gate(room(id)), id).toEqual({ kind: 'building' });
			expect(building(room(id)), id).toBe(true);
			expect(locked(room(id)), id).toBe(true);
		}
		// The rooms that are finished are as they were.
		for (const id of ['rainshare', 'redthat']) {
			expect(gate(room(id)).kind, id).toBe('open');
			expect(locked(room(id)), id).toBe(false);
		}
	});

	it('lets an admin in', () => {
		signedIn(true, ['admin']);
		expect(isAdmin()).toBe(true);
		for (const id of UNBUILT) {
			expect(gate(room(id)).kind, id).toBe('open');
			expect(building(room(id)), id).toBe(false);
			expect(locked(room(id)), id).toBe(false);
		}
	});

	it('is shut to anyone else as any members’ room is, without saying it is being built', () => {
		fake.account.status = 'out';
		expect(gate(room('photos')).kind).toBe('out');
		expect(building(room('photos'))).toBe(false);
		expect(locked(room('photos'))).toBe(true);
		signedIn(false, ['admin']);
		expect(gate(room('photos')).kind).toBe('outsider');
		expect(building(room('photos'))).toBe(false);
	});
});

describe('a page of a room under construction', () => {
	// Create, whose id is the Whiteboard's (src/lib/rooms.ts), and the two things in it.
	const create = room('whiteboard');
	const music = subroomById('music');
	const board = subroomById('board');

	it('is shut to a member who is not an admin, and leaves the room that holds it open', () => {
		signedIn(true, ['member']);
		expect(unfinished(create, music)).toBe(true);
		expect(unfinished(create)).toBe(false);
		expect(gate(create, music)).toEqual({ kind: 'building' });
		expect(building(create, music)).toBe(true);
		expect(doorBuilding(music)).toBe(true);
		// Create itself, and the Whiteboard inside it, are as open as they were: once the rooms are read.
		expect(gate(create).kind).toBe('opening');
		fake.store.shared = rooms('live', true);
		expect(gate(create, music)).toEqual({ kind: 'building' });
		expect(gate(create).kind).toBe('open');
		expect(building(create)).toBe(false);
		expect(locked(create)).toBe(false);
		expect(gate(create, board).kind).toBe('open');
		expect(building(create, board)).toBe(false);
		expect(doorBuilding(board)).toBe(false);
	});

	it('lets an admin in', () => {
		signedIn(true, ['admin']);
		fake.store.shared = rooms('live', true);
		expect(gate(create, music).kind).toBe('open');
		expect(building(create, music)).toBe(false);
		expect(doorBuilding(music)).toBe(false);
	});

	it('is shut to anyone else as the room is, without saying it is being built', () => {
		fake.account.status = 'out';
		expect(gate(create, music).kind).toBe('out');
		expect(building(create, music)).toBe(false);
		expect(doorBuilding(music)).toBe(false);
		signedIn(false);
		expect(gate(create, music).kind).toBe('outsider');
	});
});
