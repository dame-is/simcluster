/**
 * What to call an account in the rooms: the name it goes by, when its face
 * has been read (./faces.svelte.ts: from the Bluesky profile this browser
 * already has, or from the member's own server), and, for an account that
 * asks not to be shown to signed-out apps, only to someone signed in;
 * otherwise its handle, from the group host's member list. Until that list
 * is read its handle on the last visit stands in (./known.svelte.ts), or,
 * on a first visit, its DID cut short.
 *
 * The rooms do not look members up on Bluesky themselves: that would tell
 * Bluesky's public API who is in a members-only group.
 */

import { profiles } from '#lib/directory/profiles.svelte.ts';
import { faceFor } from './faces.svelte.ts';
import { group } from './group.svelte.ts';
import { known } from './known.svelte.ts';

export function nameOf(did: string): string {
	const name = faceFor(did)?.name;
	if (name) return name;
	const handle = profiles.get(did)?.handle ?? handleOf(did);
	if (handle && handle !== 'handle.invalid') return handle;
	return `${did.slice(0, 18)}…`;
}

/** Whether there are names to go by yet: the member list has been read, on this visit or the last. */
export const haveNames = () => group.members !== null || known.any;

/** An account's handle from the group's member list, as last read, when it has it. */
export function handleOf(did: string): string | null {
	const handle = group.members
		? group.members.find((m) => m.did === did)?.handle
		: known.handle(did);
	return handle && handle !== 'handle.invalid' ? handle : null;
}

/**
 * What the chat and the redthat room call an account: its handle, from the
 * Bluesky profile this browser already has or else the group's member list,
 * so a line says who wrote it the way a mention of them is written. Until
 * either is read, the name `nameOf` gives.
 */
export function handleName(did: string): string {
	const fresh = profiles.get(did)?.handle;
	if (fresh && fresh !== 'handle.invalid') return fresh;
	return handleOf(did) ?? nameOf(did);
}
