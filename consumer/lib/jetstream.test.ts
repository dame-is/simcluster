import { describe, expect, it, vi } from 'vitest';
import { addressOf, lanesOf, Stream } from './jetstream.ts';
import { quiet } from './log.ts';
import type { Message } from './parse.ts';

const dids = (n: number) =>
	Array.from({ length: n }, (_, i) => `did:plc:${String(i).padStart(24, 'a')}`);

describe('lanesOf', () => {
	it('splits 537 accounts into four even lanes', () => {
		const lanes = lanesOf(dids(537));
		expect(lanes.map((l) => l.length)).toEqual([135, 135, 135, 132]);
	});
	it('keeps the address under 8 KB', () => {
		for (const lane of lanesOf(dids(537))) {
			expect(
				addressOf('jetstream.us-east.bsky.network', lane, Date.now() * 1000).length
			).toBeLessThan(7000);
		}
	});
});

describe('addressOf', () => {
	it('asks for commits, identity and account events, all collections', () => {
		const url = new URL(addressOf('host.example', ['did:plc:a', 'did:plc:b'], 123));
		expect(url.searchParams.getAll('kinds')).toEqual(['commit', 'identity', 'account']);
		expect(url.searchParams.getAll('dids')).toEqual(['did:plc:a', 'did:plc:b']);
		expect(url.searchParams.has('collections')).toBe(false);
		expect(url.searchParams.get('cursor')).toBe('123');
	});
});

/** A socket the test drives by hand. */
class FakeSocket {
	static all: FakeSocket[] = [];
	url: string;
	readyState = 1;
	onmessage: ((e: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	onerror: (() => void) | null = null;
	constructor(url: string) {
		this.url = url;
		FakeSocket.all.push(this);
	}
	send(payload: Record<string, unknown>) {
		this.onmessage?.({ data: JSON.stringify({ $type: 'message', payload }) });
	}
	close() {
		this.readyState = 3;
		this.onclose?.();
	}
}

const commitAt = (time: string, seq: number) => ({
	$type: 'network.bsky.jetstream.subscribeEvents#commit',
	did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
	collection: 'app.bsky.feed.post',
	rkey: String(seq),
	operation: 'create',
	record: { text: 'x', createdAt: time },
	seq,
	time
});

describe('Stream', () => {
	it('carries on from the sequence number on the same host, and from the time on the other', () => {
		vi.useFakeTimers();
		FakeSocket.all = [];
		const got: Message[] = [];
		const stream = new Stream({
			log: quiet,
			hosts: ['east', 'west'],
			onMessage: (m) => got.push(m),
			socket: (url) => new FakeSocket(url) as unknown as WebSocket,
			now: () => Date.parse('2026-12-20T12:00:00Z')
		});
		stream.start(['did:plc:a'], 1_000_000);
		expect(FakeSocket.all).toHaveLength(1);
		expect(new URL(FakeSocket.all[0].url).searchParams.get('cursor')).toBe('1000000');

		FakeSocket.all[0].send(commitAt('2026-12-20T11:59:59.500000Z', 42));
		expect(got).toHaveLength(1);
		const t = Date.parse('2026-12-20T11:59:59.5Z') * 1000;
		expect(stream.lastTimes()).toEqual([t]);

		// First failure: same host, from the sequence number.
		FakeSocket.all[0].close();
		vi.advanceTimersByTime(3000);
		expect(FakeSocket.all).toHaveLength(2);
		expect(FakeSocket.all[1].url).toContain('wss://east/');
		expect(new URL(FakeSocket.all[1].url).searchParams.get('cursor')).toBe('42');

		// Second in a row: the other host, from a little before the time.
		FakeSocket.all[1].close();
		vi.advanceTimersByTime(5000);
		expect(FakeSocket.all).toHaveLength(3);
		expect(FakeSocket.all[2].url).toContain('wss://west/');
		expect(new URL(FakeSocket.all[2].url).searchParams.get('cursor')).toBe(String(t - 2_000_000));

		stream.stop();
		vi.useRealTimers();
	});

	it('leaves a silent socket for the other host, though it never says it has closed', () => {
		vi.useFakeTimers({ now: Date.parse('2026-12-22T22:46:00Z') });
		FakeSocket.all = [];
		const got: Message[] = [];
		const stream = new Stream({
			log: quiet,
			hosts: ['east', 'west'],
			onMessage: (m) => got.push(m),
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		stream.start(['did:plc:a'], 0);
		const dead = FakeSocket.all[0];
		dead.send(commitAt('2026-12-22T22:45:59.000000Z', 42));
		// What Node does when the other end has gone: it waits for an answer that never comes.
		dead.close = () => {
			dead.readyState = 2;
		};

		vi.advanceTimersByTime(9 * 60_000);
		expect(FakeSocket.all).toHaveLength(1);
		vi.advanceTimersByTime(3 * 60_000);
		expect(dead.readyState).toBe(2);
		expect(FakeSocket.all).toHaveLength(2);
		const next = new URL(FakeSocket.all[1].url);
		expect(next.host).toBe('west');
		expect(next.searchParams.get('cursor')).toBe(String(Date.parse('2026-12-22T22:45:57Z') * 1000));

		// What the old socket says after that is left alone.
		dead.send(commitAt('2026-12-22T22:46:01.000000Z', 43));
		dead.onclose?.();
		vi.advanceTimersByTime(60_000);
		expect(got).toHaveLength(1);
		expect(FakeSocket.all).toHaveLength(2);

		stream.stop();
		vi.useRealTimers();
	});

	it('leaves a host that stops partway through a replay, and settles if the other stops there too', () => {
		vi.useFakeTimers({ now: Date.parse('2026-12-23T10:33:00Z') });
		FakeSocket.all = [];
		const stream = new Stream({
			log: quiet,
			hosts: ['east', 'west'],
			onMessage: () => {},
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		const hosts = () => FakeSocket.all.map((s) => new URL(s.url).host);
		stream.start(['did:plc:a'], Date.parse('2026-12-22T22:46:00Z') * 1000);
		FakeSocket.all[0].send(commitAt('2026-12-22T22:51:06.395183Z', 42));

		vi.advanceTimersByTime(29_000);
		expect(hosts()).toEqual(['east']);
		vi.advanceTimersByTime(15_000);
		expect(hosts()).toEqual(['east', 'west']);
		expect(new URL(FakeSocket.all[1].url).searchParams.get('cursor')).toBe(
			String(Date.parse('2026-12-22T22:51:04.395Z') * 1000 + 183)
		);

		// The other host has the same record, dated a little later, and nothing after it.
		FakeSocket.all[1].send(commitAt('2026-12-22T22:51:06.495183Z', 7));
		vi.advanceTimersByTime(9 * 60_000);
		expect(hosts()).toEqual(['east', 'west']);

		// Something new, and then silence while still well behind: worth asking again.
		FakeSocket.all[1].send(commitAt('2026-12-23T01:00:00.000000Z', 8));
		vi.advanceTimersByTime(45_000);
		expect(hosts()).toEqual(['east', 'west', 'east']);

		stream.stop();
		vi.useRealTimers();
	});

	it('gives a lane that has caught up ten minutes of quiet', () => {
		vi.useFakeTimers({ now: Date.parse('2026-12-23T10:33:00Z') });
		FakeSocket.all = [];
		const stream = new Stream({
			log: quiet,
			onMessage: () => {},
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		stream.start(['did:plc:a'], Date.parse('2026-12-23T10:30:00Z') * 1000);
		FakeSocket.all[0].send(commitAt('2026-12-23T10:32:59.000000Z', 1));
		vi.advanceTimersByTime(9.5 * 60_000);
		expect(FakeSocket.all).toHaveLength(1);
		stream.stop();
		vi.useRealTimers();
	});

	it('tries again after an error with no close, and counts one with a close once', () => {
		vi.useFakeTimers();
		FakeSocket.all = [];
		const stream = new Stream({
			log: quiet,
			hosts: ['east', 'west'],
			onMessage: () => {},
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		stream.start(['did:plc:a'], 5_000_000);

		// A refused connection, as Node 22.19 has it: an error, and still connecting.
		FakeSocket.all[0].readyState = 0;
		FakeSocket.all[0].close = () => {};
		FakeSocket.all[0].onerror?.();
		vi.advanceTimersByTime(3000);
		expect(FakeSocket.all).toHaveLength(2);
		expect(new URL(FakeSocket.all[1].url).host).toBe('east');

		// And as later ones do: an error, then a close.
		FakeSocket.all[1].readyState = 3;
		FakeSocket.all[1].onerror?.();
		FakeSocket.all[1].onclose?.();
		vi.advanceTimersByTime(5000);
		expect(FakeSocket.all).toHaveLength(3);
		expect(new URL(FakeSocket.all[2].url).host).toBe('west');

		stream.stop();
		vi.useRealTimers();
	});

	it('counts a caught-up, quiet lane as seen up to just before now', () => {
		FakeSocket.all = [];
		let now = Date.parse('2026-12-20T12:00:00Z');
		const stream = new Stream({
			log: quiet,
			onMessage: () => {},
			socket: (url) => new FakeSocket(url) as unknown as WebSocket,
			now: () => now
		});
		stream.start(['did:plc:a'], 0);
		expect(stream.seenUs()).toBe(0);
		FakeSocket.all[0].send(commitAt('2026-12-20T11:59:58.000000Z', 1));
		expect(stream.seenUs()).toBe(Date.parse('2026-12-20T11:59:58Z') * 1000);
		now += 5 * 60_000;
		expect(stream.seenUs()).toBe((now - 10_000) * 1000);
		FakeSocket.all[0].close();
		expect(stream.seenUs()).toBe(Date.parse('2026-12-20T11:59:58Z') * 1000);
		stream.stop();
	});

	it('reports what Jetstream could not replay', () => {
		FakeSocket.all = [];
		const gaps: [number, number][] = [];
		const asked = Date.parse('2026-12-17T00:00:00Z') * 1000;
		const stream = new Stream({
			log: quiet,
			onMessage: () => {},
			onGap: (from, to) => gaps.push([from, to]),
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		stream.start(['did:plc:a'], asked);
		FakeSocket.all[0].send({
			$type: 'network.bsky.jetstream.subscribeEvents#info',
			name: 'OutdatedCursor',
			message: 'requested timestamp cursor below retention floor'
		});
		FakeSocket.all[0].send(commitAt('2026-12-19T03:11:35.000000Z', 7));
		expect(gaps).toEqual([[asked, Date.parse('2026-12-19T03:11:35Z') * 1000]]);
		stream.stop();
	});

	it('ignores a closed generation’s sockets', () => {
		FakeSocket.all = [];
		const got: Message[] = [];
		const stream = new Stream({
			log: quiet,
			onMessage: (m) => got.push(m),
			socket: (url) => new FakeSocket(url) as unknown as WebSocket
		});
		stream.start(['did:plc:a'], 0);
		const old = FakeSocket.all[0];
		stream.start(['did:plc:a', 'did:plc:b'], 0);
		old.send(commitAt('2026-12-20T11:00:00.000000Z', 1));
		expect(got).toHaveLength(0);
		expect(stream.generation).toBe(2);
		stream.stop();
	});
});
