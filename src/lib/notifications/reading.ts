/**
 * Asking for the person's Bluesky notifications, and for the posts they are
 * about, a request at a time: ./notifications.svelte.ts says how each is
 * asked, and this says when to stop. Before every request, and once the last
 * has answered, `wanted` is asked whether the answer still is. Someone who
 * disconnects them, signs out or changes account in the middle is not asked
 * for any more, and what had come is let go.
 *
 * Pure, so it can be tested without a network.
 */

import { readItems, type BlueskyItem } from './bluesky.ts';

/** Up to so many `pages` of notifications, back to `since`, or null once they are not wanted. */
export async function readPages(
	/** Null where an answer had nothing in it. */
	ask: (cursor?: string) => Promise<{ cursor?: unknown } | null>,
	{
		pages,
		now,
		since,
		wanted
	}: { pages: number; now: number; since: number; wanted: () => boolean }
): Promise<BlueskyItem[] | null> {
	const items: BlueskyItem[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < pages; page++) {
		if (!wanted()) return null;
		const answer = await ask(cursor);
		const more = readItems(answer, now);
		items.push(...more);
		cursor = typeof answer?.cursor === 'string' && answer.cursor ? answer.cursor : undefined;
		if (!cursor || !more.length || more.at(-1)!.at < since) break;
	}
	return wanted() ? items : null;
}

/**
 * The words of these posts, by their addresses, asked for so many at a time
 * (`each`), or null once they are not wanted. If some can't be had, those
 * that came before them are kept.
 */
export async function readTexts(
	uris: readonly string[],
	each: number,
	ask: (uris: string[]) => Promise<readonly { uri: string; record?: unknown }[]>,
	wanted: () => boolean
): Promise<Map<string, string> | null> {
	const found = new Map<string, string>();
	for (let i = 0; i < uris.length; i += each) {
		if (!wanted()) return null;
		try {
			for (const post of await ask(uris.slice(i, i + each))) {
				const text = (post.record as { text?: unknown } | undefined)?.text;
				found.set(post.uri, typeof text === 'string' ? text : '');
			}
		} catch (e) {
			console.warn('Bluesky notifications: posts', e);
			break;
		}
	}
	return wanted() ? found : null;
}
