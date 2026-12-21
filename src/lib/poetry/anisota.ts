/**
 * A poem's copy on Anisota (https://anisota.net): the record Anisota's own
 * poetry studio writes, `net.anisota.lab.poetry`, in the poet's own public
 * repo, under the same key as the poem here. Anisota gives each one a page
 * (anisotaLink) and can list it in its feed of poems across the network,
 * and lays it out from the same board, so it looks there as it does on the
 * wall.
 *
 * Pure, so it can be tested: ./anisota.svelte.ts writes it.
 */

import { ANISOTA_POEM } from '#lib/atproto/config.ts';
import type { Poem } from '#lib/data/types.ts';

/** The record Anisota keeps for a poem. Its fields are the poem's, as the lexicons share them. */
export function anisotaRecord(poem: Poem) {
	return {
		$type: ANISOTA_POEM,
		...(poem.name ? { name: poem.name } : {}),
		text: poem.text,
		tiles: poem.tiles.map((t) => ({
			word: t.word,
			fragment: t.fragment,
			x: t.x,
			y: t.y,
			rot: t.rot,
			...(t.src.length ? { src: t.src } : {})
		})),
		...(poem.board ? { board: { ...poem.board } } : {}),
		sources: poem.sources,
		createdAt: poem.createdAt
	};
}

/** The record key of a poem, from its id (`repo/rkey`). */
export const rkeyOf = (id: string) => id.slice(id.lastIndexOf('/') + 1);

/** The poem's copy, as an at-uri, once it is made. */
export const anisotaUri = (did: string, rkey: string) => `at://${did}/${ANISOTA_POEM}/${rkey}`;

/** Where the copy is on Anisota's site. */
export const anisotaLink = (did: string, rkey: string) =>
	`https://anisota.net/profile/${did}/${ANISOTA_POEM}/${rkey}`;
