import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Badge from './Badge.svelte';
import { dayOf } from './load.ts';
import { buildDirectory } from './members.ts';
import type { GraphSample } from '#lib/map/networkGraph.ts';

/** A list of one, Ada, with the simcluster label. */
const directory = buildDirectory({
	id: 'test',
	title: 'Test',
	gathered: '2026-12-19',
	facets: [{ key: 'group', label: 'Group', values: [{ label: 'Simcluster' }] }],
	nodes: [{ did: 'did:plc:ada', handle: 'ada.test', f: [0] }],
	views: [{ nodes: null, clusters: ['A'], c: [0], x: [0], y: [0] }],
	links: [[]]
} as unknown as GraphSample);
const ada = directory.members[0];

const words = (html: string) =>
	html
		.replace(/<!--.*?-->/gs, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');

describe('Badge', () => {
	const props = { did: 'did:plc:ada', name: 'Ada', handle: 'ada.test', directory };

	it('gives a member on the list their number and label', () => {
		const { body } = render(Badge, { props: { ...props, member: ada, joined: '2026-12-20' } });
		expect(body).toContain('aria-label="Ada’s badge"');
		expect(words(body)).toMatch(/No\. Number 001/);
		expect(words(body)).toContain('Simcluster');
		expect(words(body)).not.toContain('Guest pass');
	});

	it('gives a guest a pass, with no number or label, on the list or not', () => {
		for (const member of [null, ada, undefined]) {
			const { body } = render(Badge, {
				props: { ...props, member, joined: '2026-12-22', guest: true }
			});
			expect(body).toContain('aria-label="Ada’s guest pass"');
			expect(words(body)).toContain('Guest pass');
			expect(words(body)).toContain('Every room');
			expect(words(body)).toContain('22 Dec 2026');
			expect(words(body)).not.toMatch(/No\.|Label/);
		}
	});
});

describe('dayOf', () => {
	it('is the day where the visitor is, and null for what is no date', () => {
		expect(dayOf(new Date(2026, 11, 2, 23, 30).toISOString())).toBe('2026-12-02');
		expect(dayOf('soon')).toBeNull();
		expect(dayOf(undefined)).toBeNull();
	});
});
