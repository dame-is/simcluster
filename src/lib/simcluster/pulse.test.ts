import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PULSE_EVERY_MS, type Pulse } from './client.ts';
import { PulseWatch, SELDOM_MS } from './pulse.svelte.ts';

const ANSWER = {
	at: '2026-12-21T08:03:26Z',
	minutes: 30,
	active: 98,
	members: 568,
	fresh: true,
	communities: { A: 25, B: 57, C: 11, '?': 5 },
	sample: []
};

/** The pulse's requests, and the day's. */
let fetches: { url: string; init: RequestInit }[] = [];
let days: string[] = [];
let answer: () => Response | Promise<Response> = () => new Response(JSON.stringify(ANSWER));
let dayAnswer: () => Response = () => new Response(JSON.stringify(DAY));

/** Three samples, five minutes apart, ending at the clock's start. */
const DAY = [
	{ at: '2026-12-21T07:50:00Z', active: 90 },
	{ at: '2026-12-21T07:55:00Z', active: 94 },
	{ at: '2026-12-21T08:00:00Z', active: 97 }
];

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-21T08:00:00Z') });
	fetches = [];
	days = [];
	answer = () => new Response(JSON.stringify(ANSWER));
	dayAnswer = () => new Response(JSON.stringify(DAY));
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init: RequestInit) => {
			if (url.includes('/activity?')) {
				days.push(url);
				return dayAnswer();
			}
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

	it('reads the past day when first watched, and again only every five minutes', async () => {
		const pulse = new PulseWatch();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS * 10);
		expect(days).toHaveLength(0);

		const stop = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(days).toHaveLength(1);
		const url = new URL(days[0]);
		expect(url.searchParams.get('select')).toBe('at,active');
		// Ten minutes on from the clock's start, so a day back from 08:10.
		expect(url.searchParams.get('at')).toBe('gte.2026-12-20T08:10:00.000Z');
		expect(url.searchParams.get('order')).toBe('at');
		expect(pulse.day?.map((p) => p.active)).toEqual([90, 94, 97]);
		expect(pulse.day?.[0].at).toBe(Date.parse('2026-12-21T07:50:00Z'));

		// The pulse each minute, the day each five.
		await vi.advanceTimersByTimeAsync(4 * PULSE_EVERY_MS);
		expect(fetches).toHaveLength(5);
		expect(days).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(days).toHaveLength(2);

		// Watched again soon after: the day kept is shown, not read again.
		stop();
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(days).toHaveLength(2);
	});

	it('keeps the last day when reading it again fails, and tries again five minutes on', async () => {
		const pulse = new PulseWatch();
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		dayAnswer = () => new Response('{"message":"down"}', { status: 503 });
		await vi.advanceTimersByTimeAsync(5 * PULSE_EVERY_MS);
		expect(days).toHaveLength(2);
		expect(pulse.day).toHaveLength(3);
		expect(pulse.dayError).toMatch(/503/);
		// Not every minute after a failure.
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(days).toHaveLength(2);
		dayAnswer = () => new Response(JSON.stringify(DAY.slice(1)));
		await vi.advanceTimersByTimeAsync(4 * PULSE_EVERY_MS);
		expect(days).toHaveLength(3);
		expect(pulse.day).toHaveLength(2);
		expect(pulse.dayError).toBeNull();
	});

	it('reads no day for a watch that has no use for one, until one that does starts', async () => {
		const pulse = new PulseWatch();
		const home = pulse.watch({ day: false });
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(10 * PULSE_EVERY_MS);
		expect(fetches).toHaveLength(11);
		expect(days).toHaveLength(0);

		// A menu opens while Home is watching: the day is read at once, the count is not asked twice.
		const menu = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(days).toHaveLength(1);
		expect(fetches).toHaveLength(11);

		// The menu shut again: the count goes on, the day stops.
		menu();
		await vi.advanceTimersByTimeAsync(10 * PULSE_EVERY_MS);
		expect(fetches).toHaveLength(21);
		expect(days).toHaveLength(1);
		home();
		await vi.advanceTimersByTimeAsync(10 * PULSE_EVERY_MS);
		expect(fetches).toHaveLength(21);
	});

	it('reads the day every half hour for a watch that wants it seldom, and the count every minute all the same', async () => {
		const pulse = new PulseWatch();
		const button = pulse.watch({ day: 'seldom' });
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(1);
		expect(days).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(SELDOM_MS - PULSE_EVERY_MS);
		expect(fetches).toHaveLength(SELDOM_MS / PULSE_EVERY_MS);
		expect(days).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(days).toHaveLength(2);

		button();
		await vi.advanceTimersByTimeAsync(SELDOM_MS * 2);
		expect(days).toHaveLength(2);
	});

	it('reads the day every five minutes while a menu is open over a button, and seldom again once it is shut', async () => {
		const pulse = new PulseWatch();
		pulse.watch({ day: 'seldom' });
		await vi.advanceTimersByTimeAsync(0);
		expect(days).toHaveLength(1);

		// A menu opened six minutes on: the day the button has is too old for it, so it is read at once.
		await vi.advanceTimersByTimeAsync(6 * PULSE_EVERY_MS);
		expect(days).toHaveLength(1);
		const menu = pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(days).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(5 * PULSE_EVERY_MS);
		expect(days).toHaveLength(3);

		// Shut again: half an hour from the last reading, not five minutes.
		menu();
		await vi.advanceTimersByTimeAsync(SELDOM_MS - PULSE_EVERY_MS);
		expect(days).toHaveLength(3);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(days).toHaveLength(4);
	});

	it('reads the day while the Map hands over the pulse', async () => {
		const pulse = new PulseWatch();
		pulse.offer(pulseOf(120));
		pulse.watch();
		await vi.advanceTimersByTimeAsync(0);
		expect(fetches).toHaveLength(0);
		expect(days).toHaveLength(1);
		for (let i = 0; i < 5; i++) {
			await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS - 1000);
			pulse.offer(pulseOf(120 + i));
		}
		expect(fetches).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(PULSE_EVERY_MS);
		expect(days).toHaveLength(2);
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
