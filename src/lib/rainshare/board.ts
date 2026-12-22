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
import { obj } from '#lib/data/json.ts';
import { graphemes } from '#lib/data/text.ts';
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
const refTo = (v: unknown) => {
	const ref = obj(obj(v)?.seed);
	return text(ref?.uri, 2048) && text(ref?.cid, 256) ? (ref!.uri as string) : null;
};

const isText = (v: unknown) => typeof v === 'string';
/**
 * Text of up to `most` characters as a person counts them, which is how
 * Rainshare does, and of up to four times that as they are stored.
 * Rainshare's kit writes nothing longer.
 */
const isTextTo = (most: number) => (v: unknown) =>
	typeof v === 'string' && (v.length <= most || (v.length <= most * 4 && graphemes(v) <= most));
const isNumberOrText = (v: unknown) => typeof v === 'number' || isText(v);
const isTexts = (v: unknown) => Array.isArray(v) && v.every(isText);
const isRefs = (v: unknown) => Array.isArray(v) && v.every((ref) => isText(obj(ref)?.uri));

/** Whether `v` has fields, and each one named here is what `is` looks for or isn't there. Null counts as not there. */
function given(v: unknown, is: (field: unknown) => boolean, ...names: string[]): boolean {
	const of = obj(v ?? {});
	return !!of && names.every((name) => of[name] == null || is(of[name]));
}

/** Whether what the room and Rainshare's kit read in an ask is of the kind they read it as. Any other field is let be. */
const seedFits = (v: Record<string, unknown>) =>
	given(v, isText, 'size', 'stage', 'owner', 'state') &&
	given(v, isTextTo(10_000), 'spec') &&
	given(v, isTextTo(2048), 'specUrl') &&
	given(v, isRefs, 'sproutedWith') &&
	given(v.subject, isText, '$type', 'url', 'name', 'repo', 'repoUrl', 'forge', 'uri') &&
	given(v.subject, isNumberOrText, 'number') &&
	given(v.wants, isText, 'level', 'tests') &&
	given(v.wants, isTextTo(2048), 'notes') &&
	given(v.wants, isNumberOrText, 'maxDiffLines') &&
	given(v.wants, isTexts, 'families', 'models', 'harnesses');

/**
 * Whether a record is one of Rainshare's, in a shape the room can show. One
 * that isn't is left out whole and never mended, since a member's own ask is
 * written back from what was read (`changed`).
 */
function usable(raw: Raw): boolean {
	const v = obj(raw.value);
	if (!v || v.$type !== raw.collection || !text(v.createdAt, 64)) return false;
	switch (raw.collection) {
		case C.seed:
			return !!text(v.title, 300) && seedFits(v);
		case C.take:
			return (
				!!refTo(v) &&
				given(v, isText, 'until', 'updatedAt', 'note') &&
				given(v.setup, isText, 'harness')
			);
		case C.delivery:
			return (
				!!refTo(v) &&
				!!(text(v.url, 2048) || text(v.pull, 2048)) &&
				given(v, isText, 'url', 'pull', 'note', 'sessionUrl') &&
				given(v.setup, isText, 'harness')
			);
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
	const seeds: Written[] = [];
	/** What points at an ask, by its collection and the ask's address. */
	const pointing = new Map<string, Written[]>();
	for (const raw of all) {
		if (!usable(raw)) continue;
		const w = written(raw);
		if (isTakenOut(out, w.uri, w.repo)) continue;
		if (raw.collection === C.seed) {
			seeds.push(w);
			continue;
		}
		const key = `${raw.collection} ${refTo(w.value)}`;
		const those = pointing.get(key);
		if (those) those.push(w);
		else pointing.set(key, [w]);
	}
	const of = (collection: string, seed: string) =>
		(pointing.get(`${collection} ${seed}`) ?? []).sort(
			(a, b) => when(a.value.createdAt, now) - when(b.value.createdAt, now)
		);
	const asks: Ask[] = [];
	for (const w of seeds) {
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
