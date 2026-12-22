import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fetcher } from '#lib/atproto/xrpc.ts';
import type { PostView } from './types.ts';

/**
 * The store of post views (./posts.svelte.ts), against a pretend AppView
 * and a pretend server of the signed-in person's: what it does when either
 * refuses, fails, or answers late.
 */

const ME = 'did:plc:me';
const uri = (rkey: string) => `at://did:plc:ada/app.bsky.feed.post/${rkey}`;
const view = (at: string, extra: Partial<PostView> = {}): PostView => ({
	uri: at,
	cid: 'first',
	author: { did: 'did:plc:ada', handle: 'ada.test' },
	record: { text: 'as first written', createdAt: '2026-12-22T10:00:00.000Z' },
	indexedAt: '2026-12-22T10:00:00.000Z',
	...extra
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const refusal = (status: number, error: string) => json({ error, message: error }, status);
const urisOf = (path: string) => new URL(path, 'https://a.test').searchParams.getAll('uris');
const found = (path: string) => json({ posts: urisOf(path).map((at) => view(at)) });

type Answer = (path: string) => Response | Promise<Response>;

/** What the public AppView answers, and what the person's own server does. */
let anyone: Answer;
let theirs: Answer;
/** Each question, by whom it was put to. */
let asked: { of: 'anyone' | 'theirs'; path: string }[];
const session: Fetcher = {
	fetchHandler: async (path) => {
		asked.push({ of: 'theirs', path });
		return theirs(path);
	}
};
let posts: (typeof import('./posts.svelte.ts'))['posts'];
let getThread: (typeof import('./appview.ts'))['getThread'];

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(async () => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	asked = [];
	anyone = theirs = found;
	vi.stubGlobal('fetch', async (address: string) => {
		asked.push({ of: 'anyone', path: address });
		return anyone(address);
	});
	vi.resetModules();
	({ posts } = await import('./posts.svelte.ts'));
	({ getThread } = await import('./appview.ts'));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('a call that gets no answer', () => {
	it('leaves posts as they are, and asks again until there is one', async () => {
		posts.want([uri('1')]);
		await vi.advanceTimersByTimeAsync(0);
		expect(posts.get(uri('1'))).toBeTruthy();

		anyone = offline;
		posts.refresh([uri('1')]);
		posts.want([uri('2')]);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(posts.get(uri('1'))).toBeTruthy();
		expect(posts.get(uri('2'))).toBeUndefined();

		anyone = () => json({}, 503);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(posts.get(uri('2'))).toBeUndefined();

		anyone = found;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(posts.get(uri('2'))).toBeTruthy();
	});

	it('waits longer each time, up to a minute', async () => {
		anyone = offline;
		posts.want([uri('1')]);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		// At once, then after 5, 10, 20 and 40 seconds, then every minute.
		expect(asked.length).toBe(5 + 8);
	});
});

it('counts a post as gone once the AppView has gone on answering without it', async () => {
	anyone = () => json({ posts: [] });
	posts.want([uri('1')]);
	await vi.advanceTimersByTimeAsync(20_000);
	expect(posts.get(uri('1'))).toBeUndefined();
	await vi.advanceTimersByTimeAsync(5_000);
	expect(posts.get(uri('1'))).toBeNull();
	expect(asked).toHaveLength(4);
});

it('reads posts again when the person changes while they are on their way', async () => {
	let arrive = (_: Response) => {};
	theirs = () => new Promise((done) => (arrive = done));
	posts.seeAs(ME, { session });
	posts.want([uri('1')]);
	await vi.advanceTimersByTimeAsync(0);

	posts.seeAs(null, null);
	arrive(json({ posts: [view(uri('1'), { viewer: { like: 'at://mine' } })] }));
	await vi.advanceTimersByTimeAsync(0);
	expect(asked.map((q) => q.of)).toEqual(['theirs', 'anyone']);
	expect(posts.get(uri('1'))?.viewer).toBeUndefined();
	expect(posts.get(uri('1'))).toBeTruthy();
});

describe('reading as the signed-in person', () => {
	const thread = () => posts.asPerson((asker) => getThread(asker, uri('1')));
	const answer = () => json({ thread: { post: view(uri('1')) } });

	beforeEach(() => posts.seeAs(ME, { session }));

	it('reads as anyone when their server refuses, and stops asking it', async () => {
		theirs = () => refusal(403, 'ScopeMissingError');
		anyone = answer;
		expect(await thread()).toMatchObject({ post: { uri: uri('1') } });
		expect(posts.blind).toBe(true);
		await thread();
		expect(asked.map((q) => q.of)).toEqual(['theirs', 'anyone', 'anyone']);
	});

	it('reads as anyone when their server fails, and asks it again next time', async () => {
		theirs = () => refusal(501, 'MethodNotImplemented');
		anyone = answer;
		expect(await thread()).toMatchObject({ post: { uri: uri('1') } });
		expect(posts.blind).toBe(false);
		await thread();
		expect(asked.map((q) => q.of)).toEqual(['theirs', 'anyone', 'theirs', 'anyone']);
	});

	it('takes the AppView’s word, through their server, that a post is gone', async () => {
		theirs = () => refusal(400, 'NotFound');
		await expect(thread()).rejects.toMatchObject({ error: 'NotFound' });
		expect(asked.map((q) => q.of)).toEqual(['theirs']);
		expect(posts.blind).toBe(false);
	});

	it('does not take a question nobody would answer for a refusal of theirs', async () => {
		theirs = anyone = () => refusal(400, 'InvalidRequest');
		await expect(thread()).rejects.toMatchObject({ error: 'InvalidRequest' });
		expect(posts.blind).toBe(false);
	});
});

describe('an edit made here', () => {
	const edit = () => {
		posts.patch(uri('1'), (v) => ({
			...v,
			cid: 'second',
			record: { ...v.record, text: 'as edited' },
			editedAt: '2026-12-22T10:01:00.000Z'
		}));
		posts.refresh([uri('1')]);
	};
	const text = () => posts.get(uri('1'))?.record.text;

	beforeEach(async () => {
		posts.want([uri('1')]);
		await vi.advanceTimersByTimeAsync(0);
	});

	it('keeps its words until the AppView has them', async () => {
		edit();
		await vi.advanceTimersByTimeAsync(3_000);
		expect(text()).toBe('as edited');
		// A thread opened meanwhile brings the version from before.
		posts.put(view(uri('1')));
		expect(text()).toBe('as edited');

		anyone = () =>
			json({ posts: [view(uri('1'), { editedAt: '2026-12-22T10:01:02.000Z', likeCount: 3 })] });
		await vi.advanceTimersByTimeAsync(5_000);
		expect(posts.get(uri('1'))?.likeCount).toBe(3);
	});

	it('goes back to the AppView’s version when it never takes the edit', async () => {
		edit();
		await vi.advanceTimersByTimeAsync(21_000);
		expect(text()).toBe('as edited');
		await vi.advanceTimersByTimeAsync(1_000);
		expect(text()).toBe('as first written');
	});
});

it('splits a call whose addresses are too long for one', async () => {
	const long = Array.from({ length: 25 }, (_, i) => uri(`${i}`.padEnd(500, 'a')));
	posts.want(long);
	await vi.advanceTimersByTimeAsync(0);
	expect(asked.length).toBeGreaterThan(1);
	for (const { path } of asked) expect(path.length).toBeLessThan(8000);
	expect(long.every((at) => posts.get(at))).toBe(true);

	asked = [];
	posts.want(Array.from({ length: 25 }, (_, i) => uri(`${i}`.padEnd(13, 'b'))));
	await vi.advanceTimersByTimeAsync(0);
	expect(asked).toHaveLength(1);
});
