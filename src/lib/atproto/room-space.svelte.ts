/**
 * A room's hold on a space of its own: opened for a member when they first
 * go into the room, and closed when they sign out or stop being a member.
 * The Photos, redth.at and Rainshare rooms each have one, and the code for
 * the space is fetched only when it is opened.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { untilLoaded } from './until-loaded.ts';

export class RoomSpace<Space extends { close(): void }> {
	space = $state.raw<Space | null>(null);
	#load: () => Promise<new (session: OAuthSession) => Space>;
	/** Whose space is open, or being opened: the member's DID, or null. */
	#want: string | null = null;
	/** Goes up each time that changes, so code that arrives for someone who has gone is not used, though they may be back. */
	#turn = 0;

	/** `load` fetches the class and does not make one: a space starts reading as it is made, so it has to be wanted still. */
	constructor(load: () => Promise<new (session: OAuthSession) => Space>) {
		this.#load = load;
	}

	/** Open the space for a signed-in member (once), or close it for anyone else. */
	async connect(session: OAuthSession | null, member: boolean) {
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		const turn = ++this.#turn;
		this.space?.close();
		this.space = null;
		if (!want || !session) return;
		const Space = await untilLoaded(this.#load, () => turn === this.#turn);
		if (Space) this.space = new Space(session);
	}

	/** Close it if it's open and no longer this person's: signed out, or not a member. */
	keep(session: OAuthSession | null, member: boolean) {
		if (this.#want && (!session || !member || session.did !== this.#want))
			void this.connect(null, false);
	}
}
