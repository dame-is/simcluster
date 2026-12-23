/**
 * What a game's cabinet on the Arcade's front page says of its board: who
 * holds the high score, and where the member looking stands. Cabinet.svelte
 * has the games made here, ElsewhereCabinet.svelte the ones made elsewhere,
 * and Podium.svelte says the same of the standings in one line.
 *
 * Pure, so it can be tested.
 */

import { ordinal } from '#lib/data/text.ts';
import type { Author } from '#lib/data/types.ts';
import type { Span } from './period.svelte.ts';

/** Where a player is on a board that is best first: their place, counted from 1, and their row. */
export function placeOn<T extends { by: Author }>(
	rows: readonly T[],
	player: string | undefined
): { place: number; row: T } | null {
	const at = player ? rows.findIndex((row) => row.by.id === player) : -1;
	return at < 0 ? null : { place: at + 1, row: rows[at] };
}

/**
 * Where the member stands on a board, in a few words: "You lead",
 * "You 91.0%, 2nd", or that they have no score there. `what` names the way of
 * playing that counts, for a game with more than one, so that someone who
 * has played another way isn't told they have never played.
 */
export function yourLine(
	stand: { place: number; shown: string } | null,
	span: Span,
	what = ''
): string {
	if (!stand)
		return span === 'week'
			? 'No score this week'
			: what
				? `No ${what} score yet`
				: 'Not played yet';
	return stand.place === 1 ? 'You lead' : `You ${stand.shown}, ${ordinal(stand.place)}`;
}
