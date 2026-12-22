/**
 * The group's Rainshare board, put together from what was read from its
 * space (src/lib/rainshare/space.svelte.ts): each ask, with the notes that
 * someone's agent is on it, the work turned in, and the comments. Pure, so
 * it can be tested.
 *
 * The records are Rainshare's (https://rainshare.dev), in each member's own
 * repo inside the group's board space, so rainshare.dev shows the same board
 * to members signed in there. What another member wrote is checked before it
 * is used, and anything the group has taken out with a label is left out.
 */

import { GROUP, RAINSHARE } from '#lib/atproto/config.ts';
import { GROUP_NAME } from '#lib/site.ts';
import {
	isTakenOut,
	LABEL,
	progressOf,
	recordUri,
	records,
	takenOut,
	type Item,
	type SeedInput,
	type SeedRecord,
	type Written
} from './kit.js';

/** A record as the space hands it back, its CID as text. */
export type Raw = { repo: string; collection: string; rkey: string; value: unknown; cid: string };

export type Status = 'open' | 'on-it' | 'turned-in' | 'done' | 'closed';

/** An ask on the board: Rainshare's item, with what the room shows. */
export type Ask = Item & {
	/** `repo/rkey`, for its address in the room. */
	id: string;
	at: number;
	status: Status;
	mine: boolean;
};

const C = RAINSHARE.collections;
const text = (v: unknown, max: number) =>
	typeof v === 'string' && v.trim() !== '' && v.length <= max ? v : null;
const obj = (v: unknown) =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const refTo = (v: unknown) => {
	const ref = obj(obj(v)?.seed);
	return text(ref?.uri, 2048) && text(ref?.cid, 256) ? (ref!.uri as string) : null;
};

/** Whether a record is one of Rainshare's, in a shape the room can show. */
export function usable(raw: Raw): boolean {
	const v = obj(raw.value);
	if (!v || v.$type !== raw.collection || !text(v.createdAt, 64)) return false;
	switch (raw.collection) {
		case C.seed:
			return !!text(v.title, 300) && (v.spec === undefined || typeof v.spec === 'string');
		case C.take:
			return !!refTo(v);
		case C.delivery:
			return !!refTo(v) && !!(text(v.url, 2048) || text(v.pull, 2048));
		case C.comment:
			return !!refTo(v) && !!text(v.text, 10000);
		default:
			return false;
	}
}

/** When something was written, as milliseconds, never later than now. */
function when(iso: unknown, now: number): number {
	const at = typeof iso === 'string' ? Date.parse(iso) : NaN;
	return Number.isFinite(at) ? Math.min(at, now) : now;
}

/** `repo/rkey` for a record of the board. */
export const idOf = (raw: { repo: string; rkey: string }) => `${raw.repo}/${raw.rkey}`;

/**
 * The board: every ask, newest first, with what points at it. `name` gives
 * what to call an account (its handle, where known).
 */
export function boardFrom(
	raws: Iterable<Raw>,
	{
		viewer = null,
		name = (did: string) => did,
		now = Date.now()
	}: { viewer?: string | null; name?: (did: string) => string; now?: number } = {}
): Ask[] {
	const all = [...raws];
	const out = takenOut(
		all.filter((r) => r.collection === LABEL),
		GROUP.did
	);
	const author = (did: string) => {
		const said = name(did);
		return {
			did,
			handle: said.includes('.') && !said.includes(' ') ? said : undefined,
			displayName: said
		};
	};
	const written = (r: Raw): Written => ({
		uri: recordUri(RAINSHARE.space, r.repo, r.collection, r.rkey),
		cid: r.cid,
		repo: r.repo,
		rkey: r.rkey,
		value: r.value as Record<string, unknown>,
		author: author(r.repo)
	});
	const kept = all
		.filter((r) => usable(r))
		.map(written)
		.filter((w) => !isTakenOut(out, w.uri, w.repo));
	const of = (collection: string, seed: string) =>
		kept
			.filter((w) => w.uri.includes(`/${collection}/`) && refTo(w.value) === seed)
			.sort((a, b) => when(a.value.createdAt, now) - when(b.value.createdAt, now));
	const asks: Ask[] = [];
	for (const w of kept) {
		if (!w.uri.includes(`/${C.seed}/`)) continue;
		const item: Item = {
			...w,
			value: w.value as SeedRecord,
			space: RAINSHARE.space,
			group: { did: GROUP.did, name: GROUP_NAME },
			takes: of(C.take, w.uri),
			deliveries: of(C.delivery, w.uri),
			comments: of(C.comment, w.uri)
		};
		asks.push({
			...item,
			id: idOf(w),
			at: when(w.value.createdAt, now),
			status: progressOf(item, viewer, now).key,
			mine: !!viewer && w.repo === viewer
		});
	}
	return asks.sort((a, b) => b.at - a.at);
}

/** Whether an ask is still open: nobody has finished it, and it is not closed. */
export const isOpen = (ask: Ask) =>
	ask.status === 'open' || ask.status === 'on-it' || ask.status === 'turned-in';

/**
 * The sections of the room's list for asks still open, in the order an ask
 * goes through them. An ask with work turned in is there whoever else is on
 * it, and one whose helpers' days have all run out is wanted again
 * (`progressOf` in the kit decides both).
 */
const SECTIONS = [
	{ status: 'open', name: 'Wanted' },
	{ status: 'on-it', name: 'On it' },
	{ status: 'turned-in', name: 'Turned in' }
] as const;

/** The open asks by section, in the order given. Wanted is always there, the others only when they hold something. */
export const sectionsOf = (asks: Ask[]) =>
	SECTIONS.map((section) => ({
		...section,
		asks: asks.filter((ask) => ask.status === section.status)
	})).filter((section) => section.status === 'open' || section.asks.length > 0);

/** What to say about where an ask stands, in a few words. */
export const STATUS_WORDS: Record<Status, string> = {
	open: 'Nobody on it yet',
	'on-it': 'Someone is on it',
	'turned-in': 'Work turned in',
	done: 'Done',
	closed: 'Closed'
};

/**
 * An ask of the viewer's own, saved again with a change: closed, reopened,
 * or done with someone's work. As Rainshare does it (core/source.js): what
 * it said before is kept, and it stays the group's.
 */
export function changed(ask: Ask, input: Partial<SeedInput>): SeedRecord {
	const record = records.seed(
		{
			...ask.value,
			...input,
			group: GROUP.did,
			subject: input.subject ?? ask.value.subject,
			owner: (input.owner ?? ask.value.owner) as SeedInput['owner']
		},
		ask.value
	);
	if (input.state === 'open') delete record.state;
	return record;
}

/** A link that may go in an href: http or https, nothing else. */
export function httpLink(v: unknown): string | null {
	if (typeof v !== 'string' || v.length > 2048) return null;
	try {
		const url = new URL(v);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}
