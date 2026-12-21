/**
 * Who is kept out of sight in the rooms for the member looking, by their
 * Bluesky blocks and mutes, and what of the rooms that takes away.
 *
 * Blocks count both ways, as on Bluesky: someone the member blocks, or who
 * blocks them, directly or with a moderation list, is hidden from them.
 * Every member's copy of the site does this for them, so someone you block
 * is hidden from you in your copy, and you from them in theirs. Mutes count
 * one way only, and only if the member chooses: someone they mute is hidden
 * from them and isn't told, and still sees them.
 *
 * A moderation list doesn't block or mute anyone its subscriber follows,
 * as on Bluesky since @atproto/bsky's pull request #6080. Only the
 * subscriber's own follow counts: someone on the list following them back
 * changes nothing. A block or mute made directly holds whoever follows whom.
 *
 * Where conversation would otherwise look broken (the chat, the forum,
 * polls) what they wrote stays as a stub. A block's stub reads the same
 * either way, so it never says who blocked whom.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Author, Db, Veil } from '#lib/data/types.ts';

export type { Veil };

/** Why someone is hidden: the member blocks them, they block the member, or the member mutes them. */
export type Why = 'blocking' | 'blockedBy' | 'muted';

/** How the member stands with one account, as far as their copy of the site has read. */
export type Standing = {
	/** The member blocks them: directly, or with a moderation list, unless the member follows them. */
	blocking?: boolean;
	/** They block the member: directly, or with a moderation list, unless they follow the member. */
	blockedBy?: boolean;
	/** The member mutes them: directly, or with a mute list, unless the member follows them. */
	muted?: boolean;
};

/**
 * Why an account is hidden from the member, or null when it isn't. A block
 * either way always counts; a mute counts when `hideMutes`.
 */
export function whyHidden(standing: Standing, hideMutes: boolean): Why | null {
	if (standing.blocking) return 'blocking';
	if (standing.blockedBy) return 'blockedBy';
	if (hideMutes && standing.muted) return 'muted';
	return null;
}

/**
 * How much of someone the member sees: everything (null); a stub, for a
 * block either way or a mute they chose to hide; or nothing yet (`wait`),
 * while it isn't known whether there is a block, so someone who blocks the
 * member isn't shown even for a moment. The member always sees themselves.
 * An account whose blocks couldn't be read counts as `known`, and is seen:
 * a server that is down shouldn't hide someone for good.
 */
export type Sight = Veil | 'wait' | null;

export function sightOf(
	me: string,
	did: string,
	standing: Standing,
	known: boolean,
	hideMutes: boolean
): Sight {
	if (did === me) return null;
	const why = whyHidden(standing, hideMutes);
	if (why === 'muted') return 'mute';
	if (why) return 'block';
	return known ? null : 'wait';
}

const obj = (v: unknown): Record<string, unknown> | null =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const isDid = (v: unknown): v is string =>
	typeof v === 'string' && v.length <= 2048 && /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/.test(v);

/** A Bluesky list's address. */
const isList = (v: unknown): v is string =>
	typeof v === 'string' &&
	/^at:\/\/did:[a-z]+:[a-zA-Z0-9._:%-]+\/app\.bsky\.graph\.list\/[A-Za-z0-9._:~-]{1,512}$/.test(v);

/**
 * One page of a listing, read: what it names, the cursor to the next page
 * (null at the end), and how many items the page had, named or not, since
 * a page of records the site can't read is not the end.
 */
export type Page = { found: string[]; cursor: string | null; count: number };

function page(answer: unknown, key: string, pick: (item: unknown) => string | null): Page {
	const body = obj(answer);
	const items = Array.isArray(body?.[key]) ? (body[key] as unknown[]) : [];
	const found = items.map(pick).filter((v): v is string => v !== null);
	const cursor = typeof body?.cursor === 'string' && body.cursor ? body.cursor : null;
	return { found, cursor, count: items.length };
}

/** A page of records whose subject is an account: whom they name. */
const subjectPage = (answer: unknown): Page =>
	page(answer, 'records', (record) => {
		const subject = obj(obj(record)?.value)?.subject;
		return isDid(subject) ? subject : null;
	});

/**
 * A page of someone's block records (`com.atproto.repo.listRecords`,
 * `app.bsky.graph.block`): the accounts they block.
 */
export const blockPage = subjectPage;

/** A page of someone's follow records (`app.bsky.graph.follow`): the accounts they follow. */
export const followPage = subjectPage;

/**
 * A page of someone's list blocks (`app.bsky.graph.listblock` records): the
 * moderation lists they subscribe to, each of which blocks everyone on it.
 */
export const listBlockPage = (answer: unknown): Page =>
	page(answer, 'records', (record) => {
		const subject = obj(obj(record)?.value)?.subject;
		return isList(subject) ? subject : null;
	});

/** A page of `app.bsky.graph.getMutes`: the accounts the member mutes directly. */
export const mutePage = (answer: unknown): Page =>
	page(answer, 'mutes', (profile) => {
		const did = obj(profile)?.did;
		return isDid(did) ? did : null;
	});

/** A page of `app.bsky.graph.getListMutes`: the lists the member mutes everyone on. */
export const muteListPage = (answer: unknown): Page =>
	page(answer, 'lists', (list) => {
		const uri = obj(list)?.uri;
		return isList(uri) ? uri : null;
	});

/** A page of `app.bsky.graph.getList`: the accounts on a list. */
export const memberPage = (answer: unknown): Page =>
	page(answer, 'items', (item) => {
		const did = obj(obj(item)?.subject)?.did;
		return isDid(did) ? did : null;
	});

/** The most pages of one listing read: 10,000 records, at 100 a page. */
export const MAX_PAGES = 100;

/**
 * Every page of a listing, one after another: what they name, all
 * together. It stops at the last page, at MAX_PAGES, or as soon as `stop`
 * says a page has what was wanted. A cursor that doesn't move ends it too.
 */
export async function readAll(
	fetchPage: (cursor: string | null) => Promise<unknown>,
	read: (answer: unknown) => Page,
	stop?: (found: readonly string[]) => boolean,
	max = MAX_PAGES
): Promise<string[]> {
	const out: string[] = [];
	let cursor: string | null = null;
	for (let n = 0; n < max; n++) {
		const got = read(await fetchPage(cursor));
		out.push(...got.found);
		if (!got.cursor || !got.count || got.cursor === cursor || stop?.(got.found)) break;
		cursor = got.cursor;
	}
	return out;
}

/**
 * The rooms as the member sees them, given how much of each author they
 * see (`sight`).
 *
 * - The chat's messages, threads, replies, polls and comments of anyone
 *   hidden stay, marked with why (`veil`), so the room can show a stub in
 *   their place and the conversation around them still reads. Under a
 *   block what they wrote is emptied and their name taken off; under a mute
 *   it is kept, for the member to show if they want. A thread or poll that
 *   is a stub keeps everyone else's replies and comments under it.
 * - Lab links, scores, icebreaker answers, strokes and notes are left out:
 *   a stub there would say nothing.
 * - Anyone not known yet (`wait`) is left out everywhere, with whatever
 *   hangs off a thread or poll of theirs, until it is known.
 *
 * Some things stay as they are, so the rooms add up the same for every
 * member:
 *
 * - Votes in the Lab and in polls still count, as a like from a blocked
 *   account still counts on Bluesky. Their names come off what the
 *   notifications read (an experiment's `voted`, a poll vote's `at`), so
 *   nobody hidden is named there.
 * - A question they added to the icebreakers keeps its place in the
 *   rotation, without their name, as the site's own questions are. Taking it
 *   out would move every question after it by a day for this member only, so
 *   they would be answering a different question from everyone else.
 */
export function screen(db: Db, sight: (did: string) => Sight): Db {
	/** Seen in full, a stub, or left out (null). */
	function veiled<T extends { by: Author; veil?: Veil }>(item: T, blank: Partial<T>): T | null {
		const seen = sight(item.by.id);
		if (seen === 'wait') return null;
		if (seen === null) return item;
		if (seen === 'mute') return { ...item, veil: 'mute' };
		return { ...item, ...blank, by: { id: item.by.id, name: '' }, veil: 'block' };
	}
	const some = <T>(list: (T | null)[]) => list.filter((item): item is T => item !== null);
	const shown = <T extends { by: { id: string } }>(list: readonly T[]) =>
		list.filter((item) => sight(item.by.id) === null);
	const named = (did: string) => sight(did) === null;

	const threads = some(db.threads.map((thread) => veiled(thread, { title: '', body: '' })));
	const threadIds = new Set(threads.map((thread) => thread.id));
	const polls = some(
		db.polls.map((poll) => {
			const kept = veiled(poll, { question: '', options: poll.options.map(() => '') });
			if (!kept || kept.votes.every((vote) => named(vote.by))) return kept;
			return {
				...kept,
				votes: kept.votes.map((vote) =>
					named(vote.by) ? vote : { by: vote.by, picks: vote.picks }
				)
			};
		})
	);
	const pollIds = new Set(polls.map((poll) => poll.id));
	const answers = shown(db.answers);
	const answerIds = new Set(answers.map((answer) => answer.id));

	return {
		v: 1,
		messages: some(db.messages.map((message) => veiled(message, { text: '' }))),
		threads,
		replies: some(
			db.replies
				.filter((reply) => threadIds.has(reply.thread))
				.map((reply) => veiled(reply, { body: '' }))
		),
		experiments: shown(db.experiments).map((experiment) =>
			experiment.voted?.some((vote) => !named(vote.by))
				? { ...experiment, voted: experiment.voted.filter((vote) => named(vote.by)) }
				: experiment
		),
		scores: shown(db.scores),
		answers,
		answerReplies: some(
			db.answerReplies
				.filter((reply) => answerIds.has(reply.answer))
				.map((reply) => veiled(reply, { body: '' }))
		),
		questions: db.questions.map((question) =>
			question.by && !named(question.by.id)
				? { id: question.id, text: question.text, at: question.at }
				: question
		),
		polls,
		comments: some(
			db.comments
				.filter((comment) => pollIds.has(comment.poll))
				.map((comment) => veiled(comment, { body: '' }))
		),
		drawings: shown(db.drawings),
		notes: shown(db.notes),
		// Still counted, as votes are, but marked, so nobody is named or told of them.
		reactions: db.reactions.flatMap((reaction) => {
			const seen = sight(reaction.by);
			if (seen === 'wait') return [];
			return [seen ? { ...reaction, veil: seen } : reaction];
		})
	};
}

/** What a stub stands in for. */
export type Stubbed = 'message' | 'thread' | 'reply' | 'poll' | 'comment' | 'post' | 'album';

const PLURAL: Record<Stubbed, string> = {
	message: 'messages',
	thread: 'threads',
	reply: 'replies',
	poll: 'polls',
	comment: 'comments',
	post: 'posts',
	album: 'albums'
};

/**
 * What a stub says: how many things it stands for, and why, without a name.
 * A block's reads the same whoever blocked whom. `people` is how many wrote
 * them, said only for a mute: whom the member mutes is theirs to know.
 */
export function sayVeiled(veil: Veil, what: Stubbed, n = 1, people = 1): string {
	const things =
		n === 1
			? `${/^[aeiou]/.test(what) ? 'An' : 'A'} ${what}`
			: `${n.toLocaleString('en')} ${PLURAL[what]}`;
	if (veil === 'block') return `${things} hidden because of a block`;
	return `${things} from ${people === 1 ? 'someone' : 'people'} you mute`;
}
