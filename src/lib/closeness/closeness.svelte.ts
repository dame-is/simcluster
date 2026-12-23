/**
 * The signed-in person's own scores from the labeler, for closeness.ts to
 * read, and for Closeness.svelte (the Group page) and Newcomer.svelte (the
 * screen after signing in) to show.
 *
 * They are asked for through the person's own server, signed as them, and
 * only once they have allowed it there (SCORE_SCOPES in
 * src/lib/atproto/config.ts). The question names nobody but them. The answer
 * is held for the visit and never kept in the browser or written anywhere.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import { LABELER_AUDIENCE, SCORES_METHOD } from '#lib/atproto/config.ts';
import { missingScope, own, XrpcError } from '#lib/atproto/xrpc.ts';
import type { Tier } from '#lib/directory/members.ts';
import { closenessFrom, tierOf, type Closeness } from './closeness.ts';
import { distanceOf } from './rings.ts';

const TIMEOUT_MS = 15_000;
/** How long to wait for what the sign-in was granted to be read, while it isn't known (src/lib/labels does the same). */
const SETTLE_MS = 1500;

/** `off`: signed out, or not allowed. `error`: it was asked and there was no answer to read. */
export type ClosenessStatus = 'off' | 'reading' | 'read' | 'error';

class Scores {
	/** What the labeler said; null until it has. */
	closeness = $state.raw<Closeness | null>(null);
	status = $state<ClosenessStatus>('off');

	#session: OAuthSession | null = null;
	/** Counts who is signed in and whether it is allowed, so an answer for someone before lands nowhere. */
	#gen = 0;

	/**
	 * The label the signed-in person's scores give them: newer than the
	 * Directory's saved list, for someone who came by one since. Null for
	 * neither, and until the scores are in.
	 */
	get tier(): Tier | null {
		const theirs = !!this.closeness && this.#session?.did === account.did;
		return theirs ? tierOf(this.closeness!) : null;
	}

	/** Whether there is a place to draw them in, or may be once the answer is in. */
	get placing() {
		if (account.readingScores === 'no' || this.status === 'error') return false;
		return !this.closeness || distanceOf(this.closeness) !== null;
	}

	/** Ask for whoever is signed in, when `allowed`. Called when either changes, and asks once for each. */
	keep(session: OAuthSession | null, allowed: boolean) {
		const next = allowed ? session : null;
		if (next === this.#session) return;
		this.#gen++;
		this.#session = next;
		this.closeness = null;
		this.status = 'off';
		if (next) void this.#read();
	}

	/** Ask again, after an answer that didn't come. */
	again() {
		if (this.status === 'error') void this.#read();
	}

	async #read() {
		const session = this.#session;
		const gen = this.#gen;
		if (!session) return;
		this.status = 'reading';
		try {
			if (account.readingScores === 'unknown') {
				await new Promise((done) => setTimeout(done, SETTLE_MS));
				// Not allowed, it turned out: `keep` has been told, and has moved on.
				if (gen !== this.#gen) return;
			}
			const answer = await own<unknown>(session, SCORES_METHOD, {
				query: { dids: session.did },
				proxy: LABELER_AUDIENCE,
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
			if (gen !== this.#gen) return;
			this.closeness = closenessFrom(answer, session.did);
			this.status = this.closeness ? 'read' : 'error';
			if (!this.closeness) console.warn('Scores: an answer in another shape');
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Scores', e);
			this.status = 'error';
			// Not allowed after all: the card now says so, and offers to allow it.
			if (e instanceof XrpcError && missingScope(e.error)) account.cannotReadScores();
		}
	}
}

export const scores = new Scores();
