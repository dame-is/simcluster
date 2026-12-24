/**
 * The back room's own arithmetic (src/routes/backroom): which of its parts a
 * person's roles show and which one the address names, the open queue told
 * apart into what members reported and what is only there because the group
 * hid or pinned it, the line that says how something stands in the queue,
 * and finding a member by name. Pure, so it can be tested;
 * src/lib/atproto/moderation.svelte.ts reads the queue and acts on it.
 */

import type { Powers, Subject } from '#lib/atproto/moderation.ts';
import { count, timeAgo } from '#lib/data/text.ts';

/** The back room's parts, in the order they are offered. One is open at a time. */
export const PARTS = [
	{ id: 'reports', name: 'Reports' },
	{ id: 'hidden', name: 'Hidden' },
	{ id: 'pinned', name: 'Pinned' },
	{ id: 'members', name: 'Members' }
] as const;

export type Part = (typeof PARTS)[number];
export type PartId = Part['id'];

/**
 * The parts a person's roles show. The reports are for whoever may read
 * them, and the members for whoever may put one out. What is hidden and
 * pinned is in the labels every member's browser already reads, so anyone
 * let into the back room sees those.
 */
export function partsFor(powers: Powers): Part[] {
	return PARTS.filter((part) =>
		part.id === 'reports' ? powers.read : part.id === 'members' ? powers.eject : true
	);
}

/** What the address calls the part that is open: `/backroom?show=members`. */
export const PART_PARAM = 'show';

/**
 * The part an address names, among those there are, or the first of them
 * where it names none or one this person doesn't have.
 */
export function partOf(search: string, parts: readonly Part[]): PartId | null {
	const named = new URLSearchParams(search).get(PART_PARAM);
	return parts.find((part) => part.id === named)?.id ?? parts[0]?.id ?? null;
}

/**
 * What a part's address has after `/backroom`. The first part has nothing,
 * so a link to the back room itself opens it.
 */
export function partSearch(id: PartId, parts: readonly Part[]): string {
	return id === parts[0]?.id ? '' : `?${PART_PARAM}=${id}`;
}

/**
 * The open queue in two. The host makes an entry for whatever the group
 * labels, so something hidden or pinned from a room's menu is in the queue
 * with no reports. Those wait for nobody, and are kept apart from what
 * members reported, each list in the order the host gave.
 */
export function sortQueue(subjects: readonly Subject[]): {
	reported: Subject[];
	unreported: Subject[];
} {
	return {
		reported: subjects.filter((subject) => subject.reports > 0),
		unreported: subjects.filter((subject) => subject.reports <= 0)
	};
}

/** A count as a tile says it: "3", or "50+" where the list goes on past what has been read. */
export function tally(n: number, more = false): string {
	return `${n.toLocaleString()}${more ? '+' : ''}`;
}

/**
 * How something stands in the queue, as the parts of one line: how many
 * reports, when it came in, and when anything last happened to it, where
 * that reads as a different time.
 */
export function queueFacts(subject: Subject, now: number): string[] {
	const came = timeAgo(subject.created, now);
	const changed = timeAgo(subject.updated, now);
	return [
		subject.reports > 0 ? count(subject.reports, 'report') : 'Nobody has reported it',
		`came in ${came}`,
		...(subject.updated > subject.created && changed !== came ? [`last change ${changed}`] : [])
	];
}

/** Someone in the member list, with what the page calls them. */
export type Listed = { did: string; handle?: string; name: string };

const fold = (words: string) => words.normalize('NFKD').toLowerCase().trim();

/**
 * The members whose name or handle has what was typed in it, by name. A
 * leading @ is left out, so a handle can be typed as it is written. With
 * nothing typed it is everyone.
 */
export function findMembers<T extends Listed>(members: readonly T[], typed: string): T[] {
	const wanted = fold(typed).replace(/^@/, '');
	const found = wanted
		? members.filter(
				(member) => fold(member.name).includes(wanted) || fold(member.handle ?? '').includes(wanted)
			)
		: [...members];
	return found.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
