/**
 * Planks from the Lab. Lab entries and their upvotes live in the group's
 * rooms space, which only members can read, so the consumer never sees them.
 * Each member's browser counts them instead, from what it already holds:
 * an upvote on an entry posted during the season, from someone on another
 * team than its maker, is one plank on the border between their two teams.
 *
 * Free agents (members the saved graph has no community for) add nothing,
 * as makers or as voters, and nor does an upvote from the maker's own team.
 * Pure, so it can be tested.
 */

import { BORDERS, borderOf, type Border, type Team } from './board.ts';

/** What this needs of a Lab entry: who made it, when, and who upvoted it. */
export type Entry = { by: { id: string }; at: number; votes: readonly string[] };

export type LabCount = {
	/** Planks on each border. */
	planks: Record<Border, number>;
	/** Entries posted during the season by someone on a team. */
	entries: number;
};

export function labPlanks(
	entries: readonly Entry[],
	teamOf: (did: string) => Team | null,
	window: { startsAt: number; endsAt: number },
	/** Accounts to leave out: the signed-in person, when they have opted out. */
	leaveOut: ReadonlySet<string> = new Set()
): LabCount {
	const planks = Object.fromEntries(BORDERS.map((b) => [b, 0])) as Record<Border, number>;
	let counted = 0;
	for (const entry of entries) {
		if (entry.at < window.startsAt || entry.at >= window.endsAt) continue;
		if (leaveOut.has(entry.by.id)) continue;
		const maker = teamOf(entry.by.id);
		if (!maker) continue;
		counted += 1;
		for (const voter of new Set(entry.votes)) {
			if (voter === entry.by.id || leaveOut.has(voter)) continue;
			const team = teamOf(voter);
			if (team && team !== maker) planks[borderOf(maker, team)] += 1;
		}
	}
	return { planks, entries: counted };
}
