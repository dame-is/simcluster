/**
 * Keeps an eye on the group's queue of reports for a moderator who is signed
 * in as the group, so the list of notifications can say when there is something in it
 * (./waiting.ts, and src/lib/notifications/notifications.svelte.ts, which
 * starts it). Only a sign-in as the group can read the queue, so for a
 * moderator without one this has nothing, and a push or a Bluesky message
 * tells them (docs/push.md, "Reports").
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { MOD_METHODS } from '#lib/atproto/config.ts';
import { readSubjects } from '#lib/atproto/moderation.ts';
import { own } from '#lib/atproto/xrpc.ts';
import { waitingFrom, type Waiting } from './waiting.ts';

/** How often the queue is read while the tab is looked at, and while it isn't. */
const EVERY_MS = 5 * 60_000;
const BEHIND_MS = 15 * 60_000;

const inView = () => document.visibilityState !== 'hidden';

class WaitingReports {
	list = $state.raw<readonly Waiting[]>([]);
	/** Whether the queue has been read with this sign-in, so that an empty list means nothing is waiting. */
	known = $state(false);
	#session: OAuthSession | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#readAt = 0;
	/** Counts the reads: only what the latest one says is kept. */
	#turn = 0;

	/** Read the queue with this sign-in as the group from now on, or stop and forget it with none. */
	keep(session: OAuthSession | null) {
		if (session === this.#session) return;
		if (!this.#session) document.addEventListener('visibilitychange', this.#wake);
		this.#session = session;
		this.#turn++;
		this.list = [];
		this.known = false;
		clearTimeout(this.#timer);
		if (session) void this.read();
		else document.removeEventListener('visibilitychange', this.#wake);
	}

	/** Read it now: something in it has just been dealt with, or it is time. */
	async read() {
		const session = this.#session;
		if (!session) return;
		const turn = ++this.#turn;
		clearTimeout(this.#timer);
		this.#readAt = Date.now();
		try {
			const answer = await own(session, MOD_METHODS.querySubjects, {
				query: { status: 'open', sort: 'updated', limit: 100 }
			});
			if (turn === this.#turn) {
				this.list = waitingFrom(readSubjects(answer).subjects, this.list);
				this.known = true;
			}
		} catch (e) {
			// The back room says why when it is opened. Here it is tried again when its time comes.
			console.warn('Reports waiting', e);
		}
		if (turn === this.#turn) this.#again(inView() ? EVERY_MS : BEHIND_MS);
	}

	#again(wait: number) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.read(), wait);
	}

	#wake = () => {
		if (!inView()) return;
		const since = Date.now() - this.#readAt;
		if (since > EVERY_MS / 2) void this.read();
		else this.#again(EVERY_MS - since);
	};
}

export const waitingReports = new WaitingReports();
