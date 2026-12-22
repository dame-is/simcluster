/**
 * For what is kept in memory for whoever is signed in, such as words they
 * haven't sent (src/lib/forum/unsent.svelte.ts): when to forget it.
 */

import { untrack } from 'svelte';
import { account } from './account.svelte.ts';

/** Call `forget` each time someone else, or nobody, is signed in. */
export function whenAccountChanges(forget: () => void) {
	let of = account.did;
	$effect.root(() => {
		$effect(() => {
			if (account.did === of) return;
			of = account.did;
			untrack(forget);
		});
	});
}
