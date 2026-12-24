/**
 * Between the rooms space and the rooms: what the records written there look
 * like, and how they become the plain data the rooms show
 * (src/lib/data/types.ts). Nothing here makes a request.
 *
 * Every member writes into their own repo in the space, and anyone in it can
 * write anything, so every record read is checked against its lexicon before
 * it is shown. What the group itself labels `!takedown` or `!hide` is left
 * out. docs/atproto.md has what each kind of record means.
 *
 * A line of chat can carry pictures, and content warnings for them
 * (src/lib/labels/labels.ts). Only what says where each picture is and what
 * shape it has is read here; the picture itself is fetched when it is shown
 * (./pictures.svelte.ts).
 *
 * A tape on the group's shelf is opened out of its record by
 * src/lib/create/record.ts, which checks every part of the music past what
 * its lexicon says.
 *
 * The Lab has closed. Its records (an `experiment` for each project, and a
 * `vote` without an emoji for each upvote) are still checked here, so that a
 * reported one can be described (./moderation.ts); the rooms show none.
 */

import * as net from '#lib/lexicons/net.ts';
import { BOARD, INKS, NOTE_COLORS, placeNote, WIDTHS } from '#lib/board/board.ts';
import { shelfOf } from '#lib/create/group.ts';
import { tapeOf, type TapeBody } from '#lib/create/record.ts';
import { toEmoji, type Reaction, type ReactionOn } from '#lib/talk/reactions.ts';
import { CHAT_LINES, LINE_PICTURES, TYPING_MODES } from '#lib/data/types.ts';
import { selfLabels, warningsOf } from '#lib/labels/labels.ts';
import { channelOf, MAIN, type ChannelId } from '#lib/talk/channels.ts';
import { liveAt, statusOf, statusRecord, type Status } from '#lib/data/status.ts';
import type {
	Answer,
	AnswerReply,
	Author,
	Comment,
	Db,
	Drawing,
	GameId,
	Ink,
	LinePicture,
	Message,
	Note,
	NoteColor,
	Poll,
	PollMethod,
	PollResults,
	Question,
	Reply,
	Score,
	ShelfTape,
	Stroke,
	Thread,
	TypingMode
} from '#lib/data/types.ts';
import { COLLECTIONS, PLACES } from './config.ts';
import { idOf, keyOf, parseUri, uriOf, uriOfId, type Rec } from './addresses.ts';
import { labelsOf, removed, REMOVES, when } from './labels.ts';
import { TID, tid } from './tid.ts';

// Where records are, and the group's labels, live apart so that the back room and the
// rooms' menus can use them without loading the lexicons. Everything stays importable from here.
export { idOf, keyOf, parseUri, uriOf, uriOfId, type Rec } from './addresses.ts';
export { labelRecord, labelsOf, removed, REMOVES, type Label } from './labels.ts';

const lex = net.simcluster;

/** A record to write into the signed-in person's own repo in the space. */
export type Write = {
	collection: string;
	rkey: string;
	record: { $type: string; [key: string]: unknown };
};

/* ── Record keys ── */

export { tid };

/* ── Reading ── */

/** How long after its last update a presence record still counts as someone being there. */
export const PRESENCE_WINDOW = 4 * 60_000;

type Checked = {
	message: ReturnType<typeof lex.message.$parse>;
	thread: ReturnType<typeof lex.thread.$parse>;
	reply: ReturnType<typeof lex.reply.$parse>;
	experiment: ReturnType<typeof lex.experiment.$parse>;
	vote: ReturnType<typeof lex.vote.$parse>;
	score: ReturnType<typeof lex.score.$parse>;
	answer: ReturnType<typeof lex.answer.$parse>;
	presence: ReturnType<typeof lex.presence.$parse>;
	drawing: ReturnType<typeof lex.drawing.$parse>;
	note: ReturnType<typeof lex.note.$parse>;
	poll: ReturnType<typeof lex.poll.$parse>;
	ballot: ReturnType<typeof lex.ballot.$parse>;
	question: ReturnType<typeof lex.question.$parse>;
	tape: ReturnType<typeof lex.tape.$parse>;
};

const SCHEMAS: { [K in keyof Checked]: { $safeParse(v: unknown): unknown } } = {
	message: lex.message,
	thread: lex.thread,
	reply: lex.reply,
	experiment: lex.experiment,
	vote: lex.vote,
	score: lex.score,
	answer: lex.answer,
	presence: lex.presence,
	drawing: lex.drawing,
	note: lex.note,
	poll: lex.poll,
	ballot: lex.ballot,
	question: lex.question,
	tape: lex.tape
};

const KIND = new Map(
	(Object.keys(COLLECTIONS) as (keyof Checked)[]).map((kind) => [COLLECTIONS[kind], kind])
);

type Valid = { [K in keyof Checked]: { kind: K; rec: Rec; value: Checked[K] } }[keyof Checked];

/**
 * What each record read came to when it was checked, so that it is checked
 * once and not every time the rooms are rebuilt. A record read is never
 * changed afterwards (a new version is a new object), so it can be kept by
 * the object itself.
 */
const CHECKED = new WeakMap<object, { collection: string; value: unknown }>();

/** A record checked against its lexicon, or null when it is not one of the rooms' or does not fit. */
export function check(rec: Rec): Valid | null {
	const kind = KIND.get(rec.collection as (typeof COLLECTIONS)[keyof Checked]);
	if (!kind) return null;
	const raw = rec.value;
	const keep = typeof raw === 'object' && raw !== null;
	const known = keep ? CHECKED.get(raw) : undefined;
	let value: unknown;
	if (known && known.collection === rec.collection) {
		value = known.value;
	} else {
		const result = SCHEMAS[kind].$safeParse(raw) as
			{ success: true; value: unknown } | { success: false };
		value = result.success ? result.value : null;
		if (keep) CHECKED.set(raw, { collection: rec.collection, value });
	}
	return value === null ? null : ({ kind, rec, value } as Valid);
}

const GAME_RANGE: Record<GameId, [number, number]> = {
	// Tenths of a percent.
	circle: [0, 1000],
	// Milliseconds: a minute is not a reaction.
	reaction: [1, 60_000],
	// Milliseconds either side of ten seconds. A minute off is not counting.
	seconds: [0, 60_000],
	// Digits: the game starts at three, and no one holds a hundred.
	numbers: [1, 100],
	// Milliseconds a target: ten seconds for one is not aiming.
	targets: [1, 10_000],
	// Words a minute: four hundred is past anyone's hands.
	typing: [1, 400]
};

/**
 * How a stored Typing speed score was played. One with no mode is from
 * before there was more than one, when every run was common words. Null for
 * a mode this version of the site doesn't have.
 */
function typingMode(stored: string | undefined): TypingMode | null {
	if (stored === undefined) return 'words';
	return TYPING_MODES.find((mode) => mode === stored) ?? null;
}

const isGame = (game: string): game is GameId => Object.hasOwn(GAME_RANGE, game);

/** A stored score as the arcade counts it: circle scores are kept in tenths of a percent. */
const scoreValue = (game: GameId, stored: number) => (game === 'circle' ? stored / 10 : stored);

/** A stroke as its lexicon has it: what is read, and what is written. */
type LexStroke = { tool: string; color?: string; width: number; points: number[] };

const isInk = (color: string | undefined): color is Ink =>
	color !== undefined && (INKS as readonly string[]).includes(color);
const isNoteColor = (color: string | undefined): color is NoteColor =>
	color !== undefined && (NOTE_COLORS as readonly string[]).includes(color);

/**
 * A stroke as the whiteboard draws it, or null for a tool this site does
 * not know. Its width is held to its tool's range, and a point below the
 * board is brought up onto it, since the lexicon holds every number to the
 * board's width and the board is less tall than it is wide.
 */
export function strokeOf(raw: LexStroke): Stroke | null {
	if (raw.tool !== 'marker' && raw.tool !== 'eraser') return null;
	const [low, high] = WIDTHS[raw.tool].range;
	let points = raw.points.length % 2 ? raw.points.slice(0, -1) : raw.points;
	if (points.some((v, i) => i % 2 === 1 && v > BOARD.h))
		points = points.map((v, i) => (i % 2 === 1 ? Math.min(v, BOARD.h) : v));
	if (!points.length) return null;
	return {
		tool: raw.tool,
		color: raw.tool === 'marker' && isInk(raw.color) ? raw.color : 'ink',
		width: Math.max(low, Math.min(high, raw.width)),
		points
	};
}

/** Each drawing's strokes as the whiteboard draws them, worked out once per record read (as CHECKED is). */
const STROKES = new WeakMap<object, Stroke[]>();

function strokesOf(value: { strokes: LexStroke[] }): Stroke[] {
	let strokes = STROKES.get(value);
	if (!strokes) {
		strokes = value.strokes.map(strokeOf).filter((s): s is Stroke => s !== null);
		STROKES.set(value, strokes);
	}
	return strokes;
}

/**
 * How far ahead of now a drawing may be dated and still be drawn, for a clock
 * that is fast. Any further and it waits until then: an eraser dated next
 * year would otherwise rub out everything drawn under it until next year.
 */
const AHEAD = 60_000;

/**
 * When what `toDb` makes of these records next changes by itself, though none
 * of them does: a drawing dated ahead is due, or a label that hides something
 * runs out. Infinity when nothing is waiting.
 */
export function nextChange(recs: readonly Rec[], now: number): number {
	let next = Infinity;
	for (const { val, expires } of labelsOf(recs, now)) {
		if (expires !== undefined && REMOVES.has(val)) next = Math.min(next, expires);
	}
	for (const rec of recs) {
		if (rec.collection !== COLLECTIONS.drawing) continue;
		const valid = check(rec);
		const due = valid?.kind === 'drawing' ? Date.parse(valid.value.createdAt) - AHEAD : NaN;
		if (due > now) next = Math.min(next, due);
	}
	return next;
}

/** A picture as a line's record names it: the blob as its lexicon has one, its shape and what it shows. */
type LexPicture = {
	image: { ref?: unknown; mimeType: string };
	alt?: string;
	aspectRatio: { width: number; height: number };
};

/** The longest side a picture's shape may claim. Past this it is taken as this, so a made-up shape lays nothing out wildly. */
const MOST_SIDE = 100_000;

/**
 * The pictures a line carries, as the chat shows them. The lexicon has
 * already held each to being a picture of some kind with a shape; one whose
 * blob has no CID that reads as one is left out.
 */
function picturesOf(images: readonly LexPicture[] | undefined, repo: string): LinePicture[] {
	const out: LinePicture[] = [];
	for (const { image, alt, aspectRatio } of (images ?? []).slice(0, LINE_PICTURES)) {
		const blob = String(image.ref);
		if (!/^b[a-z2-7]{20,}$/.test(blob)) continue;
		out.push({
			repo,
			blob,
			mime: image.mimeType,
			alt: alt?.trim() ?? '',
			width: Math.min(aspectRatio.width, MOST_SIDE),
			height: Math.min(aspectRatio.height, MOST_SIDE)
		});
	}
	return out;
}

/** What a poll's `results` says, as the polls room reads it: anything but "everyone" is "voters". */
const resultsOf = (value: string | undefined): PollResults =>
	value === 'everyone' ? 'everyone' : 'voters';

/** How a poll is voted in, as the polls room reads `method`: anything it does not know is "single". */
const methodOf = (value: string | undefined): PollMethod =>
	value === 'multiple' || value === 'ranked' ? value : 'single';

/**
 * The answers a ballot counts for in a poll: the first, if the poll has it,
 * and then the rest it has, each once; only the first in a single-answer poll.
 */
export function picksOf(poll: Pick<Poll, 'options' | 'method'>, raw: readonly number[]): number[] {
	if (!(raw[0] < poll.options.length)) return [];
	if (poll.method === 'single') return [raw[0]];
	return [...new Set(raw)].filter((pick) => pick < poll.options.length);
}

/** One line of a poll: line breaks become spaces. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim();

/**
 * The rooms' data from every record in the space, without what the group has
 * removed. `nameOf` gives the name to show for an account.
 */
export function toDb(recs: Iterable<Rec>, nameOf: (did: string) => string, now = Date.now()): Db {
	const all = [...recs];
	const gone = removed(all, now);
	const names = new Map<string, Author>();
	const by = (did: string) => {
		let author = names.get(did);
		if (!author) names.set(did, (author = { id: did, name: nameOf(did) }));
		return author;
	};

	const messages: Message[] = [];
	const threads: Thread[] = [];
	const replies: Reply[] = [];
	const scores: Score[] = [];
	const answers: Answer[] = [];
	const drawings: Drawing[] = [];
	const notes: Note[] = [];
	const tapes: ShelfTape[] = [];
	const reacts: { voter: string; subject: string; emoji: string; at: number; rkey: string }[] = [];
	const questions: Question[] = [];
	const polls: Poll[] = [];
	const comments: Comment[] = [];
	const answerReplies: AnswerReply[] = [];
	const ballots: { voter: string; poll: string; picks: number[]; at: number; rkey: string }[] = [];

	for (const raw of all) {
		const valid = check(raw);
		if (!valid) continue;
		const { repo, collection, rkey } = valid.rec;
		if (gone.has(uriOf(repo, collection, rkey))) continue;
		const id = idOf(repo, rkey);
		switch (valid.kind) {
			case 'message': {
				// A line for a channel this site has no room for is not shown somewhere else instead.
				const channel = channelOf(valid.value.channel);
				if (!channel) break;
				// A reply names a line of chat; anything else it names, it replies to nothing.
				const to = valid.value.parent ? parseUri(valid.value.parent) : null;
				const parent = to?.collection === COLLECTIONS.message ? idOf(to.repo, to.rkey) : undefined;
				// Warnings are about pictures, so a line with none carries none.
				const pictures = picturesOf(valid.value.images, repo);
				const warnings = pictures.length ? warningsOf(valid.value.labels) : [];
				messages.push({
					id,
					by: by(repo),
					text: valid.value.text,
					at: when(valid.value.createdAt, now),
					channel,
					...(parent && parent !== id ? { parent } : {}),
					...(pictures.length ? { pictures } : {}),
					...(warnings.length ? { warnings } : {})
				});
				break;
			}
			case 'thread':
				threads.push({
					id,
					by: by(repo),
					title: valid.value.title.replace(/\n/g, ' '),
					body: valid.value.body,
					at: when(valid.value.createdAt, now)
				});
				break;
			case 'reply': {
				// A reply in the forum, a comment on a poll or a reply to an icebreaker answer: which
				// one goes by what it points at.
				const to = parseUri(valid.value.thread);
				const reply = {
					id,
					by: by(repo),
					body: valid.value.body,
					at: when(valid.value.createdAt, now)
				};
				const above = valid.value.parent ? parseUri(valid.value.parent) : null;
				const parent =
					above?.collection === COLLECTIONS.reply ? idOf(above.repo, above.rkey) : null;
				if (to?.collection === COLLECTIONS.thread) {
					replies.push({ ...reply, thread: idOf(to.repo, to.rkey), parent });
				} else if (to?.collection === COLLECTIONS.poll) {
					comments.push({ ...reply, poll: idOf(to.repo, to.rkey) });
				} else if (to?.collection === COLLECTIONS.answer) {
					answerReplies.push({ ...reply, answer: idOf(to.repo, to.rkey), parent });
				}
				break;
			}
			case 'vote': {
				// Without an emoji it is an upvote from the Lab, which has closed.
				if (valid.value.emoji === undefined) break;
				const at = when(valid.value.createdAt, now);
				const { subject } = valid.value;
				const emoji = toEmoji(valid.value.emoji);
				if (emoji) reacts.push({ voter: repo, subject, emoji, at, rkey });
				break;
			}
			case 'score': {
				const game = isGame(valid.value.game) ? valid.value.game : null;
				if (!game) break;
				const [low, high] = GAME_RANGE[game];
				if (valid.value.value < low || valid.value.value > high) break;
				const mode = game === 'typing' ? typingMode(valid.value.mode) : undefined;
				if (mode === null) break;
				scores.push({
					id,
					game,
					...(mode && { mode }),
					value: scoreValue(game, valid.value.value),
					by: by(repo),
					at: when(valid.value.createdAt, now)
				});
				break;
			}
			case 'answer': {
				// One answer a question a person: the record is kept under the question's id.
				if (valid.value.prompt !== rkey) break;
				// A member's question is named in full, so an answer can't be passed off as one to
				// another member's question that happens to have the same key.
				let prompt = rkey;
				if (valid.value.question !== undefined) {
					const to = parseUri(valid.value.question);
					if (to?.collection !== COLLECTIONS.question || to.rkey !== rkey) break;
					prompt = idOf(to.repo, to.rkey);
				}
				answers.push({
					id,
					prompt,
					text: valid.value.text,
					by: by(repo),
					at: when(valid.value.createdAt, now)
				});
				break;
			}
			case 'question': {
				// Answers to it are kept under its key, so it must be a key no question of the site's is.
				if (!TID.test(rkey)) break;
				const text = oneLine(valid.value.text);
				if (!text) break;
				questions.push({ id, text, by: by(repo), at: when(valid.value.createdAt, now) });
				break;
			}
			case 'poll': {
				const options = valid.value.options.map(oneLine);
				const question = oneLine(valid.value.question);
				if (!question || options.some((option) => !option)) break;
				const closes = valid.value.closesAt ? Date.parse(valid.value.closesAt) : Number.NaN;
				polls.push({
					id,
					by: by(repo),
					question,
					options,
					method: methodOf(valid.value.method),
					results: resultsOf(valid.value.results),
					closes: Number.isFinite(closes) ? closes : null,
					at: when(valid.value.createdAt, now),
					votes: []
				});
				break;
			}
			case 'ballot':
				ballots.push({
					voter: repo,
					poll: valid.value.poll,
					picks: [valid.value.choice, ...(valid.value.more ?? [])],
					// As written, not held to now: whether it came before the poll closed goes by this.
					at: Date.parse(valid.value.createdAt),
					rkey
				});
				break;
			case 'drawing': {
				// Ordered by when they were drawn, since an eraser rubs out only what came before it.
				const at = Date.parse(valid.value.createdAt);
				if (!Number.isFinite(at) || at > now + AHEAD) break;
				const strokes = strokesOf(valid.value);
				if (strokes.length) drawings.push({ id, by: by(repo), at: Math.min(at, now), strokes });
				break;
			}
			case 'note': {
				const { text, color, createdAt, updatedAt } = valid.value;
				const { x, y } = placeNote(valid.value.x, valid.value.y);
				const at = when(createdAt, now);
				notes.push({
					id,
					by: by(repo),
					text,
					x,
					y,
					color: isNoteColor(color) ? color : NOTE_COLORS[0],
					at,
					moved: updatedAt ? Math.max(at, when(updatedAt, now)) : at
				});
				break;
			}
			case 'tape': {
				// Its key is in its id and in the address that opens it, and it is the tape's own id on the board.
				if (!TID.test(rkey)) break;
				const at = when(valid.value.createdAt, now);
				const { updatedAt, from } = valid.value;
				const changed = updatedAt ? Math.max(at, when(updatedAt, now)) : at;
				const tape = tapeOf(valid.value, rkey, now, at, changed);
				// A tape with no module on it is nothing to put on a shelf.
				if (!tape?.tracks.length) break;
				const source = from ? parseUri(from) : null;
				const made = source?.collection === COLLECTIONS.tape && TID.test(source.rkey);
				tapes.push({
					id,
					by: by(repo),
					at,
					changed,
					tape,
					from: made ? idOf(source.repo, source.rkey) : null
				});
				break;
			}
		}
	}

	// Ballots: for each member and poll, the latest one cast before the poll closed, for an answer it has.
	const pollByUri = new Map(polls.map((p) => [uriOfId(COLLECTIONS.poll, p.id)!, p] as const));
	const counted = new Map<
		string,
		{ poll: Poll; voter: string; picks: number[]; at: number; rkey: string }
	>();
	for (const ballot of ballots) {
		const poll = pollByUri.get(ballot.poll);
		if (!poll || !Number.isFinite(ballot.at)) continue;
		if (poll.closes !== null && ballot.at > poll.closes) continue;
		const picks = picksOf(poll, ballot.picks);
		if (!picks.length) continue;
		const key = `${ballot.voter} ${ballot.poll}`;
		const held = counted.get(key);
		if (!held || ballot.at > held.at || (ballot.at === held.at && ballot.rkey > held.rkey)) {
			counted.set(key, { ...ballot, picks, poll });
		}
	}
	for (const { poll, voter, picks, at } of counted.values()) {
		poll.votes.push({ by: voter, picks, at: Math.min(at, now) });
	}

	// A reply answers a reply in its own thread (or under the same icebreaker
	// answer), or else the thread. A parent that hasn't been read may be one
	// that is gone, and is kept, so what was under it stays together; one that
	// is somewhere else is not.
	const whereOf = new Map<string, string>([
		...replies.map((r) => [r.id, r.thread]),
		...answerReplies.map((r) => [r.id, r.answer])
	] as [string, string][]);
	const commentIds = new Set(comments.map((c) => c.id));
	for (const reply of [...replies, ...answerReplies]) {
		if (reply.parent === null) continue;
		const where = whereOf.get(reply.parent);
		const own = 'thread' in reply ? reply.thread : reply.answer;
		if (reply.parent === reply.id || commentIds.has(reply.parent) || (where && where !== own))
			reply.parent = null;
	}

	// What was written under something that is gone goes with it.
	const threadIds = new Set(threads.map((t) => t.id));
	const pollIds = new Set(polls.map((p) => p.id));
	const questionIds = new Set(questions.map((q) => q.id));
	const keptAnswers = answers.filter((a) => !a.prompt.includes('/') || questionIds.has(a.prompt));
	const answerIds = new Set(keptAnswers.map((a) => a.id));
	const kept = {
		replies: replies.filter((r) => threadIds.has(r.thread)),
		comments: comments.filter((c) => pollIds.has(c.poll)),
		answers: keptAnswers,
		answerReplies: answerReplies.filter((r) => answerIds.has(r.answer))
	};

	const order = <T extends { at: number; id: string }>(a: T, b: T) =>
		a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	messages.sort(order);
	threads.sort(order);
	kept.replies.sort(order);
	scores.sort(order);
	kept.answers.sort(order);
	questions.sort(order);
	polls.sort(order);
	kept.comments.sort(order);
	kept.answerReplies.sort(order);
	drawings.sort(order);
	notes.sort((a, b) => a.moved - b.moved || order(a, b));

	// A reply to a line in another channel replies to nothing. One to a line
	// that is gone keeps naming it, so the chat can say so.
	const channelOfLine = new Map(messages.map((m) => [m.id, m.channel]));
	for (const line of messages) {
		const there = line.parent && channelOfLine.get(line.parent);
		if (there && there !== line.channel) delete line.parent;
	}

	// Reactions, once a member an emoji, on what is still here.
	const chat = newestIn(messages, CHAT_LINES);
	const present: Record<ReactionOn, Set<string>> = {
		message: new Set(chat.map((m) => m.id)),
		thread: threadIds,
		reply: new Set([...kept.replies, ...kept.comments, ...kept.answerReplies].map((r) => r.id)),
		answer: answerIds
	};
	const onOf = new Map<string, ReactionOn>([
		[COLLECTIONS.message, 'message'],
		[COLLECTIONS.thread, 'thread'],
		[COLLECTIONS.reply, 'reply'],
		[COLLECTIONS.answer, 'answer']
	]);
	const reactions: Reaction[] = [];
	const reacted = new Set<string>();
	reacts.sort((a, b) => a.at - b.at || (a.rkey < b.rkey ? -1 : 1));
	for (const { voter, subject, emoji, at, rkey } of reacts) {
		const to = parseUri(subject);
		const on = to && onOf.get(to.collection);
		if (!to || !on) continue;
		const target = idOf(to.repo, to.rkey);
		const once = `${voter} ${on} ${target} ${emoji}`;
		if (!present[on].has(target) || reacted.has(once)) continue;
		reacted.add(once);
		reactions.push({ id: idOf(voter, rkey), on, subject: target, emoji, by: voter, at });
	}

	return {
		v: 1,
		messages: chat,
		threads,
		replies: kept.replies,
		scores,
		answers: kept.answers,
		questions,
		polls,
		comments: kept.comments,
		answerReplies: kept.answerReplies,
		drawings,
		notes,
		tapes: shelfOf(tapes),
		reactions
	};
}

export type Here = {
	did: string;
	place: (typeof PLACES)[number];
	at: number;
	/** What they say they are up to, while it stands (src/lib/data/status.ts). */
	status: Status | null;
};

/**
 * A presence record, checked. One whose status does not fit the lexicon
 * is read without it, so a bad status never hides where someone is.
 */
function checkPresence(raw: Rec) {
	const valid = check(raw);
	if (valid?.kind === 'presence') return valid.value;
	if (valid || !raw.value || typeof raw.value !== 'object' || !('status' in raw.value)) return null;
	const { status: _, ...rest } = raw.value as Record<string, unknown>;
	const bare = check({ ...raw, value: rest });
	return bare?.kind === 'presence' ? bare.value : null;
}

export function presenceOf(recs: Iterable<Rec>, now = Date.now()): Here[] {
	const out: Here[] = [];
	for (const raw of recs) {
		if (raw.collection !== COLLECTIONS.presence || raw.rkey !== 'self') continue;
		const value = checkPresence(raw);
		if (!value) continue;
		const place = PLACES.find((p) => p === value.place);
		const at = Date.parse(value.updatedAt);
		// A clock a minute fast is let off; further ahead than that is not believed.
		if (!place || !Number.isFinite(at) || at > now + 60_000 || now - at > PRESENCE_WINDOW) continue;
		const status = liveAt(statusOf(value.status), now);
		out.push({ did: raw.repo, place, at: Math.min(at, now), status });
	}
	return out;
}

/**
 * The keys of `did`'s reactions with `emoji` on `subject` (a URI in the
 * rooms). The site keeps one, but another app, or two tabs at once, might
 * have written more.
 */
export function reactionKeys(
	recs: Iterable<Rec>,
	did: string,
	subject: string,
	emoji: string
): string[] {
	const keys: string[] = [];
	for (const raw of recs) {
		if (raw.repo !== did || raw.collection !== COLLECTIONS.vote) continue;
		const valid = check(raw);
		if (valid?.kind !== 'vote' || valid.value.subject !== subject) continue;
		if (toEmoji(valid.value.emoji) === emoji) keys.push(raw.rkey);
	}
	return keys.sort();
}

/**
 * The newest `most` lines of each channel, still in order: so a busy
 * channel does not push a quiet one's lines out of what is kept.
 */
function newestIn(messages: Message[], most: number): Message[] {
	const counts = new Map<ChannelId, number>();
	const kept: Message[] = [];
	for (let i = messages.length - 1; i >= 0; i--) {
		const line = messages[i];
		const n = counts.get(line.channel) ?? 0;
		if (n >= most) continue;
		counts.set(line.channel, n + 1);
		kept.push(line);
	}
	return kept.reverse();
}

/**
 * The keys of `did`'s ballots in a poll, oldest key first. The site keeps
 * one a poll, but another app might have written more.
 */
export function ballotKeys(recs: Iterable<Rec>, did: string, poll: string): string[] {
	const keys: string[] = [];
	for (const raw of recs) {
		if (raw.repo !== did || raw.collection !== COLLECTIONS.ballot) continue;
		const valid = check(raw);
		if (valid?.kind === 'ballot' && valid.value.poll === poll) keys.push(raw.rkey);
	}
	return keys.sort();
}

/* ── Writing ── */

const stamp = (now: number) => new Date(now).toISOString();

/** A record built for writing, if it fits its lexicon. */
function fit(collection: string, rkey: string, record: Write['record']): Write | null {
	return check({ repo: '', collection, rkey, value: record }) ? { collection, rkey, record } : null;
}

/**
 * A picture to go with a line, once it is on its writer's server: the blob as
 * the server handed it back (in the form a record takes it), its size in
 * pixels, and what it shows.
 */
export type PictureToSend = { blob: unknown; width: number; height: number; alt: string };

/** Records for what a person does in the rooms. Text is expected cleaned already (src/lib/data/text.ts). */
export const make = {
	/**
	 * A line of chat in a room's channel. The chat room's own channel is
	 * named by naming none. `parent` is the id of the line it replies to.
	 * `pictures` go with it, already uploaded, and `warnings` are the content
	 * warnings on them, which a line with no pictures is written without.
	 */
	message: (
		text: string,
		now = Date.now(),
		channel: ChannelId = MAIN,
		parent: string | null = null,
		pictures: readonly PictureToSend[] = [],
		warnings: readonly string[] = []
	) => {
		const above = parent === null ? null : uriOfId(COLLECTIONS.message, parent);
		if (parent !== null && !above) return null;
		const images = pictures.map(({ blob, width, height, alt }) => ({
			image: blob,
			...(alt.trim() ? { alt: alt.trim() } : {}),
			aspectRatio: { width, height }
		}));
		return fit(COLLECTIONS.message, tid(now), {
			$type: COLLECTIONS.message,
			text,
			...(channel === MAIN ? {} : { channel }),
			...(above ? { parent: above } : {}),
			...(images.length ? { images } : {}),
			...(images.length && warnings.length ? { labels: selfLabels(warnings) } : {}),
			createdAt: stamp(now)
		});
	},

	/** The forum has closed, so only the tests write one of these, to be read back as the old ones are. */
	thread: (title: string, body: string, now = Date.now()) =>
		fit(COLLECTIONS.thread, tid(now), {
			$type: COLLECTIONS.thread,
			title,
			body,
			createdAt: stamp(now)
		}),

	/** A reply in a thread: to the thread itself, or to the reply in it with id `parent`. */
	reply: (thread: string, body: string, now = Date.now(), parent: string | null = null) => {
		const uri = uriOfId(COLLECTIONS.thread, thread);
		const above = parent === null ? null : uriOfId(COLLECTIONS.reply, parent);
		if (!uri || (parent !== null && !above)) return null;
		return fit(COLLECTIONS.reply, tid(now), {
			$type: COLLECTIONS.reply,
			thread: uri,
			...(above ? { parent: above } : {}),
			body,
			createdAt: stamp(now)
		});
	},

	/** A reaction with `emoji` on what has id `id` (`repo/rkey`) in the collection `on` names. */
	reaction: (on: ReactionOn, id: string, emoji: string, now = Date.now()) => {
		const uri = uriOfId(COLLECTIONS[on], id);
		const one = toEmoji(emoji);
		return uri && one
			? fit(COLLECTIONS.vote, tid(now), {
					$type: COLLECTIONS.vote,
					subject: uri,
					emoji: one,
					createdAt: stamp(now)
				})
			: null;
	},

	/**
	 * A score as the arcade gives it. `mode` is how Typing speed was played,
	 * and is left out of the other games' records.
	 */
	score: (game: GameId, value: number, now = Date.now(), mode?: TypingMode) => {
		if (!Number.isFinite(value)) return null;
		const [low, high] = GAME_RANGE[game];
		const stored = Math.round(game === 'circle' ? value * 10 : value);
		if (stored < low || stored > high) return null;
		return fit(COLLECTIONS.score, tid(now), {
			$type: COLLECTIONS.score,
			game,
			...(game === 'typing' && mode && { mode }),
			value: stored,
			createdAt: stamp(now)
		});
	},

	/**
	 * An answer, kept under the question's id so answering again replaces it.
	 * For a question a member added (an id in the rooms, `repo/rkey`), that is
	 * the question's key, and the record names the question in full.
	 */
	answer: (prompt: string, text: string, now = Date.now()) => {
		if (!prompt.includes('/')) {
			return fit(COLLECTIONS.answer, prompt, {
				$type: COLLECTIONS.answer,
				prompt,
				text,
				createdAt: stamp(now)
			});
		}
		const question = uriOfId(COLLECTIONS.question, prompt);
		const rkey = prompt.slice(prompt.lastIndexOf('/') + 1);
		return question && TID.test(rkey)
			? fit(COLLECTIONS.answer, rkey, {
					$type: COLLECTIONS.answer,
					prompt: rkey,
					question,
					text,
					createdAt: stamp(now)
				})
			: null;
	},

	/**
	 * A reply to an icebreaker answer: a reply that points at it, and at the
	 * reply under it that it answers, if any.
	 */
	answerReply: (answer: string, body: string, now = Date.now(), parent: string | null = null) => {
		const uri = uriOfId(COLLECTIONS.answer, answer);
		const above = parent === null ? null : uriOfId(COLLECTIONS.reply, parent);
		if (!uri || (parent !== null && !above)) return null;
		return fit(COLLECTIONS.reply, tid(now), {
			$type: COLLECTIONS.reply,
			thread: uri,
			...(above ? { parent: above } : {}),
			body,
			createdAt: stamp(now)
		});
	},

	question: (text: string, now = Date.now()) =>
		fit(COLLECTIONS.question, tid(now), {
			$type: COLLECTIONS.question,
			text,
			createdAt: stamp(now)
		}),

	/**
	 * A poll. `closes` is when voting stops, or null to leave it open. A
	 * single-answer poll is written without `method`, which reads the same.
	 */
	poll: (
		question: string,
		options: readonly string[],
		results: PollResults,
		closes: number | null,
		now = Date.now(),
		method: PollMethod = 'single'
	) =>
		fit(COLLECTIONS.poll, tid(now), {
			$type: COLLECTIONS.poll,
			question,
			options: [...options],
			...(method === 'single' ? {} : { method }),
			results,
			...(closes === null ? {} : { closesAt: stamp(closes) }),
			createdAt: stamp(now)
		}),

	/**
	 * A vote in a poll, by the answers' places in its list, in order of
	 * preference if it is ranked. Written under the `rkey` of the member's
	 * earlier ballot, it changes their vote.
	 */
	ballot: (poll: string, picks: number | readonly number[], now = Date.now(), rkey = tid(now)) => {
		const uri = uriOfId(COLLECTIONS.poll, poll);
		const [choice, ...more] = typeof picks === 'number' ? [picks] : picks;
		const whole = [choice, ...more].every(Number.isInteger);
		return uri &&
			choice !== undefined &&
			whole &&
			new Set(more).add(choice).size === more.length + 1
			? fit(COLLECTIONS.ballot, rkey, {
					$type: COLLECTIONS.ballot,
					poll: uri,
					choice,
					...(more.length ? { more } : {}),
					createdAt: stamp(now)
				})
			: null;
	},

	/** A comment on the poll with id `poll`: a reply that points at it. */
	comment: (poll: string, body: string, now = Date.now()) => {
		const uri = uriOfId(COLLECTIONS.poll, poll);
		return uri
			? fit(COLLECTIONS.reply, tid(now), {
					$type: COLLECTIONS.reply,
					thread: uri,
					body,
					createdAt: stamp(now)
				})
			: null;
	},

	presence: (place: string, now = Date.now(), status: Status | null = null) => {
		const live = liveAt(status, now);
		return fit(COLLECTIONS.presence, 'self', {
			$type: COLLECTIONS.presence,
			place,
			...(live ? { status: statusRecord(live) } : {}),
			updatedAt: stamp(now)
		});
	},

	/** Strokes on the whiteboard, as one record. An eraser's stroke is written without a colour. */
	drawing: (strokes: readonly Stroke[], now = Date.now()) =>
		make.redraw(
			tid(now),
			strokes.map(({ tool, color, width, points }) =>
				tool === 'marker' ? { tool, color, width, points } : { tool, width, points }
			),
			stamp(now)
		),

	/** A drawing written again under its own key, with these strokes: how a stroke is taken back. */
	redraw: (rkey: string, strokes: readonly LexStroke[], createdAt: string) =>
		fit(COLLECTIONS.drawing, rkey, {
			$type: COLLECTIONS.drawing,
			strokes: strokes.map(({ tool, color, width, points }) => ({
				tool,
				...(color === undefined ? {} : { color }),
				width,
				points: [...points]
			})),
			createdAt
		}),

	/** A sticky note with its top left corner at (x, y), in board units. */
	note: (text: string, x: number, y: number, color: NoteColor, now = Date.now()) =>
		fit(COLLECTIONS.note, tid(now), {
			$type: COLLECTIONS.note,
			text,
			x,
			y,
			color,
			createdAt: stamp(now)
		}),

	renote: (
		rkey: string,
		note: { text: string; x: number; y: number; color: NoteColor; createdAt: string },
		now = Date.now()
	) =>
		fit(COLLECTIONS.note, rkey, {
			$type: COLLECTIONS.note,
			...note,
			updatedAt: stamp(now)
		}),

	/**
	 * A tape for the group's shelf (src/lib/create/record.ts has its body).
	 * `from` is the id of the tape on the shelf it was made from, if it was.
	 */
	tape: (body: TapeBody, from: string | null = null, now = Date.now()) => {
		const source = from ? uriOfId(COLLECTIONS.tape, from) : null;
		return fit(COLLECTIONS.tape, tid(now), {
			$type: COLLECTIONS.tape,
			...body,
			...(source ? { from: source } : {}),
			createdAt: stamp(now)
		});
	},

	/** A tape on the shelf with its music changed. What it was made from and when it was put up stay. */
	retape: (
		rkey: string,
		body: TapeBody,
		was: { from?: string; createdAt: string },
		now = Date.now()
	) =>
		fit(COLLECTIONS.tape, rkey, {
			$type: COLLECTIONS.tape,
			...body,
			...(was.from ? { from: was.from } : {}),
			createdAt: was.createdAt,
			updatedAt: stamp(now)
		})
};
