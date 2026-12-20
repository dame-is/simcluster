import { resolve } from '$app/paths';
import { loadDirectory } from '#lib/directory/load.ts';
import type { Directory, Member } from '#lib/directory/members.ts';
import { profileLink } from './format.ts';

/**
 * The Directory's accounts by DID, so the Landmarks can send someone to a
 * person's page here when the Directory has one, and to Bluesky when not.
 */
export type Members = Map<string, Member>;

let pending: Promise<Members> | undefined;

export function loadMembers(): Promise<Members> {
	if (!pending) {
		pending = loadDirectory().then(
			(directory: Directory) => new Map(directory.members.map((m) => [m.did, m]))
		);
		pending.catch(() => (pending = undefined));
	}
	return pending;
}

/** Where a name goes: the account's page in the Directory, or its Bluesky profile. */
export function personLink(members: Members | undefined, did: string): string {
	const member = members?.get(did);
	return member ? resolve('/directory/[account]', { account: member.slug }) : profileLink(did);
}
