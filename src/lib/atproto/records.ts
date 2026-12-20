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
 */

import * as is from '#lib/lexicons/is.ts';
import { safeUrl } from '#lib/data/text.ts';
import type {
	Answer,
	Author,
	Db,
	Experiment,
	GameId,
	Message,
	Reply,
	Score,
	Thread
} from '#lib/data/types.ts';
import { COLLECTIONS, GROUP, PLACES, ROOMS_SPACE } from './config.ts';

const lex = is.dame.simcluster;

/** A record as read from the space: whose repo it is in, where, and what it says. */
export type Rec = { repo: string; collection: string; rkey: string; value: unknown };

/** A record to write into the signed-in person's own repo in the space. */
export type Write = {
	collection: string;
	rkey: string;
	record: { $type: string; [key: string]: unknown };
};

/** The key a record is kept under in memory. */
export const keyOf = (repo: string, collection: string, rkey: string) =>
	`${repo} ${collection} ${rkey}`;

/** A record's id in the rooms: its repo and key, which is unique within one collection. */
export const idOf = (repo: string, rkey: string) => `${repo}/${rkey}`;

/** A record's address in the space, as replies and votes point at it. */
export const uriOf = (repo: string, collection: string, rkey: string) =>
	`${ROOMS_SPACE}/${repo}/${collection}/${rkey}`;

/** The repo, collection and key a URI in the rooms space points at; null for anything else. */
export function parseUri(uri: string): { repo: string; collection: string; rkey: string } | null {
	const prefix = `${ROOMS_SPACE}/`;
	if (!uri.startsWith(prefix)) return null;
	const parts = uri.slice(prefix.length).split('/');
	if (parts.length !== 3 || parts.some((part) => !part)) return null;
	const [repo, collection, rkey] = parts;
	return repo.startsWith('did:') ? { repo, collection, rkey } : null;
}

/** The URI of something in the rooms, from its collection and its id (`repo/rkey`). */
export function uriOfId(collection: string, id: string): string | null {
	const at = id.lastIndexOf('/');
	if (at < 1) return null;
	return uriOf(id.slice(0, at), collection, id.slice(at + 1));
}

/* ── Record keys ── */

const S32 = '234567abcdefghijklmnopqrstuvwxyz';
const CLOCK_ID = BigInt(Math.floor(Math.random() * 1024));
let lastMicros = 0;

/**
 * A new record key: a TID, the time in microseconds and a random clock id,
 * in sortable base32 (https://atproto.com/specs/tid). Each key is later than
 * the last one made here, even within one millisecond.
 */
export function tid(now = Date.now()): string {
	let micros = now * 1000;
	if (micros <= lastMicros) micros = lastMicros + 1;
	lastMicros = micros;
	let n = (BigInt(micros) << 10n) | CLOCK_ID;
	let out = '';
	for (let i = 0; i < 13; i++) {
		out = S32[Number(n & 31n)] + out;
		n >>= 5n;
	}
	return out;
}

/* ── Reading ── */

/** How long after its last update a presence record still counts as someone being there. */
export const PRESENCE_WINDOW = 4 * 60_000;
/** A chat is the recent past: the newest lines kept. */
export const CHAT_LINES = 400;

const LABEL = 'com.atproto.label.record';
/** The labels that take something out of the rooms when the group sets them. */
const REMOVES = new Set(['!takedown', '!hide']);

/**
 * The URIs the group has taken down or hidden. Only the group's own labels
 * count: it is the space's authority and its moderator. There is no standard
 * yet for taking a space label back, so a label stands until the group
 * deletes the record.
 */
export function removed(recs: Iterable<Rec>): Set<string> {
	const out = new Set<string>();
	for (const rec of recs) {
		if (rec.repo !== GROUP.did || rec.collection !== LABEL) continue;
		const value = rec.value as Record<string, unknown> | null;
		if (!value || value.$type !== LABEL) continue;
		if (typeof value.uri === 'string' && typeof value.val === 'string' && REMOVES.has(value.val)) {
			out.add(value.uri);
		}
	}
	return out;
}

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
};

const SCHEMAS: { [K in keyof Checked]: { $safeParse(v: unknown): unknown } } = {
	message: lex.message,
	thread: lex.thread,
	reply: lex.reply,
	experiment: lex.experiment,
	vote: lex.vote,
	score: lex.score,
	answer: lex.answer,
	presence: lex.presence
};

const KIND = new Map(
	(Object.keys(COLLECTIONS) as (keyof Checked)[]).map((kind) => [COLLECTIONS[kind], kind])
);

type Valid = { [K in keyof Checked]: { kind: K; rec: Rec; value: Checked[K] } }[keyof Checked];

/** A record checked against its lexicon, or null when it is not one of the rooms' or does not fit. */
export function check(rec: Rec): Valid | null {
	const kind = KIND.get(rec.collection as (typeof COLLECTIONS)[keyof Checked]);
	if (!kind) return null;
	const result = SCHEMAS[kind].$safeParse(rec.value) as
		{ success: true; value: unknown } | { success: false };
	return result.success ? ({ kind, rec, value: result.value } as Valid) : null;
}

const GAME_RANGE: Record<GameId, [number, number]> = {
	// Tenths of a percent.
	circle: [0, 1000],
	// Milliseconds: a minute is not a reaction.
	reaction: [1, 60_000]
};

const isGame = (game: string): game is GameId => Object.hasOwn(GAME_RANGE, game);

/** A stored score as the arcade counts it: circle scores are kept in tenths of a percent. */
const scoreValue = (game: GameId, stored: number) => (game === 'circle' ? stored / 10 : stored);

/**
 * The rooms' data from every record in the space. `nameOf` gives the name to
 * show for an account. Records the group has removed are left out, and so
 * are replies and votes whose thread or experiment is gone.
 */
export function toDb(recs: Iterable<Rec>, nameOf: (did: string) => string, now = Date.now()): Db {
	const all = [...recs];
	const gone = removed(all);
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
	const votes: { voter: string; subject: string }[] = [];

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
				const to = parseUri(valid.value.thread);
				if (!to || to.collection !== COLLECTIONS.thread) break;
				replies.push({
					id,
					thread: idOf(to.repo, to.rkey),
					by: by(repo),
					body: valid.value.body,
					at: when(valid.value.createdAt, now)
				});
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
			case 'vote':
				votes.push({ voter: repo, subject: valid.value.subject });
				break;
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
			case 'answer':
				// One answer a question a person: the record is kept under the question's id.
				if (valid.value.prompt !== rkey) break;
				answers.push({
					id,
					prompt: rkey,
					text: valid.value.text,
					by: by(repo),
					at: when(valid.value.createdAt, now)
				});
				break;
		}
	}

	// Votes, at most one a person an experiment, on experiments still here.
	const byUri = new Map(
		experiments.map((e) => [uriOfId(COLLECTIONS.experiment, e.id)!, e] as const)
	);
	for (const { voter, subject } of votes) {
		const experiment = byUri.get(subject);
		if (experiment && !experiment.votes.includes(voter)) experiment.votes.push(voter);
	}

	const order = <T extends { at: number; id: string }>(a: T, b: T) =>
		a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
	messages.sort(order);
	threads.sort(order);
	replies.sort(order);
	experiments.sort(order);
	scores.sort(order);
	answers.sort(order);

	return {
		v: 1,
		messages: messages.slice(-CHAT_LINES),
		threads,
		replies,
		experiments,
		scores,
		answers
	};
}

export type Here = { did: string; place: (typeof PLACES)[number]; at: number };

/** Who has said lately where they are, and where. */
export function presenceOf(recs: Iterable<Rec>, now = Date.now()): Here[] {
	const out: Here[] = [];
	for (const raw of recs) {
		if (raw.collection !== COLLECTIONS.presence || raw.rkey !== 'self') continue;
		const valid = check(raw);
		if (!valid || valid.kind !== 'presence') continue;
		const place = PLACES.find((p) => p === valid.value.place);
		const at = Date.parse(valid.value.updatedAt);
		// A clock a minute fast is let off; further ahead than that is not believed.
		if (!place || !Number.isFinite(at) || at > now + 60_000 || now - at > PRESENCE_WINDOW) continue;
		out.push({ did: raw.repo, place, at: Math.min(at, now) });
	}
	return out;
}

/** The key of `did`'s vote on an experiment, if they have one. */
export function voteKey(recs: Iterable<Rec>, did: string, subject: string): string | null {
	for (const raw of recs) {
		if (raw.repo !== did || raw.collection !== COLLECTIONS.vote) continue;
		const valid = check(raw);
		if (valid?.kind === 'vote' && valid.value.subject === subject) return raw.rkey;
	}
	return null;
}

/* ── Writing ── */

const stamp = (now: number) => new Date(now).toISOString();

/** A record built for writing, if it fits its lexicon. */
function fit(collection: string, rkey: string, record: Write['record']): Write | null {
	return check({ repo: '', collection, rkey, value: record }) ? { collection, rkey, record } : null;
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

	/** A reply to the thread with id `thread` (`repo/rkey`). */
	reply: (thread: string, body: string, now = Date.now()) => {
		const uri = uriOfId(COLLECTIONS.thread, thread);
		return uri
			? fit(COLLECTIONS.reply, tid(now), {
					$type: COLLECTIONS.reply,
					thread: uri,
					body,
					createdAt: stamp(now)
				})
			: null;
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

	/** A score as the arcade gives it: circle in percent (to a tenth), reaction in milliseconds. */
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

	/** An answer, kept under the question's id so answering again replaces it. */
	answer: (prompt: string, text: string, now = Date.now()) =>
		fit(COLLECTIONS.answer, prompt, {
			$type: COLLECTIONS.answer,
			prompt,
			text,
			createdAt: stamp(now)
		}),

	presence: (place: string, now = Date.now()) =>
		fit(COLLECTIONS.presence, 'self', {
			$type: COLLECTIONS.presence,
			place,
			updatedAt: stamp(now)
		})
};
