import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { untilLoaded } from './until-loaded.ts';

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Something to load that fails so many times first. */
const failing = (times: number) => {
	const load = vi.fn(async () => {
		if (load.mock.calls.length <= times) throw new TypeError('Failed to fetch');
		return 'the code';
	});
	return load;
};

describe('code that did not load', () => {
	it('is tried again until it does, a little later each time', async () => {
		const load = failing(2);
		const failed = vi.fn();
		let got: string | null | undefined;
		void untilLoaded(load, () => true, failed).then((loaded) => (got = loaded));
		await vi.advanceTimersByTimeAsync(4_999);
		expect(load).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(load).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(9_999);
		expect(got).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1);
		expect(got).toBe('the code');
		expect(failed).toHaveBeenCalledTimes(2);
	});

	it('is tried once a minute at the slowest', async () => {
		const load = failing(Infinity);
		void untilLoaded(load, () => true);
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		const tries = load.mock.calls.length;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(load).toHaveBeenCalledTimes(tries + 1);
	});

	it('is left alone once nobody wants it', async () => {
		const load = failing(1);
		const failed = vi.fn();
		let wanted = true;
		const got = untilLoaded(load, () => wanted, failed);
		await vi.advanceTimersByTimeAsync(1_000);
		wanted = false;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(await got).toBeNull();
		expect(load).toHaveBeenCalledTimes(1);
		expect(failed).toHaveBeenCalledTimes(1);
	});
});

it('gives nothing when it arrives after nobody wants it', async () => {
	let wanted = true;
	const got = untilLoaded(
		async () => 'the code',
		() => wanted
	);
	wanted = false;
	expect(await got).toBeNull();
});
