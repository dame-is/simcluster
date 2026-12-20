/**
 * How the signed-in person and another account stand with each other on
 * Bluesky: who follows whom, who blocks whom, and who they know in common.
 * This file reads Bluesky's answers and words them, and makes the records
 * that change them. It makes no requests (relations.svelte.ts does), so it
 * has tests.
 */

import { GRAPH } from '#lib/atproto/config.ts';
import { missingScope, notAllowed, XrpcError } from '#lib/atproto/xrpc.ts';

/**
 * One account as the signed-in person stands with it. Each field is the
 * URI of the record behind it, which is what undoing it needs.
 */
export type Relation = {
	/** Their follow of the account, in their own repo. */
	following?: string;
	/** The account's follow of them. */
	followedBy?: string;
	/** Their block of the account, in their own repo. */
	blocking?: string;
	/**
	 * The account's block of them. UNNAMED when Bluesky said there is one
	 * without naming the record, as a profile read as the person does
	 * (mergeViewer). It is never undone from here, so the URI isn't needed.
	 */
	blockedBy?: string;
	/** A moderation list they subscribe to blocks the account: the subscription, not a block of their own. */
	blockingByList?: string;
	/** The account subscribes to a moderation list that blocks them. */
	blockedByList?: string;
};

/** Someone the person follows who follows the account too. */
export type KnownFollower = { did: string; handle: string; displayName?: string; avatar?: string };

/** Who the person follows that follows the account: how many, and the first few by name. */
export type Known = { count: number; followers: KnownFollower[] };

export type GraphKind = keyof typeof GRAPH;

const obj = (v: unknown): Record<string, unknown> | null =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const isDid = (v: unknown): v is string => typeof v === 'string' && /^did:[a-z]+:\S+$/.test(v);

/** A record's address, taken apart, or null when it is not one. */
export function recordOf(uri: unknown): { repo: string; collection: string; rkey: string } | null {
	if (typeof uri !== 'string') return null;
	const match =
		/^at:\/\/([^/\s]+)\/([a-zA-Z][a-zA-Z0-9.-]*[a-zA-Z0-9])\/([A-Za-z0-9._:~-]{1,512})$/.exec(uri);
	return match ? { repo: match[1], collection: match[2], rkey: match[3] } : null;
}

const uriOf = (v: unknown) => (recordOf(v) ? (v as string) : undefined);

/** The fields of a relation that hold a record's URI, checked; anything else is left out. */
function relationFrom(raw: Record<string, unknown>, listUri: (v: unknown) => unknown): Relation {
	const relation: Relation = {};
	const following = uriOf(raw.following);
	const followedBy = uriOf(raw.followedBy);
	const blocking = uriOf(raw.blocking);
	const blockedBy = uriOf(raw.blockedBy);
	const blockingByList = uriOf(listUri(raw.blockingByList));
	const blockedByList = uriOf(listUri(raw.blockedByList));
	if (following) relation.following = following;
	if (followedBy) relation.followedBy = followedBy;
	if (blocking) relation.blocking = blocking;
	if (blockedBy) relation.blockedBy = blockedBy;
	if (blockingByList) relation.blockingByList = blockingByList;
	if (blockedByList) relation.blockedByList = blockedByList;
	return relation;
}

/**
 * The answer to `app.bsky.graph.getRelationships` for `viewer`, as a
 * relation per account. Accounts Bluesky does not know are left out, and
 * so is the whole answer if it is about someone else.
 */
export function readRelationships(answer: unknown, viewer: string): Map<string, Relation> {
	const found = new Map<string, Relation>();
	const body = obj(answer);
	if (!body || (body.actor !== undefined && body.actor !== viewer)) return found;
	for (const item of Array.isArray(body.relationships) ? body.relationships : []) {
		const raw = obj(item);
		if (!raw || raw.notFound === true || !isDid(raw.did)) continue;
		found.set(
			raw.did,
			relationFrom(raw, (v) => v)
		);
	}
	return found;
}

/** What `blockedBy` holds when Bluesky said the account blocks the person but not with which record. */
export const UNNAMED = 'unnamed';

/** What a profile read as the person says about how the two stand. */
export type ViewerRead = {
	/** The relation, without who blocks whom from the account's side: see `blockedBy`. */
	relation: Relation;
	/**
	 * Whether the account blocks the person, directly or with a list. A
	 * profile gives only yes or no here (`viewerState.blockedBy` is a
	 * boolean), unlike getRelationships, which names the record.
	 */
	blockedBy: boolean;
	known: Known;
};

/**
 * What a profile read as the person (`app.bsky.actor.getProfile` through
 * their server) says about them and the account: the same relation, and who
 * they know in common. Null when the answer is about someone else or says
 * nothing about the person.
 */
export function readViewer(answer: unknown, did: string): ViewerRead | null {
	const body = obj(answer);
	const viewer = obj(body?.viewer);
	if (!body || body.did !== did || !viewer) return null;
	// Here a list that blocks is given as the list itself, not its URI. And
	// blockedBy is a yes or no, not a record, so it is read on its own below.
	const relation = relationFrom(
		{ ...viewer, blockedBy: undefined, blockedByList: undefined },
		(v) => obj(v)?.uri
	);
	// A block by a list may also come as `blocking`, holding the list's address: the list says it.
	if (relation.blockingByList && recordOf(relation.blocking)?.collection !== GRAPH.block) {
		delete relation.blocking;
	}
	const raw = obj(viewer.knownFollowers);
	const count = raw?.count;
	const followers = (Array.isArray(raw?.followers) ? raw.followers : []).flatMap(
		(f): KnownFollower[] => {
			const p = obj(f);
			if (!p || !isDid(p.did) || typeof p.handle !== 'string') return [];
			return [
				{
					did: p.did,
					handle: p.handle,
					displayName:
						typeof p.displayName === 'string' && p.displayName.trim()
							? p.displayName.trim().slice(0, 64)
							: undefined,
					avatar:
						typeof p.avatar === 'string' && /^https:\/\//.test(p.avatar) ? p.avatar : undefined
				}
			];
		}
	);
	return {
		relation,
		blockedBy: viewer.blockedBy === true,
		known: {
			count:
				typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
					? Math.max(count, followers.length)
					: followers.length,
			followers: followers.slice(0, 5)
		}
	};
}

/**
 * The relation to keep once a profile has been read as the person: what it
 * says, which is newer than the public answer, with the account's block of
 * them carried over from what was known before. A profile only says yes or
 * no to that, so a block the public answer named keeps its record, and one
 * it didn't is kept as UNNAMED. A no takes any block from that side away.
 */
export function mergeViewer(before: Relation | undefined, read: ViewerRead): Relation {
	const out: Relation = { ...read.relation };
	if (!read.blockedBy) return out;
	if (before?.blockedBy) out.blockedBy = before.blockedBy;
	if (before?.blockedByList) out.blockedByList = before.blockedByList;
	if (!out.blockedBy && !out.blockedByList) out.blockedBy = UNNAMED;
	return out;
}

/** A new follow or block of `subject`, as a record for the person's own repo. */
export function newRecord(kind: GraphKind, subject: string, now = new Date()) {
	return { $type: GRAPH[kind], subject, createdAt: now.toISOString() };
}

/** The field of a relation that a follow or a block of one's own fills. */
export const FIELD = { follow: 'following', block: 'blocking' } as const satisfies Record<
	GraphKind,
	keyof Relation
>;

/**
 * The record behind a follow or block of the person's own, if it is one
 * this site may delete: in their repo, of the right kind. (A block that
 * comes from a moderation list is not: it is undone on the list.)
 */
export function ownRecord(relation: Relation | undefined, kind: GraphKind, viewer: string) {
	const record = recordOf(relation?.[FIELD[kind]]);
	return record && record.repo === viewer && record.collection === GRAPH[kind] ? record : null;
}

/** Whether anything stands in the way of following: a block, either way. */
export const blocked = (r: Relation | undefined) =>
	!!(r?.blocking || r?.blockedBy || r?.blockingByList || r?.blockedByList);

/**
 * One word on how an account stands with the person, for the small print
 * beside a follow button: a block either way, or whether the account follows
 * them. Whether they follow it is the button's to say.
 */
export function standingWord(r: Relation | undefined): string | null {
	if (r?.blocking || r?.blockingByList) return 'Blocked';
	if (r?.blockedBy || r?.blockedByList) return 'Blocks you';
	return r?.followedBy ? 'Follows you' : null;
}

/** The Directory's filter by follows: everyone, or the accounts that stand with the person one way. */
export type FollowFilter = 'all' | 'following' | 'followers' | 'mutual' | 'notFollowing';

export const FOLLOW_FILTERS: readonly FollowFilter[] = [
	'all',
	'following',
	'followers',
	'mutual',
	'notFollowing'
];

/**
 * Whether a filter by follows keeps an account. One not read yet is kept by
 * none but "all", and so is one with a block either way: a block hides
 * follows, here as on Bluesky (relationWords).
 */
export function keptBy(filter: FollowFilter, r: Relation | undefined): boolean {
	if (filter === 'all') return true;
	if (!r || blocked(r)) return false;
	if (filter === 'following') return !!r.following;
	if (filter === 'followers') return !!r.followedBy;
	if (filter === 'mutual') return !!(r.following && r.followedBy);
	return !r.following;
}

/** What to say about how the two stand, a few words at a time; nothing when there is nothing. */
export function relationWords(r: Relation | undefined): string[] {
	if (!r) return [];
	const words: string[] = [];
	const blocks = !!(r.blocking || r.blockingByList);
	const blockedBack = !!(r.blockedBy || r.blockedByList);
	if (blocks && blockedBack) words.push('You block each other');
	else if (r.blocking) words.push('You block them');
	else if (r.blockingByList) words.push('Blocked by a list you use');
	else if (blockedBack) words.push('Blocks you');
	// A block hides follows on Bluesky, so they are not mentioned beside one.
	if (!blocks && !blockedBack) {
		if (r.following && r.followedBy) words.push('You follow each other');
		else if (r.followedBy) words.push('Follows you');
		else if (r.following) words.push('You follow them');
	}
	return words;
}

/** Who to name of the people in common, and how many more there are. */
export function knownParts(known: Known, names = 2): { named: KnownFollower[]; others: number } {
	const named = known.followers.slice(0, names);
	return { named, others: Math.max(0, known.count - named.length) };
}

/** Words for a refusal from the person's server, or for a request that did not get there. */
export function sayGraph(e: unknown): string {
	if (e instanceof XrpcError) {
		if (missingScope(e.error)) return 'Your sign-in doesn’t allow this yet.';
		if (e.status === 401) return 'Your sign-in has run out. Sign in again to carry on.';
		if (notAllowed(e.error) || e.status === 403) return 'Your server refused this.';
		if (e.status === 429) return 'Your server asked to slow down. Try again in a minute.';
		if (e.status >= 500) return 'Your server didn’t answer. Try again in a moment.';
		return e.message;
	}
	return 'That didn’t go through. Try again in a moment.';
}
