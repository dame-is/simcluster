import { test } from 'vitest';
import assert, { readData } from './testAssert.ts';
import { buildView, parseGraph, type GraphSample } from './networkGraph.ts';
import {
	alignInteractions,
	ALL_LAYER,
	describeKinds,
	EVEN_WEIGHTS,
	INTERACTION_KINDS,
	kindsBetween,
	kindTotals,
	kindValues,
	parseInteractions,
	shareBetweenLinked,
	tieBands,
	tieBetween,
	tieLayerOf,
	tiesBetween,
	tiesView,
	tieWay,
	viewInteractions,
	weighTies,
	type InteractionFile,
	type InteractionKind
} from './networkInteractions.ts';

/**
 * Six accounts: a, b, c linked to each other on the left; d, e on the
 * right; c–d the one link across; f linked to nobody, and left out of the
 * second view.
 */
function toyGraph(): GraphSample {
	const node = (x: string) => ({ did: `did:plc:${x}`, handle: `${x}.example`, f: [] });
	return parseGraph({
		id: 'toy',
		title: 'Toy',
		gathered: '2026-01-01',
		summary: '',
		link: { one: 'mutual', many: 'mutuals', sentence: 'follow each other' },
		highlights: [],
		facets: [],
		nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map(node),
		views: [
			{
				id: 'all',
				label: 'All',
				nodes: null,
				x: [-1, -0.95, -0.9, 0.95, 1, 0],
				y: [0, 0.03, -0.03, 0, 0.03, 0.4],
				c: [0, 0, 0, 1, 1, 1],
				clusters: ['A', 'B']
			},
			{
				id: 'linked',
				label: 'Linked',
				nodes: [0, 1, 2, 3, 4],
				x: [-1, -0.95, -0.9, 0.95, 1],
				y: [0, 0.03, -0.03, 0, 0.03],
				c: [0, 0, 0, 1, 1],
				clusters: ['A', 'B']
			}
		],
		links: [[1, 2], [2], [3], [4], [], []],
		notes: []
	});
}

type Entry = [from: string, to: string, n: number];

/** An interactions file from (from, to, count) entries, its accounts in another order than the graph's, with one the graph lacks (z). */
function toyFile(entries: Partial<Record<InteractionKind, Entry[]>>): InteractionFile {
	const dids = ['b', 'a', 'z', 'c', 'd', 'e', 'f'].map((x) => `did:plc:${x}`);
	const at = (x: string) => dids.indexOf(`did:plc:${x}`);
	const file: Record<string, unknown> = {
		id: 'toy',
		gathered: '2026-01-01',
		days: 90,
		dids,
		unread: [],
		short: [],
		note: 'Read for a test.'
	};
	for (const kind of INTERACTION_KINDS) {
		const rows = dids.map(() => new Map<number, number>());
		for (const [from, to, n] of entries[kind] ?? []) rows[at(from)].set(at(to), n);
		const to = rows.map((m) => [...m.keys()].sort((x, y) => x - y));
		file[kind] = { to, n: to.map((list, i) => list.map((j) => rows[i].get(j)!)) };
	}
	return parseInteractions(file);
}

const ENTRIES: Partial<Record<InteractionKind, Entry[]>> = {
	reply: [
		['a', 'b', 3],
		['b', 'a', 1],
		['c', 'd', 2],
		['z', 'a', 9]
	],
	quote: [['d', 'c', 1]],
	repost: [['a', 'c', 2]],
	like: [
		['a', 'b', 10],
		['b', 'a', 10],
		['c', 'a', 5],
		['e', 'd', 4],
		['d', 'e', 4],
		['f', 'a', 1],
		['a', 'z', 7]
	]
};

test('parseInteractions accepts a well-formed file and says what is wrong with a broken one', () => {
	const file = toyFile(ENTRIES);
	assert.equal(file.dids.length, 7);
	assert.throws(() => parseInteractions(null), /not an object/);
	const self = structuredClone(file);
	self.like.to[1] = [1];
	self.like.n[1] = [2];
	assert.throws(() => parseInteractions(self), /account 1 has like counts/);
	const unsorted = structuredClone(file);
	unsorted.like.to[1] = [3, 0];
	unsorted.like.n[1] = [1, 1];
	assert.throws(() => parseInteractions(unsorted), /account 1 has like counts/);
	const zero = structuredClone(file);
	zero.reply.n[1][0] = 0;
	assert.throws(() => parseInteractions(zero), /account 1 has reply counts/);
	const short = structuredClone(file);
	short.reply.to.pop();
	assert.throws(() => parseInteractions(short), /reply counts do not match/);
	const unread = structuredClone(file);
	unread.unread = [40];
	assert.throws(() => parseInteractions(unread), /unread/);
});

test('the layer an address names', () => {
	assert.equal(tieLayerOf('replies'), 'reply');
	assert.equal(tieLayerOf('likes'), 'like');
	assert.equal(tieLayerOf(ALL_LAYER), 'all');
	assert.equal(tieLayerOf('blocks'), null);
	assert.equal(tieLayerOf(''), null);
});

test('alignInteractions names accounts by the graph, and drops the ones it lacks', () => {
	const graph = toyGraph();
	const data = alignInteractions(graph, toyFile(ENTRIES));
	// a is the graph's 0 and the file's 1; b the graph's 1 and the file's 0.
	assert.deepEqual(data.counts.reply.to[0], [1]);
	assert.deepEqual(data.counts.reply.n[0], [3]);
	assert.deepEqual(data.counts.reply.to[1], [0]);
	// z is not in the graph: its reply to a, and a's likes of it, are gone.
	assert.deepEqual(data.counts.like.to[0], [1]);
	assert.equal(data.note, 'Read for a test.');
});

test("a view's interactions keep the accounts it draws, each way", () => {
	const graph = toyGraph();
	const data = alignInteractions(graph, toyFile(ENTRIES));
	const all = viewInteractions(data, buildView(graph, 'all'));
	assert.deepEqual(all.total, { reply: 6, quote: 1, repost: 2, like: 34 });
	assert.equal(all.out.like[0].get(1), 10);
	assert.equal(all.in.like[0].get(2), 5, 'c liked a five times');
	const linked = viewInteractions(data, buildView(graph, 'linked'));
	assert.equal(linked.total.like, 33, 'f is not drawn, so its like of a is not counted');
	assert.deepEqual(kindsBetween(all, 0, 1), { reply: 3, quote: 0, repost: 0, like: 10 });
	assert.deepEqual(kindTotals(all, 0, 'in'), { reply: 1, quote: 0, repost: 0, like: 16 });
});

test('kindValues: one kind counts; all four each take an even share, then the weights', () => {
	const graph = toyGraph();
	const ix = viewInteractions(alignInteractions(graph, toyFile(ENTRIES)), buildView(graph, 'all'));
	assert.deepEqual(kindValues(ix, 'reply'), { reply: 1, quote: 0, repost: 0, like: 0 });
	const even = kindValues(ix, 'all');
	const shares = INTERACTION_KINDS.map((k) => ix.total[k] * even[k]);
	shares.forEach((s) =>
		assert.ok(Math.abs(s - shares[0]) < 1e-9, 'every kind holds the same share')
	);
	// One reply is worth as many likes as there are likes to every reply.
	assert.ok(Math.abs(even.reply / even.like - 34 / 6) < 1e-9);
	const noLikes = kindValues(ix, 'all', { ...EVEN_WEIGHTS, like: 0 });
	assert.equal(noLikes.like, 0);
	assert.equal(noLikes.reply, even.reply, 'the others keep their worth');
	const doubled = kindValues(ix, 'all', { ...EVEN_WEIGHTS, quote: 2 });
	assert.equal(doubled.quote, 2 * even.quote);
});

test('weighTies: each pair once, both ways together, strongest first', () => {
	const graph = toyGraph();
	const view = buildView(graph, 'all');
	const ix = viewInteractions(alignInteractions(graph, toyFile(ENTRIES)), view);
	const likes = weighTies(ix, 'like', kindValues(ix, 'like'));
	assert.equal(likes.count, 34);
	assert.deepEqual(likes.pairs[0], { a: 0, b: 1, w: 20 });
	assert.deepEqual(
		likes.pairs.map((p) => `${p.a}-${p.b}`),
		['0-1', '3-4', '0-2', '0-5'],
		'd and e liked each other four times each, more than c liked a'
	);
	assert.deepEqual(tieBetween(likes, 2, 0), { given: 5, got: 0 });
	assert.equal(tieWay(likes, 0, 1), 'both');
	assert.equal(tieWay(likes, 2, 0), 'out');
	assert.equal(tieWay(likes, 0, 2), 'in');
	assert.equal(tieWay(likes, 1, 2), null);

	const replies = weighTies(ix, 'reply', kindValues(ix, 'reply'));
	assert.equal(replies.pairs.length, 2);
	const all = weighTies(ix, 'all', kindValues(ix, 'all'));
	assert.equal(all.count, 43);
	assert.ok(
		all.pairs.some((p) => p.a === 2 && p.b === 3),
		'c and d meet by a reply and a quote'
	);
});

test('tiesView is the same map with ties for links, as wide as the accounts that reached it', () => {
	const graph = toyGraph();
	const view = buildView(graph, 'all');
	const ix = viewInteractions(alignInteractions(graph, toyFile(ENTRIES)), view);
	const likes = weighTies(ix, 'like', kindValues(ix, 'like'));
	const drawn = tiesView(view, likes);
	assert.deepEqual(drawn.x, view.x, 'every account stays where it was');
	assert.deepEqual(drawn.degree, [3, 1, 0, 1, 1, 0], 'a was liked by b, c and f');
	assert.deepEqual(drawn.adj[0], [1, 2, 5]);
	assert.ok(drawn.r[0] > drawn.r[1] && drawn.r[1] > drawn.r[2]);
	assert.equal(drawn.links, likes.pairs.length);
});

test('tieBands: three bands by strength; the strongest keeps a line for every account with one', () => {
	const graph = toyGraph();
	const view = buildView(graph, 'all');
	const ix = viewInteractions(alignInteractions(graph, toyFile(ENTRIES)), view);
	const likes = weighTies(ix, 'like', kindValues(ix, 'like'));
	assert.deepEqual(tieBands(likes, 'none'), [[], [], []]);
	const every = tieBands(likes, 'all');
	assert.equal(every.flat().length, likes.pairs.length);
	assert.deepEqual(every[2], [[0, 1]], 'the strongest pair is in the top band');
	const strong = tieBands(likes, 'strong', 1).flat();
	const keys = new Set(every.flat().map(([a, b]) => `${a}-${b}`));
	strong.forEach(([a, b]) => assert.ok(keys.has(`${a}-${b}`)));
	for (const pos of [0, 1, 2, 3, 4, 5]) {
		if (view.ids.length && (likes.out[pos].size || likes.in[pos].size))
			assert.ok(
				strong.some(([a, b]) => a === pos || b === pos),
				`${pos} keeps a line`
			);
	}
});

test('between communities, against the average, and how much passes between mutuals', () => {
	const graph = toyGraph();
	const view = buildView(graph, 'all');
	const ix = viewInteractions(alignInteractions(graph, toyFile(ENTRIES)), view);
	const likes = weighTies(ix, 'like', kindValues(ix, 'like'));
	const rows = tiesBetween(view, likes);
	assert.equal(rows.length, 4);
	const inA = rows.find((r) => r.from === 0 && r.to === 0)!;
	assert.equal(inA.w, 25);
	assert.ok(Math.abs(inA.share - 25 / 25) < 1e-9, 'everything A gives stays in A');
	// Weighted by the pairs each holds, the ratios average to one.
	const size = [3, 3];
	const possible = (r: (typeof rows)[number]) =>
		size[r.from] * (size[r.to] - (r.from === r.to ? 1 : 0));
	const mean =
		rows.reduce((sum, r) => sum + r.ratio * possible(r), 0) /
		rows.reduce((sum, r) => sum + possible(r), 0);
	assert.ok(Math.abs(mean - 1) < 1e-9);
	// a–b and d–e are mutuals (28 of 34 likes); c's 5 likes of a are too (a–c), f's 1 is not.
	assert.ok(Math.abs(shareBetweenLinked(view, likes)! - 33 / 34) < 1e-9);
	assert.equal(describeKinds(kindsBetween(ix, 0, 1), kindValues(ix, 'all')), '10 likes, 3 replies');
	assert.equal(describeKinds(kindsBetween(ix, 0, 1), kindValues(ix, 'reply')), '3 replies');
	assert.equal(describeKinds(kindsBetween(ix, 1, 2), kindValues(ix, 'all')), 'none');
});

test('the built-in interactions line up with the built-in graph', () => {
	const graph = parseGraph(readData('simcluster.json'));
	const file = parseInteractions(readData('simcluster-interactions.json'));
	assert.equal(file.id, graph.id);
	const dids = new Set(graph.nodes.map((n) => n.did));
	assert.ok(
		file.dids.every((d) => dids.has(d)),
		'every account read is in the graph'
	);
	assert.match(file.gathered, /^\d{4}-\d{2}-\d{2}$/);
	assert.ok(file.unread.length < file.dids.length / 20, 'nearly every account was read');
	assert.match(file.note, /listRecords/);
	const data = alignInteractions(graph, file);
	for (const viewId of graph.views.map((v) => v.id)) {
		const view = buildView(graph, viewId);
		const ix = viewInteractions(data, view);
		for (const kind of INTERACTION_KINDS) assert.ok(ix.total[kind] > 0, `${viewId} has ${kind}s`);
		const all = weighTies(ix, 'all', kindValues(ix, 'all'));
		const drawn = tiesView(view, all);
		assert.equal(drawn.ids.length, view.ids.length);
		assert.ok(drawn.links > view.ids.length, `${viewId} has more ties than accounts`);
	}
});
