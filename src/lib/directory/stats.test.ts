import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GraphSample } from '#lib/map/networkGraph.ts';
import { buildDirectory } from './members.ts';
import { networkShare, percent, statsOf } from './stats.ts';

const sample = JSON.parse(readFileSync('static/graph/simcluster.json', 'utf8')) as GraphSample;

describe('statsOf, on the saved graph', () => {
	const stats = statsOf(buildDirectory(sample));

	it('counts everyone once, by label and by community', () => {
		expect(stats.total).toBe(sample.nodes.length);
		expect(stats.tiers.simcluster + stats.tiers.simfriends).toBe(stats.total);
		expect(stats.communities.reduce((n, c) => n + c.size, 0)).toBe(stats.total);
		expect(stats.communities.map((c) => c.name)).toEqual(['A', 'B', 'C']);
	});

	it('agrees with the file’s own highlights on who is on a server of their own', () => {
		const own = (label: string) => sample.highlights.find((h) => h.label.includes(label))!.value;
		const { simcluster, simfriends } = stats.independent;
		expect(`${((simcluster.count / simcluster.of) * 100).toFixed(1)}%`).toBe(own('simcluster is'));
		expect(`${((simfriends.count / simfriends.of) * 100).toFixed(1)}%`).toBe(own('simfriends'));
		expect(stats.network).toBeCloseTo(0.01);
	});
});

describe('networkShare', () => {
	it('reads the whole network’s share from the highlights, or nothing', () => {
		expect(networkShare({ highlights: [{ value: '2.5%', label: 'of the whole network' }] })).toBe(
			0.025
		);
		expect(networkShare({ highlights: [] })).toBeUndefined();
		expect(networkShare({ highlights: [{ value: 'lots', label: 'of the whole network' }] })).toBe(
			undefined
		);
	});
});

describe('percent', () => {
	it('gives one decimal under ten percent, and whole numbers above', () => {
		expect(percent(0.314)).toBe('31%');
		expect(percent(0.01)).toBe('1.0%');
		expect(percent(0)).toBe('0%');
		expect(percent(1)).toBe('100%');
	});
});
