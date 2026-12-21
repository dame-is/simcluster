/**
 * Pins: what the group puts at the top of a room for a while. A line in
 * the chat goes in a strip over the log, a thread goes to the top of the
 * forum's list, a reply to a thread (with the replies under it) goes to
 * the top of that thread's replies, and a poll goes to the top of the
 * polls.
 *
 * A pin is a label of the group's own (`pin`, PIN in
 * src/lib/atproto/labels.ts), written as the group in the rooms space the
 * way Hide writes `!hide`, so whoever's role lets them hide things in the
 * rooms may pin them too, and pinning asked nobody for a new permission. A
 * pin for a set time carries the label's `exp`, and comes down by itself
 * when that passes; one without stays until it is unpinned, which deletes
 * the label.
 *
 * What is here reads the pins out of the group's labels, orders things with
 * the pinned ones first, and words how long a pin lasts. Pure, so it can be
 * tested without a browser; src/lib/atproto/moderation.svelte.ts writes and
 * deletes the labels.
 */

import { idOf, parseUri } from '#lib/atproto/addresses.ts';
import { COLLECTIONS } from '#lib/atproto/config.ts';
import { PIN, type Label } from '#lib/atproto/labels.ts';
import { timeAhead } from '#lib/data/text.ts';

/** What can be pinned: the collection the thing is kept in. */
export type PinOn = 'message' | 'thread' | 'reply' | 'poll';

const ON: ReadonlyMap<string, PinOn> = new Map([
	[COLLECTIONS.message, 'message'],
	[COLLECTIONS.thread, 'thread'],
	[COLLECTIONS.reply, 'reply'],
	[COLLECTIONS.poll, 'poll']
]);

/** Something pinned, from every pin label the group has on it that still stands. */
export type Pin = {
	/** What is pinned, by its address in the rooms space. */
	uri: string;
	on: PinOn;
	/** Its id in the rooms, `repo/rkey`. */
	id: string;
	/** When it was pinned, as milliseconds: the latest of its labels. */
	at: number;
	/** When it comes down by itself, or null if it stays until it is unpinned. */
	until: number | null;
	/** The keys of its label records in the group's repo: unpinning deletes them all. */
	rkeys: string[];
};

/**
 * What the group has pinned in the rooms, latest pinned first. Two labels
 * on one thing (two people pinned it at once, say) make one pin, which
 * lasts as long as the longer of them. Labels on anything that cannot be
 * pinned are left out.
 */
export function pinsOf(labels: readonly Label[]): Pin[] {
	const by = new Map<string, Pin>();
	for (const label of labels) {
		if (label.val !== PIN) continue;
		const at = parseUri(label.uri);
		const on = at && ON.get(at.collection);
		if (!at || !on) continue;
		const until = label.expires ?? null;
		const held = by.get(label.uri);
		if (held) {
			held.rkeys.push(label.rkey);
			held.at = Math.max(held.at, label.at);
			held.until = held.until === null || until === null ? null : Math.max(held.until, until);
		} else {
			by.set(label.uri, {
				uri: label.uri,
				on,
				id: idOf(at.repo, at.rkey),
				at: label.at,
				until,
				rkeys: [label.rkey]
			});
		}
	}
	return [...by.values()].sort((a, b) => b.at - a.at || (a.uri < b.uri ? -1 : 1));
}

/** What kind of thing an address in the rooms is, if it is one that can be pinned. */
export function pinOnOf(uri: string): PinOn | null {
	const at = parseUri(uri);
	return (at && ON.get(at.collection)) ?? null;
}

/** The pins on one kind of thing, by the thing's id. */
export function pinsOn(pins: readonly Pin[], on: PinOn): Map<string, Pin> {
	return new Map(pins.filter((pin) => pin.on === on).map((pin) => [pin.id, pin]));
}

/**
 * `items` with the pinned ones first, latest pinned first, and the rest
 * after them in the order they came.
 */
export function pinnedFirst<T>(
	items: readonly T[],
	idOf: (item: T) => string,
	pins: ReadonlyMap<string, Pin>
): T[] {
	if (!pins.size) return [...items];
	const pinned: { item: T; pin: Pin }[] = [];
	const rest: T[] = [];
	for (const item of items) {
		const pin = pins.get(idOf(item));
		if (pin) pinned.push({ item, pin });
		else rest.push(item);
	}
	pinned.sort((a, b) => b.pin.at - a.pin.at);
	return [...pinned.map(({ item }) => item), ...rest];
}

/* ── How long ── */

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** How long to pin something, as chosen: for a stretch from when it goes up, until a time, or until it is unpinned. */
export type PinFor = { kind: 'for'; ms: number } | { kind: 'until'; at: number } | { kind: 'open' };

/** The lengths the menu offers, before "Until a time…". */
export const PIN_SPANS: readonly { label: string; for: PinFor }[] = [
	{ label: 'For an hour', for: { kind: 'for', ms: HOUR } },
	{ label: 'For a day', for: { kind: 'for', ms: DAY } },
	{ label: 'For a week', for: { kind: 'for', ms: 7 * DAY } },
	{ label: 'Until unpinned', for: { kind: 'open' } }
];

/** When a pin chosen so would come down if it went up `now`: null for never, NaN for a time already gone. */
export function untilOf(choice: PinFor, now: number): number | null {
	switch (choice.kind) {
		case 'for':
			return now + choice.ms;
		case 'until':
			return choice.at > now ? choice.at : Number.NaN;
		case 'open':
			return null;
	}
}

/** A choice read back from where it was kept (session storage, across a sign-in), checked. */
export function readPinFor(raw: unknown): PinFor | null {
	const v = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
	if (v?.kind === 'open') return { kind: 'open' };
	if (v?.kind === 'for' && typeof v.ms === 'number' && Number.isFinite(v.ms) && v.ms > 0)
		return { kind: 'for', ms: v.ms };
	if (v?.kind === 'until' && typeof v.at === 'number' && Number.isFinite(v.at))
		return { kind: 'until', at: v.at };
	return null;
}

/** Where a pin puts something, in words: "to the top of the chat". */
export function pinnedWhere(on: PinOn): string {
	switch (on) {
		case 'message':
			return 'to the top of the chat';
		case 'thread':
			return 'to the top of the forum';
		case 'reply':
			return 'to the top of the replies';
		case 'poll':
			return 'to the top of the polls';
	}
}

/** How long a pin lasts, in words, from `now`: "until unpinned", "until 4:12 PM", "until tomorrow at 9:30 AM". */
export function pinnedUntil(until: number | null, now: number): string {
	return until === null ? 'until unpinned' : `until ${timeAhead(until, now)}`;
}

/** A pin in a line, for beside what it pins: "Pinned", or "Pinned until 4:12 PM". */
export function pinLine(pin: Pick<Pin, 'until'>, now: number): string {
	return pin.until === null ? 'Pinned' : `Pinned ${pinnedUntil(pin.until, now)}`;
}
