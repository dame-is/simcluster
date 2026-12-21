/**
 * Reading what a sign-in was granted. A person's server answers each sign-in
 * with the scopes it granted (https://atproto.com/specs/permission), and the
 * site asks that answer about the things it asks for only when they are
 * wanted: may this sign-in make, edit and delete Bluesky posts? Like and
 * repost from the Feed? Follow and block? May it publish the person's Aturi
 * declaration? May it post an announcement, and read their Bluesky
 * notifications? May it opt them out of Crossings, and back in? May it file
 * an issue on the site's repository on Tangled? May it see whom they mute?
 * Pure, so it can be tested.
 */

import {
	ANNOUNCEMENT,
	APPVIEW_AUDIENCE,
	APPVIEW_METHODS,
	BLUESKY,
	BSKY_METHODS,
	DECLARATION,
	GRAPH,
	MUTE_METHODS,
	NOTIFY_METHOD,
	OPTOUT,
	TANGLED_ATTESTATION,
	TANGLED_WRITE
} from './config.ts';

const POST = 'app.bsky.feed.post';

/** A scope string's resource and its parameters, with the positional part under `positional`. */
function parse(scope: string): {
	resource: string;
	params: URLSearchParams;
	positional: string | null;
} {
	const q = scope.indexOf('?');
	const head = q === -1 ? scope : scope.slice(0, q);
	const params = new URLSearchParams(q === -1 ? '' : scope.slice(q + 1));
	const colon = head.indexOf(':');
	if (colon === -1) return { resource: head, params, positional: null };
	return {
		resource: head.slice(0, colon),
		params,
		positional: decodeURIComponent(head.slice(colon + 1))
	};
}

export type PostAction = 'create' | 'update' | 'delete';

/**
 * Whether `granted`, a space-separated scope list, lets a sign-in do
 * `action` to records of a collection (Bluesky posts unless another is
 * named): a `repo` permission for it (or every collection) that allows it,
 * or the old `transition:generic`, which allows nearly everything.
 */
export function grants(
	granted: string | null | undefined,
	action: PostAction,
	collection = POST
): boolean {
	for (const scope of (granted ?? '').split(/\s+/).filter(Boolean)) {
		if (scope === 'transition:generic') return true;
		const { resource, params, positional } = parse(scope);
		if (resource !== 'repo') continue;
		const collections = positional !== null ? [positional] : params.getAll('collection');
		const actions = params.getAll('action');
		if (
			collections.some((c) => c === collection || c === '*') &&
			(!actions.length || actions.includes(action))
		) {
			return true;
		}
	}
	return false;
}

/** Whether a sign-in may make, edit and delete posts: all three, which the site asks for together. */
export const grantsPosting = (granted: string | null | undefined) =>
	grants(granted, 'create') && grants(granted, 'update') && grants(granted, 'delete');

/** Whether a sign-in may publish the person's Aturi declaration: make it, and replace it. */
export const grantsDeclaring = (granted: string | null | undefined) =>
	grants(granted, 'create', DECLARATION) && grants(granted, 'update', DECLARATION);

/**
 * Whether `granted` lets a sign-in call method `nsid` at service `aud`
 * through the person's server: an `rpc` permission naming the method (or
 * every method) for that service (or every service), or the old
 * `transition:generic`.
 */
export function grantsRpc(granted: string | null | undefined, nsid: string, aud: string): boolean {
	for (const scope of (granted ?? '').split(/\s+/).filter(Boolean)) {
		if (scope === 'transition:generic') return true;
		const { resource, params, positional } = parse(scope);
		if (resource !== 'rpc') continue;
		const methods = positional !== null ? [positional] : params.getAll('lxm');
		const audiences = params.getAll('aud');
		if (
			methods.some((m) => m === nsid || m === '*') &&
			audiences.some((a) => a === aud || a === '*')
		) {
			return true;
		}
	}
	return false;
}

/** Whether a sign-in may post an announcement and take one down. */
export const grantsAnnouncing = (granted: string | null | undefined) =>
	grants(granted, 'create', ANNOUNCEMENT) && grants(granted, 'delete', ANNOUNCEMENT);

/** Whether a sign-in may read the person's Bluesky notifications, from Bluesky's AppView. */
export const grantsNotifying = (granted: string | null | undefined) =>
	grantsRpc(granted, NOTIFY_METHOD, APPVIEW_AUDIENCE);

/** Whether a sign-in may read whom the person mutes, and which lists (src/lib/blocks). */
export const grantsReadingMutes = (granted: string | null | undefined) =>
	Object.values(MUTE_METHODS).every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

/** Whether a sign-in may opt the person out of Crossings and back in: make the record, and delete it. */
export const grantsOptingOut = (granted: string | null | undefined) =>
	grants(granted, 'create', OPTOUT) && grants(granted, 'delete', OPTOUT);

/**
 * Whether a sign-in may file an issue on a repository on Tangled, whose DID
 * is `repo`: get a token from the person's server for making a record
 * there, and write the note in their own account that the issue is theirs.
 */
export const grantsFiling = (granted: string | null | undefined, repo = '*') =>
	grantsRpc(granted, TANGLED_WRITE, repo) && grants(granted, 'create', TANGLED_ATTESTATION);

/**
 * Whether a sign-in may like and repost from the Feed: make and delete
 * likes and reposts, and read posts as the person sees them through their
 * server, which is how the Feed knows what they have already liked.
 */
export const grantsReacting = (granted: string | null | undefined) =>
	[BLUESKY.like, BLUESKY.repost].every(
		(collection) => grants(granted, 'create', collection) && grants(granted, 'delete', collection)
	) && APPVIEW_METHODS.every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

/**
 * Whether a sign-in may follow and block: make and delete both kinds of
 * record, and read a profile as the person sees it, for who they know in
 * common with an account.
 */
export const grantsFollowing = (granted: string | null | undefined) =>
	Object.values(GRAPH).every(
		(collection) => grants(granted, 'create', collection) && grants(granted, 'delete', collection)
	) && Object.values(BSKY_METHODS).every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

/**
 * Whether `asked`, the space-separated scopes a sign-in asked for, takes in
 * every one of `wanted`. A sign-in that asked for more than signing in asks
 * for now (as those from before the Bluesky parts were made optional did)
 * still has all it needs; one that asked for less is from before the site
 * wanted something, and has to sign in again.
 */
export function asksFor(asked: string | null | undefined, wanted: readonly string[]): boolean {
	const had = new Set((asked ?? '').split(/\s+/).filter(Boolean));
	return wanted.every((scope) => had.has(scope));
}

/**
 * What to tell someone whose server turned a sign-in away, before it began,
 * because of what the sign-in asked for (an OAuth `invalid_scope` answer):
 * in the server's own words where it gave some. Null for any other failure.
 *
 * A server checks what a sign-in asks for against the site's list of what it
 * may ask for (its client metadata, src/lib/atproto/client-metadata.ts), and
 * may keep a copy of that list for a while: the reference server keeps one
 * for up to ten minutes. So just after the site starts asking for something
 * new, a sign-in can be turned away for asking for it, and works later.
 */
export function scopeRefusal(e: unknown): string | null {
	if (!e || typeof e !== 'object') return null;
	const { error, errorDescription } = e as { error?: unknown; errorDescription?: unknown };
	if (error !== 'invalid_scope') return null;
	const said = typeof errorDescription === 'string' ? errorDescription.trim() : '';
	return [
		'Your server turned down what the site asks for.',
		said ? `It said: “${said}”.` : '',
		'It may still have an old copy of the list of what this site may ask for (some keep one for up to ten minutes), so try again in a few minutes.'
	]
		.filter(Boolean)
		.join(' ');
}
