/**
 * Why the rooms are the ones they are, in a sentence for the person: the
 * shared rooms for a signed-in member, and otherwise the practice rooms in
 * this browser, for a reason worth telling them.
 */

import { store } from '#lib/data/store.svelte.ts';
import { account } from './account.svelte.ts';
import { group } from './group.svelte.ts';

export type Note = {
	text: string;
	/** Whether the group page is where to go about it. */
	toGroup: boolean;
	/** Whether signing in is what would help. */
	signIn: boolean;
};

const note = (text: string, toGroup = false, signIn = false): Note => ({ text, toGroup, signIn });

/** The sentence, or null when there is nothing to say. */
export function roomsNote(): Note | null {
	const shared = store.shared;
	if (store.mode === 'shared') {
		if (shared?.status === 'error' && shared.error) return note(shared.error);
		return store.loading ? note('Opening the group’s shared rooms…') : null;
	}
	if (account.status === 'starting') return null;
	if (account.status === 'out') {
		return account.mode || account.home
			? note('Members of the group can sign in to use the shared rooms.', false, true)
			: null;
	}
	if (group.loadedFor !== account.did) return note('Checking whether you are a member…');
	if (!group.standing) {
		return note(group.error ?? 'Your place in the group could not be checked.', true);
	}
	if (!group.standing.member) {
		if (group.standing.request) return note('Your request to join the group is waiting.', true);
		if (group.invites.length) return note('You have an invitation to join the group.', true);
		return note('You are not a member of the group yet, so these rooms are for practice.', true);
	}
	if (shared?.status === 'missing') {
		return note(
			'The group has not opened shared rooms to you yet, so these rooms are for practice.',
			true
		);
	}
	if (shared?.status === 'denied' && shared.error) return note(shared.error);
	return note('Opening the group’s shared rooms…');
}
