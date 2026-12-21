import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PULSE_EVERY_MS, type Pulse } from './client.ts';
import { PulseWatch } from './pulse.svelte.ts';

const ANSWER = {
	at: '2026-12-21T08:03:26Z',
	minutes: 30,
	active: 98,
	members: 568,
	fresh: true,
	communities: { A: 25, B: 57, C: 11, '?': 5 },
	sample: []
};

let fetches: { url: string; init: RequestInit }[] = [];
let answer: () => Response | Promise<Response> = () => new Response(JSON.stringify(ANSWER));

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-21T08:00:00Z') });
	fetches = [];
	answer = () => new Response(JSON.stringify(ANSWER));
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

const pulseOf = (active: number): Pulse => ({
	at: Date.now(),
	minutes: 30,
	active,
	members: 568,
	fresh: true,
	communities: {}
});

describe('PulseWatch', () => {
	it('asks nothing until watched, then at once and every minute, and stops with the last watch', async () => {
		const pulse = new PulseWatch();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 2);
		expect(fetches).toHaveLength(0);

		const stop = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		expect(fetches[0].url).toMatch(/\/rest\/v1\/rpc\/pulse$/);
		expect(JSON.parse(String(fetches[0].init.body))).toEqual({ p_minutes: 30, p_sample: 0 });
		expect(pulse.value?.active).toBe(98);
		expect(pulse.value?.members).toBe(568);
		expect(pulse.error).toBeNull();

		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(fetches).toHaveLength(2);

		stop();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 3);
		expect(fetches).toHaveLength(2);
		// The answer is kept, for the next menu opened.
		expect(pulse.value?.active).toBe(98);
	});

	it('reads once for every menu watching, and goes on while any is', async () => {
		const pulse = new PulseWatch();
		const one = pulse.watch();
		const two = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);

		one();
		one();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(fetches).toHaveLength(2);

		two();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 2);
		expect(fetches).toHaveLength(2);
	});

	it('shows the kept answer when watched again within the minute, and waits the minute out', async () => {
		const pulse = new PulseWatch();
		pulse.watch()();
		await vi.advanceTimersByTimeAsync(20_000);
		expect(fetches).toHaveLength(1);

		const stop = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		expect(pulse.value?.active).toBe(98);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS - 20_000);
		expect(fetches).toHaveLength(2);
		stop();

		// More than a minute on, it asks at once.
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 2);
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(3);
	});

	it('stops while the tab is out of sight, and asks again on coming back once the minute is up', async () => {
		const pulse = new PulseWatch();
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);

		pulse.seen(false);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 5);
		expect(fetches).toHaveLength(1);

		pulse.seen(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(2);
	});

	it('asks nothing for a tab out of sight, even when watched', async () => {
		const pulse = new PulseWatch();
		pulse.seen(false);
		pulse.watch();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 2);
		expect(fetches).toHaveLength(0);
	});

	it('keeps the last count when a read fails, says why, and clears that once one works', async () => {
		const pulse = new PulseWatch();
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		answer = () => new Response('{"message":"down"}', { status: 503 });
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(pulse.value?.active).toBe(98);
		expect(pulse.error).toMatch(/wouldn’t give the pulse \(503: down\)/);

		answer = () => new Response(JSON.stringify({ ...ANSWER, active: 101 }));
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(pulse.value?.active).toBe(101);
		expect(pulse.error).toBeNull();
	});

	it('says so when the first read fails, with nothing to show', async () => {
		const pulse = new PulseWatch();
		answer = () => new Response('not json', { status: 200 });
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(pulse.value).toBeNull();
		expect(pulse.error).toBeTruthy();
	});

	it('takes an answer from the Map as this minute’s', async () => {
		const pulse = new PulseWatch();
		pulse.offer(pulseOf(120));
		expect(pulse.value?.active).toBe(120);

		// Watched within the minute: nothing asked until the minute is up.
		await vi.advanceTimersByTimeAsync(30_000);
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(fetches).toHaveLength(1);

		// While watched, an answer from the Map puts the next read a minute after it.
		await vi.advanceTimersByTimeAsync(40_000);
		pulse.offer(pulseOf(130));
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS - 1);
		expect(fetches).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(fetches).toHaveLength(2);
	});

	it('lets a read under way finish when the last watch stops, and keeps its answer', async () => {
		let release: () => void = () => {};
		answer = () =>
			new Promise<Response>((done) => {
				release = () => done(new Response(JSON.stringify(ANSWER)));
			});
		const pulse = new PulseWatch();
		const stop = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		stop();
		release();
		await vi.advanceTimersByTimeAsync(0);
		expect(pulse.value?.active).toBe(98);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 3);
		expect(fetches).toHaveLength(1);
	});

	it('does not ask twice when watched again while a read is under way', async () => {
		let release: () => void = () => {};
		answer = () =>
			new Promise<Response>((done) => {
				release = () => done(new Response(JSON.stringify(ANSWER)));
			});
		const pulse = new PulseWatch();
		pulse.watch()();
		await vi.advanceTimersByTimeAsync(0);
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		release();
		await vi.advanceTimersByTimeAsync(0);
		expect(pulse.value?.active).toBe(98);
		// Still watched, so the next read is a minute on.
		answer = () => new Response(JSON.stringify(ANSWER));
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(fetches).toHaveLength(2);
	});
});
