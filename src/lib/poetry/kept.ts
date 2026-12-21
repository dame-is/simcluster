/**
 * A poem being made, kept in this browser so that leaving the studio or
 * reloading loses nothing: the kit it was dealt, where its tiles are, and
 * its name. There is one for each member and each source of words. The
 * day's post keeps its draft for that date only, and the drafts of earlier
 * days are let go when a new one is kept.
 *
 * Nothing here leaves the browser. A poem only goes anywhere when it is
 * hung on the wall.
 */

import type { KitTile } from './words.ts';

/** Where a tile sits on the field: its centre, in thousandths (./layout.ts), and its tilt. */
export type Placed = { x: number; y: number; rot: number };

export type KeptDraft = {
	kit: KitTile[];
	placed: Record<string, Placed>;
	name: string;
};

const PREFIX = 'simcluster:poem:';
/** More tiles than any kit is dealt; past it, a kept draft is not one of ours. */
const MOST_TILES = 400;

const keyOf = (did: string, source: string) => `${PREFIX}${did}:${source}`;

const isTile = (t: unknown): t is KitTile => {
	if (!t || typeof t !== 'object') return false;
	const { id, word, fragment, sources } = t as Record<string, unknown>;
	return (
		typeof id === 'string' &&
		typeof word === 'string' &&
		!!word &&
		typeof fragment === 'boolean' &&
		Array.isArray(sources) &&
		sources.every((s) => typeof s === 'string')
	);
};

const isPlaced = (p: unknown): p is Placed => {
	if (!p || typeof p !== 'object') return false;
	const { x, y, rot } = p as Record<string, unknown>;
	return [x, y, rot].every((n) => typeof n === 'number' && Number.isFinite(n));
};

/** A draft as it was kept, or null when there is none or it is not one this site wrote. */
export function readKept(raw: string | null): KeptDraft | null {
	try {
		const got: unknown = JSON.parse(raw ?? 'null');
		if (!got || typeof got !== 'object') return null;
		const { kit, placed, name } = got as Record<string, unknown>;
		if (!Array.isArray(kit) || kit.length > MOST_TILES || !kit.every(isTile)) return null;
		if (!placed || typeof placed !== 'object') return null;
		const ids = new Set(kit.map((t) => t.id));
		const where: Record<string, Placed> = {};
		for (const [id, p] of Object.entries(placed)) if (ids.has(id) && isPlaced(p)) where[id] = p;
		return { kit, placed: where, name: typeof name === 'string' ? name : '' };
	} catch {
		return null;
	}
}

export function readDraft(did: string, source: string): KeptDraft | null {
	try {
		return readKept(localStorage.getItem(keyOf(did, source)));
	} catch {
		return null;
	}
}

export function keepDraft(did: string, source: string, draft: KeptDraft) {
	try {
		localStorage.setItem(keyOf(did, source), JSON.stringify(draft));
		if (source.startsWith('day:')) dropOtherDays(did, source);
	} catch {
		// Full, or not allowed: the draft lasts as long as the page.
	}
}

export function dropDraft(did: string, source: string) {
	try {
		localStorage.removeItem(keyOf(did, source));
	} catch {
		// Nothing was kept.
	}
}

function dropOtherDays(did: string, source: string) {
	const days = keyOf(did, 'day:');
	const keep = keyOf(did, source);
	for (let i = localStorage.length - 1; i >= 0; i--) {
		const key = localStorage.key(i);
		if (key && key.startsWith(days) && key !== keep) localStorage.removeItem(key);
	}
}
