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
import { GROUP } from '#lib/atproto/config.ts';
import type {
	LocalPicture,
	Said,
	SharedRooms,
	SharedRoomsOptions
} from '#lib/atproto/rooms.svelte.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import { untilLoaded } from '#lib/atproto/until-loaded.ts';
import { placeNote, type Pt } from '#lib/board/board.ts';
import type { TapeBody } from '#lib/create/record.ts';
import { cleanText } from './text.ts';
import { isOpen } from './polls.ts';
import { dayOf, rotation } from './prompts.ts';
import { MAIN, type ChannelId } from '#lib/talk/channels.ts';
import { lineOverBy, overBy } from '#lib/talk/length.ts';
import { toEmoji } from '#lib/talk/reactions.ts';
import {
	LINE_PICTURES,
	type Db,
	type GameId,
	type Me,
	type NoteColor,
	type PollMethod,
	type PollResults,
	type ReactionOn,
	type Stroke,
	type TypingMode
} from './types.ts';

/** What the rooms hold before they have been read, or when they cannot be. */
const EMPTY: Db = Object.freeze({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	scores: [],
	answers: [],
	questions: [],
	polls: [],
	comments: [],
	answerReplies: [],
	drawings: [],
	notes: [],
	tapes: [],
	reactions: []
}) as Db;

/** The rooms' code, with the space library: fetched once, and only for someone signed in. */
const loadRooms = () => import('#lib/atproto/rooms.svelte.ts');

class Store {
	shared = $state.raw<SharedRooms | null>(null);

	#want: string | null = null;
	/** Goes up each time that changes, so code that arrives for someone who has gone is not used, though they may be back. */
	#turn = 0;
	#fetching = $state(false);

	/**
	 * True from when someone is known to be a member until there is something
	 * whole to show them (`ready` in src/lib/atproto/rooms.svelte.ts).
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
	/**
	 * Fetch the rooms' code ahead: this browser has someone signed in, whose sign-in is still
	 * being picked up, and a member's rooms are then not kept waiting for the code as well.
	 */
	expect() {
		loadRooms()
			// Where the group's host is: the first thing the rooms ask for, before they can ask it anything.
			.then(() => serverOf(GROUP.did))
			.catch(() => undefined);
	}

	async connect(session: OAuthSession | null, member: boolean, options?: SharedRoomsOptions) {
		// Fetched as soon as someone is signed in, while the group is still saying whether they
		// are a member: then the rooms, and who is around, are not kept waiting for it too.
		// A failure is left for the import below to meet, which tries again.
		if (session) this.expect();
		const want = session && member ? session.did : null;
		if (want === this.#want) return;
		this.#want = want;
		const turn = ++this.#turn;
		this.shared?.close();
		this.shared = null;
		this.#fetching = want !== null;
		if (!want || !session) return;
		const rooms = await untilLoaded(loadRooms, () => turn === this.#turn);
		if (!rooms) return;
		this.shared = new rooms.SharedRooms(session, options);
		this.#fetching = false;
	}

	/**
	 * Whether something the member wrote is still on its way to their own
	 * server. It shows at once either way.
	 */
	sending(id: string | null | undefined): boolean {
		return !!id && (this.shared?.sending(id) ?? false);
	}

	/**
	 * What to do if something the member has just written is refused by their
	 * server: a form puts back the words it let go of.
	 */
	ifRefused(id: string, back: () => void) {
		this.shared?.ifRefused(id, back);
	}

	/** The rooms, when they can take writing. */
	#live(): SharedRooms | null {
		const status = this.shared?.status;
		return status === 'opening' || status === 'live' || status === 'error' ? this.shared : null;
	}

	/*
	 * Each of these returns the new thing's id, or null when there was
	 * nothing to write (no text, or the rooms are not open). A line of chat or
	 * a reply that is too long gets null too, since its box says by how much.
	 */

	/* ── Chat ── */

	/**
	 * Say something in a room's channel, or with `parent`, the id of a line in
	 * that channel, reply to that line.
	 */
	say(raw: string, channel: ChannelId = MAIN, parent: string | null = null): string | null {
		const text = cleanText(raw, Infinity);
		if (!text || lineOverBy(text)) return null;
		return this.#live()?.say(text, channel, parent) ?? null;
	}

	/**
	 * Say something with pictures, which are uploaded first, so this answers
	 * once they are up: with the new line's id, or with why it wasn't said.
	 * The words can be left out, since the pictures are a line by themselves.
	 * `refused` is called if the member's server then won't keep the line, so
	 * the box can take the pictures back.
	 */
	async sayWith(
		raw: string,
		channel: ChannelId,
		parent: string | null,
		pictures: readonly LocalPicture[],
		warnings: readonly string[],
		refused?: () => void
	): Promise<Said> {
		const text = cleanText(raw, Infinity);
		const live = this.#live();
		if (!live) return { problem: 'The rooms are not open just now.' };
		if (!pictures.length || pictures.length > LINE_PICTURES || lineOverBy(text))
			return { problem: `A line takes up to ${LINE_PICTURES} pictures.` };
		return live.sayWith(text, channel, parent, pictures, warnings, refused);
	}

	/** Take back one of the member's own lines of chat, with its pictures. */
	removeLine(id: string) {
		const rkey = this.#ownKey(id);
		if (rkey) this.#live()?.removeLine(rkey);
	}

	/* ── Reactions ── */

	/**
	 * Put an emoji on something, or take it off if the member has it on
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

	unvote(poll: string) {
		const it = this.db.polls.find((p) => p.id === poll);
		if (it && isOpen(it, Date.now())) this.#live()?.unvote(poll);
	}

	comment(poll: string, rawBody: string): string | null {
		const body = cleanText(rawBody);
		if (!body || !this.db.polls.some((p) => p.id === poll)) return null;
		return this.#live()?.comment(poll, body) ?? null;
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

	replyToAnswer(answer: string, rawBody: string, parent: string | null = null): string | null {
		const body = cleanText(rawBody, Infinity);
		if (!body || overBy(body, ANSWER_REPLY)) return null;
		if (!this.db.answers.some((a) => a.id === answer)) return null;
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

	removeNote(id: string) {
		const rkey = this.#ownKey(id);
		if (rkey) this.#live()?.removeNote(rkey);
	}

	/**
	 * Put a tape from the music board on the group's shelf, as its record's
	 * body (src/lib/create/record.ts). `from` is the id of the tape there it
	 * was made from, if it was. Gives the id it has on the shelf, or null
	 * when nobody is signed in as a member. src/lib/create/group.ts decides
	 * whether a tape is put up or the one it was put up as is changed.
	 */
	putTape(body: TapeBody, from: string | null): string | null {
		return this.#live()?.putTape(body, from) ?? null;
	}

	/** Change the music of one of the member's own tapes on the shelf. False when it is not theirs. */
	changeTape(id: string, body: TapeBody): boolean {
		const rkey = this.#ownKey(id);
		return rkey ? (this.#live()?.changeTape(rkey, body) ?? false) : false;
	}

	/** Take one of the member's own tapes down from the group's shelf. */
	removeTape(id: string) {
		const rkey = this.#ownKey(id);
		if (rkey) this.#live()?.removeTape(rkey);
	}

	/** The record key of something the member wrote, from its id (`repo/rkey`); null if it is someone else's. */
	#ownKey(id: string): string | null {
		const me = this.me;
		return me && id.startsWith(`${me.id}/`) ? id.slice(me.id.length + 1) : null;
	}
}

/** How long what is written in the rooms can be, in characters. */
export const NOTE_TEXT = 200;

export const POLL_QUESTION = 300;
export const POLL_OPTION = 100;
export const POLL_OPTIONS = 10;

/** As long as an answer. The record would take more, but a longer talk is redth.at's to have. */
export const ANSWER_REPLY = 600;

export const QUESTION_TEXT = 300;

/**
 * How many questions one member can have waiting to come up. They come up
 * in the order they were added, so without a limit one member with a list
 * could fill the coming weeks.
 */
export const QUESTIONS_WAITING = 3;

const oneLine = (raw: string, max: number) => cleanText(raw.replace(/\s*\n\s*/g, ' '), max);

export const store = new Store();
