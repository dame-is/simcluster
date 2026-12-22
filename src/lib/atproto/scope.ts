/**
 * Reading what a sign-in was granted. A person's server answers each sign-in
 * with the scopes it granted (https://atproto.com/specs/permission), and the
 * site asks that answer about the things it asks for only when they are
 * wanted: may this sign-in make, edit and delete Bluesky posts? Like and
 * repost from the Feed? Follow and block? May it publish the person's Aturi
 * declaration? May it post an announcement, and read their Bluesky
 * notifications? May it opt them out of Crossings, and back in? May it file
 * an issue on the site's repository on Tangled? May it see whom they mute?
 * May it use the Photos room? May it have the group's host list what is in a
 * space? Pure, so it can be tested.
 */

import {
	ANNOUNCEMENT,
	APPVIEW_AUDIENCE,
	APPVIEW_METHODS,
	BLUESKY,
	BSKY_METHODS,
	DECLARATION,
	GRAIN,
	GRAPH,
	GROUP,
	LABEL_PREFS_METHOD,
	MUTE_METHODS,
	NOTIFY_METHOD,
	OPTOUT,
	HOST_AUDIENCE,
	TANGLED_ATTESTATION,
	TANGLED_WRITE,
	WHOLE_METHOD
} from './config.ts';
import { PUSH_AUDIENCE, REGISTER_METHOD, RELAY_METHOD } from '#lib/push/config.ts';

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

/**
 * Whether a sign-in may ask the person's server for the push service's
 * proofs: that a device is theirs, and that a relay is from them.
 */
export const grantsPushing = (granted: string | null | undefined) =>
	grantsRpc(granted, REGISTER_METHOD, PUSH_AUDIENCE) &&
	grantsRpc(granted, RELAY_METHOD, PUSH_AUDIENCE);

/** Whether a sign-in may read whom the person mutes, and which lists (src/lib/blocks). */
export const grantsReadingMutes = (granted: string | null | undefined) =>
	Object.values(MUTE_METHODS).every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

/** Whether a sign-in may read the person's choices about content warnings on Bluesky (src/lib/labels). */
export const grantsReadingLabelPrefs = (granted: string | null | undefined) =>
	grantsRpc(granted, LABEL_PREFS_METHOD, APPVIEW_AUDIENCE);

/** Whether a sign-in may have the group's host list what is in one of its spaces (./whole.ts). */
export const grantsReadingWhole = (granted: string | null | undefined) =>
	grantsRpc(granted, WHOLE_METHOD, HOST_AUDIENCE);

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

/** A space action a sign-in may be granted: reading anyone's records in it, or writing one's own. */
export type SpaceAction = 'read' | 'create' | 'update' | 'delete';

/**
 * Whether `granted` lets a sign-in do each of `actions` to each of
 * `collections` in the space of type `type` keyed `skey` whose authority is
 * `authority`: a `space` permission naming that type (or any), that
 * authority (or any; with none it means the person's own spaces only), that
 * key (or any, or none given), the collections (or every one), and the
 * actions (all, when none are given).
 */
export function grantsSpace(
	granted: string | null | undefined,
	space: { type: string; authority: string; skey: string },
	collections: readonly string[],
	actions: readonly SpaceAction[]
): boolean {
	const left = new Set(collections.flatMap((c) => actions.map((a) => `${c} ${a}`)));
	for (const scope of (granted ?? '').split(/\s+/).filter(Boolean)) {
		const { resource, params, positional } = parse(scope);
		if (resource !== 'space') continue;
		if (positional !== space.type && positional !== '*') continue;
		const authority = params.get('authority');
		if (authority !== space.authority && authority !== '*') continue;
		const skey = params.get('skey');
		if (skey !== null && skey !== space.skey && skey !== '*') continue;
		const named = params.getAll('collection');
		const may = params.getAll('action');
		for (const c of collections) {
			if (!named.includes(c) && !named.includes('*')) continue;
			for (const a of actions) if (!may.length || may.includes(a)) left.delete(`${c} ${a}`);
		}
		if (!left.size) return true;
	}
	return false;
}

/**
 * Whether `granted` lets a sign-in upload files of type `mime` (image/jpeg,
 * say): a `blob` permission that accepts it, by its type, its kind
 * (image/*) or anything.
 */
export function grantsBlob(granted: string | null | undefined, mime: string): boolean {
	const kind = `${mime.split('/')[0]}/*`;
	for (const scope of (granted ?? '').split(/\s+/).filter(Boolean)) {
		const { resource, params, positional } = parse(scope);
		if (resource !== 'blob') continue;
		const accepts = positional !== null ? [positional] : params.getAll('accept');
		if (accepts.some((a) => a === mime || a === kind || a === '*/*')) return true;
	}
	return false;
}

/**
 * Whether a sign-in may use the Photos room: read the group's pool, put
 * albums, favourites and comments in it and delete them, and upload the
 * pictures.
 */
export const grantsPhotos = (granted: string | null | undefined) =>
	grantsSpace(
		granted,
		{ type: GRAIN.type, authority: GROUP.did, skey: 'self' },
		Object.values(GRAIN.collections),
		['read', 'create', 'delete']
	) && grantsBlob(granted, 'image/jpeg');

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
