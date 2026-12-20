/**
 * Where the rooms keep things: the group's rooms space on atproto
 * (src/lib/atproto/rooms.svelte.ts). The rooms only call the functions here,
 * so they never need to know how that works.
 *
 * Only members get in. Until someone has signed in and the group has said
 * they are a member, there is nothing here: nothing is read, and the rooms
 * that keep things show as locked (src/lib/atproto/access.svelte.ts).
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { account } from '#lib/atproto/account.svelte.ts';
import type { SharedRooms, SharedRoomsOptions } from '#lib/atproto/rooms.svelte.ts';
import { placeNote, type Pt } from '#lib/board/board.ts';
import { cleanText, safeUrl } from './text.ts';
import type { Db, GameId, Me, NoteColor, Stroke } from './types.ts';

/** What the rooms hold before they have been read, or when they cannot be. */
const EMPTY: Db = Object.freeze({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	experiments: [],
	scores: [],
	answers: [],
	drawings: [],
	notes: []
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
	 * The space library is loaded only then. `options` go to the rooms when
	 * they open (src/lib/atproto/rooms.svelte.ts).
	 */
	async connect(session: OAuthSession | null, member: boolean, options?: SharedRoomsOptions) {
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		this.shared?.close();
		this.shared = null;
		if (!want || !session) return;
		const { SharedRooms } = await import('#lib/atproto/rooms.svelte.ts');
		if (this.#want !== want) return;
		this.shared = new SharedRooms(session, options);
	}

	/**
	 * Whether something the member wrote is still on its way to their own
	 * server. It shows at once either way; this is for showing that it is
	 * not saved yet.
	 */
	sending(id: string | null | undefined): boolean {
		return !!id && (this.shared?.sending(id) ?? false);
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

	/* ── Whiteboard ── */

	/** Strokes, kept together as one record (src/lib/board/board.ts makes them). */
	draw(strokes: readonly Stroke[]): string | null {
		return strokes.length ? (this.#live()?.draw(strokes) ?? null) : null;
	}

	/** Take back the member's last stroke that has been written. False when there is none. */
	undoStroke(): boolean {
		return this.#live()?.unstroke() ?? false;
	}

	/** A sticky note, with its top left corner at `at` on the board. */
	addNote(raw: string, at: Pt, color: NoteColor): string | null {
		const text = cleanText(raw, NOTE_TEXT);
		if (!text) return null;
		const { x, y } = placeNote(at.x, at.y);
		return this.#live()?.addNote(text, x, y, color) ?? null;
	}

	/** Move or change a note, if it is the member's own. */
	editNote(id: string, change: { text?: string; at?: Pt; color?: NoteColor }): boolean {
		const rkey = this.#ownKey(id);
		if (!rkey) return false;
		const next: { text?: string; x?: number; y?: number; color?: NoteColor } = {};
		if (change.text !== undefined) {
			const text = cleanText(change.text, NOTE_TEXT);
			if (!text) return false;
			next.text = text;
		}
		if (change.at) Object.assign(next, placeNote(change.at.x, change.at.y));
		if (change.color) next.color = change.color;
		return this.#live()?.editNote(rkey, next) ?? false;
	}

	/** Take one of the member's own notes down. */
	removeNote(id: string) {
		const rkey = this.#ownKey(id);
		if (rkey) this.#live()?.removeNote(rkey);
	}

	/** The record key of something the member wrote, from its id (`repo/rkey`); null if it is someone else's. */
	#ownKey(id: string): string | null {
		const me = this.me;
		return me && id.startsWith(`${me.id}/`) ? id.slice(me.id.length + 1) : null;
	}
}

/** How long a sticky note's writing can be, in characters. */
export const NOTE_TEXT = 200;

export const store = new Store();
