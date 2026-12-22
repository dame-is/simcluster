import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '#lib/atproto/xrpc.ts';
import { ChangedElsewhere, NeedsPermission, type PostDraft, type PostRecord } from './post.ts';
import { afterFailure, isOver, landed, sendOnce } from './sending.ts';

/**
 * Sending a draft again and again (./sending.ts), against a pretend server
 * that keeps what it is sent and refuses a key it already holds.
 */

const ME = 'did:plc:me';

let repo: Map<string, PostRecord>;
/** How the server answers a write: well, not taking it, or taking it and losing the answer. */
let writes: 'ok' | 'down' | 'lost' | 'refused';
let reads: 'ok' | 'down';
let asked: string[];

const session: Fetcher = {
	async fetchHandler(url, init) {
		const { pathname, searchParams } = new URL(url, 'https://pds.test');
		const nsid = pathname.split('/').pop()!;
		asked.push(nsid);
		const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
		if (nsid === 'com.atproto.repo.getRecord') {
			if (reads === 'down') return json({}, 502);
			const rkey = searchParams.get('rkey')!;
			const value = repo.get(rkey);
			if (!value) return json({ error: 'RecordNotFound' }, 400);
			return json({ uri: `at://${ME}/app.bsky.feed.post/${rkey}`, cid: `cid-${rkey}`, value });
		}
		if (nsid === 'com.atproto.repo.uploadBlob') {
			const { size, type } = init?.body as Blob;
			return json({
				blob: {
					$type: 'blob',
					ref: { $link: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy' },
					mimeType: type,
					size
				}
			});
		}
		if (writes === 'down') return json({}, 502);
		if (writes === 'refused') return json({ error: 'InvalidRequest', message: 'no' }, 400);
		const sent = JSON.parse(init?.body as string).writes as { rkey: string; value: PostRecord }[];
		if (sent.some((one) => repo.has(one.rkey))) return json({ error: 'InternalServerError' }, 500);
		for (const one of sent) repo.set(one.rkey, one.value);
		return writes === 'lost' ? json({}, 502) : json({ results: [] });
	}
};

const post = (raw: string, extra: Partial<PostDraft> = {}): PostDraft => ({
	raw,
	images: [],
	card: null,
	record: null,
	labels: [],
	...extra
});

/** A draft as the composer has it: its keys are all it keeps from one try to the next. */
function draft() {
	let held: readonly string[] = [];
	return {
		get held() {
			return held;
		},
		send: (posts: PostDraft[]) =>
			sendOnce(
				session,
				ME,
				{ posts, reply: null, dids: new Map(), langs: ['en'] },
				held,
				(keys) => {
					held = keys;
					return Promise.resolve();
				}
			)
	};
}

const texts = () => [...repo.values()].map((record) => record.text);

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-22T10:00:00.000Z') });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	repo = new Map();
	writes = reads = 'ok';
	asked = [];
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('sending a draft', () => {
	it('writes it once, without asking about a try there never was', async () => {
		const { posted, asWritten } = await draft().send([post('one'), post('two')]);
		expect(posted.map((one) => one.record.text)).toEqual(['one', 'two']);
		expect(asWritten).toBe(true);
		expect(asked).toEqual(['com.atproto.repo.applyWrites']);
	});

	it('holds its keys before it is written, so that a page closed partway has them', async () => {
		const held: (readonly string[])[] = [];
		await sendOnce(
			session,
			ME,
			{ posts: [post('hello')], reply: null, dids: new Map(), langs: ['en'] },
			[],
			async (keys) => {
				expect(asked).toEqual([]);
				held.push(keys);
			}
		);
		expect(held).toEqual([[...repo.keys()]]);
	});

	it('lets its keys go when nothing was written', async () => {
		const one = draft();
		await expect(one.send([post('')])).rejects.toThrow('nothing in it');
		expect(one.held).toEqual([]);
		writes = 'refused';
		await expect(one.send([post('hello')])).rejects.toThrow('did not take the post');
		expect(one.held).toEqual([]);
	});
});

describe('sending it again after a lost answer', () => {
	let one: ReturnType<typeof draft>;
	const first = [post('helo world')];

	beforeEach(async () => {
		one = draft();
		writes = 'lost';
		reads = 'down';
		await expect(one.send(first)).rejects.toThrow('didn’t say whether');
		expect(texts()).toEqual(['helo world']);
		writes = reads = 'ok';
		asked = [];
	});

	it('finds the post there, and writes nothing', async () => {
		const { posted, asWritten } = await one.send(first);
		expect(posted[0].cid).toBe(`cid-${[...repo.keys()][0]}`);
		expect(asWritten).toBe(true);
		expect(asked).toEqual(['com.atproto.repo.getRecord']);
	});

	it('finds it with a word changed too, and says that it is as it was then', async () => {
		const { posted, asWritten } = await one.send([post('hello world')]);
		expect(posted.map((there) => there.record.text)).toEqual(['helo world']);
		expect(asWritten).toBe(false);
		expect(texts()).toEqual(['helo world']);
	});

	it('finds it with a post added under it', async () => {
		expect(await one.send([...first, post('and more')])).toMatchObject({ asWritten: false });
		expect(texts()).toEqual(['helo world']);
	});

	it('writes nothing while the server can’t say, and keeps the keys', async () => {
		const keys = one.held;
		reads = 'down';
		await expect(one.send([post('hello world')])).rejects.toThrow('can’t say just now');
		expect(asked).toEqual(['com.atproto.repo.getRecord']);
		expect(one.held).toEqual(keys);
		reads = 'ok';
		await one.send([post('hello world')]);
		expect(texts()).toEqual(['helo world']);
	});

	it('finds it when its link card or embed loads only now', async () => {
		const card = { uri: 'https://example.com', title: 'T', description: '', image: null };
		expect(await one.send([post('helo world', { card })])).toMatchObject({ asWritten: true });
		const record = { uri: 'at://did:plc:amy/app.bsky.feed.generator/moths', cid: 'c' };
		expect(await one.send([post('helo world', { record })])).toMatchObject({ asWritten: true });
		expect(repo.size).toBe(1);
	});
});

describe('sending it again when the first try never landed', () => {
	it('uses the same keys, changed or not, and the time it is now', async () => {
		const one = draft();
		writes = 'down';
		await expect(one.send([post('helo')])).rejects.toThrow('did not go through');
		const [key] = one.held;
		expect(key).toBeTruthy();

		writes = 'ok';
		vi.setSystemTime(Date.parse('2026-12-24T09:00:00.000Z'));
		const { asWritten } = await one.send([post('hello'), post('again')]);
		expect(asWritten).toBe(true);
		expect([...repo.keys()][0]).toBe(key);
		expect([...repo.values()].map((record) => [record.text, record.createdAt])).toEqual([
			['hello', '2026-12-24T09:00:00.000Z'],
			['again', '2026-12-24T09:00:00.001Z']
		]);
	});

	it('leaves one post when a slow first try lands during the second', async () => {
		const one = draft();
		writes = 'down';
		await expect(one.send([post('helo')])).rejects.toThrow('did not go through');
		writes = 'ok';
		const slow: Fetcher = {
			fetchHandler(url, init) {
				if (url.includes('applyWrites')) repo.set(one.held[0], record('helo'));
				return session.fetchHandler(url, init);
			}
		};
		const out = await sendOnce(
			slow,
			ME,
			{ posts: [post('hello')], reply: null, dids: new Map(), langs: ['en'] },
			one.held,
			async () => {}
		);
		expect(out).toMatchObject({ posted: [{ record: { text: 'helo' } }], asWritten: false });
		expect(texts()).toEqual(['helo']);
	});
});

const record = (text: string): PostRecord => ({
	$type: 'app.bsky.feed.post',
	text,
	createdAt: '2026-12-22T10:00:00.000Z'
});

describe('whether what is there is what the draft says now', () => {
	const image = {
		blob: new Blob(['abc'], { type: 'image/png' }),
		alt: 'a moth',
		width: 4,
		height: 3
	};
	const quoted = { uri: 'at://did:plc:amy/app.bsky.feed.post/1', cid: 'c' };
	const full = post('look', { images: [image], record: quoted, labels: ['nudity'] });

	it.each<[string, Partial<PostDraft>, boolean]>([
		['nothing changed', {}, true],
		['a space after the words', { raw: 'look ' }, true],
		['a description', { images: [{ ...image, alt: 'two moths' }] }, false],
		['another picture', { images: [{ ...image, blob: new Blob(['abcd']) }] }, false],
		['a picture taken out', { images: [] }, false],
		['a warning taken off', { labels: [] }, false],
		['the quote taken off', { record: null }, false],
		['a quote that didn’t load this time', { record: null, unloaded: true }, true]
	])('%s', async (_, change, same) => {
		const one = draft();
		writes = 'lost';
		reads = 'down';
		await expect(one.send([full])).rejects.toThrow('didn’t say whether');
		writes = reads = 'ok';
		expect(await one.send([{ ...full, ...change }])).toMatchObject({ asWritten: same });
		expect(repo.size).toBe(1);
	});
});

describe('whether its links are the ones that are up', () => {
	const path = 'https://example.com/events/2026/december-';
	const card = { uri: `${path}20`, title: 'Tickets', description: '', image: null };
	const lost = async (first: PostDraft, then: PostDraft) => {
		const one = draft();
		writes = 'lost';
		reads = 'down';
		await expect(one.send([first])).rejects.toThrow('didn’t say whether');
		writes = reads = 'ok';
		return (await one.send([then])).asWritten;
	};

	it('looks past where a long link is shortened in the text', async () => {
		expect(await lost(post(`tickets ${path}20`), post(`tickets ${path}20`))).toBe(true);
		repo.clear();
		expect(await lost(post(`tickets ${path}20`), post(`tickets ${path}21`))).toBe(false);
	});

	it('tells a card taken off from one that didn’t load', async () => {
		const words = `tickets ${path}20`;
		expect(await lost(post(words, { card }), post(words))).toBe(false);
		repo.clear();
		expect(await lost(post(words, { card }), post(words, { unloaded: true }))).toBe(true);
	});
});

it('does not count a post that went up with the card of another of its links', async () => {
	const words = 'https://example.com/a and https://example.com/b';
	const card = (uri: string) => ({ card: { uri, title: 'T', description: '', image: null } });
	const one = draft();
	writes = 'lost';
	reads = 'down';
	await expect(one.send([post(words, card('https://example.com/a'))])).rejects.toThrow();
	writes = reads = 'ok';
	const { asWritten } = await one.send([post(words, card('https://example.com/b'))]);
	expect(asWritten).toBe(false);
});

describe('letting go of a draft', () => {
	it('finds what an earlier try put on the account, all of it', async () => {
		const one = draft();
		writes = 'lost';
		reads = 'down';
		await expect(one.send([post('one'), post('two')])).rejects.toThrow('didn’t say whether');
		await expect(landed(session, ME, one.held)).rejects.toThrow('can’t say just now');
		reads = 'ok';
		const there = await landed(session, ME, one.held);
		expect(there.map((found) => found.record.text)).toEqual(['one', 'two']);
	});

	it('asks nothing of one that was never sent', async () => {
		expect(await landed(session, ME, [])).toEqual([]);
		expect(asked).toEqual([]);
	});
});

describe('after a failure', () => {
	it('opens an edit afresh once the post has changed elsewhere, and carries on after any other', () => {
		expect(isOver(afterFailure(new ChangedElsewhere(), ''))).toBe(true);
		expect(isOver(afterFailure(new Error('no'), ''))).toBe(false);
		expect(afterFailure(new Error('no'), '')).toMatchObject({ kind: 'failed', error: 'no' });
		expect(afterFailure('odd', 'It failed.')).toMatchObject({ error: 'It failed.' });
	});

	it('goes back to writing when posting has to be allowed first', () => {
		expect(afterFailure(new NeedsPermission(), '')).toEqual({ kind: 'writing' });
	});

	it('is through with what it has open only once it is sent, deleted or can’t be opened', () => {
		expect(isOver({ kind: 'deleted', count: 1 })).toBe(true);
		expect(isOver({ kind: 'blocked', error: '' })).toBe(true);
		for (const kind of ['loading', 'writing', 'sending'] as const)
			expect(isOver({ kind })).toBe(false);
	});
});
