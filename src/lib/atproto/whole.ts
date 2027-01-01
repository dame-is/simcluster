/**
 * One of the group's spaces read from the group's host alone, for a first
 * visit to open on (./copy.ts, `lay`).
 *
 * Each member's records are on their own server, and reading them all from
 * there is as slow as the slowest of those servers. The group's host keeps
 * an index of each of its spaces, for its own pages, and lists what is in it
 * to whoever the space lets read it, a page at a time
 * (`org.atgrp.internal.listSpaceRecords`). It checks that they may on every
 * call, catches its index up first, and leaves out what the group has taken
 * down. That method is the host software's own and not part of the
 * Atmosphere Groups spec, so another host may not have it.
 *
 * It is a head start and no more. Members' own servers are read all the
 * same, and what they say goes over what this said: their answers can be
 * checked, and only from them can the next visit ask for just what changed.
 * Without the permission (WHOLE_SCOPES), or with a host that does not
 * answer, the space opens as it does without this.
 *
 * The host may wait up to five seconds before each page for a member's
 * server to answer it, and a page can only be asked for once the one before
 * it has come. So a long list with a silent server costs five seconds for
 * every hundred records. The newest page of every kind is asked for at once,
 * which is one wait for all of them, and is handed over as soon as it is
 * there, with word of which kinds have more to come (`short`). The older
 * pages follow, each handed over as it comes. The chat opens on the newest
 * lines; a room that counts, ranks or lists things waits for all of its own
 * (`NEEDS`). The group's labels are waited for whole before anything is
 * handed over, so nothing the group has hidden shows while they come.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';
import type { RoomId } from '#lib/rooms.ts';
import { COLLECTIONS, GROUP, LABEL, WHOLE_METHOD } from './config.ts';
import type { Copied, Got } from './copy.ts';
import { asPerson } from './host.ts';
import { grantsReadingWhole } from './scope.ts';

/** The most records a page may hold, by the method's lexicon. */
const PAGE = 100;

/** A record as the host lists it: `uri` is the space's address, whose it is, its collection and its key. */
type Listed = { uri?: unknown; cid?: unknown; value?: unknown };
type Answer = { records?: Listed[]; cursor?: string };

/** One listed record, or null for anything that is not a record of this space. */
export function listedRecord(raw: Listed | null | undefined, space: string): Copied | null {
	const { uri, cid, value } = raw ?? {};
	if (typeof uri !== 'string' || typeof cid !== 'string' || !uri.startsWith(`${space}/`)) {
		return null;
	}
	const [repo, collection, rkey, ...rest] = uri.slice(space.length + 1).split('/');
	if (!repo?.startsWith('did:') || !collection || !rkey || rest.length) return null;
	if (!value || typeof value !== 'object') return null;
	return { repo, collection, rkey, cid, value: jsonToLex(value as JsonValue) };
}

/**
 * The kinds of record each room that keeps what people do has to have all
 * of before it opens, since a leaderboard, a tally or a board with some of
 * it missing would be wrong and not only short. The chat needs none: its
 * older lines go in above the ones being read (src/lib/talk/Channel.svelte).
 * Reactions are in no list here. They follow what they are on, so for a
 * moment an older thing can show fewer than it has.
 */
export const NEEDS: Partial<Record<RoomId, readonly string[]>> = {
	chat: [],
	arcade: [COLLECTIONS.score],
	icebreakers: [COLLECTIONS.question, COLLECTIONS.answer, COLLECTIONS.reply],
	polls: [COLLECTIONS.poll, COLLECTIONS.ballot, COLLECTIONS.reply],
	/** Create, which holds the Whiteboard and the group's shelf of tapes. */
	whiteboard: [COLLECTIONS.drawing, COLLECTIONS.note, COLLECTIONS.tape],
	forum: [COLLECTIONS.thread, COLLECTIONS.reply]
};

/**
 * Hand over (`got`) what the host has of these kinds in a space: first the
 * newest page of every kind together, with all of the group's labels there,
 * which say what is hidden and what is pinned, and then each older page as
 * it comes. Nothing is handed over when this sign-in may not ask. It throws
 * when a page can't be read; if that is one of the first, nothing has been
 * handed over by then.
 */
export async function readWhole(
	session: OAuthSession,
	space: string,
	collections: readonly string[],
	signal: AbortSignal,
	got: Got
): Promise<void> {
	const { scope } = await session.getTokenInfo(false);
	if (!grantsReadingWhole(scope)) return;

	async function page(collection: string, cursor?: string) {
		signal.throwIfAborted();
		const answer: Answer = await asPerson<Answer>(session, WHOLE_METHOD, {
			query: { group: GROUP.did, space, collection, limit: PAGE, cursor },
			signal
		});
		const records = (answer.records ?? []).flatMap((raw) => listedRecord(raw, space) ?? []);
		// A cursor that does not move would have it ask for ever.
		return { records, next: answer.cursor === cursor ? undefined : answer.cursor };
	}

	async function labels() {
		const found: Copied[] = [];
		let next: string | undefined;
		do {
			const more = await page(LABEL, next);
			found.push(...more.records);
			next = more.next;
		} while (next);
		return found;
	}

	const kinds = [...new Set(collections)].filter((kind) => kind !== LABEL);
	const [hides, ...newest] = await Promise.all([
		labels(),
		...kinds.map(async (kind) => ({ kind, ...(await page(kind)) }))
	]);
	const short = new Set(newest.flatMap(({ kind, next }) => (next ? [kind] : [])));
	got([...hides, ...newest.flatMap(({ records }) => records)], new Set(short));
	await Promise.all(
		newest.map(async ({ kind, next }) => {
			while (next) {
				const older = await page(kind, next);
				next = older.next;
				if (!next) short.delete(kind);
				got(older.records, new Set(short));
			}
		})
	);
}
