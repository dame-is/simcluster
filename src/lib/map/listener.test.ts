import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
import { LiveListener } from './live.svelte.ts';
import { PULSE_EVERY_MS } from './live.ts';

/** A WebSocket that opens when told and is handed messages by the test. */
class FakeSocket {
	static all: FakeSocket[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	closed = false;
	constructor(readonly url: string) {
		FakeSocket.all.push(this);
	}
	close() {
		this.closed = true;
	}
	open() {
		this.onopen?.();
	}
	send(payload: Record<string, unknown>) {
		this.onmessage?.({
			data: JSON.stringify({
				$type: 'message',
				payload: {
					$type: 'network.bsky.jetstream.subscribeEvents#commit',
					seq: 1,
					time: new Date().toISOString(),
					rkey: `3m${Math.random().toString(36).slice(2, 8)}`,
					operation: 'create',
					...payload
				}
			})
		});
	}
}

const A = 'did:plc:aaaa';
const B = 'did:plc:bbbb';
const OUT = 'did:plc:outside';

const like = (actor: string, subject: string) => ({
	did: actor,
	collection: 'app.bsky.feed.like',
	record: {
		subject: { uri: `at://${subject}/app.bsky.feed.post/3mxyz` },
		createdAt: new Date().toISOString()
	}
});

const PULSE = {
	at: '2026-12-20T17:10:47Z',
	minutes: 30,
	active: 174,
	members: 536,
	fresh: true,
	communities: { A: 50, B: 90, C: 34 },
	sample: []
};

let fetches: { url: string; init: RequestInit }[] = [];
let answer: () => Response = () => new Response(JSON.stringify(PULSE));

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-20T17:00:00Z') });
	FakeSocket.all = [];
	fetches = [];
	answer = () => new Response(JSON.stringify(PULSE));
	vi.stubGlobal('WebSocket', FakeSocket);
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init: RequestInit) => {
			fetches.push({ url, init });
			return answer();
		})
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('LiveListener', () => {
	it('listens for the accounts on the map, for posts, likes, reposts and follows only', () => {
		const live = new LiveListener();
		live.open([A, B]);
		expect(FakeSocket.all).toHaveLength(1);
		const url = new URL(FakeSocket.all[0].url);
		expect(url.searchParams.getAll('dids')).toEqual([A, B]);
		expect(url.searchParams.getAll('collections').sort()).toEqual([
			'app.bsky.feed.like',
			'app.bsky.feed.post',
			'app.bsky.feed.repost',
			'app.bsky.graph.follow'
		]);
		// From a few seconds back, so nothing is missed while the socket opens.
		expect(Number(url.searchParams.get('cursor'))).toBe((Date.now() - 5000) * 1000);
		expect(live.stream).toBe('connecting');
		live.close();
	});

	it('keeps interactions between accounts on the map, and only counts the rest', () => {
		const live = new LiveListener();
		live.open([A, B]);
		const socket = FakeSocket.all[0];
		socket.open();
		socket.send(like(A, B));
		socket.send(like(A, OUT));
		socket.send(like(B, OUT));
		expect(live.heard.map((h) => [h.actor, h.subject, h.kind])).toEqual([[A, B, 'likes']]);
		expect(live.off.likes).toBe(2);
		live.close();
	});

	it('counts a record once when a socket opened again repeats it', async () => {
		const live = new LiveListener();
		live.open([A, B]);
		const liked = { ...like(A, B), rkey: '3msame' };
		const outside = { ...like(A, OUT), rkey: '3mout' };
		FakeSocket.all[0].open();
		FakeSocket.all[0].send(liked);
		FakeSocket.all[0].send(outside);
		FakeSocket.all[0].onclose?.();
		await vi.advanceTimersByTimeAsync(2000);
		expect(FakeSocket.all).toHaveLength(2);
		FakeSocket.all[1].open();
		FakeSocket.all[1].send(liked);
		FakeSocket.all[1].send(outside);
		expect(live.heard).toHaveLength(1);
		expect(live.off.likes).toBe(1);
		live.close();
	});

	it('reads the pulse on opening and again every minute', async () => {
		const live = new LiveListener();
		live.open([A, B]);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		expect(fetches[0].url).toMatch(/\/rest\/v1\/rpc\/pulse$/);
		expect(fetches[0].init.method).toBe('POST');
		expect(live.pulse?.active).toBe(174);
		expect(live.pulseError).toBeNull();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(fetches).toHaveLength(2);
		live.close();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 3);
		expect(fetches).toHaveLength(2);
	});

	it('hands each pulse it reads to the menus of who is around', async () => {
		const live = new LiveListener();
		live.open([A]);
		await vi.advanceTimersByTimeAsync(0);
		expect(clusterPulse.value?.active).toBe(174);
		live.close();
	});

	it('keeps the last count when a later read fails, and says the read failed', async () => {
		const live = new LiveListener();
		live.open([A]);
		await vi.advanceTimersByTimeAsync(0);
		answer = () => new Response('{"message":"down"}', { status: 503 });
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(live.pulse?.active).toBe(174);
		expect(live.pulseError).toMatch(/wouldn’t give the pulse \(503: down\)/);
		live.close();
	});

	it('stops out of sight and starts again from then, saying there was a gap', async () => {
		const live = new LiveListener();
		live.open([A, B]);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(live.listened).toBe(10_000);
		live.seen(false);
		expect(FakeSocket.all[0].closed).toBe(true);
		expect(live.stream).toBe('off');
		expect(live.gapped).toBe(true);
		const asked = fetches.length;
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 5);
		expect(fetches).toHaveLength(asked);
		expect(FakeSocket.all).toHaveLength(1);

		live.seen(true);
		expect(FakeSocket.all).toHaveLength(2);
		const cursor = Number(new URL(FakeSocket.all[1].url).searchParams.get('cursor'));
		expect(cursor).toBe((Date.now() - 5000) * 1000);
		await vi.advanceTimersByTimeAsync(3000);
		expect(fetches).toHaveLength(asked + 1);
		// Time out of sight isn't counted as listening.
		expect(live.listened).toBe(13_000);
		live.close();
	});

	it('pauses the stream but not the clock or the pulse, and holds the marks still', async () => {
		const live = new LiveListener();
		live.open([A, B]);
		FakeSocket.all[0].open();
		await vi.advanceTimersByTimeAsync(4000);
		const asked = fetches.length;
		const pausedAt = Date.now();

		live.pause(true);
		expect(live.paused).toBe(true);
		expect(live.stream).toBe('paused');
		expect(live.gapped).toBe(true);
		expect(FakeSocket.all[0].closed).toBe(true);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		// No new socket while paused, but the pulse is still asked each minute.
		expect(FakeSocket.all).toHaveLength(1);
		expect(fetches).toHaveLength(asked + 1);
		// The clock goes on; the marks are drawn for the moment of the pause.
		expect(live.now).toBe(Date.now());
		expect(live.markTime).toBe(pausedAt);
		expect(live.listened).toBe(4000);

		live.pause(false);
		expect(live.paused).toBe(false);
		expect(live.stream).toBe('connecting');
		expect(FakeSocket.all).toHaveLength(2);
		const cursor = Number(new URL(FakeSocket.all[1].url).searchParams.get('cursor'));
		expect(cursor).toBe((Date.now() - 5000) * 1000);
		expect(live.markTime).toBe(live.now);
		await vi.advanceTimersByTimeAsync(2000);
		expect(live.listened).toBe(6000);
		live.close();
	});

	it('stays paused across a time out of sight, and opens unpaused', () => {
		const live = new LiveListener();
		live.open([A]);
		live.pause(true);
		live.seen(false);
		expect(live.stream).toBe('off');
		live.seen(true);
		expect(live.stream).toBe('paused');
		expect(FakeSocket.all).toHaveLength(1);
		live.open([A]);
		expect(live.paused).toBe(false);
		expect(live.gapped).toBe(false);
		expect(FakeSocket.all).toHaveLength(2);
		live.close();
	});

	it('starts afresh when opened again', () => {
		const live = new LiveListener();
		live.open([A, B]);
		FakeSocket.all[0].open();
		FakeSocket.all[0].send(like(A, B));
		expect(live.heard).toHaveLength(1);
		live.open([A, B]);
		expect(FakeSocket.all[0].closed).toBe(true);
		expect(live.heard).toHaveLength(0);
		expect(live.off.likes).toBe(0);
		live.close();
	});
});
