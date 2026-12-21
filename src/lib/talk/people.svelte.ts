/**
 * Who can be mentioned in the chat and the forum, from the group's member
 * list (src/lib/atproto/group.svelte.ts), which a member's browser reads
 * anyway. ./mentions.ts says why it is that list and not Bluesky's search.
 */

import { group } from '#lib/atproto/group.svelte.ts';
import { nameOf } from '#lib/atproto/names.svelte.ts';
import { membersByHandle, usableHandle, type Mentionable } from './mentions.ts';

class People {
	/** Each member's handle, in lower case, to their DID: whose mentions are marked. */
	byHandle = $derived(membersByHandle(group.members));

	/** Everyone who can be mentioned, with the name they go by as far as the site knows it. */
	all = $derived<Mentionable[]>(
		(group.members ?? []).flatMap(({ did, handle }) =>
			usableHandle(handle) ? [{ did, handle: handle.toLowerCase(), name: nameOf(did) }] : []
		)
	);
}

export const people = new People();
