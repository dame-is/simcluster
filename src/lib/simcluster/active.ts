/**
 * How the count of who is active in the cluster stands, and the words that
 * say it, for the two places that show it: the tile in a menu of who is
 * around (src/lib/floor/ActiveNow.svelte) and the line under how many are
 * around, on the button those menus open from
 * (src/lib/floor/ActiveLine.svelte). The count itself is the pulse
 * (./pulse.svelte.ts).
 *
 * Pure, so it can be tested.
 */

import type { Pulse } from './client.ts';

/**
 * How the count stands:
 *
 * - `reading`: none yet, and none has failed;
 * - `trouble`: none, and reading it failed;
 * - `stale`: one, but the database says it may be behind;
 * - `behind`: one, kept from before a read that failed;
 * - `live`: one, read this minute.
 */
export type Look = 'reading' | 'trouble' | 'stale' | 'behind' | 'live';

/** How the count stands, from the last answer kept and whether the last read failed. */
export function lookOf(pulse: Pick<Pulse, 'fresh'> | null, failed: boolean): Look {
	if (!pulse) return failed ? 'trouble' : 'reading';
	if (!pulse.fresh) return 'stale';
	return failed ? 'behind' : 'live';
}

/** The count in words, for a screen reader: how many, of how many, over how long. */
export const activeWords = (pulse: Pick<Pulse, 'active' | 'members' | 'minutes'>): string =>
	`${pulse.active.toLocaleString()} of the cluster’s ${pulse.members.toLocaleString()} accounts active on Bluesky in the last ${pulse.minutes} minutes`;
