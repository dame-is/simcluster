import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplayPlayer } from './replay.svelte.ts';
import { HOUR, MINUTE } from './replay.ts';

const T = (iso: string) => Date.parse(iso);
const NOW = T('2026-12-20T19:53:20Z');
const END = T('2026-12-20T19:53:00Z');

const A = 'did:plc:aaaa';
const B = 'did:plc:bbbb';
const OUT = 'did:plc:outside';
const DIDS = [A, B];

type Ask = { relation: string; params: URLSearchParams };

let asks: Ask[] = [];
let failing = false;
/** While set, every read waits for it. */
let gate: Promise<void> | null = null;
let release = () => {};
/** The rows `flows` has for the hour starting at `start`. */
let hourRows: (start: number) => object[] = () => [];

const SAMPLES = [
	{ at: '2026-12-19T06:30:00Z', active: 120, members: 536 },
	{ at: '2026-12-19T06:35:00Z', active: 124, members: 536 }
];

/** Likes from A to B, one every `every` seconds through the hour. */
const likes = (start: number, every = 60, actor = () => A) =>
	Array.from({ length: Math.floor(3600 / every) }, (_, i) => ({
		id: start / 1000 + i,
		at: new Date(start + i * every * 1000).toISOString(),
		actor: actor(),
		subject: B,
		kind: 'like'
	}));

const fakeFetch = vi.fn(async (input: string | URL | Request) => {
	const url = new URL(String(input));
	const relation = url.pathname.split('/').pop() ?? '';
	asks.push({ relation, params: url.searchParams });
	if (gate) await gate;
	if (failing) return new Response(JSON.stringify({ message: 'down' }), { status: 503 });
	const offset = Number(url.searchParams.get('offset') ?? 0);
	const limit = Number(url.searchParams.get('limit'));
	let rows: object[] = [];
	if (relation === 'activity') rows = SAMPLES;
	if (relation === 'flows') {
		const from = url.searchParams.getAll('at').find((v) => v.startsWith('gte.')) ?? '';
		rows = hourRows(Date.parse(from.slice(4)));
	}
	return new Response(JSON.stringify(rows.slice(offset, offset + limit)));
});

/** Frames run by hand, at the times the test gives. */
let frames = new Map<number, (t: number) => void>();
let nextFrame = 0;
const frame = (step: (t: number) => void) => {
	frames.set(++nextFrame, step);
	return nextFrame;
};
const cancelFrame = (id: number) => frames.delete(id);
function runFrames(...times: number[]) {
	for (const t of times) {
		const due = [...frames.values()];
		frames.clear();
		for (const step of due) step(t);
	}
}

const flowsAsked = () => asks.filter((a) => a.relation === 'flows');
const hoursAsked = () =>
	flowsAsked()
		.filter((a) => !a.params.has('offset'))
		.map((a) => a.params.getAll('at')[0]);

let player: ReplayPlayer;

beforeEach(() => {
	vi.useFakeTimers({ now: NOW });
	asks = [];
	failing = false;
	gate = null;
	hourRows = (start) => likes(start);
	frames = new Map();
	player = new ReplayPlayer({
		fetch: fakeFetch as typeof fetch,
		now: () => NOW,
		frame,
		cancelFrame
	});
});

afterEach(() => {
	player.close();
	vi.useRealTimers();
});

describe('the replay player', () => {
	it('opens an hour before the end, reads the line once and the hour, and never asks for blocks', async () => {
		player.open(DIDS, null, false);
		expect(player.span.to).toBe(END);
		expect(player.at).toBe(END - HOUR);
		await vi.advanceTimersByTimeAsync(0);

		expect(asks.filter((a) => a.relation === 'activity')).toHaveLength(1);
		expect(asks.filter((a) => a.relation === 'outages')).toHaveLength(1);
		const [hour] = flowsAsked();
		expect(flowsAsked()).toHaveLength(1);
		expect(hour.params.getAll('at')).toEqual([
			'gte.2026-12-20T18:00:00.000Z',
			'lt.2026-12-20T19:00:00.000Z'
		]);
		expect(hour.params.get('kind')).toBe('in.(reply,quote,mention,repost,like,follow)');
		for (const a of asks) expect(a.params.toString()).not.toMatch(/block/);

		expect(player.samples).toHaveLength(2);
		expect(player.outages).toEqual([]);
		const current = player.current;
		expect(current?.state).toBe('ready');
		if (current?.state === 'ready') expect(current.played).toHaveLength(60);
	});

	it('pages through a busy hour and counts apart what involves accounts not on the map', async () => {
		let n = 0;
		hourRows = (start) => likes(start, 2.4, () => (n++ % 3 === 2 ? OUT : A));
		player.open(DIDS, null, false);
		await vi.advanceTimersByTimeAsync(0);

		const pages = flowsAsked();
		expect(pages.map((a) => a.params.get('offset'))).toEqual([null, '1000']);
		const current = player.current;
		expect(current?.state).toBe('ready');
		if (current?.state === 'ready') {
			expect(current.played).toHaveLength(1000);
			expect(current.off.likes).toBe(500);
			expect(new Set(current.played.map((p) => p.id)).size).toBe(1000);
		}
	});

	it('goes where it is asked, inside the week, and reads only where a drag stops', async () => {
		player.open(DIDS, T('2026-12-19T12:30:00Z'), false);
		expect(player.at).toBe(T('2026-12-19T12:30:00Z'));
		await vi.advanceTimersByTimeAsync(0);

		player.seek(T('2026-12-19T13:10:00Z'));
		await vi.advanceTimersByTimeAsync(40);
		player.seek(T('2026-12-19T14:20:00Z'));
		await vi.advanceTimersByTimeAsync(40);
		player.seek(T('2026-12-19T15:30:00Z'));
		await vi.advanceTimersByTimeAsync(200);

		expect(hoursAsked()).toEqual(['gte.2026-12-19T12:00:00.000Z', 'gte.2026-12-19T15:00:00.000Z']);

		player.seek(T('2027-01-01T00:00:00Z'));
		expect(player.at).toBe(END);
	});

	it('waits for the hour it is in, then plays at its speed and reads the next hour ahead', async () => {
		gate = new Promise((r) => (release = r));
		player.open(DIDS, null, false);
		const start = player.at;
		player.play(true);
		expect(hoursAsked()).toEqual(['gte.2026-12-20T18:00:00.000Z', 'gte.2026-12-20T19:00:00.000Z']);

		runFrames(0, 100, 200);
		expect(player.at).toBe(start);

		release();
		gate = null;
		await vi.advanceTimersByTimeAsync(0);
		// A tenth of a second at a minute a second is six seconds.
		runFrames(300);
		expect(player.at).toBe(start + 6000);

		player.setSpeed('15');
		expect(player.trail).toBe(30 * MINUTE);
		runFrames(400);
		expect(player.at).toBe(start + 6000 + 90_000);

		// A long gap between frames, as after the tab was away, counts as a quarter of a second.
		runFrames(10_400);
		expect(player.at).toBe(start + 96_000 + 225_000);
	});

	it('stops at the end of the week, and plays the last hour again from there', async () => {
		player.open(DIDS, END - 30_000, false);
		await vi.advanceTimersByTimeAsync(0);
		player.play(true);
		runFrames(0, 250);
		expect(player.at).toBe(END - 15_000);
		runFrames(500);
		expect(player.at).toBe(END);
		expect(player.playing).toBe(false);

		player.play(true);
		expect(player.at).toBe(END - HOUR);
		expect(player.playing).toBe(true);
	});

	it('steps once a second, by a second’s worth, with reduced motion', async () => {
		player.open(DIDS, null, true);
		const start = player.at;
		await vi.advanceTimersByTimeAsync(0);
		player.play(true);
		await vi.advanceTimersByTimeAsync(3000);
		expect(player.at).toBe(start + 3 * MINUTE);
		expect(frames.size).toBe(0);
		player.play(false);
		await vi.advanceTimersByTimeAsync(3000);
		expect(player.at).toBe(start + 3 * MINUTE);
	});

	it('says what failed, stops playing there, and reads again when asked', async () => {
		failing = true;
		player.open(DIDS, null, false);
		await vi.advanceTimersByTimeAsync(0);
		const failed = player.current;
		expect(failed?.state).toBe('error');
		if (failed?.state === 'error') expect(failed.message).toMatch(/flows.*503/);
		expect(player.lineError).toMatch(/activity|outages/);

		// Play asks for the hour once more, and stops when it fails again.
		player.play(true);
		await vi.advanceTimersByTimeAsync(0);
		runFrames(0);
		expect(player.playing).toBe(false);

		failing = false;
		player.retry();
		await vi.advanceTimersByTimeAsync(0);
		expect(player.current?.state).toBe('ready');
		expect(player.lineError).toBeNull();
		expect(player.samples).toHaveLength(2);
	});

	it('reads an hour that failed again when played, and moves once it is read', async () => {
		failing = true;
		player.open(DIDS, null, false);
		const start = player.at;
		await vi.advanceTimersByTimeAsync(0);
		expect(player.current?.state).toBe('error');

		failing = false;
		player.play(true);
		expect(player.current?.state).toBe('loading');
		await vi.advanceTimersByTimeAsync(0);
		runFrames(0, 100);
		expect(player.playing).toBe(true);
		expect(player.at).toBe(start + 6000);
	});

	it('keeps at most eight hours, letting go of the furthest', async () => {
		const first = T('2026-12-19T00:30:00Z');
		player.open(DIDS, first, false);
		await vi.advanceTimersByTimeAsync(0);
		for (let h = 1; h <= 10; h++) {
			player.seek(first + h * HOUR);
			await vi.advanceTimersByTimeAsync(200);
		}
		const kept = Array.from({ length: 11 }, (_, h) => player.hour(first - 30 * MINUTE + h * HOUR));
		expect(kept.filter(Boolean)).toHaveLength(8);
		expect(kept.slice(0, 3)).toEqual([undefined, undefined, undefined]);
		expect(kept[10]?.state).toBe('ready');
	});

	it('forgets everything when closed, and does not play closed', async () => {
		player.open(DIDS, null, false);
		await vi.advanceTimersByTimeAsync(0);
		player.close();
		expect(player.samples).toBeNull();
		expect(player.current).toBeUndefined();
		player.play(true);
		expect(player.playing).toBe(false);
	});
});
