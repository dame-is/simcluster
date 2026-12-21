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
import { isOpen } from './polls.ts';
import { dayOf, rotation } from './prompts.ts';
import { MAIN, type ChannelId } from '#lib/talk/channels.ts';
import { toEmoji } from '#lib/talk/reactions.ts';
import type {
	Db,
	GameId,
	Me,
	NoteColor,
	PollMethod,
	PollResults,
	ReactionOn,
	Stroke,
	TypingMode
} from './types.ts';

/** What the rooms hold before they have been read, or when they cannot be. */
const EMPTY: Db = Object.freeze({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	experiments: [],
	scores: [],
	answers: [],
	questions: [],
	polls: [],
	comments: [],
	answerReplies: [],
	drawings: [],
	notes: [],
	reactions: []
}) as Db;

/** The rooms' code, with the space library: fetched once, and only for someone signed in. */
const loadRooms = () => import('#lib/atproto/rooms.svelte.ts');

class Store {
	/** The group's rooms, once opened for a member. */
	shared = $state.raw<SharedRooms | null>(null);

	/** Whose rooms are open: the member's DID, or null. */
	#want: string | null = null;
	/** Whether the rooms' code is on its way, for a member. */
	#fetching = $state(false);

	/**
	 * True from when someone is known to be a member until there is something
	 * whole to show them: the rooms as they are, or as they were on their
	 * last visit (`ready` in src/lib/atproto/rooms.svelte.ts).
	 */
	get loading(): boolean {
		if (!this.shared) return this.#fetching;
		const { status, ready } = this.shared;
		return !ready && (status === 'opening' || status === 'live');
	}

	/**
	 * True once the rooms have been read through on this visit: from then on, something
	 * they do not hold is not there (deleted, taken down, or older than the
	 * chat keeps), where before it may only not have been read yet.
	 */
	get settled(): boolean {
		return this.shared?.status === 'live' && this.shared.ready;
	}

	/** What the rooms hold: nothing until there is something whole to show, so they never fill up piece by piece. */
	get db(): Db {
		const shared = this.#live();
		return shared?.ready ? shared.db : EMPTY;
	}

	/** The member writing, once the rooms are open to them. */
	get me(): Me | null {
		const did = this.shared?.did;
		return did ? { id: did, name: account.name } : null;
	}

	/**
	 * Open the rooms for a signed-in member, or close them for anyone else.
	 * The space library is loaded only for someone signed in. `options` go
	 * to the rooms when they open (src/lib/atproto/rooms.svelte.ts).
	 */
	async connect(session: OAuthSession | null, member: boolean, options?: SharedRoomsOptions) {
		// Fetched as soon as someone is signed in, while the group is still saying whether they
		// are a member: then the rooms, and who is around, are not kept waiting for it too.
		// A failure is left for the import below to meet.
		if (session) loadRooms().catch(() => undefined);
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		this.shared?.close();
		this.shared = null;
		this.#fetching = want !== null;
		if (!want || !session) return;
		const { SharedRooms } = await loadRooms();
		if (this.#want !== want) return;
		this.shared = new SharedRooms(session, options);
		this.#fetching = false;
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

	/**
	 * Say something in a room's channel: the chat room's own, unless another
	 * is named. With `parent`, the id of a line in that channel, it replies
	 * to that line.
	 */
	say(raw: string, channel: ChannelId = MAIN, parent: string | null = null): string | null {
		const text = cleanText(raw, 2000);
		return text ? (this.#live()?.say(text, channel, parent) ?? null) : null;
	}

	/* ── Forum ── */

	startThread(rawTitle: string, rawBody: string): string | null {
		const title = cleanText(rawTitle, 140).replace(/\n/g, ' ');
		const body = cleanText(rawBody);
		return title && body ? (this.#live()?.startThread(title, body) ?? null) : null;
	}

	/** Reply in a thread: to the thread itself, or to the reply in it with id `parent`. */
	reply(thread: string, rawBody: string, parent: string | null = null): string | null {
		const body = cleanText(rawBody);
		if (!body || !this.db.threads.some((t) => t.id === thread)) return null;
		if (parent !== null && !this.db.replies.some((r) => r.id === parent && r.thread === thread))
			return null;
		return this.#live()?.reply(thread, body, parent) ?? null;
	}

	/* ── Reactions ── */

	/**
	 * Put an emoji on a chat line, a thread, a reply or an icebreaker answer
	 * (by its collection and id), or take it off if the member has it on
	 * already. False when it is not one emoji or the thing is not here.
	 */
	react(on: ReactionOn, id: string, raw: string): boolean {
		const emoji = toEmoji(raw);
		const db = this.db;
		const has = (list: readonly { id: string }[]) => list.some((it) => it.id === id);
		const here =
			on === 'message'
				? has(db.messages)
				: on === 'thread'
					? has(db.threads)
					: on === 'answer'
						? has(db.answers)
						: has(db.replies) || has(db.comments) || has(db.answerReplies);
		const live = this.#live();
		if (!emoji || !here || !live) return false;
		live.react(on, id, emoji);
		return true;
	}

	/** Whether the member has `emoji` on the thing. */
	reacted(on: ReactionOn, id: string, emoji: string): boolean {
		const me = this.me?.id;
		return (
			!!me &&
			this.db.reactions.some(
				(r) => r.by === me && r.on === on && r.subject === id && r.emoji === emoji
			)
		);
	}

	/* ── Polls ── */

	/**
	 * Put a poll up. Blank answers are left out, and it needs two at least.
	 * `closes` is when voting stops, or null for no end.
	 */
	startPoll(
		rawQuestion: string,
		rawOptions: readonly string[],
		results: PollResults,
		closes: number | null,
		method: PollMethod = 'single'
	): string | null {
		const question = oneLine(rawQuestion, POLL_QUESTION);
		const options = rawOptions.map((raw) => oneLine(raw, POLL_OPTION)).filter(Boolean);
		if (!question || options.length < 2 || options.length > POLL_OPTIONS) return null;
		if (closes !== null && !(closes > Date.now())) return null;
		return this.#live()?.startPoll(question, options, results, closes, method) ?? null;
	}

	/**
	 * Vote in a poll that is still open, or change the vote: one answer, or
	 * in a poll that takes several or is ranked, a list of them (in order of
	 * preference, if ranked), each once.
	 */
	vote(poll: string, picks: number | readonly number[]): string | null {
		const it = this.db.polls.find((p) => p.id === poll);
		const list = typeof picks === 'number' ? [picks] : [...picks];
		if (!it || !isOpen(it, Date.now()) || !list.length) return null;
		if (it.method === 'single' && list.length > 1) return null;
		const fits = list.every(
			(pick) => Number.isInteger(pick) && pick >= 0 && pick < it.options.length
		);
		if (!fits || new Set(list).size !== list.length) return null;
		return this.#live()?.vote(poll, list) ?? null;
	}

	/** Delete one of the member's own polls. False if it is not theirs, or the delete failed. */
	async removePoll(id: string): Promise<boolean> {
		const rkey = this.#ownKey(id);
		return rkey ? ((await this.#live()?.removePoll(rkey)) ?? false) : false;
	}

	/** Take back a vote in a poll that is still open. */
	unvote(poll: string) {
		const it = this.db.polls.find((p) => p.id === poll);
		if (it && isOpen(it, Date.now())) this.#live()?.unvote(poll);
	}

	comment(poll: string, rawBody: string): string | null {
		const body = cleanText(rawBody);
		if (!body || !this.db.polls.some((p) => p.id === poll)) return null;
		return this.#live()?.comment(poll, body) ?? null;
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

	/** Save a score. `mode` is how it was played, for Typing speed. */
	addScore(game: GameId, value: number, mode?: TypingMode): string | null {
		return Number.isFinite(value) ? (this.#live()?.addScore(game, value, mode) ?? null) : null;
	}

	/* ── Icebreakers ── */

	answer(prompt: string, raw: string): string | null {
		const text = cleanText(raw, 600);
		return text ? (this.#live()?.answer(prompt, text) ?? null) : null;
	}

	/** Reply to an icebreaker answer that is here, or (`parent`) to a reply under it. */
	replyToAnswer(answer: string, rawBody: string, parent: string | null = null): string | null {
		const body = cleanText(rawBody, ANSWER_REPLY);
		if (!body || !this.db.answers.some((a) => a.id === answer)) return null;
		if (
			parent !== null &&
			!this.db.answerReplies.some((r) => r.id === parent && r.answer === answer)
		)
			return null;
		return this.#live()?.replyToAnswer(answer, body, parent) ?? null;
	}

	/** Add a question to the rotation, unless the member already has QUESTIONS_WAITING waiting. */
	addQuestion(raw: string): string | null {
		const text = oneLine(raw, QUESTION_TEXT);
		if (!text || this.waiting(Date.now()) >= QUESTIONS_WAITING) return null;
		return this.#live()?.addQuestion(text) ?? null;
	}

	/** How many of the member's own questions have not come up yet. */
	waiting(now: number): number {
		const me = this.me;
		if (!me) return 0;
		const { waiting } = rotation(this.db.questions, dayOf(now));
		return waiting.filter((turn) => turn.prompt.by?.id === me.id).length;
	}

	/** Take back one of the member's own questions. The page offers it only until the question has come up. */
	removeQuestion(id: string) {
		const rkey = this.#ownKey(id);
		if (rkey) this.#live()?.removeQuestion(rkey);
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

/** How long a poll's question and each of its answers can be, and how many answers it can have. */
export const POLL_QUESTION = 300;
export const POLL_OPTION = 100;
export const POLL_OPTIONS = 10;

/**
 * How long a reply to an icebreaker answer can be: as long as an answer.
 * The record would take more (it is the forum's), but a longer talk is
 * the forum's to have.
 */
export const ANSWER_REPLY = 600;

/** How long an icebreaker question a member adds can be. */
export const QUESTION_TEXT = 300;

/**
 * How many questions one member can have waiting to come up. They come up
 * in the order they were added, so without a limit one member with a list
 * could fill the coming weeks. Another app could write more; this site
 * would still take them in turn.
 */
export const QUESTIONS_WAITING = 3;

/** Text that is one line: cleaned, with its line breaks made spaces. */
const oneLine = (raw: string, max: number) => cleanText(raw.replace(/\s*\n\s*/g, ' '), max);

export const store = new Store();
