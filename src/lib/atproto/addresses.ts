/**
 * Where a record is in the rooms space: the key it is kept under in memory,
 * its id in the rooms (`repo/rkey`), and its URI. Kept apart from records.ts,
 * which loads the rooms' lexicons, so that what only needs an address does
 * not load them. records.ts exports all of it too.
 */

import { ROOMS_SPACE } from './config.ts';

/** A record as read from the space: whose repo it is in, where, and what it says. */
export type Rec = { repo: string; collection: string; rkey: string; value: unknown };

/** The key a record is kept under in memory. */
export const keyOf = (repo: string, collection: string, rkey: string) =>
	`${repo} ${collection} ${rkey}`;

/** A record's id in the rooms: its repo and key, which is unique within one collection. */
export const idOf = (repo: string, rkey: string) => `${repo}/${rkey}`;

/** A record's address in the space, as replies and votes point at it. */
export const uriOf = (repo: string, collection: string, rkey: string) =>
	`${ROOMS_SPACE}/${repo}/${collection}/${rkey}`;

export type Address = { repo: string; collection: string; rkey: string };

/** The repo, collection and key a URI in this space points at; null for anything else. */
export function parseIn(space: string, uri: string): Address | null {
	const prefix = `${space}/`;
	if (!uri.startsWith(prefix)) return null;
	const parts = uri.slice(prefix.length).split('/');
	if (parts.length !== 3 || parts.some((part) => !part)) return null;
	const [repo, collection, rkey] = parts;
	return repo.startsWith('did:') ? { repo, collection, rkey } : null;
}

/** The repo, collection and key a URI in the rooms space points at; null for anything else. */
export const parseUri = (uri: string): Address | null => parseIn(ROOMS_SPACE, uri);

export function uriOfId(collection: string, id: string): string | null {
	const at = id.lastIndexOf('/');
	if (at < 1) return null;
	return uriOf(id.slice(0, at), collection, id.slice(at + 1));
}
