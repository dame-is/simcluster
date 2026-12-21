/**
 * Places to link to from the chat and the forum, as someone types # and the
 * start of a name: the rooms (and the landmarks inside Landmarks), the
 * forum's threads, the polls and the arcade's games. Picking one writes its
 * whole address into the box, which the line or the post then shows as the
 * place itself (./spots.ts, ./SpotLink.svelte).
 *
 * A # starts a list only where a word starts, so one in the middle of an
 * address stays where it is. Hashtags lead nowhere on this site, so a # is
 * free to mean this. A # that matches nothing shows no list, and stays as
 * it was written.
 *
 * Pure, so it can be tested without a browser.
 */

import { GAMES } from '#lib/arcade/board.ts';
import { ROOMS, SUBROOMS, roomById } from '#lib/rooms.ts';
import { labelOf, pollHref, spotOf, threadHref, type Known, type Label } from './spots.ts';

/** Somewhere to link to: its address on the site, and how it is named and coloured. */
export type Linkable = {
	path: string;
	label: Label;
	/** What kind of place it is, said at the end of its row ("Thread"). */
	kind: string;
};

/** A link being typed: where its # is, where the word after it ends, and the word. */
export type Placing = { start: number; end: number; query: string };

/** What can follow the # while a name is typed: letters and numbers, and what joins them in a word. */
const WORD = /[\p{L}\p{N}'’._-]/u;

/** The # being typed at `caret`, or null. It starts only at the beginning, or after a space or a bracket. */
export function placingAt(text: string, caret: number): Placing | null {
	let at = caret - 1;
	while (at >= 0 && WORD.test(text[at])) at--;
	if (at < 0 || text[at] !== '#') return null;
	if (at > 0 && !/[\s(]/.test(text[at - 1])) return null;
	let end = caret;
	while (end < text.length && WORD.test(text[end])) end++;
	return { start: at, end, query: text.slice(at + 1, end) };
}

/**
 * `text` with the # and the word after it made `address` and a space, and
 * where the caret goes. `address` is the whole link, origin and all, so it
 * reads as a link wherever the words go.
 */
export function completePlace(
	text: string,
	placing: Placing,
	address: string
): { text: string; caret: number } {
	const before = text.slice(0, placing.start);
	const after = text.slice(placing.end).replace(/^ /, '');
	const put = `${address} `;
	return { text: `${before}${put}${after}`, caret: before.length + put.length };
}

/**
 * How well a name goes with what is typed: lower is better, null for not
 * at all. A name that starts with it is best, then one with a word that
 * starts with it, then, from three letters on, one with it anywhere.
 */
function fit(name: string, q: string): number | null {
	if (!q) return 2;
	const n = name.toLowerCase();
	if (n.startsWith(q)) return 0;
	if (n.split(/[\s'’"“”.,:;!?()/_-]+/).some((word) => word.startsWith(q))) return 1;
	if (q.length >= 3 && n.includes(q)) return 3;
	return null;
}

/**
 * Up to `limit` places for what has been typed after the # (`query`, which
 * may be empty), best match first. With nothing typed, the threads and
 * polls most lately written in come first, then the rooms; as a name is
 * typed, rooms come before what is in them where they match as well.
 * `origin` is the site's, as the page is open at.
 */
export function suggestPlaces(
	query: string,
	known: Known,
	origin: string,
	{ limit = 7 }: { limit?: number } = {}
): Linkable[] {
	const q = query.trim().replace(/^#+/, '').toLowerCase();
	const homes = [origin];
	const linkable = (path: string, kind: string): Linkable | null => {
		const spot = spotOf(`${origin}${path}`, homes);
		return spot ? { path, label: labelOf(spot, known), kind } : null;
	};

	/** When each thread was last written in, for putting the latest first. */
	const last = new Map<string, number>();
	for (const thread of known.threads) last.set(thread.id, thread.at);
	for (const reply of known.replies) {
		if ((last.get(reply.thread) ?? Infinity) < reply.at) last.set(reply.thread, reply.at);
	}

	type Scored = { place: Linkable; name: string; rank: number; at: number };
	const all: Scored[] = [];
	const add = (place: Linkable | null, name: string, rank: number, at = 0) => {
		if (place) all.push({ place, name, rank, at });
	};
	for (const room of ROOMS) add(linkable(room.path, 'Room'), room.name, 1);
	for (const sub of SUBROOMS) {
		add(linkable(sub.path, roomById(sub.parent)?.name ?? 'Room'), sub.name, 1);
	}
	for (const game of Object.values(GAMES)) add(linkable(game.path, 'Game'), game.name, 2);
	// A thread or poll that stands as a stub (src/lib/blocks) isn't offered: its name isn't to be shown.
	for (const thread of known.threads) {
		if (thread.veil) continue;
		add(linkable(threadHref(thread.id), 'Thread'), thread.title, 2, last.get(thread.id));
	}
	for (const poll of known.polls) {
		if (poll.veil) continue;
		add(linkable(pollHref(poll.id), 'Poll'), poll.question, 2, poll.at);
	}

	const scored = all.flatMap((one) => {
		const score = fit(one.name, q);
		return score === null ? [] : [{ ...one, score }];
	});
	if (!q) {
		// Nothing typed yet: the latest threads and polls, then the rooms in the order Home lists them.
		const latest = scored
			.filter((one) => one.at > 0)
			.sort((a, b) => b.at - a.at)
			.slice(0, 3);
		const rooms = scored.filter((one) => one.rank === 1);
		return [...latest, ...rooms].slice(0, limit).map((one) => one.place);
	}
	scored.sort(
		(a, b) =>
			a.score - b.score ||
			a.rank - b.rank ||
			b.at - a.at ||
			a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
	);
	return scored.slice(0, limit).map((one) => one.place);
}
