/**
 * Where a post lives: its page in the Feed room, and on Bluesky. A post's
 * page names it by its account's DID and its record key, so the address
 * stays readable and survives a change of handle.
 */

import { resolve } from '$app/paths';
import { client } from '#lib/clients/client.svelte.ts';
import { parseAtUri } from './types.ts';

/** The `post` parameter for a post: `did/rkey`. */
export const postKey = (uri: string) => {
	const parts = parseAtUri(uri);
	return parts ? `${parts.did}/${parts.rkey}` : '';
};

/** The post a `post` parameter names, as an at:// URI, or null when it names none. */
export function uriFromKey(key: string | null): string | null {
	const match = /^(did:[a-z]+:[a-zA-Z0-9._:%-]+)\/([a-zA-Z0-9._~:-]{1,512})$/.exec(key ?? '');
	return match ? `at://${match[1]}/app.bsky.feed.post/${match[2]}` : null;
}

/** A post's page in the Feed room. */
export const postHref = (uri: string) =>
	resolve(`/feed?post=${postKey(uri).replace(/[^\w:.~/-]/g, encodeURIComponent)}`);

/** The post on bsky.app: the address to copy and pass on, whichever app the visitor uses. */
export function bskyAppPost(uri: string): string {
	const parts = parseAtUri(uri);
	return parts ? `https://bsky.app/profile/${parts.did}/post/${parts.rkey}` : 'https://bsky.app';
}

/** The post on Bluesky, in the app the visitor reads Bluesky with (#lib/clients). */
export const blueskyPost = (uri: string) => client.link(bskyAppPost(uri));
