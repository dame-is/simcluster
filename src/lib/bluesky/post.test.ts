import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '#lib/atproto/xrpc.ts';
import { externalEmbed, postLink, recordEmbed, target } from './embed.ts';
import {
	browserLanguages,
	buildRecord,
	NeedsPermission,
	postUrl,
	publish,
	type Draft
} from './post.ts';
import { detect } from './richtext.ts';

describe('postLink', () => {
	it('reads a Bluesky post address', () => {
		expect(postLink('https://bsky.app/profile/dame.is/post/3lzabc22xyz2a')).toEqual({
			actor: 'dame.is',
			rkey: '3lzabc22xyz2a'
		});
		expect(postLink('https://bsky.app/profile/did:plc:abc123/post/3lzabc22xyz2a?ref=x')).toEqual({
			actor: 'did:plc:abc123',
			rkey: '3lzabc22xyz2a'
		});
	});

	it('is null for anything else', () => {
		expect(postLink('https://bsky.app/profile/dame.is')).toBeNull();
		expect(postLink('https://bsky.app/profile/dame.is/feed/x')).toBeNull();
		expect(postLink('https://example.com/profile/dame.is/post/abc')).toBeNull();
		expect(postLink('http://bsky.app/profile/dame.is/post/abc')).toBeNull();
		expect(postLink('not a link')).toBeNull();
	});
});

describe('target', () => {
	const text = 'see https://example.com and https://bsky.app/profile/dame.is/post/3lzabc22xyz2a';
	const spans = detect(text);

	it('is for the first link', () => {
		expect(target(spans, new Set())).toEqual({ kind: 'card', uri: 'https://example.com' });
	});

	it('passes to the next link once a card is taken away, and quotes a post', () => {
		expect(target(spans, new Set(['https://example.com']))).toMatchObject({
			kind: 'quote',
			post: { actor: 'dame.is', rkey: '3lzabc22xyz2a' }
		});
	});

	it('is null with no links left', () => {
		expect(target(detect('no links #here'), new Set())).toBeNull();
	});
});

describe('buildRecord', () => {
	const createdAt = '2026-12-20T12:00:00.000Z';

	it('leaves out what is empty', () => {
		expect(buildRecord({ text: 'hi', facets: [], langs: [], embed: null, createdAt })).toEqual({
			$type: 'app.bsky.feed.post',
			text: 'hi',
			createdAt
		});
	});

	it('carries facets, languages and an embed', () => {
		const record = buildRecord({
			text: 'hi #a',
			facets: [
				{
					index: { byteStart: 3, byteEnd: 5 },
					features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'a' }]
				}
			],
			langs: ['en', 'fr', 'de', 'es'],
			embed: recordEmbed({ uri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'bafy' }),
			createdAt
		});
		expect(record.langs).toEqual(['en', 'fr', 'de']);
		expect(record.embed).toEqual({
			$type: 'app.bsky.embed.record',
			record: { uri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'bafy' }
		});
		expect(record.facets).toHaveLength(1);
	});

	it('gives a card its picture only when there is one', () => {
		const card = { uri: 'https://example.com', title: 'T', description: '' };
		expect(externalEmbed(card).external).not.toHaveProperty('thumb');
		const thumb = {
			$type: 'blob' as const,
			ref: { $link: 'bafk' },
			mimeType: 'image/png',
			size: 9
		};
		expect(externalEmbed({ ...card, thumb }).external.thumb).toBe(thumb);
	});
});

describe('browserLanguages', () => {
	it('takes the primary language of each, once', () => {
		expect(browserLanguages(['en-GB', 'en-US', 'fr', 'zh-Hant-TW'])).toEqual(['en', 'fr', 'zh']);
		expect(browserLanguages([])).toEqual(['en']);
	});
});

describe('postUrl', () => {
	it('is the post on bsky.app', () => {
		expect(postUrl('at://did:plc:abc/app.bsky.feed.post/3lz')).toBe(
			'https://bsky.app/profile/did:plc:abc/post/3lz'
		);
	});
});

describe('publish', () => {
	afterEach(() => vi.unstubAllGlobals());

	const draft = (raw: string, extra: Partial<Draft> = {}): Draft => ({
		raw,
		dids: new Map(),
		card: null,
		quote: null,
		langs: ['en'],
		rkey: '3lzzzzzzzzzz2',
		...extra
	});

	/** A server that answers each method from a table, and remembers what it was sent. */
	function server(answers: Record<string, (body: unknown) => [number, unknown]>) {
		const sent: { nsid: string; body: unknown }[] = [];
		const session: Fetcher = {
			async fetchHandler(url, init) {
				const nsid = url.slice('/xrpc/'.length).split('?')[0];
				const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
				sent.push({ nsid, body });
				const [status, out] = answers[nsid]?.(body) ?? [500, { error: 'Nope' }];
				return new Response(JSON.stringify(out), { status });
			}
		};
		return { session, sent };
	}

	it('writes the record under the key it was given, with mentions looked up', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ did: 'did:plc:bob' })))
		);
		const { session, sent } = server({
			'com.atproto.repo.createRecord': () => [
				200,
				{ uri: 'at://did:plc:me/app.bsky.feed.post/3lzzzzzzzzzz2', cid: 'bafy' }
			]
		});
		const out = await publish(
			session,
			'did:plc:me',
			draft('\n\nhi @bob.test and @amy.test  ', { dids: new Map([['amy.test', 'did:plc:amy']]) })
		);
		expect(out.url).toBe('https://bsky.app/profile/did:plc:me/post/3lzzzzzzzzzz2');
		const body = sent[0].body as { rkey: string; record: { text: string; facets: unknown[] } };
		expect(body.rkey).toBe('3lzzzzzzzzzz2');
		expect(body.record.text).toBe('hi @bob.test and @amy.test');
		expect(body.record.facets).toEqual([
			{
				index: { byteStart: 3, byteEnd: 12 },
				features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:bob' }]
			},
			{
				index: { byteStart: 17, byteEnd: 26 },
				features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:amy' }]
			}
		]);
	});

	it('finds a post that went through after all, instead of failing', async () => {
		const { session } = server({
			'com.atproto.repo.createRecord': () => [502, {}],
			'com.atproto.repo.getRecord': () => [
				200,
				{ uri: 'at://did:plc:me/app.bsky.feed.post/3lzzzzzzzzzz2', cid: 'bafy' }
			]
		});
		const out = await publish(session, 'did:plc:me', draft('hello'));
		expect(out.uri).toBe('at://did:plc:me/app.bsky.feed.post/3lzzzzzzzzzz2');
	});

	it('says when the sign-in may not post', async () => {
		const { session } = server({
			'com.atproto.repo.createRecord': () => [403, { error: 'ScopeMissingError', message: 'no' }]
		});
		await expect(publish(session, 'did:plc:me', draft('hello'))).rejects.toBeInstanceOf(
			NeedsPermission
		);
	});

	it('refuses an empty post or one that is too long, without asking the server', async () => {
		const { session, sent } = server({});
		await expect(publish(session, 'did:plc:me', draft('   '))).rejects.toThrow('nothing to post');
		await expect(publish(session, 'did:plc:me', draft('a'.repeat(301)))).rejects.toThrow(
			'too long'
		);
		expect(sent).toHaveLength(0);
	});
});
