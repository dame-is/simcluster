/**
 * The group's labels in the rooms space: reading them, and the record for a
 * new one. Kept apart from records.ts, which loads the rooms' lexicons, so
 * that the back room and the rooms' menus need not. records.ts exports all
 * of it too.
 */

import { GROUP, LABEL } from './config.ts';
import type { Rec } from './addresses.ts';

/** When something was written, as milliseconds; never later than now, so nobody can pin a post to the top. */
export function when(iso: string, now: number): number {
	const at = Date.parse(iso);
	return Number.isFinite(at) ? Math.min(at, now) : now;
}

/** The labels that take something out of the rooms when the group sets them. */
export const REMOVES: ReadonlySet<string> = new Set(['!takedown', '!hide']);

/**
 * A label of the group's own that pins something in the rooms: a line to
 * the top of the chat, a thread to the top of the forum, a reply to the top
 * of its thread's replies, a poll to the top of the polls
 * (src/lib/talk/pins.ts). With `exp` it comes down by itself; without, it
 * stays until the group deletes it.
 */
export const PIN = 'pin';

/** A label the group has put on something in the rooms, as the rooms read it. */
export type Label = {
	/** The label record's key in the group's repo: deleting that record takes the label back. */
	rkey: string;
	/** What it labels: a record in the rooms space, or an account. */
	uri: string;
	val: string;
	/** When the group wrote it, as milliseconds. */
	at: number;
	/** The version of the record it labels, when it names one. */
	cid?: string;
	/** When it stops applying, as milliseconds, if it does. */
	expires?: number;
};

/**
 * The group's labels in the rooms that still stand, oldest first. Only the
 * group's own count: it is the space's authority and its moderator. A label
 * is taken back by deleting its record (Atmosphere Groups, "Moderation"),
 * and one past its `exp` no longer applies.
 */
export function labelsOf(recs: Iterable<Rec>, now = Date.now()): Label[] {
	const out: Label[] = [];
	for (const rec of recs) {
		if (rec.repo !== GROUP.did || rec.collection !== LABEL) continue;
		const value = rec.value as Record<string, unknown> | null;
		if (!value || value.$type !== LABEL) continue;
		const { uri, val, cts, cid, exp } = value;
		if (typeof uri !== 'string' || typeof val !== 'string' || !val || val.length > 128) continue;
		const expires = typeof exp === 'string' ? Date.parse(exp) : NaN;
		if (Number.isFinite(expires) && expires <= now) continue;
		out.push({
			rkey: rec.rkey,
			uri,
			val,
			at: typeof cts === 'string' ? when(cts, now) : now,
			...(typeof cid === 'string' ? { cid } : {}),
			...(Number.isFinite(expires) ? { expires } : {})
		});
	}
	return out.sort((a, b) => a.at - b.at || (a.rkey < b.rkey ? -1 : 1));
}

/** The URIs the group has taken down or hidden, by labels that still stand. */
export function removed(recs: Iterable<Rec>, now = Date.now()): Set<string> {
	return new Set(
		labelsOf(recs, now)
			.filter((label) => REMOVES.has(label.val))
			.map((label) => label.uri)
	);
}

/** The record a label for the group to write: `val` on `uri`, from now, and until `expires` if given. */
export function labelRecord(
	uri: string,
	val: string,
	now = Date.now(),
	cid?: string,
	expires?: number | null
) {
	return {
		$type: LABEL,
		uri,
		val,
		cts: new Date(now).toISOString(),
		...(cid ? { cid } : {}),
		...(typeof expires === 'number' && Number.isFinite(expires)
			? { exp: new Date(expires).toISOString() }
			: {})
	};
}
