import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { communityLevels, MAX_SPLIT } from '#lib/map/networkCommunities.ts';
import { buildView, parseGraph, type GraphSample } from '#lib/map/networkGraph.ts';
import {
	buildDirectory,
	filterMembers,
	hostedOn,
	letterOf,
	memberNamed,
	mutualsOf,
	slugsFor
} from './members.ts';

const sample: GraphSample = {
	id: 't',
	title: 'T',
	gathered: '2026-12-19',
	summary: '',
	link: { one: 'mutual', many: 'mutuals', sentence: 'follow each other' },
	highlights: [],
	facets: [
		{
			key: 'hosting',
			label: 'Kind of host',
			values: [{ label: 'Personal host' }, { label: 'Bluesky’s servers', muted: true }]
		},
		{ key: 'group', label: 'Label', values: [{ label: 'Simcluster' }, { label: 'Simfriends' }] }
	],
	nodes: [
		{ did: 'did:plc:a', handle: 'ada.example', f: [0, 0], facts: [['PDS', 'ada.example']] },
		{ did: 'did:plc:b', handle: 'Bo.example', f: [1, 0] },
		{ did: 'did:plc:c', handle: 'cy.example', f: [1, 1] },
		{ did: 'did:plc:d', handle: 'di.example', f: [1, 1] }
	],
	views: [
		{ id: 'full', label: 'All', nodes: null, x: [], y: [], c: [0, 0, 1, 1], clusters: ['A', 'B'] },
		{ id: 'core', label: 'Core', nodes: [0, 1], x: [], y: [], c: [0, 0], clusters: ['A'] }
	],
	// ada with bo and cy, bo with cy; di knows nobody.
	links: [[1, 2], [2], [], []],
	notes: []
};

describe('buildDirectory', () => {
	const directory = buildDirectory(sample);
	const [ada, bo, cy, di] = directory.members;

	it('reads each account’s label, community and host from the file', () => {
		expect(ada.tier).toBe('simcluster');
		expect(cy.tier).toBe('simfriends');
		expect([ada.community, cy.community]).toEqual(['A', 'B']);
		expect(ada.independent).toBe(true);
		expect(bo.independent).toBe(false);
		expect(bo.hosting).toBe('Bluesky’s servers');
		expect(ada.facts).toEqual([['PDS', 'ada.example']]);
		expect(directory.communities).toEqual(['A', 'B']);
	});

	it('says where each account lives: its server by name if known, or the kind of host', () => {
		expect(hostedOn(ada)).toBe('ada.example');
		expect(hostedOn(bo)).toBe('Bluesky’s servers');
	});

	it('counts mutuals both ways from links stored once', () => {
		expect(directory.members.map((m) => m.mutuals)).toEqual([2, 2, 2, 0]);
		expect(mutualsOf(directory, cy).map((m) => m.handle)).toEqual(['ada.example', 'Bo.example']);
		expect(mutualsOf(directory, di)).toEqual([]);
	});

	it('finds an account by handle whatever its case', () => {
		expect(memberNamed(directory, 'bo.example')).toBe(bo);
		expect(memberNamed(directory, ' ADA.example ')).toBe(ada);
		expect(memberNamed(directory, 'nobody.example')).toBeUndefined();
	});

	it('filters by label, community and words, and orders', () => {
		const all = { query: '', tier: 'all', community: '', order: 'name' } as const;
		expect(filterMembers(directory.members, all).map((m) => m.handle)).toEqual([
			'ada.example',
			'Bo.example',
			'cy.example',
			'di.example'
		]);
		expect(filterMembers(directory.members, { ...all, tier: 'simfriends' })).toEqual([cy, di]);
		expect(filterMembers(directory.members, { ...all, community: 'A' })).toEqual([ada, bo]);
		expect(filterMembers(directory.members, { ...all, query: 'CY' })).toEqual([cy]);
		expect(filterMembers(directory.members, { ...all, order: 'mutuals' }).at(-1)).toBe(di);
	});

	it('searches the names people go by as well as handles', () => {
		const filter = { query: 'lovelace', tier: 'all', community: '', order: 'name' } as const;
		const nameOf = (m: { did: string }) => (m.did === 'did:plc:a' ? 'Ada Lovelace' : undefined);
		expect(filterMembers(directory.members, filter)).toEqual([]);
		expect(filterMembers(directory.members, filter, nameOf)).toEqual([ada]);
	});

	it('filters by who has joined the group, and keeps everyone without the member list', () => {
		const all = { query: '', tier: 'all', community: '', order: 'name' } as const;
		const roster = new Set(['did:plc:a', 'did:plc:c', 'did:plc:elsewhere']);
		expect(filterMembers(directory.members, { ...all, joined: 'joined', roster })).toEqual([
			ada,
			cy
		]);
		expect(filterMembers(directory.members, { ...all, joined: 'notJoined', roster })).toEqual([
			bo,
			di
		]);
		expect(filterMembers(directory.members, { ...all, joined: 'all', roster })).toHaveLength(4);
		expect(
			filterMembers(directory.members, { ...all, joined: 'joined', roster: null })
		).toHaveLength(4);
	});

	it('filters by how the signed-in person stands with each account', () => {
		const all = { query: '', tier: 'all', community: '', order: 'name' } as const;
		const follow = 'at://did:plc:me/app.bsky.graph.follow/1';
		const back = 'at://did:plc:x/app.bsky.graph.follow/2';
		const relationOf = (m: { did: string }) =>
			({
				'did:plc:a': { following: follow, followedBy: back },
				'did:plc:b': { following: follow },
				'did:plc:c': { followedBy: back }
			})[m.did];
		const by = (f: 'following' | 'followers' | 'mutual' | 'notFollowing') =>
			filterMembers(directory.members, { ...all, follow: f }, undefined, relationOf);
		expect(by('following')).toEqual([ada, bo]);
		expect(by('followers')).toEqual([ada, cy]);
		expect(by('mutual')).toEqual([ada]);
		// Di's account has not been read yet, so only the list of everyone keeps it.
		expect(by('notFollowing')).toEqual([cy]);
		expect(filterMembers(directory.members, all, undefined, relationOf)).toHaveLength(4);
	});

	it('names each page by handle, or by DID where the handle is shared or invalid', () => {
		expect(directory.members.map((m) => m.slug)).toEqual([
			'ada.example',
			'Bo.example',
			'cy.example',
			'di.example'
		]);
		expect(
			slugsFor([
				{ did: 'did:plc:1', handle: 'one.example' },
				{ did: 'did:plc:2', handle: 'handle.invalid' },
				{ did: 'did:plc:3', handle: 'Twin.example' },
				{ did: 'did:plc:4', handle: 'twin.example' }
			])
		).toEqual(['one.example', 'did:plc:2', 'did:plc:3', 'did:plc:4']);
	});
});

describe('buildDirectory, numbers and places', () => {
	const directory = buildDirectory(sample);

	it('numbers the accounts from 1, in the file’s order', () => {
		expect(directory.members.map((m) => m.number)).toEqual([1, 2, 3, 4]);
	});

	it('leaves a community too small to split under its one name', () => {
		expect(directory.members.map((m) => m.path)).toEqual([['A'], ['A'], ['B'], ['B']]);
		expect([...directory.groups.keys()]).toEqual(['A', 'B']);
		expect(directory.groups.get('B')).toMatchObject({ level: 0, size: 2 });
	});
});

// Read from the project's root, where the tests run.
describe('the directory of the saved graph', () => {
	const saved = parseGraph(JSON.parse(readFileSync('static/graph/simcluster.json', 'utf8')));
	const directory = buildDirectory(saved);

	it('finds the finer communities the map finds', () => {
		const everyone = saved.views.find((view) => view.nodes === null)!;
		const onMap = communityLevels(buildView(saved, everyone.id), MAX_SPLIT);
		expect(directory.levels.map((level) => level.clusters)).toEqual(
			onMap.map((level) => level.clusters)
		);
		expect(directory.levels.map((level) => level.cluster)).toEqual(
			onMap.map((level) => level.cluster)
		);
	});

	it('gives every account a number of its own and a path that starts at its community', () => {
		const numbers = directory.members.map((m) => m.number);
		expect(new Set(numbers).size).toBe(numbers.length);
		expect(Math.min(...numbers)).toBe(1);
		expect(Math.max(...numbers)).toBe(numbers.length);
		for (const member of directory.members) {
			expect(member.path[0]).toBe(member.community);
			expect(member.path.length).toBeGreaterThan(0);
			expect(member.path.length).toBeLessThanOrEqual(MAX_SPLIT + 1);
			// Each name on the path is a community the one before it holds.
			member.path.forEach((name, at) => {
				expect(directory.groups.get(name)?.parent).toBe(at ? member.path[at - 1] : undefined);
			});
		}
	});

	it('finds the file’s community a finer one sits in', () => {
		const finest = directory.members.find((m) => m.path.length === MAX_SPLIT + 1)!;
		for (const name of finest.path) expect(letterOf(directory, name)).toBe(finest.community);
		expect(letterOf(directory, '')).toBe('');
	});

	it('counts each community’s accounts', () => {
		for (const group of directory.groups.values()) {
			expect(directory.members.filter((m) => m.path.includes(group.name))).toHaveLength(group.size);
		}
	});
});
