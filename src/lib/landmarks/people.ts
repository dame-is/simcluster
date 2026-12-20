/**
 * What the Landmarks know about each account in the Directory, for its page:
 * how many pieces it has in Norvid's museum and how many BiskBot builds it
 * asked for. Written by the gather script to static/landmarks/people.json.
 * Top Chicken is not here: its crowns are read live with the room's own
 * data, which is small (topChicken.svelte.ts).
 */

import { askers, type BiskFile } from './bisk.ts';
import { piecesByArtist, type MuseumFile } from './museum.ts';

export type Landmarked = {
	/** Pieces in the museum. */
	m?: number;
	/** BiskBot builds shipped at their asking, and how many sites those were. */
	b?: number;
	s?: number;
};

export type PeopleFile = {
	gathered: string;
	accounts: Record<string, Landmarked>;
};

/** The counts for the accounts in `dids` that have any. */
export function summarise(dids: ReadonlySet<string>, mu: MuseumFile, bb: BiskFile): PeopleFile {
	const accounts: Record<string, Landmarked> = {};
	const at = (did: string) => (accounts[did] ??= {});
	for (const [did, pieces] of piecesByArtist(mu)) {
		if (!dids.has(did)) continue;
		// Someone who asks not to be shown to visitors is not counted on their page either.
		if (mu.artists.some(([d, handle]) => d === did && handle === null)) continue;
		at(did).m = pieces;
	}
	for (const row of askers(bb, bb.builds)) {
		if (!dids.has(row.did)) continue;
		const entry = at(row.did);
		entry.b = (entry.b ?? 0) + row.builds;
		entry.s = (entry.s ?? 0) + row.sites;
	}
	return { gathered: new Date().toISOString(), accounts };
}
