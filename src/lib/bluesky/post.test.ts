import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '#lib/atproto/xrpc.ts';
import { cidFor } from './cid.ts';
import { combine, externalEmbed, recordEmbed, recordLink, target } from './embed.ts';
import {
	browserLanguages,
	buildRecord,
	deletePosts,
	editPost,
	NeedsPermission,
	parsePostUri,
	postProblem,
	postUrl,
	publishThread,
	type PostDraft,
	type ThreadDraft
} from './post.ts';
import { detect } from './richtext.ts';

describe('recordLink', () => {
	it('reads Bluesky addresses for posts, feeds, lists and starter packs', () => {
		expect(recordLink('https://bsky.app/profile/dame.is/post/3lzabc22xyz2a')).toEqual({
			kind: 'post',
			actor: 'dame.is',
			rkey: '3lzabc22xyz2a'
		});
		expect(recordLink('https://bsky.app/profile/did:plc:abc123/post/3lzabc22xyz2a?ref=x')).toEqual({
			kind: 'post',
			actor: 'did:plc:abc123',
			rkey: '3lzabc22xyz2a'
		});
		expect(recordLink('https://bsky.app/profile/dame.is/feed/moths')?.kind).toBe('feed');
		expect(recordLink('https://bsky.app/profile/dame.is/lists/3lzabc')?.kind).toBe('list');
		expect(recordLink('https://bsky.app/starter-pack/dame.is/3lzabc')?.kind).toBe('pack');
	});

	it('is null for anything else', () => {
		expect(recordLink('https://bsky.app/profile/dame.is')).toBeNull();
		expect(recordLink('https://bsky.app/profile/dame.is/post/abc/liked-by')).toBeNull();
		expect(recordLink('https://example.com/profile/dame.is/post/abc')).toBeNull();
		expect(recordLink('http://bsky.app/profile/dame.is/post/abc')).toBeNull();
		expect(recordLink('not a link')).toBeNull();
	});
});

describe('target', () => {
	const text = 'see https://example.com and https://bsky.app/profile/dame.is/post/3lzabc22xyz2a';
	const spans = detect(text);

	it('is for the first link', () => {
		expect(target(spans, new Set())).toEqual({ kind: 'card', uri: 'https://example.com' });
	});

	it('passes to the next link once a card is taken away, and embeds a post', () => {
		expect(target(spans, new Set(['https://example.com']))).toMatchObject({
			kind: 'record',
			link: { kind: 'post', actor: 'dame.is', rkey: '3lzabc22xyz2a' }
		});
	});

	it('skips record links while a post is quoted on purpose', () => {
		const only = detect('https://bsky.app/profile/dame.is/post/3lzabc22xyz2a then example.org');
		expect(target(only, new Set(), true)).toEqual({ kind: 'card', uri: 'https://example.org' });
	});

	it('is null with no links left', () => {
		expect(target(spans, new Set(spans.map((s) => (s.kind === 'link' ? s.uri : ''))))).toBeNull();
	});
});

describe('combine', () => {
	const image = {
		image: { $type: 'blob' as const, ref: { $link: 'bafkimg' }, mimeType: 'image/jpeg', size: 10 },
		alt: 'a moth',
		aspectRatio: { width: 4, height: 3 }
	};
	const card = externalEmbed({ uri: 'https://example.com', title: 'T', description: 'D' });
	const quote = { uri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'bafyq' };

	it('lets pictures win over a card', () => {
		expect(combine({ images: [image], card })).toEqual({
			$type: 'app.bsky.embed.images',
			images: [image]
		});
		expect(combine({ card })).toBe(card);
		expect(combine({})).toBeNull();
	});

	it('puts a record with pictures or a card as a record with media', () => {
		expect(combine({ record: quote })).toEqual(recordEmbed(quote));
		expect(combine({ record: quote, images: [image] })).toEqual({
			$type: 'app.bsky.embed.recordWithMedia',
			record: recordEmbed(quote),
			media: { $type: 'app.bsky.embed.images', images: [image] }
		});
		expect(combine({ record: quote, card })).toMatchObject({ media: card });
	});
});

describe('buildRecord', () => {
	const at = '2026-12-20T10:00:00.000Z';

	it('leaves out what is empty', () => {
		expect(buildRecord({ text: 'hi', facets: [], langs: [], embed: null, createdAt: at })).toEqual({
			$type: 'app.bsky.feed.post',
			text: 'hi',
			createdAt: at
		});
	});

	it('carries a reply, languages (three at most) and content warnings', () => {
		const ref = { uri: 'at://did:plc:x/app.bsky.feed.post/1', cid: 'bafy' };
		const record = buildRecord({
			text: 'hi',
			facets: [],
			langs: ['en', 'fr', 'de', 'es'],
			embed: null,
			createdAt: at,
			reply: { root: ref, parent: ref },
			labels: ['nudity']
		});
		expect(record.reply).toEqual({ root: ref, parent: ref });
		expect(record.langs).toEqual(['en', 'fr', 'de']);
		expect(record.labels).toEqual({
			$type: 'com.atproto.label.defs#selfLabels',
			values: [{ val: 'nudity' }]
		});
	});
});

describe('small helpers', () => {
	it('reads browser languages, once each', () => {
		expect(browserLanguages(['en-GB', 'en-US', 'fr', 'pt-BR', '*'])).toEqual(['en', 'fr', 'pt']);
		expect(browserLanguages([])).toEqual(['en']);
	});

	it('links a post on bsky.app, and reads its URI', () => {
		expect(postUrl('at://did:plc:me/app.bsky.feed.post/3lz')).toBe(
			'https://bsky.app/profile/did:plc:me/post/3lz'
		);
		expect(parsePostUri('at://did:plc:me/app.bsky.feed.post/3lz')).toEqual({
			did: 'did:plc:me',
			rkey: '3lz'
		});
		expect(parsePostUri('at://did:plc:me/app.bsky.feed.like/3lz')).toBeNull();
	});
});

const post = (raw: string, extra: Partial<PostDraft> = {}): PostDraft => ({
	raw,
	images: [],
	card: null,
	record: null,
	labels: [],
	...extra
});

describe('postProblem', () => {
	it('lets a post with only pictures or a quote go, but not an empty one', () => {
		const blob = new Blob(['x'], { type: 'image/jpeg' });
		expect(postProblem(post(''), 0, 1)).toBe('The post has nothing in it yet.');
		expect(postProblem(post('', { images: [{ blob, alt: '', width: 1, height: 1 }] }), 0, 1)).toBe(
			null
		);
		expect(postProblem(post('a'.repeat(301)), 1, 3)).toBe('Post 2 is too long for Bluesky.');
	});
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

type Write = { rkey: string; value: Record<string, unknown> & { text: string } };

describe('publishThread', () => {
	afterEach(() => vi.unstubAllGlobals());

	const thread = (posts: PostDraft[], extra: Partial<ThreadDraft> = {}): ThreadDraft => ({
		posts,
		reply: null,
		dids: new Map(),
		langs: ['en'],
		rkeys: posts.map((_, i) => `3lzzzzzzzzz${i}2`),
		createdAt: '2026-12-20T10:00:00.000Z',
		...extra
	});

	const applied = () => [200, { results: [] }] as [number, unknown];

	it('writes one post under its key, with mentions looked up', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(JSON.stringify({ did: 'did:plc:bob' })))
		);
		const { session, sent } = server({ 'com.atproto.repo.applyWrites': applied });
		const out = await publishThread(
			session,
			'did:plc:me',
			thread([post('\n\nhi @bob.test and @amy.test  ')], {
				dids: new Map([['amy.test', 'did:plc:amy']])
			})
		);
		expect(out[0].url).toBe('https://bsky.app/profile/did:plc:me/post/3lzzzzzzzzz02');
		const { writes } = sent[0].body as { writes: Write[] };
		expect(writes[0].rkey).toBe('3lzzzzzzzzz02');
		expect(writes[0].value.text).toBe('hi @bob.test and @amy.test');
		expect(writes[0].value.facets).toEqual([
			{
				index: { byteStart: 3, byteEnd: 12 },
				features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:bob' }]
			},
			{
				index: { byteStart: 17, byteEnd: 26 },
				features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:amy' }]
			}
		]);
		expect(out[0].cid).toBe(await cidFor(writes[0].value));
	});

	it('writes a thread in one batch, each post replying to the one before', async () => {
		const { session, sent } = server({ 'com.atproto.repo.applyWrites': applied });
		const root = { uri: 'at://did:plc:amy/app.bsky.feed.post/1', cid: 'bafyroot' };
		const parent = { uri: 'at://did:plc:amy/app.bsky.feed.post/2', cid: 'bafyparent' };
		const out = await publishThread(
			session,
			'did:plc:me',
			thread([post('one'), post('two'), post('three')], { reply: { root, parent } })
		);
		expect(sent.map((s) => s.nsid)).toEqual(['com.atproto.repo.applyWrites']);
		const { writes } = sent[0].body as { writes: Write[] };
		expect(writes.map((w) => w.value.text)).toEqual(['one', 'two', 'three']);
		expect(writes[0].value.reply).toEqual({ root, parent });
		expect(writes[1].value.reply).toEqual({ root, parent: { uri: out[0].uri, cid: out[0].cid } });
		expect(writes[2].value.reply).toEqual({ root, parent: { uri: out[1].uri, cid: out[1].cid } });
		for (let i = 0; i < 3; i++) expect(out[i].cid).toBe(await cidFor(writes[i].value));
		expect(writes.map((w) => w.value.createdAt)).toEqual([
			'2026-12-20T10:00:00.000Z',
			'2026-12-20T10:00:00.001Z',
			'2026-12-20T10:00:00.002Z'
		]);
	});

	it('starts a new thread at its own first post', async () => {
		const { session, sent } = server({ 'com.atproto.repo.applyWrites': applied });
		const out = await publishThread(session, 'did:plc:me', thread([post('one'), post('two')]));
		const { writes } = sent[0].body as { writes: Write[] };
		expect(writes[0].value.reply).toBeUndefined();
		const first = { uri: out[0].uri, cid: out[0].cid };
		expect(writes[1].value.reply).toEqual({ root: first, parent: first });
	});

	it('uploads pictures first and puts them, with a quote, under the post', async () => {
		let n = 0;
		const { session, sent } = server({
			'com.atproto.repo.uploadBlob': () => [
				200,
				{
					blob: { $type: 'blob', ref: { $link: `bafkimg${n++}` }, mimeType: 'image/jpeg', size: 9 }
				}
			],
			'com.atproto.repo.applyWrites': applied
		});
		const blob = new Blob(['x'], { type: 'image/jpeg' });
		const quote = { uri: 'at://did:plc:amy/app.bsky.feed.post/1', cid: 'bafyq' };
		await publishThread(
			session,
			'did:plc:me',
			thread([
				post('look', {
					images: [
						{ blob, alt: 'first', width: 400, height: 300 },
						{ blob, alt: '', width: 300, height: 400 }
					],
					record: quote,
					labels: ['graphic-media']
				})
			])
		);
		expect(sent.map((s) => s.nsid)).toEqual([
			'com.atproto.repo.uploadBlob',
			'com.atproto.repo.uploadBlob',
			'com.atproto.repo.applyWrites'
		]);
		const { writes } = sent[2].body as { writes: Write[] };
		expect(writes[0].value.embed).toEqual({
			$type: 'app.bsky.embed.recordWithMedia',
			record: { $type: 'app.bsky.embed.record', record: quote },
			media: {
				$type: 'app.bsky.embed.images',
				images: [
					{
						image: { $type: 'blob', ref: { $link: 'bafkimg0' }, mimeType: 'image/jpeg', size: 9 },
						alt: 'first',
						aspectRatio: { width: 400, height: 300 }
					},
					{
						image: { $type: 'blob', ref: { $link: 'bafkimg1' }, mimeType: 'image/jpeg', size: 9 },
						alt: '',
						aspectRatio: { width: 300, height: 400 }
					}
				]
			}
		});
		expect(writes[0].value.labels).toEqual({
			$type: 'com.atproto.label.defs#selfLabels',
			values: [{ val: 'graphic-media' }]
		});
	});

	it('finds posts that went through after all, instead of failing', async () => {
		const { session } = server({
			'com.atproto.repo.applyWrites': () => [502, {}],
			'com.atproto.repo.getRecord': () => [
				200,
				{ uri: 'at://did:plc:me/app.bsky.feed.post/3lzzzzzzzzz02', cid: 'bafythere' }
			]
		});
		const out = await publishThread(session, 'did:plc:me', thread([post('hello')]));
		expect(out[0]).toMatchObject({ cid: 'bafythere' });
	});

	it('says when the sign-in may not post or upload', async () => {
		const missing = () => [403, { error: 'ScopeMissingError', message: 'no' }] as [number, unknown];
		const blob = new Blob(['x'], { type: 'image/jpeg' });
		await expect(
			publishThread(
				server({ 'com.atproto.repo.applyWrites': missing }).session,
				'did:plc:me',
				thread([post('hello')])
			)
		).rejects.toBeInstanceOf(NeedsPermission);
		await expect(
			publishThread(
				server({ 'com.atproto.repo.uploadBlob': missing }).session,
				'did:plc:me',
				thread([post('hi', { images: [{ blob, alt: '', width: 1, height: 1 }] })])
			)
		).rejects.toBeInstanceOf(NeedsPermission);
	});

	it('refuses an empty or too long post, without asking the server', async () => {
		const { session, sent } = server({});
		await expect(publishThread(session, 'did:plc:me', thread([post('   ')]))).rejects.toThrow(
			'nothing in it'
		);
		await expect(
			publishThread(session, 'did:plc:me', thread([post('ok'), post('a'.repeat(301))]))
		).rejects.toThrow('Post 2 is too long');
		expect(sent).toHaveLength(0);
	});
});

describe('editPost and deletePosts', () => {
	const uri = 'at://did:plc:me/app.bsky.feed.post/3lz';
	const record = buildRecord({
		text: 'hi',
		facets: [],
		langs: [],
		embed: null,
		createdAt: '2026-12-20T10:00:00.000Z'
	});

	it('writes the new version only over the one it was opened from', async () => {
		const { session, sent } = server({
			'com.atproto.repo.putRecord': () => [200, { uri, cid: 'bafynew' }]
		});
		expect(await editPost(session, 'did:plc:me', { uri, cid: 'bafyold' }, record)).toEqual({
			uri,
			cid: 'bafynew'
		});
		expect(sent[0].body).toMatchObject({ rkey: '3lz', swapRecord: 'bafyold', record });
	});

	it('says so when the post changed meanwhile', async () => {
		const { session } = server({
			'com.atproto.repo.putRecord': () => [400, { error: 'InvalidSwap', message: 'no' }]
		});
		await expect(editPost(session, 'did:plc:me', { uri, cid: 'bafyold' }, record)).rejects.toThrow(
			'changed somewhere else'
		);
	});

	it('deletes the last post first, and only the person’s own', async () => {
		const { session, sent } = server({ 'com.atproto.repo.deleteRecord': () => [200, {}] });
		await deletePosts(session, 'did:plc:me', [
			'at://did:plc:me/app.bsky.feed.post/a',
			'at://did:plc:me/app.bsky.feed.post/b'
		]);
		expect(sent.map((s) => (s.body as { rkey: string }).rkey)).toEqual(['b', 'a']);
		await expect(
			deletePosts(session, 'did:plc:me', ['at://did:plc:amy/app.bsky.feed.post/a'])
		).rejects.toThrow('your own');
	});
});
