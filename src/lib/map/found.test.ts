import { describe, expect, it } from 'vitest';
import { buildDirectory } from '#lib/directory/members.ts';
import { BUILT, levelsOf } from '#lib/map/built.ts';
import { findAll, groundsOf, pick, stampOf, type Ground } from '#lib/map/found.ts';
import { communityLevels, MAX_SPLIT } from '#lib/map/networkCommunities.ts';
import { buildView, parseGraph } from '#lib/map/networkGraph.ts';
import { readData } from '#lib/map/testAssert.ts';

/*
 * src/lib/map/found.ts finds the graph's finer communities as the site is
 * built, and built.ts hands them to the Map and the Directory. These hold
 * the build to the browser: what it kept is what the page would have found
 * for the very same view, and a page holding any other graph finds its own.
 */

const file = readData('simcluster.json');
const sample = parseGraph(file);

/** A ground small enough to split by eye: two tight groups of six joined by one link. */
function small(): Ground {
	const adj: number[][] = Array.from({ length: 12 }, () => []);
	const join = (a: number, b: number) => {
		adj[a].push(b);
		adj[b].push(a);
	};
	for (const base of [0, 6]) {
		for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) join(base + i, base + j);
	}
	join(5, 6);
	return { adj, cluster: adj.map(() => 0), clusters: ['A'] };
}

describe('what the build finds', () => {
	it("is found from the links the Map hands over, in the Map's order", () => {
		const grounds = groundsOf(file);

		expect(grounds).toHaveLength(sample.views.length);
		sample.views.forEach((view, at) => {
			const drawn = buildView(sample, view.id);
			expect(grounds[at].adj).toStrictEqual(drawn.adj);
			expect(grounds[at].cluster).toStrictEqual(drawn.cluster);
			expect(grounds[at].clusters).toStrictEqual(drawn.clusters);
		});
	});

	it('is what a page would find for each view, to the finest', () => {
		expect(BUILT).toHaveLength(sample.views.length);
		sample.views.forEach((view, at) => {
			const drawn = buildView(sample, view.id);
			expect(BUILT[at].stamp).toBe(stampOf(drawn));
			expect(BUILT[at].levels).toStrictEqual(communityLevels(drawn, MAX_SPLIT));
		});
		// The file splits, or there would be nothing to save.
		expect(BUILT[0].levels[MAX_SPLIT].clusters.length).toBeGreaterThan(
			sample.views[0].clusters.length
		);
	});

	it('is what was fixed into the site, and survives being written down', () => {
		const found = findAll(file);

		expect(BUILT).toStrictEqual(found);
		expect(JSON.parse(JSON.stringify(found))).toStrictEqual(found);
	});
});

describe("asking for a view's communities", () => {
	it('gives what working them out gives, at every depth', () => {
		for (const view of sample.views) {
			const drawn = buildView(sample, view.id);
			for (const depth of [-1, 0, 1, 2, 5]) {
				expect(levelsOf(drawn, depth)).toStrictEqual(communityLevels(drawn, depth));
			}
		}
	});

	it('takes them from the build without working anything out', () => {
		const drawn = buildView(sample, sample.views[0].id);
		const kept = [
			{ stamp: stampOf(drawn), levels: [{ ...BUILT[0].levels[0], clusters: ['kept'] }] }
		];

		expect(pick(drawn, 0, kept)[0].clusters).toEqual(['kept']);
	});

	it('works them out for a graph the build never saw', () => {
		const ground = small();

		expect(BUILT.map((one) => one.stamp)).not.toContain(stampOf(ground));
		const levels = levelsOf(ground, 1);
		expect(levels).toStrictEqual(communityLevels(ground, 1));
		expect(levels[1].clusters).toEqual(['A1', 'A2']);
		expect(pick(ground, 1, [])).toStrictEqual(levels);
	});

	it("does not take the build's for a graph that differs by one link, one order or one name", () => {
		const drawn = buildView(sample, sample.views[0].id);
		const ground: Ground = { adj: drawn.adj, cluster: drawn.cluster, clusters: drawn.clusters };
		const stamp = stampOf(ground);
		const copy = () => ground.adj.map((list) => [...list]);

		// One link fewer.
		const fewer = copy();
		const gone = fewer[0].pop()!;
		fewer[gone] = fewer[gone].filter((other) => other !== 0);
		// The same links, two of one account's the other way round.
		const turned = copy();
		[turned[0][0], turned[0][1]] = [turned[0][1], turned[0][0]];
		// One account in another community.
		const moved = [...ground.cluster];
		moved[0] = (moved[0] + 1) % ground.clusters.length;
		// A community by another name.
		const named = ['Z', ...ground.clusters.slice(1)];

		const others: Ground[] = [
			{ ...ground, adj: fewer },
			{ ...ground, adj: turned },
			{ ...ground, cluster: moved },
			{ ...ground, clusters: named }
		];
		const stamps = others.map(stampOf);
		expect(new Set([stamp, ...stamps]).size).toBe(5);
		for (const other of others) {
			expect(levelsOf(other, 1)).toStrictEqual(communityLevels(other, 1));
		}
		expect(levelsOf(others[3], 1)[1].clusters[0]).toMatch(/^Z/);
	});

	it('gives the same stamp for the same ground every time', () => {
		expect(stampOf(small())).toBe(stampOf(small()));
		expect(stampOf(small())).toMatch(/^[0-9a-f]{16}$/);
	});
});

describe('the Directory', () => {
	it('places every account as it did when the page found the communities', () => {
		const now = buildDirectory(sample);
		const before = buildDirectory(sample, []);

		expect(now.members.map((member) => member.path)).toStrictEqual(
			before.members.map((member) => member.path)
		);
		expect([...now.groups]).toStrictEqual([...before.groups]);
		expect(now).toStrictEqual(before);
		// To the finest: most accounts sit three deep.
		expect(now.members.filter((member) => member.path.length === 3).length).toBeGreaterThan(
			now.members.length / 2
		);
	});
});
