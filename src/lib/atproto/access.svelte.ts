/**
 * Who gets in. The rooms that keep what people write are the group's, so
 * for those the site asks two things: is this person signed in, and is the
 * group's host saying they are a member? Until both are yes, those rooms
 * show as locked, with what would open them (src/lib/ui/Locked.svelte).
 * The Map and the Directory are open to everyone (OPEN_ROOMS in
 * src/lib/rooms.ts).
 *
 * This is what the page shows, not what keeps the rooms private: the group's
 * host does that, by letting nobody but members read the rooms space.
 */

import { store } from '#lib/data/store.svelte.ts';
import { OPEN_ROOMS, ROOMS, type Room } from '#lib/rooms.ts';
import { account } from './account.svelte.ts';
import { group } from './group.svelte.ts';

export type Access =
	/** Still finding out: the sign-in is being picked up, or the group asked. */
	| { kind: 'checking'; text: string }
	/** Not signed in. */
	| { kind: 'out' }
	/** Signed in, and not a member (yet): the group page is where to join. */
	| { kind: 'outsider' }
	/** Signed in, but the group could not be asked. */
	| { kind: 'unknown'; error: string }
	| { kind: 'member' };

export type Gate =
	| Access
	/** A member, and the rooms are being read for the first time. */
	| { kind: 'opening' }
	/** A member, but the group has not made its rooms space (or not let them in it). */
	| { kind: 'closed' }
	/** A member, but this sign-in may not use the rooms space: signing in again fixes it. */
	| { kind: 'denied'; error: string }
	| { kind: 'open' };

/** Where this person stands with the group, as far as the page knows. */
export function access(): Access {
	if (account.status === 'starting') {
		return { kind: 'checking', text: 'Checking whether you are signed in…' };
	}
	if (account.status === 'out') return { kind: 'out' };
	if (group.loadedFor !== account.did) {
		return { kind: 'checking', text: 'Checking whether you are a member…' };
	}
	if (!group.standing) {
		return {
			kind: 'unknown',
			error: group.error ?? 'Your place in the group could not be checked.'
		};
	}
	return group.standing.member ? { kind: 'member' } : { kind: 'outsider' };
}

/** Whether a room is open to everyone, signed in or not. */
export const openToAll = (room: Room) => !room.keeps && OPEN_ROOMS.has(room.id);

/**
 * Which rooms are open and which are not, in a sentence, for telling a
 * visitor what they can go into: "Feed, Map, Directory and Landmarks are
 * open to anyone. The other rooms are for members of simcluster."
 */
export function whoGetsIn(groupName: string): string {
	const open = ROOMS.filter(openToAll).map((room) => room.name);
	if (!open.length) return `Every room here is for members of ${groupName}.`;
	const names = new Intl.ListFormat('en', { type: 'conjunction' }).format(open);
	return `${names} ${open.length > 1 ? 'are' : 'is'} open to anyone. The other rooms are for members of ${groupName}.`;
}

/** Whether this person may go into a room, and if not, why not. */
export function gate(room: Room): Gate {
	if (openToAll(room)) return { kind: 'open' };
	const now = access();
	if (now.kind !== 'member' || !room.keeps) return now.kind === 'member' ? { kind: 'open' } : now;
	const shared = store.shared;
	switch (shared?.status) {
		case 'live':
		case 'error':
			return { kind: 'open' };
		case 'missing':
			return { kind: 'closed' };
		case 'denied':
			return {
				kind: 'denied',
				error: shared.error ?? 'Your sign-in does not allow using the rooms yet.'
			};
		default:
			return { kind: 'opening' };
	}
}

/** Whether a room shows as locked: on the home page, in the lists of places, on the card of a picked room. */
export const locked = (room: Room) => !openToAll(room) && access().kind !== 'member';
