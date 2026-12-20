import { describe, expect, it } from 'vitest';
import {
	allPieces,
	artistBook,
	galleries,
	hangPieces,
	noteOf,
	oeuvres,
	quotedUri,
	threadPost,
	type Artist,
	type MuseumFile,
	type ThreadPost
} from './museum.ts';

const N = 'did:plc:norvid';
const ROOT = `at://${N}/app.bsky.feed.post/root`;
const post = (rkey: string, parent: string, extra: Partial<ThreadPost> = {}): ThreadPost => ({
	uri: `at://${N}/app.bsky.feed.post/${rkey}`,
	author: N,
	createdAt: `2026-03-0${rkey.length}T00:00:00Z`,
	text: '',
	parent,
	links: [],
	images: 0,
	...extra
});
const quote = (author: string, rkey: string, hidden = false) => ({
	uri: `at://${author}/app.bsky.feed.post/${rkey}`,
	author,
	handle: `${author.slice(8)}.test`,
	hidden
});

describe('hangPieces', () => {
	it('follows the curator’s own chain and hangs what each reply shows', () => {
		const artists: Artist[] = [];
		const pieces = hangPieces(
			ROOT,
			[
				post('a', ROOT, { quote: quote('did:plc:ann', 'p1'), text: 'bsky.app/profile/ann...' }),
				post('bb', `at://${N}/app.bsky.feed.post/a`, { text: 'a word between pieces' }),
				post('ccc', `at://${N}/app.bsky.feed.post/bb`, {
					quote: quote('did:plc:bo', 'p2'),
					text: 'boids!!!! bsky.app/profile/bo...'
				}),
				post('dddd', `at://${N}/app.bsky.feed.post/ccc`, {
					external: 'https://borges.ink/',
					text: 'borges.ink'
				}),
				post('eeeee', `at://${N}/app.bsky.feed.post/dddd`, { images: 2, text: 'a picture' }),
				// Someone else's reply, and the curator answering it, are not pieces.
				post('ffffff', `at://${N}/app.bsky.feed.post/elsewhere`, {
					quote: quote('did:plc:cy', 'p3')
				}),
				{ ...post('ggggggg', ROOT, { quote: quote('did:plc:cy', 'p4') }), author: 'did:plc:other' }
			],
			N,
			artistBook(artists)
		);
		const day = (d: number) => Date.UTC(2026, 2, d) / 1000;
		expect(pieces).toEqual([
			{ r: 'a', t: day(1), a: 0, q: 'p1' },
			{ r: 'ccc', t: day(3), a: 1, q: 'p2', c: 'boids!!!!' },
			{ r: 'dddd', t: day(4), x: 'https://borges.ink/' },
			{ r: 'eeeee', t: day(5), o: 1, c: 'a picture' }
		]);
		expect(artists).toEqual([
			['did:plc:ann', 'ann.test'],
			['did:plc:bo', 'bo.test']
		]);
	});

	it('keeps no handle for an artist who asks not to be shown', () => {
		const artists: Artist[] = [];
		hangPieces(
			ROOT,
			[post('a', ROOT, { quote: quote('did:plc:ann', 'p1', true) })],
			N,
			artistBook(artists)
		);
		expect(artists).toEqual([['did:plc:ann', null]]);
	});
});

describe('noteOf', () => {
	it('drops the printed link of the quoted post', () => {
		expect(noteOf('bsky.app/profile/mino...')).toBe('');
		expect(noteOf('the pfp hex tiling website\n\nbsky.app/profile/abel...')).toBe(
			'the pfp hex tiling website'
		);
	});
});

describe('threadPost', () => {
	it('reads a quote from an AppView post', () => {
		const read = threadPost({
			uri: `at://${N}/app.bsky.feed.post/a`,
			author: { did: N },
			record: { createdAt: '2026-03-01T00:00:00Z', text: 'hi', reply: { parent: { uri: ROOT } } },
			embed: {
				$type: 'app.bsky.embed.record#view',
				record: {
					uri: 'at://did:plc:ann/app.bsky.feed.post/p1',
					author: {
						did: 'did:plc:ann',
						handle: 'ann.test',
						labels: [{ val: '!no-unauthenticated' }]
					}
				}
			}
		});
		expect(read.parent).toBe(ROOT);
		expect(read.quote).toEqual({ ...quote('did:plc:ann', 'p1', true) });
	});
});

describe('walking the museum', () => {
	const file: MuseumFile = {
		gathered: '',
		curator: N,
		artists: [
			['did:plc:ann', 'ann.test'],
			['did:plc:bo', null]
		],
		wings: [
			{
				n: 1,
				root: 'r1',
				pieces: [
					{ r: 'a', t: Date.UTC(2026, 1, 27) / 1000, a: 0, q: 'p1' },
					{ r: 'b', t: Date.UTC(2026, 2, 2) / 1000, a: 1, q: 'p2' },
					{ r: 'c', t: Date.UTC(2026, 2, 3) / 1000, a: 0, q: 'p3' }
				]
			},
			{
				n: 2,
				root: 'r2',
				pieces: [{ r: 'd', t: Date.UTC(2026, 2, 9) / 1000, x: 'https://x.test' }]
			}
		]
	};

	it('numbers pieces in each wing and hangs them in monthly galleries', () => {
		const pieces = allPieces(file);
		expect(pieces.map((p) => [p.wing, p.no, p.room])).toEqual([
			[1, 1, '2026-02'],
			[1, 2, '2026-03'],
			[1, 3, '2026-03'],
			[2, 1, '2026-03']
		]);
		expect(galleries(pieces).map((g) => [g.wing, g.month, g.pieces.length, g.artists])).toEqual([
			[1, '2026-02', 1, 1],
			[1, '2026-03', 2, 2],
			[2, '2026-03', 1, 0]
		]);
	});

	it('gathers each artist’s pieces, leaving out those who ask not to be shown', () => {
		expect(oeuvres(file, allPieces(file)).map((o) => [o.handle, o.pieces.length])).toEqual([
			['ann.test', 2]
		]);
	});

	it('names the quoted record', () => {
		expect(quotedUri(file, file.wings[0].pieces[0])).toBe('at://did:plc:ann/app.bsky.feed.post/p1');
		expect(quotedUri(file, file.wings[1].pieces[0])).toBeNull();
	});
});
