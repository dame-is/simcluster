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
 * For a member whose own server keeps no spaces it is not a head start but
 * the only way to read one (./by-host.ts).
 *
 * Each kind of record is asked for on its own and all at once. A page can
 * only be asked for once the one before it has come, and the host may wait a
 * few seconds before each for a member's server to answer it.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';
import { GROUP, LABEL, WHOLE_METHOD } from './config.ts';
import type { Copied } from './copy.ts';
import { asPerson } from './host.ts';
import { grantsReadingWhole } from './scope.ts';

/** The most records a page may hold, by the method's lexicon. */
const PAGE = 100;

/** A record as the host lists it: `uri` is the space's address, whose it is, its collection and its key. */
type Listed = { uri?: unknown; cid?: unknown; value?: unknown };
export type Answer = { records?: Listed[]; cursor?: string };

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
 * Everything the host has of these kinds in a space, and of the group's
 * labels there, which say what is hidden and what is pinned. All of it or
 * nothing: null when this sign-in may not ask, and it throws when any of it
 * could not be read.
 */
export async function readWhole(
	session: OAuthSession,
	space: string,
	collections: readonly string[],
	signal: AbortSignal
): Promise<Copied[] | null> {
	const { scope } = await session.getTokenInfo(false);
	if (!grantsReadingWhole(scope)) return null;
	const kinds = [...new Set([...collections, LABEL])];
	const lists = await Promise.all(
		kinds.map(async (collection) => {
			const found: Copied[] = [];
			let cursor: string | undefined;
			do {
				signal.throwIfAborted();
				const answer: Answer = await asPerson<Answer>(session, WHOLE_METHOD, {
					query: { group: GROUP.did, space, collection, limit: PAGE, cursor },
					signal
				});
				for (const raw of answer.records ?? []) {
					const rec = listedRecord(raw, space);
					if (rec) found.push(rec);
				}
				// A cursor that does not move would have it ask for ever.
				cursor = answer.cursor === cursor ? undefined : answer.cursor;
			} while (cursor);
			return found;
		})
	);
	return lists.flat();
}
