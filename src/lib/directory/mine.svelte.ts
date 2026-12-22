import { account } from '#lib/atproto/account.svelte.ts';
import { loadDirectory } from './load.ts';
import type { Directory, Member } from './members.ts';

/**
 * Your own entry in the list the Directory reads, for your card in small
 * (src/lib/ui/YourCard.svelte). The account menu, the overview and the
 * group's page each show that card, and this finds the entry once for all of
 * them. It is asked for the first time one of them is on the screen, so that
 * no page has to load the Directory for it.
 */

type Found = { did: string; directory: Directory | null; member: Member | null };

class Mine {
	/** `member` is null for someone the list does not hold, and `directory` when it could not be read. */
	#found = $state.raw<Found>();

	/**
	 * Find the entry of whoever is signed in. Once found it is kept. A list
	 * that could not be read is asked for again the next time.
	 */
	look() {
		const did = account.did;
		if (!did || (this.#found?.did === did && this.#found.directory)) return;
		void loadDirectory()
			.then(
				(directory) => ({
					directory,
					member: directory.members.find((m) => m.did === did) ?? null
				}),
				() => ({ directory: null, member: null })
			)
			.then((found) => {
				if (account.did === did) this.#found = { did, ...found };
			});
	}

	/**
	 * Your entry, with the list it is in: undefined until it is known whether
	 * you are in the list, and null when you are not, or it could not be read.
	 */
	get card(): { directory: Directory; member: Member } | null | undefined {
		const did = account.did;
		const found = this.#found;
		if (!did || found?.did !== did) return undefined;
		return found.directory && found.member
			? { directory: found.directory, member: found.member }
			: null;
	}
}

export const mine = new Mine();
