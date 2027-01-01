/**
 * Who gets in. The rooms that keep what people write are the group's, so
 * they show as locked (src/lib/ui/Locked.svelte) until this person is signed
 * in and the group's host says they are a member. The rest are open to
 * everyone (OPEN_ROOMS in src/lib/rooms.ts).
 *
 * This is what the page shows, not what keeps the rooms private: the group's
 * host does that, by letting nobody but members read the rooms space.
 */

import { store } from '#lib/data/store.svelte.ts';
import { OPEN_ROOMS, ROOMS, UNDER_CONSTRUCTION, type Room, type Subroom } from '#lib/rooms.ts';
import { account } from './account.svelte.ts';
import { group } from './group.svelte.ts';

export type Access =
	/** Still finding out: someone is on their way back from signing in, or the group is being asked. */
	| { kind: 'checking'; text: string }
	| { kind: 'out' }
	/** Signed in, and not a member (yet): the group page is where to join. */
	| { kind: 'outsider' }
	/** Signed in, but the group could not be asked. */
	| { kind: 'unknown'; error: string }
	| { kind: 'member' };

export type Gate =
	| Access
	/** A member, and there is nothing whole to show yet: the rooms are being read, or who is in them is. */
	| { kind: 'opening' }
	/** A member, but the group has not made its rooms space (or not let them in it). */
	| { kind: 'closed' }
	/** A member, but this sign-in may not use the rooms space: signing in again fixes it. */
	| { kind: 'denied'; error: string }
	/** A member, but the room is still being built, and only the group's admins go in for now. */
	| { kind: 'building' }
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

/** Whether this person holds the admin role in the group, as its host says. */
export const isAdmin = () => !!group.standing?.roles?.includes('admin');

/** Whether a room, or the page of it that `sub` is, is listed as still being built. */
export const unfinished = (room: Room, sub?: Subroom) =>
	UNDER_CONSTRUCTION.has(room.id) || (!!sub && UNDER_CONSTRUCTION.has(sub.id));

/**
 * Whether a room is still being built (UNDER_CONSTRUCTION) and so shut to
 * this member, or the page of it that `sub` is. For someone who isn't a
 * member it says no: they are shut out of it as out of any members' room.
 */
export const building = (room: Room, sub?: Subroom) =>
	unfinished(room, sub) && access().kind === 'member' && !isAdmin();

/** Whether a room inside another is still being built, and so shut to this member: what its door says. */
export const doorBuilding = (sub: Subroom) =>
	UNDER_CONSTRUCTION.has(sub.id) && access().kind === 'member' && !isAdmin();

export const openToAll = (room: Room) => !room.keeps && OPEN_ROOMS.has(room.id);

/**
 * Which rooms are open and which are not, in a sentence for a visitor. It
 * says "group" after the name, because the group is called what the scene is,
 * and being in one is not being in the other.
 */
export function whoGetsIn(groupName: string): string {
	const open = ROOMS.filter(openToAll).map((room) => room.name);
	if (!open.length) return `Every room here is for members of the ${groupName} group.`;
	const names = new Intl.ListFormat('en', { type: 'conjunction' }).format(open);
	return `${names} ${open.length > 1 ? 'are' : 'is'} open to anyone. The other rooms are for members of the ${groupName} group.`;
}

/** Whether this person may go into a room, or the page of it that `sub` is, and if not, why not. */
export function gate(room: Room, sub?: Subroom): Gate {
	if (openToAll(room)) return { kind: 'open' };
	const now = access();
	if (now.kind !== 'member') return now;
	if (building(room, sub)) return { kind: 'building' };
	if (!room.keeps) return { kind: 'open' };
	const shared = store.shared;
	switch (shared?.status) {
		case 'opening':
		case 'live':
		case 'error':
			// From what this browser kept of the last visit, they can open before they have been read again,
			// and on a first visit the chat can open before a room that needs all of a long list.
			return { kind: shared.readyFor(room.id) ? 'open' : 'opening' };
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

/**
 * Whether a room shows as locked. One still being built is locked to a member
 * who isn't an admin, and `building` says so, for its own mark.
 */
export const locked = (room: Room) =>
	!openToAll(room) && (access().kind !== 'member' || building(room));
