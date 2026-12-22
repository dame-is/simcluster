import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	coverOf,
	mediaOf,
	postFailed,
	posts,
	quoteOf,
	wantPosts,
	type Author,
	type PostView
} from './posts.svelte.ts';

const ann: Author = { did: 'did:plc:ann', handle: 'ann.test' };
const bo: Author = { did: 'did:plc:bo', handle: 'bo.test' };

const post = (embed?: PostView['embed']): PostView => ({
	uri: `at://${ann.did}/app.bsky.feed.post/1`,
	author: ann,
	record: { text: 'words' },
	embed
});

const card = (uri: string) => ({
	$type: 'app.bsky.embed.external#view' as const,
	external: { uri, title: 'A link', description: '' }
});
const picture = {
	$type: 'app.bsky.embed.images#view' as const,
	images: [{ thumb: 'https://img.test/thumb', fullsize: 'https://img.test/full', alt: 'A cat' }]
};

/** A post with words only, quoting one of Bo's. */
const quoting = (
	embed: ReturnType<typeof card> | typeof picture,
	over: { author?: Author; labels?: { val: string }[] } = {}
) =>
	post({
		$type: 'app.bsky.embed.record#view',
		record: {
			$type: 'app.bsky.embed.record#viewRecord',
			uri: `at://${bo.did}/app.bsky.feed.post/2`,
			author: bo,
			value: { text: 'quoted' },
			embeds: [embed],
			...over
		}
	});

describe('a link card', () => {
	it('is shown only when its link is a web address', () => {
		const shown = { kind: 'link', external: { uri: 'https://a.test/b' } };
		expect(mediaOf(post(card('https://a.test/b')))).toMatchObject(shown);
		expect(mediaOf(post(card('mailto:ann@a.test')))).toBeNull();
	});

	it('is held to the same in a quoted post', () => {
		const shown = { kind: 'link', external: { uri: 'https://a.test/b' } };
		expect(quoteOf(quoting(card('https://a.test/b')))?.media).toMatchObject(shown);
		expect(quoteOf(quoting(card('mailto:ann@a.test')))?.media).toBeNull();
	});
});

describe('the picture in a quoted post', () => {
	const cover = { src: 'https://img.test/thumb', alt: 'A cat' };

	it('is the cover of a post that has none of its own', () => {
		expect(coverOf(quoting(picture))).toEqual(cover);
	});

	it('is left out when the quoted post is labelled for adults, and its words are kept', () => {
		const labelled = quoting(picture, { labels: [{ val: 'nudity' }] });
		expect(quoteOf(labelled)).toMatchObject({ text: 'quoted', media: null });
		expect(coverOf(labelled)).toBeNull();
	});

	it('is left out when its author asks not to be shown to signed-out visitors', () => {
		const author = { ...bo, labels: [{ val: '!no-unauthenticated' }] };
		expect(coverOf(quoting(picture, { author }))).toBeNull();
	});
});

describe('reading posts', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('gives up on an answer that never comes, so the post can be asked for again', async () => {
		const wait = new AbortController();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValue(wait.signal);
		vi.stubGlobal(
			'fetch',
			(_: string, init?: RequestInit) =>
				new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(new Error('slow'))))
		);
		const { uri } = post();
		wantPosts([uri]);
		wait.abort();
		await vi.waitFor(() => expect(postFailed(uri)).toBe(true));

		vi.stubGlobal('fetch', async () => Response.json({ posts: [post()] }));
		wantPosts([uri]);
		expect(postFailed(uri)).toBe(false);
		await vi.waitFor(() => expect(posts.get(uri)?.record.text).toBe('words'));
	});
});
