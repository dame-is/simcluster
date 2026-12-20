/**
 * Blocks between groups, for the map's blocks layer: how often the accounts
 * of one community block the accounts of another, and of their own, and
 * never who blocks whom. Pure: no fetch, no clock, no DOM.
 *
 * The blocks are read account by account (scripts/gather-graph-blocks.mjs),
 * and that list stays where it was read, out of the repository. What the
 * graph file carries, and the map shows, is this summary of it: for each
 * view, and for each level of communities in it whose every group has at
 * least `MIN_BLOCK_GROUP` accounts, a grid of counts from each group to each
 * group. A level with a smaller group is left out, with every finer one, so
 * no count in the file is about a handful of people.
 *
 * Finer communities are found in the browser (networkCommunities.ts), so
 * the summary names each level's groups and their sizes, and the map uses a
 * level only where its own split finds the same groups (`blockLevelFor`).
 */

import type { CommunityLevel } from './networkCommunities.ts';

/** The smallest group the summary gives figures for. */
export const MIN_BLOCK_GROUP = 10;

/**
 * Blocks account by account, as the gathering script reads them: never in
 * the published file. Indexes are into one list of accounts.
 */
export type RawBlocks = {
	/** `out[i]` lists the accounts `i` blocks. */
	out: readonly (readonly number[])[];
	/** The month each of those was made, as YYYY-MM, in the same order; '' where it is not known. */
	when?: readonly (readonly string[])[];
	/** `lists[i]` lists the accounts `i` blocks only through a block list it subscribes to. */
	lists?: readonly (readonly number[])[];
};

/** A square of counts, from the group of each row to the group of each column. */
export type BlockGrid = number[][];

/** One level of communities, summarised. */
export type BlockLevel = {
	/** The groups' names and sizes, as the map's own split must find them. */
	clusters: string[];
	size: number[];
	/** Blocks from each group's accounts on each group's. */
	n: BlockGrid;
	/** How many of the row group's accounts block someone in the column group. */
	by: BlockGrid;
	/** How many of the column group's accounts are blocked by someone in the row group. */
	on: BlockGrid;
	/** Blocks made only through a block list, the same way round. */
	list: BlockGrid;
	/** Each group's accounts that block anyone in the view, and that anyone in it blocks. */
	blockers: number[];
	blocked: number[];
};

/** The blocks among a set of accounts, counted as a whole. */
export type BlockTotals = {
	accounts: number;
	/** Blocks, the pairs they fall between, and the pairs that block each other. */
	count: number;
	pairs: number;
	mutual: number;
	/** How many more come only through a block list. */
	listed: number;
	/** Accounts that block someone here, and accounts someone here blocks. */
	blockers: number;
	blocked: number;
	/** Pairs with a block that the graph still has linked: a block hides a follow without removing it. */
	linked: number;
	/** Dated blocks by the year they were made, oldest first. */
	years: [string, number][];
};

export type BlockViewSummary = BlockTotals & {
	/** The view's id in the graph file. */
	id: string;
	/** Level 0 is the view's own communities; each one after splits them again. */
	levels: BlockLevel[];
};

export type BlockSummary = {
	/** The day the blocks were read, as YYYY-MM-DD. */
	gathered: string;
	/** The smallest group given figures (`MIN_BLOCK_GROUP` when it was written). */
	min: number;
	/** Every account in the file. */
	all: BlockTotals;
	views: BlockViewSummary[];
};

/* ------------------------------------------------------------------ */
/* Summarising                                                          */
/* ------------------------------------------------------------------ */

const grid = (k: number) => Array.from({ length: k }, () => new Array<number>(k).fill(0));
const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** The blocks among some accounts (`ids`, into the raw list), as a whole. */
function totalsOf(
	raw: RawBlocks,
	linked: ReadonlySet<string>,
	ids: readonly number[]
): BlockTotals {
	const inside = new Set(ids);
	let count = 0;
	let mutual = 0;
	let listed = 0;
	let linkedPairs = 0;
	const blockers = new Set<number>();
	const blocked = new Set<number>();
	const years = new Map<string, number>();
	for (const a of ids) {
		raw.out[a].forEach((b, at) => {
			if (!inside.has(b)) return;
			count += 1;
			blockers.add(a);
			blocked.add(b);
			const back = raw.out[b].includes(a);
			if (back && b < a) mutual += 1;
			if ((!back || a < b) && linked.has(pairKey(a, b))) linkedPairs += 1;
			const year = raw.when?.[a]?.[at]?.slice(0, 4) ?? '';
			if (/^\d{4}$/.test(year)) years.set(year, (years.get(year) ?? 0) + 1);
		});
		for (const b of raw.lists?.[a] ?? []) if (inside.has(b)) listed += 1;
	}
	return {
		accounts: ids.length,
		count,
		pairs: count - mutual,
		mutual,
		listed,
		blockers: blockers.size,
		blocked: blocked.size,
		linked: linkedPairs,
		years: [...years].sort((p, q) => p[0].localeCompare(q[0]))
	};
}

/** One level's grids. `ids` are the view's accounts (into the raw list), `cluster` each one's group by position. */
function levelOf(
	raw: RawBlocks,
	ids: readonly number[],
	level: Pick<CommunityLevel, 'cluster' | 'clusters'>
): BlockLevel {
	const k = level.clusters.length;
	const at = new Map(ids.map((id, pos) => [id, pos]));
	const size = new Array<number>(k).fill(0);
	level.cluster.forEach((c) => (size[c] += 1));
	const n = grid(k);
	const list = grid(k);
	const by = Array.from({ length: k }, () => Array.from({ length: k }, () => new Set<number>()));
	const on = Array.from({ length: k }, () => Array.from({ length: k }, () => new Set<number>()));
	const blockers = Array.from({ length: k }, () => new Set<number>());
	const blocked = Array.from({ length: k }, () => new Set<number>());
	ids.forEach((id, a) => {
		const ca = level.cluster[a];
		for (const other of raw.out[id]) {
			const b = at.get(other);
			if (b === undefined) continue;
			const cb = level.cluster[b];
			n[ca][cb] += 1;
			by[ca][cb].add(a);
			on[ca][cb].add(b);
			blockers[ca].add(a);
			blocked[cb].add(b);
		}
		for (const other of raw.lists?.[id] ?? []) {
			const b = at.get(other);
			if (b !== undefined) list[ca][level.cluster[b]] += 1;
		}
	});
	return {
		clusters: [...level.clusters],
		size,
		n,
		by: by.map((row) => row.map((s) => s.size)),
		on: on.map((row) => row.map((s) => s.size)),
		list,
		blockers: blockers.map((s) => s.size),
		blocked: blocked.map((s) => s.size)
	};
}

/**
 * The summary the graph file carries, from blocks read account by account.
 * `links` are the file's (each pair once, from the earlier account); each
 * view brings its accounts and its levels of communities, the file's first
 * (networkCommunities.ts's `communityLevels`). Levels go in while every
 * group in them has at least `min` accounts, and stop at the first that
 * has a smaller one.
 */
export function summarizeBlocks(
	raw: RawBlocks,
	links: readonly (readonly number[])[],
	views: readonly {
		id: string;
		ids: readonly number[];
		levels: readonly Pick<CommunityLevel, 'cluster' | 'clusters'>[];
	}[],
	gathered: string,
	min = MIN_BLOCK_GROUP
): BlockSummary {
	const linked = new Set<string>();
	links.forEach((list, a) => list.forEach((b) => linked.add(pairKey(a, b))));
	return {
		gathered,
		min,
		all: totalsOf(
			raw,
			linked,
			raw.out.map((_, i) => i)
		),
		views: views.map((view) => {
			const levels: BlockLevel[] = [];
			for (const level of view.levels) {
				const summary = levelOf(raw, view.ids, level);
				if (summary.size.some((s) => s < min)) break;
				levels.push(summary);
			}
			return { id: view.id, ...totalsOf(raw, linked, view.ids), levels };
		})
	};
}

/* ------------------------------------------------------------------ */
/* Checking                                                             */
/* ------------------------------------------------------------------ */

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isCounts = (v: unknown, length: number): v is number[] =>
	Array.isArray(v) && v.length === length && v.every(isCount);
const isGrid = (v: unknown, k: number): v is BlockGrid =>
	Array.isArray(v) && v.length === k && v.every((row) => isCounts(row, k));

function totalsProblem(v: Record<string, unknown>): string | null {
	for (const key of [
		'accounts',
		'count',
		'pairs',
		'mutual',
		'listed',
		'blockers',
		'blocked',
		'linked'
	])
		if (!isCount(v[key])) return `its ${key} is not a count`;
	if ((v.pairs as number) + (v.mutual as number) !== v.count) return 'its pairs do not add up';
	const years = v.years;
	if (
		!Array.isArray(years) ||
		!years.every(
			(y) => Array.isArray(y) && typeof y[0] === 'string' && /^\d{4}$/.test(y[0]) && isCount(y[1])
		)
	)
		return 'its years are not counted by year';
	return null;
}

/**
 * What is wrong with a graph file's `blocks`, or null where they are a
 * summary of its views: each view's level 0 its own communities, every
 * group at least `min` accounts, and every count inside what the sizes
 * allow. A file with the old per-account list is turned away by name.
 */
export function blocksProblem(
	raw: unknown,
	views: readonly {
		id: string;
		nodes: readonly number[] | null;
		clusters: readonly string[];
		c: readonly number[];
	}[],
	accounts: number
): string | null {
	if (!isObject(raw)) return 'blocks are not a summary';
	if ('out' in raw)
		return 'blocks are listed account by account; the map takes them only by community (scripts/gather-graph-blocks.mjs --cached)';
	if (typeof raw.gathered !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.gathered))
		return 'blocks have no reading date';
	if (!Number.isInteger(raw.min) || (raw.min as number) < 1) return 'blocks have no smallest group';
	const min = raw.min as number;
	if (!isObject(raw.all)) return 'blocks have no totals';
	const all = totalsProblem(raw.all);
	if (all) return `the blocks' totals: ${all}`;
	if (raw.all.accounts !== accounts) return "the blocks' totals do not cover every account";
	if (!Array.isArray(raw.views)) return 'blocks have no views';
	for (const v of raw.views) {
		if (!isObject(v) || typeof v.id !== 'string') return 'a view of the blocks has no id';
		const view = views.find((w) => w.id === v.id);
		if (!view) return `the blocks name a view the file does not have (${v.id})`;
		const problem = totalsProblem(v);
		if (problem) return `the blocks of view ${v.id}: ${problem}`;
		const count = view.nodes === null ? accounts : view.nodes.length;
		if (v.accounts !== count) return `the blocks of view ${v.id} do not cover its accounts`;
		if (!Array.isArray(v.levels)) return `the blocks of view ${v.id} have no levels`;
		for (const [at, level] of v.levels.entries()) {
			const where = `level ${at} of the blocks of view ${v.id}`;
			if (!isObject(level) || !Array.isArray(level.clusters)) return `${where} has no groups`;
			const k = level.clusters.length;
			if (!level.clusters.every((name) => typeof name === 'string'))
				return `${where} has a group with no name`;
			if (!isCounts(level.size, k)) return `${where} has no sizes`;
			const size = level.size;
			if (size.some((s) => s < min)) return `${where} has a group under ${min} accounts`;
			if (size.reduce((sum, s) => sum + s, 0) !== count)
				return `${where} does not cover its accounts`;
			if (at === 0) {
				const own = view.clusters.map((_, c) => view.c.filter((cc) => cc === c).length);
				if (
					k !== view.clusters.length ||
					level.clusters.some((name, c) => name !== view.clusters[c] || size[c] !== own[c])
				)
					return `${where} is not the view's own communities`;
			}
			for (const key of ['n', 'by', 'on', 'list'])
				if (!isGrid(level[key], k)) return `${where} has no ${key} grid`;
			const { n, by, on } = level as BlockLevel;
			for (let i = 0; i < k; i++) {
				for (let j = 0; j < k; j++) {
					const possible = size[i] * (size[j] - (i === j ? 1 : 0));
					if (n[i][j] > possible || by[i][j] > size[i] || on[i][j] > size[j])
						return `${where} counts more than its groups hold`;
					if ((n[i][j] === 0) !== (by[i][j] === 0) || (n[i][j] === 0) !== (on[i][j] === 0))
						return `${where} has blocks with no one making them`;
				}
			}
			if (!isCounts(level.blockers, k) || !isCounts(level.blocked, k))
				return `${where} does not count each group's blockers`;
			if (
				(level.blockers as number[]).some((b, c) => b > size[c]) ||
				(level.blocked as number[]).some((b, c) => b > size[c])
			)
				return `${where} counts more than its groups hold`;
		}
	}
	return null;
}

/* ------------------------------------------------------------------ */
/* Reading                                                              */
/* ------------------------------------------------------------------ */

/** A view's summary, or null where the file has none for it. */
export const blocksOfView = (summary: BlockSummary | undefined, viewId: string) =>
	summary?.views.find((v) => v.id === viewId) ?? null;

/** The finest level a view has figures for: 0 for its own communities, -1 for none. */
export const blockDepth = (view: BlockViewSummary | null) => (view ? view.levels.length - 1 : -1);

/**
 * A level's figures, where the map's own split (`levels`, by position in
 * the view) finds the very groups the summary counted: the same names, in
 * the same order, the same size. Null where it does not, or the summary
 * stops short of `at`.
 */
export function blockLevelFor(
	view: BlockViewSummary | null,
	levels: readonly Pick<CommunityLevel, 'cluster' | 'clusters'>[],
	at: number
): BlockLevel | null {
	const level = view?.levels[at];
	const found = levels[at];
	if (!level || !found || level.clusters.length !== found.clusters.length) return null;
	const size = new Array<number>(found.clusters.length).fill(0);
	found.cluster.forEach((c) => (size[c] += 1));
	const same = level.clusters.every(
		(name, c) => name === found.clusters[c] && level.size[c] === size[c]
	);
	return same ? level : null;
}

/** How many blocks there could be from one group on another: every account of the one on every other account of the other. */
export const possibleBlocks = (level: BlockLevel, from: number, to: number) =>
	level.size[from] * (level.size[to] - (from === to ? 1 : 0));

const sum = (list: readonly number[]) => list.reduce((s, n) => s + n, 0);

/** The share of every possible block that was made, over the whole view. */
export function averageRate(level: BlockLevel): number {
	const accounts = sum(level.size);
	const possible = accounts * (accounts - 1);
	return possible ? sum(level.n.map(sum)) / possible : 0;
}

/**
 * The share of blocks made inside a group, and the share there would be if
 * blocks fell on accounts with no regard to their group: the share of every
 * possible block that is inside one.
 */
export function insideShare(level: BlockLevel): { inside: number; expected: number } {
	const total = sum(level.n.map(sum));
	const accounts = sum(level.size);
	const inside = sum(level.n.map((row, c) => row[c]));
	const possible = sum(level.size.map((s) => s * (s - 1)));
	return {
		inside: total ? inside / total : 0,
		expected: accounts > 1 ? possible / (accounts * (accounts - 1)) : 0
	};
}

/** The blocks from one group on another (or on itself), and how they compare with the view's average. */
export type BlockFlow = {
	from: number;
	to: number;
	n: number;
	by: number;
	on: number;
	list: number;
	/** Blocks made, as a share of the blocks there could be. */
	rate: number;
	/** That share over the view's average: 2 is twice as often as blocks fall overall. */
	ratio: number;
};

export function blockFlow(
	level: BlockLevel,
	from: number,
	to: number,
	average = averageRate(level)
): BlockFlow {
	const possible = possibleBlocks(level, from, to);
	const rate = possible ? level.n[from][to] / possible : 0;
	return {
		from,
		to,
		n: level.n[from][to],
		by: level.by[from][to],
		on: level.on[from][to],
		list: level.list[from][to],
		rate,
		ratio: average ? rate / average : 0
	};
}

/** Every pair of groups either way, and each group on itself: the most out of proportion first, then the most blocks. */
export function blockFlows(level: BlockLevel): BlockFlow[] {
	const average = averageRate(level);
	return level.clusters
		.flatMap((_, from) => level.clusters.map((__, to) => blockFlow(level, from, to, average)))
		.filter((f) => possibleBlocks(level, f.from, f.to) > 0)
		.sort((p, q) => q.ratio - p.ratio || q.n - p.n || p.from - q.from || p.to - q.to);
}

/** One group's blocks: on itself, on each other group and from each, and on and from everyone outside it at once. */
export type GroupBlocks = {
	inside: BlockFlow;
	/** On each other group, and from each, where there is a block; the most out of proportion first. */
	out: BlockFlow[];
	in: BlockFlow[];
	/** Every block on accounts outside the group, and every block on it from outside, with how they compare with the average. */
	outCount: number;
	inCount: number;
	outRatio: number;
	inRatio: number;
	listOut: number;
	listIn: number;
};

export function groupBlocks(level: BlockLevel, c: number): GroupBlocks {
	const average = averageRate(level);
	const others = level.clusters.map((_, o) => o).filter((o) => o !== c);
	const order = (p: BlockFlow, q: BlockFlow) => q.ratio - p.ratio || q.n - p.n;
	const out = others.map((o) => blockFlow(level, c, o, average));
	const into = others.map((o) => blockFlow(level, o, c, average));
	const outside = sum(level.size) - level.size[c];
	const ratio = (n: number) => (average && outside ? n / (level.size[c] * outside) / average : 0);
	const outCount = sum(out.map((f) => f.n));
	const inCount = sum(into.map((f) => f.n));
	return {
		inside: blockFlow(level, c, c, average),
		out: out.filter((f) => f.n > 0).sort(order),
		in: into.filter((f) => f.n > 0).sort(order),
		outCount,
		inCount,
		outRatio: ratio(outCount),
		inRatio: ratio(inCount),
		listOut: sum(out.map((f) => f.list)),
		listIn: sum(into.map((f) => f.list))
	};
}

/** Fewer blocks than this between two groups, and the map draws no line for them unless one of the two is picked. */
export const FEW_BLOCKS = 5;

/**
 * The lines the map draws between groups. With one picked, every block it
 * makes on another group and every one made on it. With none, each group's
 * `per` most out of proportion on another group, where those are more often
 * than the view blocks overall and there are enough blocks to say so. Never
 * a group on itself: that is in the panel.
 */
export function flowsDrawn(level: BlockLevel, picked: number | null, per = 2): BlockFlow[] {
	const between = blockFlows(level).filter((f) => f.from !== f.to);
	if (picked !== null)
		return between.filter((f) => (f.from === picked || f.to === picked) && f.n > 0);
	const taken = level.clusters.map(() => 0);
	return between.filter((f) => {
		if (f.ratio < 1 || f.n < FEW_BLOCKS || taken[f.from] >= per) return false;
		taken[f.from] += 1;
		return true;
	});
}

/** "2.1×" for a ratio to the average, "under 0.1×" for a small one, "none" for none. */
export function ratioText(ratio: number, n: number): string {
	if (!n) return 'none';
	if (ratio < 0.1) return 'under 0.1×';
	return `${ratio < 10 ? ratio.toFixed(1) : Math.round(ratio)}×`;
}

/** How wide the map draws a flow's arrow, 0 to 1: wider the further out of proportion, up to 6×. */
export const blockStrength = (ratio: number) => Math.min(Math.max(ratio, 0), 6) / 6;

/** What a flow's arrow says when pointed at. */
export const blockFlowTitle = (f: BlockFlow, names: readonly string[]) =>
	`${names[f.from] ?? ''} blocks ${names[f.to] ?? ''}: ${ratioText(f.ratio, f.n)} the average rate, ${f.n.toLocaleString('en-US')} ${f.n === 1 ? 'block' : 'blocks'}`;
