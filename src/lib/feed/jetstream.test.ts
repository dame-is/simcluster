/**
 * How a slice finds its way to a host that works, with sockets the test
 * drives by hand: which it tries and when, what it says meanwhile, and that
 * nothing between two hosts is lost. What a slice makes of the messages is
 * tested with the readers (timeline.test.ts, hosts.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readMessage, type Change } from './timeline.ts';
import type { SliceOptions } from './jetstream.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const START = Date.parse('2026-12-21T23:00:00Z');

const [EAST, WEST, MONTREAL, GERMANY] = ['us-east', 'us-west', 'fire', 'fr'];

/** What each host does with a socket opened on it. Whatever isn't listed opens it and says nothing. */
let does: Record<string, (socket: FakeSocket) => void> = {};

const refuses = (socket: FakeSocket) => void setTimeout(() => socket.drop(), 100);
const ignores = () => {};
const opens = (socket: FakeSocket) => void setTimeout(() => socket.onopen?.(), 100);
/** Opens, then sends the network's news every five seconds. */
const sends = (socket: FakeSocket) => {
	setTimeout(() => {
		socket.onopen?.();
		socket.post();
		socket.beat = setInterval(() => socket.post(), 5 * SECOND);
	}, 100);
};

class FakeSocket {
	static all: FakeSocket[] = [];
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	beat: ReturnType<typeof setInterval> | undefined;
	closed = false;
	readonly host: string;
	readonly at = Date.now();
	constructor(
		readonly url: string,
		readonly protocols: string[]
	) {
		this.host = new URL(url).host.split('.')[1];
		FakeSocket.all.push(this);
		(does[this.host] ?? opens)(this);
	}
	get cursor() {
		return Number(new URL(this.url).searchParams.get('cursor'));
	}
	close() {
		this.closed = true;
		clearInterval(this.beat);
	}
	drop() {
		clearInterval(this.beat);
		this.onclose?.();
	}
	/** A post made at `at`, in the words of the Jetstream this host runs. */
	post(at = Date.now(), seq = 7) {
		const rkey = `3m${at}`;
		const did = 'did:plc:aaaa';
		const collection = 'app.bsky.feed.post';
		const record = { text: 'x', createdAt: new Date(at).toISOString() };
		const commit = { operation: 'create', collection, rkey, record };
		const old = this.url.includes('/subscribe?');
		this.onmessage?.({
			data: JSON.stringify(
				old
					? { did, time_us: at * 1000, kind: 'commit', commit }
					: {
							$type: 'message',
							payload: {
								$type: 'network.bsky.jetstream.subscribeEvents#commit',
								did,
								seq,
								time: new Date(at).toISOString(),
								...commit
							}
						}
			)
		});
	}
}

const tried = () => FakeSocket.all.map((socket) => socket.host);
const latest = () => FakeSocket.all[FakeSocket.all.length - 1];
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

type Said = { trouble: boolean[]; settled: boolean[]; changes: Change[] };
/** A slice of one lane, unless told otherwise, and what it has said. */
async function slice(options: Partial<SliceOptions<Change>> = {}) {
	const { Slice } = await import('./jetstream.ts');
	const said: Said = { trouble: [], settled: [], changes: [] };
	const made = new Slice<Change>({
		dids: ['did:plc:aaaa'],
		collections: ['app.bsky.feed.post'],
		read: readMessage,
		from: Date.now() - 30 * MINUTE,
		until: null,
		onChange: (change) => said.changes.push(change),
		onTrouble: (trouble) => said.trouble.push(trouble),
		onSettled: (whole) => said.settled.push(whole),
		...options
	});
	made.start();
	return { slice: made, said };
}

beforeEach(() => {
	vi.useFakeTimers({ now: START });
	// The host that last worked is remembered by the module: each test starts without one.
	vi.resetModules();
	vi.spyOn(Math, 'random').mockReturnValue(0);
	vi.stubGlobal('WebSocket', FakeSocket);
	FakeSocket.all = [];
	does = {};
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('a slice whose first host fails', () => {
	it('stays put while it works', async () => {
		does = { [EAST]: sends };
		const { said } = await slice();
		await pass(HOUR);
		expect(tried()).toEqual([EAST]);
		expect(said.trouble).toEqual([]);
		expect(said.settled).toEqual([true]);
	});

	it('moves on after two refusals in a row', async () => {
		does = { [EAST]: refuses, [WEST]: sends };
		const { said } = await slice();
		await pass(5 * SECOND);
		expect(tried()).toEqual([EAST, EAST, WEST]);
		expect(said.trouble).toEqual([true, false]);
	});

	it('moves on from one that opens and drops at once', async () => {
		does = {
			[EAST]: (socket) => {
				opens(socket);
				setTimeout(() => socket.drop(), 500);
			},
			[WEST]: sends
		};
		const { said } = await slice();
		await pass(10 * SECOND);
		expect(tried()).toEqual([EAST, EAST, WEST]);
		expect(said.trouble).toEqual([true, false]);
	});

	it('moves on from one that never answers, after ten seconds', async () => {
		does = { [EAST]: ignores, [WEST]: sends };
		await slice();
		await pass(9 * SECOND);
		expect(tried()).toEqual([EAST]);
		await pass(3 * SECOND);
		expect(tried()).toEqual([EAST, WEST]);
		expect(FakeSocket.all[0].closed).toBe(true);
	});

	it('forgets a failure once a socket has stayed open', async () => {
		does = { [EAST]: sends };
		await slice();
		for (let i = 0; i < 4; i++) {
			await pass(MINUTE);
			latest().drop();
			await pass(2 * SECOND);
		}
		expect(tried()).toEqual([EAST, EAST, EAST, EAST, EAST]);
	});

	it('tries Bluesky’s other host when one has gone silent for ten minutes', async () => {
		await slice();
		await pass(9 * MINUTE);
		expect(tried()).toEqual([EAST]);
		await pass(2 * MINUTE);
		expect(tried()).toEqual([EAST, WEST]);
		expect(FakeSocket.all[0].closed).toBe(true);
		await pass(10 * MINUTE);
		expect(tried()).toEqual([EAST, WEST, EAST]);
	});

	it('goes back to a quiet host rather than to a backup when the other is down', async () => {
		does = { [WEST]: refuses };
		await slice();
		await pass(11 * MINUTE);
		expect(tried()).toEqual([EAST, WEST, WEST, EAST]);
	});

	it('blames no host while the browser has no network', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		does = { [EAST]: refuses };
		const { said } = await slice();
		await pass(5 * MINUTE);
		expect(new Set(tried())).toEqual(new Set([EAST]));
		expect(said.trouble).toEqual([true]);
	});
});

describe('microcosm’s hosts', () => {
	it('are tried only after both of Bluesky’s, within a few seconds', async () => {
		does = { [EAST]: refuses, [WEST]: refuses, [MONTREAL]: sends };
		const { said } = await slice();
		await pass(6 * SECOND);
		expect(tried()).toEqual([EAST, EAST, WEST, WEST, MONTREAL]);
		expect(latest().protocols).toEqual([]);
		expect(said.trouble).toEqual([true, false]);
		// Its messages are v1's, and come out the same.
		expect(said.changes[0]).toMatchObject({ kind: 'post', did: 'did:plc:aaaa' });
	});

	it('are left for Bluesky’s after half an hour', async () => {
		does = { [EAST]: refuses, [WEST]: refuses, [MONTREAL]: sends };
		await slice();
		await pass(10 * MINUTE);
		does = { [EAST]: sends };
		await pass(15 * MINUTE);
		expect(latest().host).toBe(MONTREAL);
		await pass(10 * MINUTE);
		expect(latest().host).toBe(EAST);
		expect(FakeSocket.all.filter((socket) => !socket.closed && socket.beat)).toHaveLength(1);
	});

	it('are left when a hidden tab comes back after that half hour', async () => {
		does = { [EAST]: refuses, [WEST]: refuses, [MONTREAL]: sends };
		const { slice: live } = await slice();
		await pass(10 * MINUTE);
		live.pause();
		await pass(MINUTE);
		live.resume();
		expect(latest().host).toBe(MONTREAL);
		live.pause();
		await pass(25 * MINUTE);
		live.resume();
		expect(latest().host).toBe(EAST);
	});

	it('aren’t asked for what they no longer keep', async () => {
		does = { [EAST]: refuses, [WEST]: refuses, [MONTREAL]: refuses, [GERMANY]: refuses };
		await slice({ from: START - 10 * HOUR });
		await pass(MINUTE);
		expect(tried()).toContain(MONTREAL);
		expect(tried()).not.toContain(GERMANY);

		FakeSocket.all = [];
		await slice({ from: START - 30 * HOUR });
		await pass(MINUTE);
		expect(tried()).not.toContain(MONTREAL);
	});
});

describe('changing host', () => {
	it('goes by sequence number on the same host, and by a time a little back on another', async () => {
		let east = 0;
		does = {
			[EAST]: (socket) => (east++ ? refuses(socket) : opens(socket)),
			[WEST]: opens
		};
		await slice();
		await pass(SECOND);
		const seen = Date.now();
		latest().post(seen, 42);
		await pass(MINUTE);
		latest().drop();
		await pass(10 * SECOND);
		// It dropped, and then refused: two failures in a row.
		expect(tried()).toEqual([EAST, EAST, WEST]);
		expect(FakeSocket.all[1].cursor).toBe(42);
		expect(latest().host).toBe(WEST);
		expect(latest().cursor).toBe((seen - 2 * SECOND) * 1000);
	});

	it('starts the next slice where the last one found a host that works', async () => {
		does = { [EAST]: refuses, [WEST]: sends };
		await slice();
		await pass(5 * SECOND);
		FakeSocket.all = [];
		await slice();
		expect(tried()).toEqual([WEST]);
	});
});

describe('with every host down', () => {
	beforeEach(() => {
		does = { [EAST]: refuses, [WEST]: refuses, [MONTREAL]: refuses, [GERMANY]: refuses };
	});

	it('a live slice never says it has caught up, and does once one is back', async () => {
		const { slice: live, said } = await slice();
		await pass(10 * MINUTE);
		expect(said.settled).toEqual([]);
		expect(said.trouble).toEqual([true]);
		expect(live.troubled).toBe(true);
		expect(live.settled).toBe(false);

		does = { [EAST]: sends, [WEST]: sends, [MONTREAL]: sends, [GERMANY]: sends };
		await pass(MINUTE);
		expect(said.trouble).toEqual([true, false]);
		expect(said.settled).toEqual([true]);
	});

	it('waits longer between tries once each has had its turn', async () => {
		await slice();
		await pass(15 * SECOND);
		expect(tried().slice(0, 8)).toEqual(
			[EAST, WEST, MONTREAL, GERMANY].flatMap((host) => [host, host])
		);
		await pass(10 * MINUTE);
		const times = FakeSocket.all.map((socket) => socket.at);
		expect(times.at(-1)! - times.at(-2)!).toBeGreaterThanOrEqual(30 * SECOND);
	});

	it('an earlier slice gives up, and says the stretch is still to be read', async () => {
		const { said } = await slice({ from: START - 3 * HOUR, until: START - HOUR });
		await pass(20 * SECOND);
		expect(said.settled).toEqual([false]);
		expect(tried()).toHaveLength(8);
	});
});

describe('an earlier slice', () => {
	it('takes as long as it needs while something keeps coming', async () => {
		const from = START - 3 * HOUR;
		const until = START - HOUR;
		does = { [EAST]: opens };
		const { said } = await slice({ from, until });
		await pass(SECOND);
		// Three minutes of replaying, with a post every half a minute.
		for (let i = 1; i <= 6; i++) {
			await pass(30 * SECOND);
			latest().post(from + i * 15 * MINUTE);
		}
		expect(said.settled).toEqual([]);
		latest().post(until + 1);
		expect(said.settled).toEqual([true]);
		expect(latest().closed).toBe(true);
	});

	it('gives up on a replay that stops, without calling it read', async () => {
		does = { [EAST]: opens };
		const { said } = await slice({ from: START - 3 * HOUR, until: START - HOUR });
		await pass(SECOND);
		latest().post(START - 2.5 * HOUR);
		await pass(61 * SECOND);
		expect(said.settled).toEqual([false]);
	});
});

describe('one lane of several', () => {
	it('is waited for while its own socket is down, and the slice says so', async () => {
		const dids = Array.from({ length: 200 }, (_, i) => `did:plc:${i}`);
		// The second lane can't connect anywhere.
		const only = (socket: FakeSocket) =>
			(socket.url.includes('did%3Aplc%3A199') ? refuses : sends)(socket);
		does = { [EAST]: only, [WEST]: only, [MONTREAL]: only, [GERMANY]: only };
		const { slice: live, said } = await slice({ dids });
		await pass(10 * SECOND);
		// The first lane has caught up: that isn't the second being quiet.
		expect(said.settled).toEqual([]);
		await pass(20 * SECOND);
		// After the longest wait what came is shown, and the trouble still stands.
		expect(said.settled).toEqual([true]);
		expect(live.troubled).toBe(true);
	});
});
