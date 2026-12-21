/**
 * Between the rooms space and the rooms: what the records written there look
 * like, and how they become the plain data the rooms show
 * (src/lib/data/types.ts). Nothing here makes a request, so it can be tested
 * on its own.
 *
 * Every member writes into their own repo in the space, and anyone in it can
 * write anything, so every record read is checked against its lexicon before
 * it is shown, and links are checked again the way the Lab checks a link
 * typed into it. What the group itself labels `!takedown` or `!hide` is left
 * out.
 *
 * Whiteboard strokes are held to the board and to their tool's widths, and
 * a drawing dated ahead of now waits until then: an eraser dated next year
 * would otherwise rub out everything drawn under it until next year.
 *
 * A poll counts one ballot a member: the latest they cast before it closed,
 * whose first answer the poll has. Further answers the poll does not have,
 * or that come twice, are dropped, and a single-answer poll keeps only the
 * first. Comments on a poll are replies that point at it, as replies in the
 * forum point at their thread.
 *
 * A `vote` with an emoji is a reaction, not an upvote: it counts on the
 * chat line, thread, reply, icebreaker answer or poem it names
 * (src/lib/talk/reactions.ts), once a member an emoji, and never in the
 * Lab. One on anything else, or whose emoji is not one, is left out.
 *
 * A poem keeps its tiles where the poet left them, inside the field, and
 * names the posts its words were cut from. One with no word on any tile is
 * left out, and so is a board whose box is not in the field.
 *
 * A reply that points at an icebreaker answer is a reply to that answer,
 * as one that points at a poll is a comment on it. It goes with the
 * answer: when the answer is gone, so are its replies.
 *
 * A reply in the forum can answer another reply in the same thread
 * (`parent`). One that names a reply in another thread, or a comment on a
 * poll, answers its thread instead. One whose parent is gone keeps naming
 * it, so the forum can keep the replies under it together.
 */

import * as net from '#lib/lexicons/net.ts';
import { BOARD, INKS, NOTE_COLORS, placeNote, WIDTHS } from '#lib/board/board.ts';
import { safeUrl } from '#lib/data/text.ts';
import { toEmoji, type Reaction, type ReactionOn } from '#lib/talk/reactions.ts';
import { CHAT_LINES } from '#lib/data/types.ts';
import { liveAt, statusOf, statusRecord, type Status } from '#lib/data/status.ts';
import type {
	Answer,
	AnswerReply,
	Author,
	Comment,
	Db,
	Drawing,
	Experiment,
	GameId,
	Ink,
	Message,
	Note,
	NoteColor,
	Poem,
	PoemBoard,
	PoemTile,
	Poll,
	PollMethod,
	PollResults,
	Question,
	Reply,
	Score,
	Stroke,
	Thread
} from '#lib/data/types.ts';
import { roomByStoredId } from '#lib/rooms.ts';
import { onField, poemText, readingOrder } from '#lib/poetry/layout.ts';
import { COLLECTIONS, PLACES } from './config.ts';
import { idOf, keyOf, parseUri, uriOf, uriOfId, type Rec } from './addresses.ts';
import { removed } from './labels.ts';
import { tid } from './tid.ts';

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
export { CHAT_LINES };

/** When something was written, as milliseconds; never later than now, so nobody can pin a post to the top. */
function when(iso: string, now: number): number {
	const at = Date.parse(iso);
	return Number.isFinite(at) ? Math.min(at, now) : now;
}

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
	poem: ReturnType<typeof lex.poem.$parse>;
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
	poem: lex.poem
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
 * not know. Its width is held to its tool's range, an odd number left over
 * is dropped, and a point below the board is brought up onto it (the
 * lexicon holds every number to the board's width, and the board is less
 * tall than it is wide). A marker of no colour this site knows is in ink.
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

/** How far ahead of now a drawing may be dated and still be drawn: a clock a minute fast is let off. */
const AHEAD = 60_000;

/** A record key as this site makes them (src/lib/atproto/tid.ts), and as a member's question must have. */
const TID = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;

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
 * The rooms' data from every record in the space. `nameOf` gives the name to
 * show for an account. Records the group has removed are left out, and so
 * are replies, votes, comments and ballots whose thread, experiment or poll
 * is gone, answers to a member's question that is gone, and replies to an
 * answer that is gone.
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
	const experiments: Experiment[] = [];
	const scores: Score[] = [];
	const answers: Answer[] = [];
	const drawings: Drawing[] = [];
	const notes: Note[] = [];
	const poems: Poem[] = [];
	const votes: { voter: string; subject: string; at: number }[] = [];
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
			case 'message':
				messages.push({
					id,
					by: by(repo),
					text: valid.value.text,
					at: when(valid.value.createdAt, now)
				});
				break;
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
				if (to?.collection === COLLECTIONS.thread) {
					const above = valid.value.parent ? parseUri(valid.value.parent) : null;
					replies.push({
						...reply,
						thread: idOf(to.repo, to.rkey),
						parent: above?.collection === COLLECTIONS.reply ? idOf(above.repo, above.rkey) : null
					});
				} else if (to?.collection === COLLECTIONS.poll) {
					comments.push({ ...reply, poll: idOf(to.repo, to.rkey) });
				} else if (to?.collection === COLLECTIONS.answer) {
					answerReplies.push({ ...reply, answer: idOf(to.repo, to.rkey) });
				}
				break;
			}
			case 'experiment': {
				const url = safeUrl(valid.value.url);
				if (!url) break;
				experiments.push({
					id,
					by: by(repo),
					title: valid.value.title.replace(/\n/g, ' '),
					about: valid.value.about ?? '',
					url,
					at: when(valid.value.createdAt, now),
					votes: []
				});
				break;
			}
			case 'vote': {
				const at = when(valid.value.createdAt, now);
				const { subject } = valid.value;
				if (valid.value.emoji === undefined) {
					votes.push({ voter: repo, subject, at });
					break;
				}
				const emoji = toEmoji(valid.value.emoji);
				if (emoji) reacts.push({ voter: repo, subject, emoji, at, rkey });
				break;
			}
			case 'score': {
				const game = isGame(valid.value.game) ? valid.value.game : null;
				if (!game) break;
				const [low, high] = GAME_RANGE[game];
				if (valid.value.value < low || valid.value.value > high) break;
				scores.push({
					id,
					game,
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
			case 'poem': {
				const poem = poemOf(valid.value);
				if (poem) poems.push({ id, by: by(repo), at: when(valid.value.createdAt, now), ...poem });
				break;
			}
		}
	}

	// Votes, at most one a person an experiment, on experiments still here.
	const byUri = new Map(
		experiments.map((e) => [uriOfId(COLLECTIONS.experiment, e.id)!, e] as const)
	);
	for (const { voter, subject, at } of votes) {
		const experiment = byUri.get(subject);
		if (!experiment || experiment.votes.includes(voter)) continue;
		experiment.votes.push(voter);
		(experiment.voted ??= []).push({ by: voter, at });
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

	// A reply answers a reply in its own thread, or else the thread. A parent not read at all may
	// be one that is gone, and is kept; one that is a comment on a poll, or a reply to an
	// icebreaker answer, is not.
	const threadOf = new Map(replies.map((r) => [r.id, r.thread] as const));
	const commentIds = new Set([...comments, ...answerReplies].map((c) => c.id));
	for (const reply of replies) {
		if (reply.parent === null) continue;
		const where = threadOf.get(reply.parent);
		if (
			reply.parent === reply.id ||
			commentIds.has(reply.parent) ||
			(where && where !== reply.thread)
		)
			reply.parent = null;
	}

	// Comments on polls still here, answers to members' questions still here, and replies to
	// answers still here.
	const pollIds = new Set(polls.map((p) => p.id));
	const questionIds = new Set(questions.map((q) => q.id));
	const keptAnswers = answers.filter((a) => !a.prompt.includes('/') || questionIds.has(a.prompt));
	const answerIds = new Set(keptAnswers.map((a) => a.id));
	const kept = {
		comments: comments.filter((c) => pollIds.has(c.poll)),
		answers: keptAnswers,
		answerReplies: answerReplies.filter((r) => answerIds.has(r.answer))
	};

	const order = <T extends { at: number; id: string }>(a: T, b: T) =>
		a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	messages.sort(order);
	threads.sort(order);
	replies.sort(order);
	experiments.sort(order);
	scores.sort(order);
	kept.answers.sort(order);
	questions.sort(order);
	polls.sort(order);
	kept.comments.sort(order);
	kept.answerReplies.sort(order);
	drawings.sort(order);
	notes.sort((a, b) => a.moved - b.moved || order(a, b));
	poems.sort(order);

	// Reactions, once a member an emoji, on chat lines still kept, and on threads, replies and
	// answers still here.
	const chat = messages.slice(-CHAT_LINES);
	const present: Record<ReactionOn, Set<string>> = {
		message: new Set(chat.map((m) => m.id)),
		thread: new Set(threads.map((t) => t.id)),
		reply: new Set([...replies, ...kept.comments, ...kept.answerReplies].map((r) => r.id)),
		answer: answerIds,
		poem: new Set(poems.map((p) => p.id))
	};
	const onOf = new Map<string, ReactionOn>([
		[COLLECTIONS.message, 'message'],
		[COLLECTIONS.thread, 'thread'],
		[COLLECTIONS.reply, 'reply'],
		[COLLECTIONS.answer, 'answer'],
		[COLLECTIONS.poem, 'poem']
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
		replies,
		experiments,
		scores,
		answers: kept.answers,
		questions,
		polls,
		comments: kept.comments,
		answerReplies: kept.answerReplies,
		drawings,
		notes,
		poems,
		reactions
	};
}

/** Where on a poem's field a tile can be: thousandths of its width and height. */
const FIELD = 1000;

/** At most how many places a word says it was cut from (the lexicon's limit). */
const TILE_SOURCES = 6;

/**
 * A public record's address, `at://` then a DID, a collection and a key, as
 * a poem names the posts its words came from and its copies elsewhere.
 */
const AT_URI =
	/^at:\/\/did:[a-z]+:[A-Za-z0-9._:%-]+\/[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+\/[A-Za-z0-9._:~-]{1,512}$/;
export const isAtUri = (uri: string) => uri.length <= 8192 && AT_URI.test(uri);

/** A list of public at-uris, as given, without ones that are not, or that come twice. */
function uris(list: readonly string[] | undefined, most: number): string[] {
	return [...new Set((list ?? []).filter(isAtUri))].slice(0, most);
}

/**
 * A poem record as Post Poetry lays it out, or null when it has nothing to
 * show. Tiles without a word are dropped; the text is kept as written, since
 * that is what the poet saw when they hung it.
 */
function poemOf(value: Checked['poem']): Omit<Poem, 'id' | 'by' | 'at'> | null {
	const tiles: PoemTile[] = [];
	for (const tile of value.tiles) {
		const word = tile.word.trim();
		if (!word) continue;
		tiles.push({
			word,
			fragment: tile.fragment === true,
			x: tile.x,
			y: tile.y,
			rot: tile.rot ?? 0,
			src: uris(tile.src, TILE_SOURCES)
		});
	}
	if (!tiles.length) return null;
	const day = value.day && DAY.test(value.day) ? value.day : null;
	const link = (uri: string | undefined) => (uri && isAtUri(uri) ? uri : null);
	return {
		name: oneLine(value.name ?? ''),
		text: value.text,
		tiles,
		board: boardOf(value.board),
		sources: uris(value.sources, 100),
		day,
		anisota: link(value.anisota),
		bluesky: link(value.bluesky),
		createdAt: value.createdAt
	};
}

/** A day as a poem names it. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A poem's board, if its box is inside the field. */
function boardOf(board: Checked['poem']['board']): PoemBoard | null {
	if (!board) return null;
	const { aspect, font, bx, by, bw, bh } = board;
	if (bx + bw > FIELD + 1 || by + bh > FIELD + 1) return null;
	return { aspect, font, bx, by, bw, bh };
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
 * (written by some other app, say) is read without it, so a bad status
 * never hides where someone is.
 */
function checkPresence(raw: Rec) {
	const valid = check(raw);
	if (valid?.kind === 'presence') return valid.value;
	if (valid || !raw.value || typeof raw.value !== 'object' || !('status' in raw.value)) return null;
	const { status: _, ...rest } = raw.value as Record<string, unknown>;
	const bare = check({ ...raw, value: rest });
	return bare?.kind === 'presence' ? bare.value : null;
}

/**
 * A place as presence records name it, as the rooms now have it: a room
 * that has moved is found under the id it had (src/lib/rooms.ts).
 */
export function placeOf(name: string): Here['place'] | undefined {
	return PLACES.find((p) => p === name) ?? roomByStoredId(name)?.id;
}

/** Who has said lately where they are, where, and what they are up to if they said. */
export function presenceOf(recs: Iterable<Rec>, now = Date.now()): Here[] {
	const out: Here[] = [];
	for (const raw of recs) {
		if (raw.collection !== COLLECTIONS.presence || raw.rkey !== 'self') continue;
		const value = checkPresence(raw);
		if (!value) continue;
		const place = placeOf(value.place);
		const at = Date.parse(value.updatedAt);
		// A clock a minute fast is let off; further ahead than that is not believed.
		if (!place || !Number.isFinite(at) || at > now + 60_000 || now - at > PRESENCE_WINDOW) continue;
		const status = liveAt(statusOf(value.status), now);
		out.push({ did: raw.repo, place, at: Math.min(at, now), status });
	}
	return out;
}

/** The key of `did`'s upvote on an experiment, if they have one. A reaction is not an upvote. */
export function voteKey(recs: Iterable<Rec>, did: string, subject: string): string | null {
	for (const raw of recs) {
		if (raw.repo !== did || raw.collection !== COLLECTIONS.vote) continue;
		const valid = check(raw);
		if (
			valid?.kind === 'vote' &&
			valid.value.subject === subject &&
			valid.value.emoji === undefined
		)
			return raw.rkey;
	}
	return null;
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

/** A poem as Post Poetry hands it over to be hung: its tiles where the poet left them. */
export type PoemDraft = {
	name: string;
	tiles: readonly PoemTile[];
	board: PoemBoard | null;
	/** The day's post's day, as YYYY-MM-DD, when the words are the day's post. */
	day: string | null;
};

/**
 * A poem's record: its tiles in reading order, held to the field, with the
 * posts their words came from gathered up, and its text from them unless
 * it already has one.
 */
function poemRecord(poem: PoemDraft & { text?: string }, createdAt: string): Write['record'] {
	const tiles = readingOrder(poem.tiles)
		.flat()
		.map((t) => {
			const src = uris(t.src, TILE_SOURCES);
			const rot = Math.round(t.rot);
			return {
				word: t.word,
				...(t.fragment ? { fragment: true } : {}),
				x: onField(t.x),
				y: onField(t.y),
				...(rot ? { rot } : {}),
				...(src.length ? { src } : {})
			};
		});
	const sources = uris(
		tiles.flatMap((t) => t.src ?? []),
		100
	);
	const name = oneLine(poem.name);
	return {
		$type: COLLECTIONS.poem,
		...(name ? { name } : {}),
		text: poem.text ?? poemText(tiles.map((t) => ({ ...t, fragment: t.fragment === true }))),
		tiles,
		...(poem.board ? { board: { ...poem.board } } : {}),
		...(sources.length ? { sources } : {}),
		...(poem.day ? { day: poem.day } : {}),
		createdAt
	};
}

/** Records for what a person does in the rooms. Text is expected cleaned already (src/lib/data/text.ts). */
export const make = {
	message: (text: string, now = Date.now()) =>
		fit(COLLECTIONS.message, tid(now), { $type: COLLECTIONS.message, text, createdAt: stamp(now) }),

	thread: (title: string, body: string, now = Date.now()) =>
		fit(COLLECTIONS.thread, tid(now), {
			$type: COLLECTIONS.thread,
			title,
			body,
			createdAt: stamp(now)
		}),

	/**
	 * A reply in the thread with id `thread` (`repo/rkey`): to the thread
	 * itself, or to the reply in it with id `parent`.
	 */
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

	experiment: (title: string, about: string, url: string, now = Date.now()) =>
		fit(COLLECTIONS.experiment, tid(now), {
			$type: COLLECTIONS.experiment,
			title,
			...(about ? { about } : {}),
			url,
			createdAt: stamp(now)
		}),

	/** An upvote of the experiment with id `experiment`. */
	vote: (experiment: string, now = Date.now()) => {
		const uri = uriOfId(COLLECTIONS.experiment, experiment);
		return uri
			? fit(COLLECTIONS.vote, tid(now), {
					$type: COLLECTIONS.vote,
					subject: uri,
					createdAt: stamp(now)
				})
			: null;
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

	/** A score as the arcade gives it: circle in percent (to a tenth), the rest in the whole units its game counts in. */
	score: (game: GameId, value: number, now = Date.now()) => {
		if (!Number.isFinite(value)) return null;
		const [low, high] = GAME_RANGE[game];
		const stored = Math.round(game === 'circle' ? value * 10 : value);
		if (stored < low || stored > high) return null;
		return fit(COLLECTIONS.score, tid(now), {
			$type: COLLECTIONS.score,
			game,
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

	/** A reply to the icebreaker answer with id `answer` (`repo/rkey`): a reply that points at it. */
	answerReply: (answer: string, body: string, now = Date.now()) => {
		const uri = uriOfId(COLLECTIONS.answer, answer);
		return uri
			? fit(COLLECTIONS.reply, tid(now), {
					$type: COLLECTIONS.reply,
					thread: uri,
					body,
					createdAt: stamp(now)
				})
			: null;
	},

	/** A question for the icebreakers' rotation. */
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
	 * A vote in the poll with id `poll`: for one answer, or for several by
	 * their places in its list, in order of preference if it is ranked.
	 * Under `rkey`, it is written over the member's earlier ballot, which
	 * changes their vote.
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

	/** Where this member is, and their status while it stands. */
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

	/**
	 * A poem from Post Poetry. Its text is worked out from where the tiles
	 * are (poemText), so what is read is what was laid out.
	 */
	poem: (poem: PoemDraft, now = Date.now()) =>
		fit(COLLECTIONS.poem, tid(now), poemRecord(poem, stamp(now))),

	/**
	 * A poem written again under its own key: how Post Poetry notes where the
	 * poet shared it. Everything else stays as it was.
	 */
	repoem: (rkey: string, poem: Poem, now = Date.now()) =>
		fit(COLLECTIONS.poem, rkey, {
			...poemRecord(poem, poem.createdAt),
			...(poem.anisota ? { anisota: poem.anisota } : {}),
			...(poem.bluesky ? { bluesky: poem.bluesky } : {}),
			updatedAt: stamp(now)
		}),

	/** A note written again under its own key, moved or changed. */
	renote: (
		rkey: string,
		note: { text: string; x: number; y: number; color: NoteColor; createdAt: string },
		now = Date.now()
	) =>
		fit(COLLECTIONS.note, rkey, {
			$type: COLLECTIONS.note,
			...note,
			updatedAt: stamp(now)
		})
};
