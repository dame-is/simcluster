/**
 * The Photos room's hold on the group's Grain pool: opened for a member
 * when they first go into the room, and closed when they sign out or stop
 * being a member. The space library loads only then.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { PhotoSpace } from './space.svelte.ts';

class Photos {
	space = $state.raw<PhotoSpace | null>(null);
	#want: string | null = null;

	/** Open the pool for a signed-in member (once), or close it for anyone else. */
	async connect(session: OAuthSession | null, member: boolean) {
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		this.space?.close();
		this.space = null;
		if (!want || !session) return;
		const { PhotoSpace } = await import('./space.svelte.ts');
		if (this.#want !== want) return;
		this.space = new PhotoSpace(session);
	}

	/** Open it again from the start: after the member allowed the room, or to try once more. */
	async reopen(session: OAuthSession | null, member: boolean) {
		this.space?.close();
		this.space = null;
		this.#want = null;
		await this.connect(session, member);
	}

	/** Close it if it's open and no longer this person's: signed out, or not a member. */
	keep(session: OAuthSession | null, member: boolean) {
		if (this.#want && (!session || !member || session.did !== this.#want))
			void this.connect(null, false);
	}
}

export const photos = new Photos();
