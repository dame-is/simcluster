import { describe, expect, it } from 'vitest';
import { memberLabels, readLabels } from './members.ts';
import type { FetchJson } from './net.ts';

const LABELER = 'did:plc:oz2totnf4oo4sj3n7yxvot57';

describe('memberLabels', () => {
	it('keeps the two membership labels on accounts, from the labeler', () => {
		const got = memberLabels(
			[
				{ src: LABELER, uri: 'did:plc:a', val: 'simcluster', cts: '2026-12-18T16:00:00Z' },
				{
					src: LABELER,
					uri: 'did:plc:b',
					val: 'simcluster-friends',
					cts: '2026-12-18T16:00:00Z',
					neg: true
				},
				{ src: LABELER, uri: 'did:plc:c', val: 'phd', cts: '2026-12-18T16:00:00Z' },
				{
					src: LABELER,
					uri: 'at://did:plc:a/app.bsky.feed.post/1',
					val: 'simcluster',
					cts: '2026-12-18T16:00:00Z'
				},
				{
					src: 'did:plc:someone-else',
					uri: 'did:plc:d',
					val: 'simcluster',
					cts: '2026-12-18T16:00:00Z'
				}
			],
			LABELER
		);
		expect(got).toEqual([
			{ uri: 'did:plc:a', val: 'simcluster', cts: '2026-12-18T16:00:00Z' },
			{ uri: 'did:plc:b', val: 'simcluster-friends', cts: '2026-12-18T16:00:00Z', neg: true }
		]);
	});
});

describe('readLabels', () => {
	it('pages until a page comes back empty, and returns the last cursor', async () => {
		const pages: Record<string, { cursor: string; labels: unknown[] }> = {
			'': {
				cursor: '10',
				labels: [{ src: LABELER, uri: 'did:plc:a', val: 'simcluster', cts: 'x' }]
			},
			'10': { cursor: '20', labels: [{ src: LABELER, uri: 'did:plc:c', val: 'phd', cts: 'x' }] },
			'20': { cursor: '20', labels: [] }
		};
		const asked: string[] = [];
		const get: FetchJson = async (url) => {
			const cursor = new URL(url).searchParams.get('cursor') ?? '';
			asked.push(cursor);
			return { status: 200, body: pages[cursor], headers: new Headers() };
		};
		const read = await readLabels('https://labeler.example', LABELER, null, get);
		expect(asked).toEqual(['', '10', '20']);
		expect(read.cursor).toBe('20');
		expect(read.labels.map((l) => l.uri)).toEqual(['did:plc:a']);
	});

	it('from a cursor, reads only what is newer', async () => {
		const get: FetchJson = async () => ({
			status: 200,
			body: { cursor: '20', labels: [] },
			headers: new Headers()
		});
		const read = await readLabels('https://labeler.example', LABELER, '20', get);
		expect(read).toEqual({ labels: [], cursor: '20', pages: 1 });
	});
});
