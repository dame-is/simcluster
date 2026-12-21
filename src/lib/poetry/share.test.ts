import { describe, expect, it } from 'vitest';
import { creditOf, heard, poemOfKey, shareKey, shareText } from './share.ts';
import { altOf } from './picture.ts';

const ADA = 'did:plc:ada';
const post = (repo: string, rkey = '3k') => `at://${repo}/app.bsky.feed.post/${rkey}`;
const poem = {
	id: `${ADA}/3kpoem`,
	by: { id: ADA, name: 'Ada' },
	name: 'Moss',
	text: 'moss keeps\ntime',
	day: '2026-12-21' as string | null,
	sources: [post('did:plc:bo')]
};

describe('where the words came from', () => {
	it('names the day’s post, the poet’s own posts, or a friend’s', () => {
		expect(creditOf(poem)).toBe('Cut from a Top Chicken post, in Post Poetry');
		expect(creditOf({ ...poem, day: null, sources: [post(ADA), post(ADA, '3j')] })).toBe(
			'Cut from my own posts, in Post Poetry'
		);
		expect(creditOf({ ...poem, day: null })).toBe('Cut from a friend’s posts, in Post Poetry');
		expect(creditOf({ ...poem, day: null, sources: [] })).toBe('Made in Post Poetry');
	});
});

describe('shareText', () => {
	it('starts with the name, then the words, then where they came from', () => {
		expect(shareText(poem)).toBe(
			'“Moss”\n\nmoss keeps\ntime\n\nCut from a Top Chicken post, in Post Poetry'
		);
		expect(shareText({ ...poem, name: '' })).toBe(
			'moss keeps\ntime\n\nCut from a Top Chicken post, in Post Poetry'
		);
	});

	it('leaves the words out when they would not fit in a post', () => {
		const long = { ...poem, text: 'moss '.repeat(80).trim() };
		expect(shareText(long)).toBe('“Moss”\n\nCut from a Top Chicken post, in Post Poetry');
		expect([...new Intl.Segmenter().segment(shareText(long))].length).toBeLessThanOrEqual(300);
	});
});

describe('hearing the composer', () => {
	it('notes the post a poem went out in, and only for a poem’s own share', () => {
		const posted = { uri: post(ADA, '3kpost'), cid: 'c', url: '', record: {} as never };
		expect(poemOfKey(shareKey(poem.id))).toBe(poem.id);
		expect(
			heard(
				{
					kind: 'posted',
					intent: { kind: 'share', key: shareKey(poem.id), text: '' },
					posts: [posted]
				},
				[]
			)
		).toEqual([{ id: poem.id, bluesky: posted.uri }]);
		expect(heard({ kind: 'posted', intent: { kind: 'new' }, posts: [posted] }, [])).toEqual([]);
		expect(
			heard(
				{
					kind: 'posted',
					intent: { kind: 'share', key: 'other thing', text: '' },
					posts: [posted]
				},
				[]
			)
		).toEqual([]);
	});

	it('takes the note off a poem whose post was deleted', () => {
		const shared = { id: poem.id, bluesky: post(ADA, '3kpost') };
		expect(
			heard({ kind: 'deleted', uris: [shared.bluesky] }, [shared, { id: 'x', bluesky: null }])
		).toEqual([{ id: poem.id, bluesky: '' }]);
	});
});

describe('altOf', () => {
	it('describes the picture by the poem’s words', () => {
		expect(altOf(poem)).toBe('A poem of word tiles, “Moss”:\n\nmoss keeps\ntime');
		expect(altOf({ name: '', text: 'x'.repeat(3000) }).length).toBe(2000);
	});
});
