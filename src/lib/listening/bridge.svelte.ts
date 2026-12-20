import { SvelteMap } from 'svelte/reactivity';
import { readLookup, type Bridged } from './links.ts';
import { getRecord } from './read.ts';

/**
 * BridgeBeats (bridgebeats.link) finds a track on every service and keeps
 * what it found as a public record in its own account, one per track,
 * filed under the track's ISRC: `link.bridgebeats.lookup/track:<ISRC>`,
 * with the track's Spotify and Apple Music pages and a cover. That makes it
 * a lookup anyone can read, with no key, for any track someone has looked
 * up there. Of the cluster's 100 most-played tracks in a week of December
 * 2026, 44 had one.
 *
 * Only the tracks a page is about to show are asked for, a few at a time,
 * through Slingshot. A track BridgeBeats has no record for is remembered as
 * null, so it isn't asked for again this visit.
 */

/** BridgeBeats' account (atproto.pds.bridgebeats.link). */
const BRIDGEBEATS = 'did:plc:3fmh4hxoqtmlcho4h2j3gmq2';
const COLLECTION = 'link.bridgebeats.lookup';
const LANES = 3;

/** What is known for each ISRC asked about. */
export const bridged = new SvelteMap<string, Bridged | null>();

const asked = new Set<string>();
const queue: string[] = [];
let flying = 0;

/** Ask for the tracks not asked about yet. What is found arrives in `bridged`. */
export function wantBridges(isrcs: readonly (string | null | undefined)[]) {
	for (const isrc of isrcs) {
		if (!isrc || asked.has(isrc)) continue;
		asked.add(isrc);
		queue.push(isrc);
	}
	pump();
}

function pump() {
	while (flying < LANES && queue.length) {
		const isrc = queue.shift()!;
		flying++;
		getRecord(BRIDGEBEATS, COLLECTION, `track:${isrc}`)
			.then(
				(record) => bridged.set(isrc, record ? readLookup(isrc, record.value) : null),
				// A failed read is left unknown, and may be asked again on another visit.
				() => asked.delete(isrc)
			)
			.finally(() => {
				flying--;
				pump();
			});
	}
}
