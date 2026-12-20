/**
 * The interaction layers: how often each account in a graph replied to,
 * quoted, reposted and liked another one's posts over a recent window. They
 * come from a file of their own beside the graph's (written by
 * scripts/gather-graph-interactions.mjs), several times its size, so the map
 * reads it only when one of these layers is asked for. Pure, like
 * networkGraph.ts: no fetch, no DOM.
 *
 * On the map they work as the blocks layer does. Every account stays where
 * its mutuals put it, and the lines become ties: `tiesView` stands in for
 * the links' view, so whatever reads a view's links (the names the map has
 * room for, the search's order, what pointing at a dot lights) reads ties.
 * A tie differs from a link or a block in having a size (how many times)
 * and a kind. A layer is one kind, counted, or all four weighed together
 * (`kindValues`).
 */

import type { GraphSample, GraphView } from './networkGraph.ts';

/* ------------------------------------------------------------------ */
/* The kinds                                                            */
/* ------------------------------------------------------------------ */

export const INTERACTION_KINDS = ['reply', 'quote', 'repost', 'like'] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

/** What the address calls each layer (`?layer=`), and the one with all four. */
export const KIND_LAYERS: Record<InteractionKind, string> = {
	reply: 'replies',
	quote: 'quotes',
	repost: 'reposts',
	like: 'likes'
};
export const ALL_LAYER = 'interactions';

/** A layer of ties: one kind, or every kind weighed together. */
export type TieLayer = InteractionKind | 'all';

/** The tie layer an address's `layer` names, or null for another layer. */
export function tieLayerOf(layer: string): TieLayer | null {
	if (layer === ALL_LAYER) return 'all';
	return INTERACTION_KINDS.find((kind) => KIND_LAYERS[kind] === layer) ?? null;
}

export const layerOfTies = (layer: TieLayer) => (layer === 'all' ? ALL_LAYER : KIND_LAYERS[layer]);

/** Words for each kind: "1 reply", "3 replies", "replied to". */
export const KIND_WORDS: Record<InteractionKind, { one: string; many: string; did: string }> = {
	reply: { one: 'reply', many: 'replies', did: 'replied to' },
	quote: { one: 'quote', many: 'quotes', did: 'quoted' },
	repost: { one: 'repost', many: 'reposts', did: 'reposted' },
	like: { one: 'like', many: 'likes', did: 'liked' }
};

export const countOf = (kind: InteractionKind, n: number) =>
	`${n.toLocaleString('en-US')} ${n === 1 ? KIND_WORDS[kind].one : KIND_WORDS[kind].many}`;

/* ------------------------------------------------------------------ */
/* The file                                                             */
/* ------------------------------------------------------------------ */

/** One kind, from each account: `to[i]` the accounts `i` did it to, in index order, and `n[i]` how many times each. */
export type InteractionCounts = { to: number[][]; n: number[][] };

export type InteractionFile = {
	/** The graph it belongs to. */
	id: string;
	/** The day it was read, as YYYY-MM-DD, and how many days before that it covers. */
	gathered: string;
	days: number;
	/** The accounts read. Everything below names them by position in this list, not in the graph's. */
	dids: string[];
	reply: InteractionCounts;
	quote: InteractionCounts;
	repost: InteractionCounts;
	like: InteractionCounts;
	/** Accounts whose own records could not be read: what they did is missing, what was done to them is not. */
	unread: number[];
	/** Accounts with more of one kind in the window than were read: those count only back to `since`. */
	short: { at: number; kind: InteractionKind; since: string }[];
	/** How it was gathered, for "About this map". */
	note: string;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** An interactions file, checked, so nothing downstream asks whether an index is in range. Throws with what is wrong. */
export function parseInteractions(raw: unknown): InteractionFile {
	const bad = (what: string): never => {
		throw new Error(`Not an interactions file: ${what}`);
	};
	if (!isObject(raw)) return bad('not an object');
	const { dids, unread, short } = raw;
	if (!Array.isArray(dids) || !dids.length || !dids.every((d) => typeof d === 'string'))
		return bad('no accounts');
	if (typeof raw.gathered !== 'string' || typeof raw.days !== 'number')
		return bad('no date or window');
	const count = dids.length;
	const index = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < count;
	for (const kind of INTERACTION_KINDS) {
		const counts = raw[kind];
		if (!isObject(counts) || !Array.isArray(counts.to) || !Array.isArray(counts.n))
			return bad(`no ${kind} counts`);
		if (counts.to.length !== count || counts.n.length !== count)
			return bad(`${kind} counts do not match the accounts`);
		counts.to.forEach((list, i) => {
			const n = (counts.n as unknown[])[i];
			if (
				!Array.isArray(list) ||
				!Array.isArray(n) ||
				list.length !== n.length ||
				!list.every((b, at) => index(b) && b !== i && (at === 0 || b > list[at - 1])) ||
				!n.every((x) => Number.isInteger(x) && x > 0)
			) {
				bad(`account ${i} has ${kind} counts that do not fit`);
			}
		});
	}
	if (!Array.isArray(unread) || !unread.every(index)) return bad('unread accounts are unknown');
	if (
		!Array.isArray(short) ||
		!short.every(
			(s) =>
				isObject(s) &&
				index(s.at) &&
				INTERACTION_KINDS.includes(s.kind as InteractionKind) &&
				typeof s.since === 'string'
		)
	)
		return bad('a shortened account is unknown');
	return { note: '', ...raw } as InteractionFile;
}

/** The file's counts by the graph's own accounts; accounts the graph does not have are dropped. */
export type GraphInteractions = {
	gathered: string;
	days: number;
	note: string;
	/** `counts[kind].to[i]` lists, by index into the graph's nodes, the accounts `i` did it to. */
	counts: Record<InteractionKind, InteractionCounts>;
	unread: Set<number>;
	short: Map<number, { kind: InteractionKind; since: string }[]>;
};

/** Lines a file up with its graph, by DID. */
export function alignInteractions(sample: GraphSample, file: InteractionFile): GraphInteractions {
	const node = new Map(sample.nodes.map((n, i) => [n.did, i]));
	const map = file.dids.map((did) => node.get(did) ?? -1);
	const counts = Object.fromEntries(
		INTERACTION_KINDS.map((kind) => {
			const to: number[][] = sample.nodes.map(() => []);
			const n: number[][] = sample.nodes.map(() => []);
			file[kind].to.forEach((list, i) => {
				const a = map[i];
				if (a < 0) return;
				list.forEach((j, at) => {
					const b = map[j];
					if (b < 0) return;
					to[a].push(b);
					n[a].push(file[kind].n[i][at]);
				});
			});
			return [kind, { to, n }];
		})
	) as Record<InteractionKind, InteractionCounts>;
	const short = new Map<number, { kind: InteractionKind; since: string }[]>();
	for (const s of file.short) {
		const a = map[s.at];
		if (a < 0) continue;
		short.set(a, [...(short.get(a) ?? []), { kind: s.kind, since: s.since }]);
	}
	return {
		gathered: file.gathered,
		days: file.days,
		note: file.note,
		counts,
		unread: new Set(file.unread.map((i) => map[i]).filter((a) => a >= 0)),
		short
	};
}

/* ------------------------------------------------------------------ */
/* A view's interactions                                                */
/* ------------------------------------------------------------------ */

/** A view's interactions, by position in the view. */
export type ViewInteractions = {
	/** `out[kind][a]` maps each account `a` did it to, to how many times; `in[kind][b]` the same seen from `b`. */
	out: Record<InteractionKind, Map<number, number>[]>;
	in: Record<InteractionKind, Map<number, number>[]>;
	/** How many of each kind the view holds. */
	total: Record<InteractionKind, number>;
	unread: Set<number>;
	short: Map<number, { kind: InteractionKind; since: string }[]>;
};

/** The interactions between the accounts a view draws. */
export function viewInteractions(
	data: GraphInteractions,
	view: Pick<GraphView, 'ids'>
): ViewInteractions {
	const at = new Map(view.ids.map((id, pos) => [id, pos]));
	const out = {} as ViewInteractions['out'];
	const into = {} as ViewInteractions['in'];
	const total = {} as ViewInteractions['total'];
	for (const kind of INTERACTION_KINDS) {
		const o = view.ids.map(() => new Map<number, number>());
		const i = view.ids.map(() => new Map<number, number>());
		let sum = 0;
		view.ids.forEach((id, a) => {
			const { to, n } = data.counts[kind];
			to[id].forEach((other, k) => {
				const b = at.get(other);
				if (b === undefined) return;
				o[a].set(b, n[id][k]);
				i[b].set(a, n[id][k]);
				sum += n[id][k];
			});
		});
		out[kind] = o;
		into[kind] = i;
		total[kind] = sum;
	}
	const pos = (id: number) => at.get(id) ?? -1;
	const short = new Map<number, { kind: InteractionKind; since: string }[]>();
	for (const [id, list] of data.short) if (pos(id) >= 0) short.set(pos(id), list);
	return {
		out,
		in: into,
		total,
		unread: new Set([...data.unread].map(pos).filter((p) => p >= 0)),
		short
	};
}

/* ------------------------------------------------------------------ */
/* Weighing                                                             */
/* ------------------------------------------------------------------ */

/** How much each kind counts on the layer with all four: a multiple of its even share, 0 to leave it out. */
export type KindWeights = Record<InteractionKind, number>;
export const EVEN_WEIGHTS: KindWeights = { reply: 1, quote: 1, repost: 1, like: 1 };
export const MAX_WEIGHT = 4;

/**
 * What one of each kind is worth on a layer. On a layer of one kind, one
 * of it is worth one and the rest nothing, so a tie's size is a count.
 *
 * On the layer with all four, each kind is first given the same share of
 * the whole, however common it is, and `weights` then scale those shares.
 * Likes outnumber replies many times over, so a plain sum would be the
 * likes layer again; this way, at even weights, a reply is worth as many
 * likes as there are likes to every reply. The values are in no unit: only
 * how they compare matters (the order of a list, the width of a dot).
 */
export function kindValues(
	ix: Pick<ViewInteractions, 'total'>,
	layer: TieLayer,
	weights: KindWeights = EVEN_WEIGHTS
): KindWeights {
	if (layer !== 'all')
		return Object.fromEntries(
			INTERACTION_KINDS.map((k) => [k, k === layer ? 1 : 0])
		) as KindWeights;
	const grand = INTERACTION_KINDS.reduce((sum, k) => sum + ix.total[k], 0);
	const share = grand / INTERACTION_KINDS.length;
	return Object.fromEntries(
		INTERACTION_KINDS.map((k) => [
			k,
			ix.total[k] > 0 ? (Math.max(0, weights[k]) * share) / ix.total[k] : 0
		])
	) as KindWeights;
}

/** The ties a layer draws: who gave how much to whom, by position in the view. */
export type Ties = {
	layer: TieLayer;
	values: KindWeights;
	/** `out[a]` maps each account `a` gave to, to how much; `in[b]` the same seen from `b`. */
	out: Map<number, number>[];
	in: Map<number, number>[];
	/** Every pair once (`a` < `b`), with what passed both ways together, strongest first. */
	pairs: { a: number; b: number; w: number }[];
	/** How many interactions the layer holds, of the kinds it counts at all. */
	count: number;
};

export function weighTies(ix: ViewInteractions, layer: TieLayer, values: KindWeights): Ties {
	const size = ix.out.reply.length;
	const out = Array.from({ length: size }, () => new Map<number, number>());
	const into = Array.from({ length: size }, () => new Map<number, number>());
	let count = 0;
	for (const kind of INTERACTION_KINDS) {
		const v = values[kind];
		if (!v) continue;
		count += ix.total[kind];
		ix.out[kind].forEach((map, a) => {
			for (const [b, n] of map) {
				out[a].set(b, (out[a].get(b) ?? 0) + n * v);
				into[b].set(a, (into[b].get(a) ?? 0) + n * v);
			}
		});
	}
	const pairs: Ties['pairs'] = [];
	out.forEach((map, a) => {
		for (const [b, w] of map) {
			if (b > a) pairs.push({ a, b, w: w + (out[b].get(a) ?? 0) });
			else if (!out[b].has(a)) pairs.push({ a: b, b: a, w });
		}
	});
	pairs.sort((p, q) => q.w - p.w || p.a - q.a || p.b - q.b);
	return { layer, values, out, in: into, pairs, count };
}

/** How much passed from `a` to `b`, and back. */
export const tieBetween = (ties: Ties, a: number, b: number) => ({
	given: ties.out[a].get(b) ?? 0,
	got: ties.in[a].get(b) ?? 0
});

/** Which way a tie runs, seen from the first account: it gave, it got, or both. */
export type TieWay = 'out' | 'in' | 'both';

export function tieWay(ties: Ties, a: number, b: number): TieWay | null {
	const { given, got } = tieBetween(ties, a, b);
	if (!given && !got) return null;
	return given && got ? 'both' : given ? 'out' : 'in';
}

/**
 * The same map with ties for links: every account where it was, as wide as
 * the number of accounts here that interacted with it, and joined to every
 * account it interacted with either way. Width goes by the square root, as
 * on the blocks layer, so the many accounts a few reach don't shrink to a
 * point beside the one that two hundred do. Counting accounts rather than
 * interactions keeps one keen follower from making anyone large.
 */
export function tiesView(view: GraphView, ties: Ties): GraphView {
	const degree = ties.in.map((map) => map.size);
	const adj = view.ids.map((_, a) => [...new Set([...ties.out[a].keys(), ...ties.in[a].keys()])]);
	adj.forEach((list) => list.sort((p, q) => degree[q] - degree[p] || p - q));
	const most = Math.max(1, ...degree);
	return {
		...view,
		adj,
		degree,
		r: degree.map((d) => 2 + 5 * Math.sqrt(d / most)),
		links: ties.pairs.length
	};
}

/* ------------------------------------------------------------------ */
/* Lines                                                                */
/* ------------------------------------------------------------------ */

/** How the ties are drawn: each account's strongest, every one, or none. */
export type TieLines = 'strong' | 'all' | 'none';

/**
 * The pairs to draw, in three bands by strength (faint, middling, strong),
 * so the drawing shows where ties are heavy as well as where they are.
 * The bands are cut at fixed points of every pair's strength, the middle
 * half and the top tenth, so a pair's band does not change with how many
 * are drawn. "strong" keeps each account's `per` strongest ties: every
 * account then has a line, and a crowd does not become a solid mat.
 */
export function tieBands(ties: Ties, lines: TieLines, per = 2): [number, number][][] {
	const bands: [number, number][][] = [[], [], []];
	if (lines === 'none' || !ties.pairs.length) return bands;
	const sorted = ties.pairs.map((p) => p.w).sort((x, y) => x - y);
	const cut = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
	const mid = cut(0.5);
	const top = cut(0.9);
	let keep: ((p: Ties['pairs'][number]) => boolean) | null = null;
	if (lines === 'strong') {
		const n = ties.out.length;
		const chosen = new Set<number>();
		const strength = (a: number, b: number) =>
			(ties.out[a].get(b) ?? 0) + (ties.out[b].get(a) ?? 0);
		for (let a = 0; a < n; a++) {
			const partners = [...new Set([...ties.out[a].keys(), ...ties.in[a].keys()])];
			partners
				.sort((p, q) => strength(a, q) - strength(a, p) || p - q)
				.slice(0, per)
				.forEach((b) => chosen.add(a < b ? a * n + b : b * n + a));
		}
		keep = (p) => chosen.has(p.a * n + p.b);
	}
	for (const p of ties.pairs) {
		if (keep && !keep(p)) continue;
		bands[p.w >= top ? 2 : p.w >= mid ? 1 : 0].push([p.a, p.b]);
	}
	return bands;
}

/* ------------------------------------------------------------------ */
/* Counting                                                             */
/* ------------------------------------------------------------------ */

/** What one account did to another (or had done to it), kind by kind. */
export function kindsBetween(ix: ViewInteractions, from: number, to: number): KindWeights {
	return Object.fromEntries(
		INTERACTION_KINDS.map((k) => [k, ix.out[k][from].get(to) ?? 0])
	) as KindWeights;
}

/** "12 likes, 3 replies": the kinds a layer counts, most first, those with none left out. */
export function describeKinds(counts: KindWeights, values: KindWeights): string {
	const parts = INTERACTION_KINDS.filter((k) => values[k] > 0 && counts[k] > 0).sort(
		(p, q) => counts[q] - counts[p]
	);
	return parts.length ? parts.map((k) => countOf(k, counts[k])).join(', ') : 'none';
}

/** Everything one account did to others here, or had done to it, kind by kind. */
export function kindTotals(ix: ViewInteractions, pos: number, way: 'out' | 'in'): KindWeights {
	return Object.fromEntries(
		INTERACTION_KINDS.map((k) => {
			let sum = 0;
			for (const n of ix[way][k][pos].values()) sum += n;
			return [k, sum];
		})
	) as KindWeights;
}

/**
 * What passes from each community's accounts to each community's, against
 * what would pass if every account gave the same amount to every other
 * (`ratio`: 2 is twice the map's average for a pair, 0.5 half). Dividing by
 * the pairs there could be is what lets communities of different sizes
 * compare. The densest first.
 */
export function tiesBetween(
	view: GraphView,
	ties: Ties
): { from: number; to: number; w: number; share: number; ratio: number }[] {
	const k = view.clusters.length;
	const size = view.clusters.map(() => 0);
	view.cluster.forEach((c) => (size[c] += 1));
	const w = new Float64Array(k * k);
	const given = new Float64Array(k);
	ties.out.forEach((map, a) => {
		for (const [b, x] of map) {
			w[view.cluster[a] * k + view.cluster[b]] += x;
			given[view.cluster[a]] += x;
		}
	});
	const n = view.ids.length;
	const total = given.reduce((sum, x) => sum + x, 0);
	const average = total / Math.max(1, n * (n - 1));
	const rows: { from: number; to: number; w: number; share: number; ratio: number }[] = [];
	for (let from = 0; from < k; from++) {
		for (let to = 0; to < k; to++) {
			const possible = size[from] * (size[to] - (from === to ? 1 : 0));
			if (!possible) continue;
			const x = w[from * k + to];
			rows.push({
				from,
				to,
				w: x,
				share: given[from] ? x / given[from] : 0,
				ratio: average ? x / possible / average : 0
			});
		}
	}
	return rows.sort((p, q) => q.ratio - p.ratio || q.w - p.w);
}

/** The share of a layer's interactions that pass between two accounts that are mutuals in `links`. */
export function shareBetweenLinked(links: GraphView, ties: Ties): number | null {
	let all = 0;
	let linked = 0;
	ties.out.forEach((map, a) => {
		const own = new Set(links.adj[a]);
		for (const [b, w] of map) {
			all += w;
			if (own.has(b)) linked += w;
		}
	});
	return all ? linked / all : null;
}
