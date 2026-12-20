/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
 * src/components/explore/network/NetworkView.tsx). Copyright (C) dame.
 * MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 *
 * The colours the map gives its communities, kept apart from the explorer
 * so the Directory room can show a community in the colour the map draws it.
 */

import { ancestorOf, type CommunityLevel } from '#lib/map/networkCommunities.ts';

/**
 * The palette's inks for drawings (src/palettes.css), passed through as
 * variables so they follow the palette.
 */
export const PALETTE = ['var(--data-1)', 'var(--data-2)', 'var(--data-3)', 'var(--data-4)'];

/** One of the file's own communities, by its place among them. */
export const colorOfCluster = (c: number) => PALETTE[c % PALETTE.length];

/**
 * Each community's colour on a level (`at`) of a stack of finer ones: the
 * colour of the file's community it sits in, darker or lighter for each of
 * its parts, so A's parts read as one family on the map. The parts are
 * shaded out of order (0, 2, 4…, then 1, 3, 5…), so two listed side by side,
 * often neighbours on the map too, are not two near-identical shades.
 */
export function groupColors(levels: readonly CommunityLevel[], at: number): string[] {
	const top = levels[at].clusters.map((_, c) => ancestorOf(levels, at, c, 0));
	const count = new Map<number, number>();
	const rank = top.map((t) => {
		const r = count.get(t) ?? 0;
		count.set(t, r + 1);
		return r;
	});
	return top.map((t, c) => {
		const base = colorOfCluster(t);
		const k = count.get(t)!;
		if (k < 2) return base;
		const i = rank[c];
		const step = i % 2 ? Math.ceil(k / 2) + (i - 1) / 2 : i / 2;
		const shade = (2 * step) / (k - 1) - 1;
		if (shade < 0) return `color-mix(in oklab, ${base}, black ${Math.round(-shade * 35)}%)`;
		return shade > 0 ? `color-mix(in oklab, ${base}, white ${Math.round(shade * 45)}%)` : base;
	});
}
