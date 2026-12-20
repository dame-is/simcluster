import { describe, expect, it } from 'vitest';
import {
	askers,
	isPerson,
	mergeBuilds,
	siteUrl,
	sites,
	toBuild,
	weekly,
	type Asker,
	type Build
} from './bisk.ts';

const book = () => {
	const people: Asker[] = [];
	return { people, person: (a: Asker) => people.push(a) - 1 };
};

describe('toBuild', () => {
	it('keeps what was built, for whom and the note, and nothing of the brief', () => {
		const { people, person } = book();
		const build = toBuild(
			{
				uri: 'at://did:plc:bot/net.bisks.buildthis.request/3abc',
				value: {
					site: 'advent-of-catoid',
					outcome: 'shipped',
					disposition: 'success',
					edit: true,
					note: 'found a real   bug\nand fixed it',
					requester: { did: 'did:plc:n', handle: 'norvid-studies.bsky.social' },
					postUri: 'at://did:plc:n/app.bsky.feed.post/3ask',
					builtAt: '2026-10-28T20:32:15.157Z',
					// @ts-expect-error: the record has more, and it is dropped
					brief: 'a whole thread'
				}
			},
			person
		);
		expect(build).toEqual({
			r: '3abc',
			t: 1793219535,
			s: 'advent-of-catoid',
			e: true,
			d: 'success',
			p: 0,
			n: 'found a real bug and fixed it',
			ask: '3ask'
		});
		expect(people).toEqual([['did:plc:n', 'norvid-studies.bsky.social']]);
	});

	it('keeps no site for a build that shipped nothing, nor one with an odd name', () => {
		const { person } = book();
		const value = {
			requester: { did: 'd', handle: 'daily-slot' },
			builtAt: '2026-12-20T05:01:41Z'
		};
		expect(
			toBuild({ uri: 'x/1', value: { ...value, outcome: 'none' } }, person)?.s
		).toBeUndefined();
		expect(
			toBuild({ uri: 'x/2', value: { ...value, outcome: 'shipped', site: '../evil' } }, person)?.s
		).toBeUndefined();
		expect(
			toBuild(
				{ uri: 'x/3', value: { ...value, outcome: 'shipped', site: 'lifeboat/media' } },
				person
			)?.s
		).toBe('lifeboat/media');
		expect(toBuild({ uri: 'x/4', value: { outcome: 'shipped' } }, person)).toBeNull();
	});
});

describe('sites and askers', () => {
	const builds: Build[] = [
		{ r: '1', t: Date.UTC(2026, 8, 14) / 1000, s: 'a', d: 'success', p: 0 },
		{ r: '2', t: Date.UTC(2026, 8, 15) / 1000, s: 'b', d: 'success', p: 1 },
		{ r: '3', t: Date.UTC(2026, 8, 29) / 1000, s: 'a', e: true, d: 'success', p: 1 },
		{ r: '4', t: Date.UTC(2026, 8, 30) / 1000, d: 'no_build', p: 2 }
	];
	const file = {
		people: [
			['did:plc:x', 'x.test'],
			['did:plc:y', 'y.test'],
			['did:plc:bot', 'daily-slot']
		] as Asker[]
	};

	it('gathers each site’s builds, most recent work first', () => {
		expect(sites(builds).map((s) => [s.name, s.builds.length, s.people])).toEqual([
			['a', 2, [0, 1]],
			['b', 1, [1]]
		]);
	});

	it('counts what each asker got built', () => {
		expect(askers(file, builds).map((a) => [a.handle, a.builds, a.sites])).toEqual([
			['y.test', 2, 2],
			['x.test', 1, 1]
		]);
		expect(isPerson(file.people[2])).toBe(false);
		expect(isPerson(file.people[0])).toBe(true);
	});

	it('counts shipped builds by week, empty weeks included', () => {
		expect(weekly(builds).map(([w, n]) => [new Date(w).toISOString().slice(0, 10), n])).toEqual([
			['2026-09-14', 2],
			['2026-09-21', 0],
			['2026-09-28', 1]
		]);
	});

	it('merges without repeats and addresses pages inside a site', () => {
		expect(mergeBuilds(builds, builds.slice(1))).toHaveLength(4);
		expect(siteUrl('lifeboat/media')).toBe('https://lifeboat.bisks.net/media');
		expect(siteUrl('a')).toBe('https://a.bisks.net');
	});
});
