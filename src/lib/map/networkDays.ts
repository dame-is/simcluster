/**
 * The map's day layer: how the communities interacted on one UTC day, from
 * the consumer's daily roll-up (`daily_community_flows` and
 * `daily_cluster_flows` in the simcluster schema, docs/consumer.md). Like
 * the blocks layer it is about communities and never one account: the
 * roll-up holds counts from one community to another and nothing else.
 *
 * Pure: no fetch, no clock, no DOM. The reads are in stored.ts.
 */

import { FEW_BLOCKS } from './networkBlocks.ts';

/** The kinds the layer offers, as the address names them. */
export const DAY_KINDS = [
	'replies',
	'quotes',
	'mentions',
	'reposts',
	'likes',
	'follows',
	'blocks'
] as const;
export type DayKind = (typeof DAY_KINDS)[number];
/** One kind, or `all`: every kind but blocks, each given the same weight. */
export type DayChoice = DayKind | 'all';

/** The kind as the database names it (`daily_flows.kind`). */
export const DAY_KIND_ROW: Record<DayKind, string> = {
	replies: 'reply',
	quotes: 'quote',
	mentions: 'mention',
	reposts: 'repost',
	likes: 'like',
	follows: 'follow',
	blocks: 'block'
};
const KIND_OF_ROW = new Map(DAY_KINDS.map((k) => [DAY_KIND_ROW[k], k]));
/** The database's names for every kind the layer reads, for a filter. */
export const DAY_ROW_KINDS: readonly string[] = DAY_KINDS.map((k) => DAY_KIND_ROW[k]);

/**
 * What `all` weighs together. Blocks are left out: they are not an
 * interaction in the same sense, and they have a kind of their own.
 */
export const ALL_DAY_KINDS: readonly DayKind[] = DAY_KINDS.filter((k) => k !== 'blocks');

export const DAY_KIND_WORDS: Record<DayKind, { one: string; many: string; did: string }> = {
	replies: { one: 'reply', many: 'replies', did: 'replied to' },
	quotes: { one: 'quote', many: 'quotes', did: 'quoted' },
	mentions: { one: 'mention', many: 'mentions', did: 'mentioned' },
	reposts: { one: 'repost', many: 'reposts', did: 'reposted' },
	likes: { one: 'like', many: 'likes', did: 'liked' },
	follows: { one: 'follow', many: 'follows', did: 'followed' },
	blocks: { one: 'block', many: 'blocks', did: 'blocked' }
};

/** The choice the address asks for: a kind it names, or all of them. */
export const dayChoiceOf = (kind: string): DayChoice =>
	(DAY_KINDS as readonly string[]).includes(kind) ? (kind as DayKind) : 'all';

/** "1,204 likes", "1 reply", or with all of them, "1,204 interactions". */
export function dayCount(choice: DayChoice, n: number): string {
	const words =
		choice === 'all' ? { one: 'interaction', many: 'interactions' } : DAY_KIND_WORDS[choice];
	return `${n.toLocaleString('en-US')} ${n === 1 ? words.one : words.many}`;
}

/** Each kind's count, largest first: "840 likes, 120 replies, 3 quotes". */
export function kindsText(kinds: Partial<Record<DayKind, number>>): string {
	return DAY_KINDS.filter((k) => (kinds[k] ?? 0) > 0)
		.sort((a, b) => (kinds[b] ?? 0) - (kinds[a] ?? 0))
		.map((k) => dayCount(k, kinds[k] ?? 0))
		.join(', ');
}

const zero = (): Record<DayKind, number> =>
	Object.fromEntries(DAY_KINDS.map((k) => [k, 0])) as Record<DayKind, number>;

/* ------------------------------------------------------------------ */
/* The days there are                                                   */
/* ------------------------------------------------------------------ */

/** A day the roll-up has counts for, with the cluster's totals by kind, inside it and with accounts outside. */
export type DaySummary = {
	day: string;
	inside: Record<DayKind, number>;
	outside: Record<DayKind, number>;
};

/** `daily_cluster_flows` as the layer reads it. */
export type ClusterDayRow = { day: string; kind: string; inside: boolean; n: number };

/**
 * The days there is something to draw, oldest first: those with at least
 * one interaction of a kind the layer offers between two of the cluster's
 * accounts. Only whole UTC days are rolled up, so today is never one.
 */
export function daysOf(rows: readonly ClusterDayRow[]): DaySummary[] {
	const days = new Map<string, DaySummary>();
	for (const row of rows) {
		const kind = KIND_OF_ROW.get(row.kind);
		if (!kind || row.n <= 0) continue;
		let summary = days.get(row.day);
		if (!summary) {
			summary = { day: row.day, inside: zero(), outside: zero() };
			days.set(row.day, summary);
		}
		summary[row.inside ? 'inside' : 'outside'][kind] += row.n;
	}
	return [...days.values()]
		.filter((d) => DAY_KINDS.some((k) => d.inside[k] > 0))
		.sort((a, b) => a.day.localeCompare(b.day));
}

/** A day's total of a choice: one kind's count, or the count of every kind `all` weighs. */
export const choiceTotal = (counts: Record<DayKind, number>, choice: DayChoice) =>
	choice === 'all' ? ALL_DAY_KINDS.reduce((sum, k) => sum + counts[k], 0) : counts[choice];

/** The days with counts either side of `day`, oldest first in `days`; null past either end, or if `day` has none. */
export function dayBeside(
	days: readonly DaySummary[],
	day: string
): { before: string | null; after: string | null } {
	const i = days.findIndex((d) => d.day === day);
	if (i < 0) return { before: null, after: null };
	return { before: days[i - 1]?.day ?? null, after: days[i + 1]?.day ?? null };
}

/** The day the address names, if there are counts for it; otherwise the latest there are. */
export function dayAsked(days: readonly DaySummary[], asked: string): DaySummary | null {
	return days.find((d) => d.day === asked) ?? days[days.length - 1] ?? null;
}

/* ------------------------------------------------------------------ */
/* One day                                                              */
/* ------------------------------------------------------------------ */

/** `daily_community_flows` for one day, as the layer reads it. */
export type DayRow = { kind: string; from_community: string; to_community: string; n: number };

/** What one community did to another (or to itself) on the day. */
export type DayFlow = {
	/** The communities, as indexes into the map's. */
	from: number;
	to: number;
	/** How many, of the kinds counted, and how many of each of those. */
	n: number;
	kinds: Partial<Record<DayKind, number>>;
	/**
	 * Its share of the day's interactions inside the cluster: of one kind's,
	 * or with all of them, each kind's share averaged, so that likes, which
	 * outnumber everything else, count for no more than replies.
	 */
	share: number;
};

export type DayFigures = {
	choice: DayChoice;
	/** The communities, as the map names them. */
	clusters: readonly string[];
	/** Every pair with anything between them, a community with itself included; the largest share first. */
	flows: DayFlow[];
	/** Interactions of the kinds counted between two of the cluster's accounts. */
	total: number;
	/** Of those: inside one community, between two, and with a member the map doesn't place. */
	inside: number;
	between: number;
	unplaced: number;
	/** The groups the map doesn't place (`?`, for members who joined after the graph was drawn). */
	unplacedGroups: string[];
	/** Each community's interactions with every other community, given and got. */
	given: number[];
	got: number[];
	/** The same day's counts of every kind, whatever is chosen. */
	byKind: Record<DayKind, number>;
};

/**
 * A day's figures for one choice, between the communities the map draws
 * (`clusters`, the map's names for them). Rows with accounts outside the
 * cluster, and kinds the layer doesn't offer, are left out.
 */
export function dayFigures(
	rows: readonly DayRow[],
	clusters: readonly string[],
	choice: DayChoice
): DayFigures {
	const at = new Map(clusters.map((name, i) => [name, i]));
	const counted: readonly DayKind[] = choice === 'all' ? ALL_DAY_KINDS : [choice];
	const byKind = zero();
	const pairs = new Map<string, DayFlow>();
	const unplacedGroups = new Set<string>();
	const unplacedKinds = zero();

	const inCluster = rows.filter(
		(r) => r.n > 0 && r.from_community !== 'outside' && r.to_community !== 'outside'
	);
	for (const row of inCluster) {
		const kind = KIND_OF_ROW.get(row.kind);
		if (!kind) continue;
		byKind[kind] += row.n;
		const from = at.get(row.from_community);
		const to = at.get(row.to_community);
		if (from === undefined || to === undefined) {
			if (from === undefined) unplacedGroups.add(row.from_community);
			if (to === undefined) unplacedGroups.add(row.to_community);
			unplacedKinds[kind] += row.n;
			continue;
		}
		const key = `${from}:${to}`;
		let flow = pairs.get(key);
		if (!flow) {
			flow = { from, to, n: 0, kinds: {}, share: 0 };
			pairs.set(key, flow);
		}
		flow.kinds[kind] = (flow.kinds[kind] ?? 0) + row.n;
	}

	// Each kind's share is of its own total; the kinds with none that day have no share to give.
	const weighed = counted.filter((k) => byKind[k] > 0);
	const shareOf = (kinds: Partial<Record<DayKind, number>>) =>
		weighed.length
			? weighed.reduce((sum, k) => sum + (kinds[k] ?? 0) / byKind[k], 0) / weighed.length
			: 0;

	// Each pair keeps the counts of the kinds counted only: `all` says nothing of blocks.
	const flows = [...pairs.values()]
		.map((f) => ({
			...f,
			kinds: Object.fromEntries(counted.flatMap((k) => (f.kinds[k] ? [[k, f.kinds[k]]] : []))),
			n: counted.reduce((sum, k) => sum + (f.kinds[k] ?? 0), 0)
		}))
		.filter((f) => f.n > 0)
		.map((f) => ({ ...f, share: shareOf(f.kinds) }))
		.sort((p, q) => q.share - p.share || q.n - p.n || p.from - q.from || p.to - q.to);

	const given = clusters.map(() => 0);
	const got = clusters.map(() => 0);
	let inside = 0;
	let between = 0;
	for (const f of flows) {
		if (f.from === f.to) inside += f.n;
		else {
			between += f.n;
			given[f.from] += f.n;
			got[f.to] += f.n;
		}
	}
	const unplaced = counted.reduce((sum, k) => sum + unplacedKinds[k], 0);
	return {
		choice,
		clusters,
		flows,
		total: inside + between + unplaced,
		inside,
		between,
		unplaced,
		unplacedGroups: [...unplacedGroups].sort(),
		given,
		got,
		byKind
	};
}

/** The fewest of a kind in a day for an arrow: blocks, as on the blocks layer, need a few to say anything. */
export const arrowMinimum = (choice: DayChoice) => (choice === 'blocks' ? FEW_BLOCKS : 1);

/**
 * The arrows the map draws for a day: every pair of two different
 * communities with at least `arrowMinimum` between them. A community with
 * itself is in the panel, as on the blocks layer.
 */
export function dayArrows(figures: DayFigures): DayFlow[] {
	const least = arrowMinimum(figures.choice);
	return figures.flows.filter((f) => f.from !== f.to && f.n >= least);
}

/** The share at which an arrow is drawn at its widest. Between two communities a day's share is rarely above it. */
export const SHARE_FULL = 0.3;

/** How wide an arrow is drawn, 0 to 1, for its share: by the square root, so small shares still show. */
export const dayStrength = (share: number) =>
	Math.min(1, Math.sqrt(Math.max(0, share) / SHARE_FULL));

/** A share as a percentage, to one place under 10%. */
export function shareText(share: number): string {
	const pct = 100 * share;
	if (pct > 0 && pct < 0.1) return 'under 0.1%';
	return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
}
