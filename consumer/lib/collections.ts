/**
 * Which collections the consumer keeps: COLLECTIONS in its settings, a
 * comma-separated list of collection names (NSIDs). A name ending in .*
 * stands for every collection under it, as Jetstream reads it: app.bsky.*
 * is every Bluesky record, fm.teal.* every teal.fm one. The default is
 * app.bsky.* alone.
 *
 * Jetstream is given the list and sends nothing else (account and identity
 * events still come), and the consumer checks each record against it too.
 * The list in use is logged in simcluster.coverage whenever it changes.
 */

import { BLOCK, FOLLOW } from './parse.ts';

export const DEFAULT_COLLECTIONS = ['app.bsky.*'];

/** A collection name, or a name followed by .* for everything under it. */
const PATTERN = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+(\.\*)?$|^[a-zA-Z][a-zA-Z0-9-]*\.\*$/;

/** The list from the setting: trimmed, checked, without repeats, sorted (so the same list logs the same). */
export function readCollections(raw: string | undefined): string[] {
	if (raw === undefined || raw.trim() === '') return [...DEFAULT_COLLECTIONS];
	const list = [
		...new Set(
			raw
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		)
	].sort();
	for (const name of list) {
		if (!PATTERN.test(name)) {
			throw new Error(
				`COLLECTIONS: ${name} is not a collection name (like app.bsky.feed.post) or a prefix (like fm.teal.*)`
			);
		}
	}
	const wants = matcher(list);
	if (!wants(FOLLOW) || !wants(BLOCK)) {
		throw new Error(
			`COLLECTIONS has to include ${FOLLOW} and ${BLOCK}, which the graph is built from (app.bsky.* does)`
		);
	}
	return list;
}

/** Whether a collection is in the list. */
export function matcher(list: readonly string[]): (collection: string) => boolean {
	const exact = new Set(list.filter((n) => !n.endsWith('.*')));
	const prefixes = list.filter((n) => n.endsWith('.*')).map((n) => n.slice(0, -1));
	return (collection) => exact.has(collection) || prefixes.some((p) => collection.startsWith(p));
}
