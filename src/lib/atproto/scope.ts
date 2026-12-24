/**
 * Reading what a sign-in was granted, one function for each thing the site
 * asks for. A person's server answers each sign-in with the scopes it granted
 * (https://atproto.com/specs/permission).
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
	GROUP_SPACES,
	LABEL_PREFS_METHOD,
	LABELER_AUDIENCE,
	MUTE_METHODS,
	NEEDED_SPACES,
	OPTOUT,
	HOST_AUDIENCE,
	SCOPES,
	SCORES_METHOD,
	TANGLED_ATTESTATION,
	TANGLED_WRITE,
	WHOLE_METHOD
} from './config.ts';
import {
	CHANNEL_TYPE,
	COLLECTIONS as COLIBRI_RECORDS,
	type ColibriChannel
} from '#lib/colibri/address.ts';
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
 * `action` to records of a collection: by a `repo` permission for it, or by
 * the old `transition:generic`, which allows nearly everything.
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

export const grantsPosting = (granted: string | null | undefined) =>
	grants(granted, 'create') && grants(granted, 'update') && grants(granted, 'delete');

export const grantsDeclaring = (granted: string | null | undefined) =>
	grants(granted, 'create', DECLARATION) && grants(granted, 'update', DECLARATION);

/**
 * Whether `granted` lets a sign-in call method `nsid` at service `aud`
 * through the person's server: by an `rpc` permission for it, or by the old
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

export const grantsAnnouncing = (granted: string | null | undefined) =>
	grants(granted, 'create', ANNOUNCEMENT) && grants(granted, 'delete', ANNOUNCEMENT);

export const grantsPushing = (granted: string | null | undefined) =>
	grantsRpc(granted, REGISTER_METHOD, PUSH_AUDIENCE) &&
	grantsRpc(granted, RELAY_METHOD, PUSH_AUDIENCE);

export const grantsReadingMutes = (granted: string | null | undefined) =>
	Object.values(MUTE_METHODS).every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

export const grantsReadingLabelPrefs = (granted: string | null | undefined) =>
	grantsRpc(granted, LABEL_PREFS_METHOD, APPVIEW_AUDIENCE);

export const grantsReadingScores = (granted: string | null | undefined) =>
	grantsRpc(granted, SCORES_METHOD, LABELER_AUDIENCE);

export const grantsReadingWhole = (granted: string | null | undefined) =>
	grantsRpc(granted, WHOLE_METHOD, HOST_AUDIENCE);

export const grantsOptingOut = (granted: string | null | undefined) =>
	grants(granted, 'create', OPTOUT) && grants(granted, 'delete', OPTOUT);

/** Whether a sign-in may file an issue on the Tangled repository whose DID is `repo`. */
export const grantsFiling = (granted: string | null | undefined, repo = '*') =>
	grantsRpc(granted, TANGLED_WRITE, repo) && grants(granted, 'create', TANGLED_ATTESTATION);

export const grantsReacting = (granted: string | null | undefined) =>
	[BLUESKY.like, BLUESKY.repost].every(
		(collection) => grants(granted, 'create', collection) && grants(granted, 'delete', collection)
	) && APPVIEW_METHODS.every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

export const grantsFollowing = (granted: string | null | undefined) =>
	Object.values(GRAPH).every(
		(collection) => grants(granted, 'create', collection) && grants(granted, 'delete', collection)
	) && Object.values(BSKY_METHODS).every((nsid) => grantsRpc(granted, nsid, APPVIEW_AUDIENCE));

export type SpaceAction = 'read' | 'create' | 'update' | 'delete';

/**
 * Whether `granted` lets a sign-in do each of `actions` to each of
 * `collections` in a space. A `space` permission with no authority means the
 * person's own spaces only, and one with no actions means all of them.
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
 * Whether a sign-in as the group was given anything in the group's spaces of
 * this type, for telling one from before the site asked for that. It asks
 * no more than that, since each host may write what it grants its own way:
 * what this lets through, the host can still refuse.
 */
export const reachesSpace = (granted: string | null | undefined, type: string): boolean =>
	(granted ?? '').split(/\s+/).some((scope) => {
		const { resource, positional } = parse(scope);
		return resource === 'space' && (positional === type || positional === '*');
	});

/** Whether `granted` lets a sign-in upload files of type `mime` (image/jpeg, say). */
function grantsBlob(granted: string | null | undefined, mime: string): boolean {
	const kind = `${mime.split('/')[0]}/*`;
	for (const scope of (granted ?? '').split(/\s+/).filter(Boolean)) {
		const { resource, params, positional } = parse(scope);
		if (resource !== 'blob') continue;
		const accepts = positional !== null ? [positional] : params.getAll('accept');
		if (accepts.some((a) => a === mime || a === kind || a === '*/*')) return true;
	}
	return false;
}

export const grantsPhotos = (granted: string | null | undefined) =>
	grantsSpace(
		granted,
		{ type: GRAIN.type, authority: GROUP.did, skey: 'self' },
		Object.values(GRAIN.collections),
		['read', 'create', 'delete']
	) && grantsBlob(granted, 'image/jpeg');

/** Whether a sign-in may read a channel of Colibri's, write and react in it, and take back what it wrote. */
export const grantsColibri = (
	granted: string | null | undefined,
	channel: Pick<ColibriChannel, 'community' | 'key'> | null
) =>
	!!channel &&
	grantsSpace(
		granted,
		{ type: CHANNEL_TYPE, authority: channel.community, skey: channel.key },
		Object.values(COLIBRI_RECORDS),
		['read', 'create', 'delete']
	);

/**
 * Whether `asked`, the space-separated scopes a sign-in asked for, takes in
 * every one of `wanted`. Asking for more than that is fine.
 */
export function asksFor(asked: string | null | undefined, wanted: readonly string[]): boolean {
	const had = new Set((asked ?? '').split(/\s+/).filter(Boolean));
	return wanted.every((scope) => had.has(scope));
}

/**
 * Whether a sign-in that asked for `asked` has all that signing in needs now.
 * It may have asked for the group's spaces all at once (GROUP_SPACES) or, as
 * sign-ins did before that, for each by name.
 */
export const coversSignIn = (asked: string | null | undefined) =>
	asksFor(
		asked,
		SCOPES.filter((scope) => scope !== GROUP_SPACES)
	) &&
	NEEDED_SPACES.every(({ type, collections }) =>
		grantsSpace(asked, { type, authority: GROUP.did, skey: 'self' }, collections, [
			'read',
			'create',
			'update',
			'delete'
		])
	);
