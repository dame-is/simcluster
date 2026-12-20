/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
 * src/components/explore/network/NetworkSide.tsx). Copyright (C) dame.
 * MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */

import { ancestorOf, type CommunityLevel } from '#lib/map/networkCommunities.ts';
import type { BlockViewSummary } from '#lib/map/networkBlocks.ts';
import type { GraphSample, GraphView } from '#lib/map/networkGraph.ts';
import {
	countOf,
	describeKinds,
	kindsBetween,
	KIND_WORDS,
	type KindWeights,
	type TieLayer,
	type Ties,
	type ViewInteractions
} from '#lib/map/networkInteractions.ts';

/**
 * What the map is narrowed to from the key or a list: one value of a facet,
 * or one community on one level of them (0 the file's, then finer ones), so
 * a community picked before the map is split finer stays picked after.
 */
export type Spot =
	| { kind: 'facet'; facet: number; value: number }
	| { kind: 'cluster'; cluster: number; level: number };

export const sameSpot = (a: Spot | null, b: Spot) =>
	!!a &&
	a.kind === b.kind &&
	(a.kind === 'cluster'
		? a.cluster === (b as typeof a).cluster && a.level === (b as typeof a).level
		: a.facet === (b as typeof a).facet && a.value === (b as typeof a).value);

export type SideProps = {
	sample: GraphSample;
	view: GraphView;
	/** The facet the map is coloured by, or -1 for communities. */
	colorBy: number;
	valueColor: (facet: number, value: number) => string;
	/** A community's colour, on the level shown unless another is named. */
	clusterColor: (cluster: number, level?: number) => string;
	/** The file's communities and the finer ones under them, as far as the map is split (`level`); `view` has the finest of these. */
	levels: readonly CommunityLevel[];
	level: number;
	selected: number;
	other: number;
	shared: readonly number[];
	chain: readonly number[] | null;
	spot: Spot | null;
	onSpot: (spot: Spot | null) => void;
	/** Open an account's details. -1 closes them. */
	onOpen: (pos: number) => void;
	/** Compare the open account with another. -1 goes back to the account alone. */
	onCompare: (pos: number) => void;
	onPreview: (pos: number) => void;
	onLocate: (pos: number) => void;
};

/** The blocks layer's panel: communities only, so none of the props that pick an account. */
export type BlocksSideProps = Pick<
	SideProps,
	'sample' | 'view' | 'colorBy' | 'clusterColor' | 'levels' | 'level' | 'spot' | 'onSpot'
> & {
	/** The view's figures, the day they were read, and the smallest group they count. */
	blocks: BlockViewSummary;
	gathered: string;
	min: number;
};

export type TiesSideProps = SideProps & {
	ix: ViewInteractions;
	ties: Ties;
	layer: TieLayer;
	/** The day the interactions were read, and how many days before it they cover. */
	gathered: string;
	days: number;
	weights: KindWeights;
	onWeights: (next: KindWeights) => void;
	/** Open two accounts as a pair. */
	onPair: (a: number, b: number) => void;
};

/**
 * Words for a tie layer. `did` follows a name ("replied to", and with "by"
 * the other way), `gave` heads a list of whom an account did it to, and
 * `verb` is the plain form ("reply to the most accounts").
 */
export function tieWords(layer: TieLayer) {
	if (layer === 'all')
		return {
			one: 'interaction',
			many: 'interactions',
			did: 'interacted with',
			gave: 'Interacts with',
			verb: 'interact with'
		};
	const w = KIND_WORDS[layer];
	const gave = { reply: 'Replies to', quote: 'Quotes', repost: 'Reposts', like: 'Likes' }[layer];
	const verb = { reply: 'reply to', quote: 'quote', repost: 'repost', like: 'like' }[layer];
	return { one: w.one, many: w.many, did: w.did, gave, verb };
}

/** What one account did to another on a layer: "12 replies", or with all four, "40 likes, 3 replies". */
export function tieText(ix: ViewInteractions, ties: Ties, from: number, to: number): string {
	if (ties.layer !== 'all') return countOf(ties.layer, ix.out[ties.layer][from].get(to) ?? 0);
	return describeKinds(kindsBetween(ix, from, to), ties.values);
}

/** How many interactions a layer counts in a set of per-kind counts: one kind's, or every kind it weighs above nothing. */
export const rawCount = (counts: KindWeights, ties: Ties) =>
	(Object.keys(counts) as (keyof KindWeights)[]).reduce(
		(sum, k) => sum + (ties.values[k] > 0 ? counts[k] : 0),
		0
	);

/** A row in a list of accounts. */
export type AccountRowData = { pos: number; handle: string; sub: string };

/** How many rows a list shows before "Show all". */
export const SHORT = 8;
export const LONG = 40;

/** A community's name with the coarser ones it sits in: "A2b (in A2, in A)". */
export function communityName(
	levels: readonly CommunityLevel[],
	level: number,
	cluster: number
): string {
	const names = levels
		.slice(0, level + 1)
		.map((_, at) => levels[at].clusters[ancestorOf(levels, level, cluster, at)]);
	const outer = [...new Set(names.slice(0, -1).reverse())].filter((name) => name !== names[level]);
	return outer.length ? `${names[level]} (in ${outer.join(', in ')})` : names[level];
}

/** Two accounts' communities, for a pair: both in one, or in two, and when those are parts of one coarser community, which. */
export function pairCommunities(
	levels: readonly CommunityLevel[],
	level: number,
	view: GraphView,
	a: number,
	b: number
): { k: string; v: string } {
	const ca = view.cluster[a];
	const cb = view.cluster[b];
	if (ca === cb) return { k: 'Community', v: `Both in ${view.clusters[ca]}` };
	let shared = -1;
	for (let at = level - 1; at >= 0 && shared < 0; at--) {
		const pa = ancestorOf(levels, level, ca, at);
		if (pa === ancestorOf(levels, level, cb, at)) shared = at;
	}
	const both =
		shared >= 0
			? `, both in ${levels[shared].clusters[ancestorOf(levels, level, ca, shared)]}`
			: '';
	return { k: 'Communities', v: `${view.clusters[ca]} and ${view.clusters[cb]}${both}` };
}
