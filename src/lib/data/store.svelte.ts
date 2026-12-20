/**
 * Where the rooms keep things: the group's rooms space on atproto
 * (src/lib/atproto/rooms.svelte.ts). The rooms only call the functions here,
 * so they never need to know how that works.
 *
 * Only members get in. Until someone has signed in and the group has said
 * they are a member, there is nothing here: no rooms are open, nothing is
 * read, and every room shows as locked (src/lib/atproto/access.svelte.ts).
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import type { SharedRooms } from '#lib/atproto/rooms.svelte.ts';
import { cleanText, safeUrl } from './text.ts';
import type { Db, GameId, Me } from './types.ts';

/** What the rooms hold before they have been read, or when they cannot be. */
const EMPTY: Db = Object.freeze({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	experiments: [],
	scores: [],
	answers: []
}) as Db;

class Store {
	/** The group's rooms, once opened for a member. */
	shared = $state.raw<SharedRooms | null>(null);

	/** Whose rooms are open: the member's DID, or null. */
	#want: string | null = null;

	/** True while the rooms are being read for the first time. */
	get loading(): boolean {
		return this.shared?.status === 'opening';
	}

	get db(): Db {
		return this.shared?.db ?? EMPTY;
	}

	/** The member writing, once the rooms are open to them. */
	get me(): Me | null {
		const did = this.shared?.did;
		return did ? { id: did, name: account.name } : null;
	}

	/**
	 * Open the rooms for a signed-in member, or close them for anyone else.
	 * The space library is loaded only then.
	 */
	async connect(session: OAuthSession | null, member: boolean) {
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		this.shared?.close();
		this.shared = null;
		if (!want || !session) return;
		const { SharedRooms } = await import('#lib/atproto/rooms.svelte.ts');
		if (this.#want !== want) return;
		this.shared = new SharedRooms(session);
	}

	/** The rooms, when they can take writing. */
	#live(): SharedRooms | null {
		const status = this.shared?.status;
		return status === 'opening' || status === 'live' || status === 'error' ? this.shared : null;
	}

	/*
	 * Each of these returns the new thing's id, or null when there was
	 * nothing to write (no text, or the rooms are not open).
	 */

	/* ── Chat ── */

	say(raw: string): string | null {
		const text = cleanText(raw, 2000);
		return text ? (this.#live()?.say(text) ?? null) : null;
	}

	/* ── Forum ── */

	startThread(rawTitle: string, rawBody: string): string | null {
		const title = cleanText(rawTitle, 140).replace(/\n/g, ' ');
		const body = cleanText(rawBody);
		return title && body ? (this.#live()?.startThread(title, body) ?? null) : null;
	}

	reply(thread: string, rawBody: string): string | null {
		const body = cleanText(rawBody);
		if (!body || !this.db.threads.some((t) => t.id === thread)) return null;
		return this.#live()?.reply(thread, body) ?? null;
	}

	/* ── Lab ── */

	addExperiment(rawTitle: string, rawAbout: string, rawUrl: string): string | null {
		const title = cleanText(rawTitle, 80).replace(/\n/g, ' ');
		const about = cleanText(rawAbout, 400);
		const url = safeUrl(rawUrl);
		return title && url ? (this.#live()?.addExperiment(title, about, url) ?? null) : null;
	}

	/** Upvote an experiment, or take the upvote back. */
	toggleVote(id: string) {
		this.#live()?.toggleVote(id);
	}

	/* ── Arcade ── */

	addScore(game: GameId, value: number): string | null {
		return Number.isFinite(value) ? (this.#live()?.addScore(game, value) ?? null) : null;
	}

	/* ── Icebreakers ── */

	answer(prompt: string, raw: string): string | null {
		const text = cleanText(raw, 600);
		return text ? (this.#live()?.answer(prompt, text) ?? null) : null;
	}
}

export const store = new Store();
