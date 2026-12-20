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
 * Pure, so it can be tested without a browser.
 */

import type { Db } from '#lib/data/types.ts';

/** Why someone is hidden: the member blocks them, they block the member, or the member mutes them. */
export type Why = 'blocking' | 'blockedBy' | 'muted';

/** How the member stands with one account, as far as their copy of the site has read. */
export type Standing = {
	/** The member blocks them, directly or with a moderation list they subscribe to. */
	blocking?: boolean;
	/** They block the member, directly or with a moderation list they subscribe to. */
	blockedBy?: boolean;
	/** The member mutes them, directly or with a mute list. */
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
 * Whether the member's copy of the rooms keeps an account out of sight:
 * never the member themselves; anyone hidden for a block either way or a
 * mute they chose to hide; and anyone whose blocks aren't `known` yet, so
 * someone who blocks the member isn't shown even for a moment. An account
 * whose blocks couldn't be read counts as known, and is shown: a server that
 * is down shouldn't hide someone for good.
 */
export function keeps(
	me: string,
	did: string,
	standing: Standing,
	known: boolean,
	hideMutes: boolean
): boolean {
	if (did === me) return false;
	if (whyHidden(standing, hideMutes)) return true;
	return !known;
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

/**
 * A page of someone's block records (`com.atproto.repo.listRecords`,
 * `app.bsky.graph.block`): the accounts they block.
 */
export const blockPage = (answer: unknown): Page =>
	page(answer, 'records', (record) => {
		const subject = obj(obj(record)?.value)?.subject;
		return isDid(subject) ? subject : null;
	});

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
 * The rooms as the member sees them, with whoever `hides` names taken out:
 * whatever they wrote, and their place in the room. A thread or poll of
 * theirs goes with the replies and comments under it.
 *
 * Some things stay, so the rooms add up the same for every member:
 *
 * - Votes in the Lab and in polls still count, as a like from a blocked
 *   account still counts on Bluesky. Their names come off what the
 *   notifications read (an experiment's `voted`, a poll vote's `at`), so
 *   nobody hidden is named there.
 * - A question they added to the icebreakers keeps its place in the
 *   rotation, without their name, as the site's own questions are. Taking it
 *   out would move every question after it by a day for this member only, so
 *   they would be answering a different question from everyone else.
 *
 * A reply of theirs that others answered is left out, and the forum shows a
 * stand-in where it was, as it does for one that is gone
 * (src/lib/forum/tree.ts).
 */
export function screen(db: Db, hides: (did: string) => boolean): Db {
	const shown = <T extends { by: { id: string } }>(list: readonly T[]) =>
		list.filter((item) => !hides(item.by.id));

	const threads = shown(db.threads);
	const threadIds = new Set(threads.map((thread) => thread.id));
	const polls = shown(db.polls).map((poll) =>
		poll.votes.some((vote) => hides(vote.by))
			? {
					...poll,
					votes: poll.votes.map((vote) =>
						hides(vote.by) ? { by: vote.by, picks: vote.picks } : vote
					)
				}
			: poll
	);
	const pollIds = new Set(polls.map((poll) => poll.id));

	return {
		v: 1,
		messages: shown(db.messages),
		threads,
		replies: shown(db.replies).filter((reply) => threadIds.has(reply.thread)),
		experiments: shown(db.experiments).map((experiment) =>
			experiment.voted?.some((vote) => hides(vote.by))
				? { ...experiment, voted: experiment.voted.filter((vote) => !hides(vote.by)) }
				: experiment
		),
		scores: shown(db.scores),
		answers: shown(db.answers),
		questions: db.questions.map((question) =>
			question.by && hides(question.by.id)
				? { id: question.id, text: question.text, at: question.at }
				: question
		),
		polls,
		comments: shown(db.comments).filter((comment) => pollIds.has(comment.poll)),
		drawings: shown(db.drawings),
		notes: shown(db.notes)
	};
}
