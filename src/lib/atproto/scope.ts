/**
 * Reading what a sign-in was granted. A person's server answers each sign-in
 * with the scopes it granted (https://atproto.com/specs/permission), and the
 * site asks that answer three questions: may this sign-in make, edit and
 * delete Bluesky posts? May it publish the person's Aturi declaration? And
 * may it opt them out of Crossings, and back in? Pure, so it can be tested.
 */

import { DECLARATION, OPTOUT } from './config.ts';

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

/** Whether a sign-in may opt the person out of Crossings and back in: make the record, and delete it. */
export const grantsOptingOut = (granted: string | null | undefined) =>
	grants(granted, 'create', OPTOUT) && grants(granted, 'delete', OPTOUT);
