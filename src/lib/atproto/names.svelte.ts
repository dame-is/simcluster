/**
 * What to call an account in the rooms: its handle, from the group host's
 * member list, or its DID cut short until that list is read. If this browser
 * has already read the account's Bluesky profile (the Directory reads
 * public ones), the name it goes by there is used instead, unless it asks
 * not to be shown to signed-out apps.
 *
 * The rooms do not look members up on Bluesky themselves: that would tell
 * Bluesky's public API who is in a members-only group.
 */

import { profiles, shown } from '#lib/directory/profiles.svelte.ts';
import { group } from './group.svelte.ts';

export function nameOf(did: string): string {
	const profile = profiles.get(did);
	const name = shown(profile)?.displayName?.trim();
	if (name) return name.slice(0, 64);
	const handle = profile?.handle ?? group.members?.find((m) => m.did === did)?.handle;
	if (handle && handle !== 'handle.invalid') return handle;
	return `${did.slice(0, 18)}…`;
}
