import { describe, expect, it } from 'vitest';
import type { GraphSample } from '#lib/map/networkGraph.ts';
import { hostsOf, readDescription } from './hosts.ts';
import { buildDirectory } from './members.ts';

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
			values: [{ label: 'Large host' }, { label: 'Bluesky’s servers', muted: true }]
		},
		{ key: 'group', label: 'Label', values: [{ label: 'Simcluster' }, { label: 'Simfriends' }] }
	],
	nodes: [
		{
			did: 'did:plc:z',
			handle: 'zed.example',
			f: [0, 0],
			facts: [
				['PDS', 'big.example'],
				['Accounts on that host', '2,259']
			]
		},
		{ did: 'did:plc:b', handle: 'bo.example', f: [1, 0] },
		{
			did: 'did:plc:a',
			handle: 'ada.example',
			f: [0, 1],
			facts: [
				['PDS', 'Big.Example'],
				['Accounts on that host', '2,259']
			]
		},
		{ did: 'did:plc:c', handle: 'cy.example', f: [0, 0], facts: [['PDS', 'pds.cy.example']] },
		{ did: 'did:plc:e', handle: 'evil.example', f: [0, 0], facts: [['PDS', 'evil.example/x']] }
	],
	views: [
		{ id: 'full', label: 'All', nodes: null, x: [], y: [], c: [0, 0, 0, 0, 0], clusters: ['A'] }
	],
	links: [[], [], [], [], []],
	notes: []
};

describe('hostsOf', () => {
	const hosts = hostsOf(buildDirectory(sample));

	it('gathers the accounts on each server, the fullest first, and leaves Bluesky’s out', () => {
		expect(hosts.map((h) => h.name)).toEqual(['big.example', 'pds.cy.example']);
		expect(hosts[0].members.map((m) => m.handle)).toEqual(['ada.example', 'zed.example']);
	});

	it('reads how many accounts a server held in all, where the file says', () => {
		expect(hosts[0].total).toBe(2259);
		expect(hosts[1].total).toBeUndefined();
	});

	it('asks nothing of a name that is not a plain host name', () => {
		expect(hosts.some((h) => h.name.includes('evil'))).toBe(false);
	});
});

describe('readDescription', () => {
	it('calls a server open that needs no invite and offers handles', () => {
		expect(
			readDescription({
				inviteCodeRequired: false,
				phoneVerificationRequired: true,
				availableUserDomains: ['.eurosky.social', 'mu.social', '.eurosky.social'],
				links: { termsOfService: 'https://eurosky.tech/terms', privacyPolicy: 'javascript:x' }
			})
		).toEqual({
			signup: 'open',
			domains: ['.eurosky.social', '.mu.social'],
			phone: true,
			terms: 'https://eurosky.tech/terms',
			privacy: undefined
		});
	});

	it('takes a link only as a whole address, not as a path', () => {
		const links = { termsOfService: '/terms', privacyPolicy: 'eurosky.tech/privacy' };
		expect(readDescription({ links })).toMatchObject({
			terms: undefined,
			privacy: 'https://eurosky.tech/privacy'
		});
	});

	it('tells an invite apart from no handles and from saying nothing', () => {
		const signup = (body: unknown) => readDescription(body)?.signup;
		expect(signup({ inviteCodeRequired: true, availableUserDomains: ['.a.example'] })).toBe(
			'invite'
		);
		expect(signup({ inviteCodeRequired: false, availableUserDomains: [] })).toBe('handles');
		expect(signup({ availableUserDomains: [] })).toBe('handles');
		expect(signup({ availableUserDomains: ['.a.example'] })).toBe('unsaid');
	});

	it('is null for what isn’t a description', () => {
		expect(readDescription(null)).toBeNull();
		expect(readDescription('<html>')).toBeNull();
		expect(readDescription([1])).toBeNull();
	});
});
