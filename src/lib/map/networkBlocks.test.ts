import { test } from 'vitest';
import assert, { readData } from './testAssert.ts';
import { communityLevels, MAX_SPLIT } from './networkCommunities.ts';
import { buildView, parseGraph, type GraphSample } from './networkGraph.ts';
import {
	averageRate,
	blockDepth,
	blockFlow,
	blockFlows,
	blockFlowTitle,
	blockLevelFor,
	blocksOfView,
	blocksProblem,
	flowsDrawn,
	groupBlocks,
	insideShare,
	MIN_BLOCK_GROUP,
	ratioText,
	blockStrength,
	summarizeBlocks,
	type BlockSummary,
	type RawBlocks
} from './networkBlocks.ts';

/**
 * Six accounts in two communities: a, b, c (A) and d, e, f (B), linked
 * a–b, a–c, b–c, c–d, d–e. The second view leaves f out. Blocks: a and d
 * block each other across the two; b blocks c, though the two are linked;
 * e blocks f, undated; and c blocks e only through a list.
 */
function toy(): GraphSample {
	const node = (id: string) => ({ did: `did:plc:${id}`, handle: `${id}.example`, f: [0] });
	return {
		id: 'toy',
		title: 'Toy',
		gathered: '2026-01-01',
		summary: '',
		link: { one: 'mutual', many: 'mutuals', sentence: 'follow each other' },
		highlights: [],
		facets: [{ key: 'kind', label: 'Kind', values: [{ label: 'Any' }] }],
		nodes: ['a', 'b', 'c', 'd', 'e', 'f'].map(node),
		views: [
			{
				id: 'all',
				label: 'All',
				nodes: null,
				x: [0, 1, 2, 4, 5, 6],
				y: [0, 1, 0, 0, 1, 0],
				c: [0, 0, 0, 1, 1, 1],
				clusters: ['A', 'B']
			},
			{
				id: 'linked',
				label: 'Linked',
				nodes: [0, 1, 2, 3, 4],
				x: [0, 1, 2, 4, 5],
				y: [0, 1, 0, 0, 1],
				c: [0, 0, 0, 1, 1],
				clusters: ['A', 'B']
			}
		],
		links: [[1, 2], [2], [3], [4], [], []],
		notes: []
	};
}

const RAW: RawBlocks = {
	out: [[3], [2], [], [0], [5], []],
	when: [['2026-03'], ['2026-05'], [], ['2025-11'], [''], []],
	lists: [[], [], [4], [], [], []]
};

/** The toy's levels: its own two communities, then A split into {a, b} and {c}, and B whole. */
const LEVELS = {
	all: [
		{ cluster: [0, 0, 0, 1, 1, 1], clusters: ['A', 'B'] },
		{ cluster: [0, 0, 1, 2, 2, 2], clusters: ['A1', 'A2', 'B'] }
	],
	linked: [{ cluster: [0, 0, 0, 1, 1], clusters: ['A', 'B'] }]
};

function summary(min = 2): BlockSummary {
	return summarizeBlocks(
		RAW,
		toy().links,
		[
			{ id: 'all', ids: [0, 1, 2, 3, 4, 5], levels: LEVELS.all },
			{ id: 'linked', ids: [0, 1, 2, 3, 4], levels: LEVELS.linked }
		],
		'2026-02-01',
		min
	);
}

test('the summary counts blocks by community and never names an account', () => {
	const s = summary();
	assert.deepEqual(s.all, {
		accounts: 6,
		count: 4,
		pairs: 3,
		mutual: 1,
		listed: 1,
		blockers: 4,
		blocked: 4,
		linked: 1,
		years: [
			['2025', 1],
			['2026', 2]
		]
	});
	const [all, linked] = s.views;
	// A2 has one account, under the smallest group of two: that level, and any finer, is left out.
	assert.equal(all.levels.length, 1);
	assert.deepEqual(all.levels[0], {
		clusters: ['A', 'B'],
		size: [3, 3],
		n: [
			[1, 1],
			[1, 1]
		],
		by: [
			[1, 1],
			[1, 1]
		],
		on: [
			[1, 1],
			[1, 1]
		],
		list: [
			[0, 1],
			[0, 0]
		],
		blockers: [2, 2],
		blocked: [2, 2]
	});
	// Without frank, erin's block on him is gone.
	assert.deepEqual([linked.count, linked.pairs, linked.mutual, linked.accounts], [3, 2, 1, 5]);
	assert.deepEqual(linked.levels[0].n, [
		[1, 1],
		[1, 0]
	]);
	// With a smallest group of one, the finer level goes in.
	assert.equal(summary(1).views[0].levels.length, 2);
	assert.deepEqual(summary(1).views[0].levels[1].n, [
		[0, 1, 1],
		[0, 0, 0],
		[1, 0, 1]
	]);
	assert.ok(!/did:|example/.test(JSON.stringify(s)), 'no account in it');
	assert.equal(MIN_BLOCK_GROUP, 10);
});

test('a graph file must carry the summary, and one that fits its views', () => {
	const file = { ...toy(), blocks: summary() };
	assert.equal(parseGraph(file).blocks?.views.length, 2);
	assert.equal(blocksProblem(file.blocks, file.views, 6), null);

	const old = { ...toy(), blocks: { gathered: '2026-02-01', out: RAW.out } };
	assert.throws(() => parseGraph(old), /listed account by account/);

	const small = summary();
	small.min = 4;
	assert.match(blocksProblem(small, file.views, 6) ?? '', /group under 4 accounts/);

	const renamed = summary();
	renamed.views[0].levels[0].clusters = ['X', 'B'];
	assert.match(blocksProblem(renamed, file.views, 6) ?? '', /not the view's own communities/);

	const over = summary();
	over.views[0].levels[0].by[0][1] = 4;
	assert.match(blocksProblem(over, file.views, 6) ?? '', /more than its groups hold/);

	const nobody = summary();
	nobody.views[0].levels[0].by[0][1] = 0;
	assert.match(blocksProblem(nobody, file.views, 6) ?? '', /no one making them/);

	const lost = summary();
	lost.views[1].id = 'gone';
	assert.match(blocksProblem(lost, file.views, 6) ?? '', /a view the file does not have/);

	const sums = summary();
	sums.all.pairs = 9;
	assert.match(blocksProblem(sums, file.views, 6) ?? '', /pairs do not add up/);
});

test('the map uses a level only where its own split finds the same groups', () => {
	const s = summary();
	const all = blocksOfView(s, 'all');
	assert.equal(blockDepth(all), 0);
	assert.equal(blockDepth(blocksOfView(s, 'none')), -1);
	assert.ok(blockLevelFor(all, LEVELS.all, 0));
	assert.equal(blockLevelFor(all, LEVELS.all, 1), null, 'the summary stops short of it');
	assert.equal(
		blockLevelFor(all, [{ cluster: [0, 0, 1, 1, 1, 1], clusters: ['A', 'B'] }], 0),
		null,
		'same names, other sizes'
	);
	assert.equal(
		blockLevelFor(all, [{ cluster: [0, 0, 0, 1, 1, 1], clusters: ['B', 'A'] }], 0),
		null,
		'other names'
	);
});

test('rates against the average, inside and across, and what the map draws', () => {
	const level = summary().views[0].levels[0];
	// Four blocks out of the thirty there could be; three on three accounts can make six inside a side, nine across.
	assert.equal(averageRate(level), 4 / 30);
	assert.equal(blockFlow(level, 0, 0).ratio.toFixed(3), '1.250');
	assert.equal(blockFlow(level, 0, 1).ratio.toFixed(3), '0.833');
	assert.deepEqual(insideShare(level), { inside: 0.5, expected: 12 / 30 });
	assert.deepEqual(
		blockFlows(level).map((f) => `${f.from}>${f.to}`),
		['0>0', '1>1', '0>1', '1>0']
	);
	const a = groupBlocks(level, 0);
	assert.deepEqual([a.inside.n, a.outCount, a.inCount, a.listOut, a.listIn], [1, 1, 1, 1, 0]);
	assert.equal(a.outRatio.toFixed(3), '0.833');
	assert.deepEqual(
		a.out.map((f) => f.to),
		[1]
	);
	// One block a pair is too few to draw unasked; picked, a community's arrows both ways are drawn.
	assert.deepEqual(flowsDrawn(level, null), []);
	assert.deepEqual(
		flowsDrawn(level, 0).map((f) => `${f.from}>${f.to}`),
		['0>1', '1>0']
	);
	assert.equal(ratioText(2.13, 5), '2.1×');
	assert.equal(ratioText(0.05, 1), 'under 0.1×');
	assert.equal(ratioText(12.4, 6), '12×');
	assert.equal(ratioText(0, 0), 'none');
});

test('the built-in sample carries blocks by community only, for groups of ten or more', () => {
	const raw = readData('simcluster.json');
	assert.ok(!('out' in raw.blocks) && !('when' in raw.blocks) && !('lists' in raw.blocks));
	assert.ok(!/did:|\.bsky\.|handle/.test(JSON.stringify(raw.blocks)), 'no account named');
	const sample = parseGraph(raw);
	const blocks = sample.blocks!;
	assert.equal(blocks.min, MIN_BLOCK_GROUP);
	assert.equal(blocks.all.accounts, 537);
	assert.ok(blocks.all.count > 1000 && blocks.all.mutual > 0 && blocks.all.listed > 0);
	assert.match(
		sample.notes.find(([term]) => term === 'Blocks')?.[1] ?? '',
		/Who blocks whom is not in it/
	);
	for (const v of sample.views) {
		const view = buildView(sample, v.id);
		const levels = communityLevels(view, MAX_SPLIT);
		const figures = blocksOfView(blocks, v.id)!;
		const depth = blockDepth(figures);
		assert.ok(depth >= 1, `${v.id} has a finer level`);
		for (let at = 0; at <= depth; at++)
			assert.ok(blockLevelFor(figures, levels, at), `${v.id} level ${at} fits the map's own split`);
		// As fine as the rule allows: the next level down has a group too small to count.
		if (depth < MAX_SPLIT) {
			const size = levels[depth + 1].clusters.map(
				(_, c) => levels[depth + 1].cluster.filter((cc) => cc === c).length
			);
			assert.ok(Math.min(...size) < blocks.min);
		}
		// Each finer level adds up to the one above it.
		const [top, finer] = figures.levels;
		const total = (grid: number[][]) => grid.flat().reduce((s, n) => s + n, 0);
		assert.equal(total(top.n), figures.count);
		assert.equal(total(finer.n), figures.count);
		assert.equal(total(finer.list), total(top.list));
		const parent = levels[1].parent;
		finer.n.forEach((row, i) =>
			row.forEach((n, j) => assert.ok(n <= top.n[parent[i]][parent[j]], 'inside its parents'))
		);
	}
});

test('an arrow is as wide as before the arrows were shared with the day layer', () => {
	// The map drew 0.9 + 1.1 × min(ratio, 6) pixels; it now draws 0.9 + 6.6 × strength.
	for (const ratio of [0, 0.5, 1, 2.5, 6, 9]) {
		assert.equal(
			Number((0.9 + 6.6 * blockStrength(ratio)).toFixed(9)),
			Number((0.9 + 1.1 * Math.min(ratio, 6)).toFixed(9))
		);
	}
	const flow = { from: 0, to: 1, n: 7, by: 3, on: 4, list: 0, rate: 0.01, ratio: 2.14 };
	assert.equal(blockFlowTitle(flow, ['A', 'B']), 'A blocks B: 2.1× the average rate, 7 blocks');
	assert.equal(
		blockFlowTitle({ ...flow, n: 1, ratio: 0.05 }, ['A', 'B']),
		'A blocks B: under 0.1× the average rate, 1 block'
	);
});
