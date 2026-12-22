import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Fetched } from './fetched.svelte.ts';

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Something to fetch while the connection is up. */
function code() {
	const net = { up: false };
	const load = vi.fn(async () => {
		if (!net.up) throw new TypeError('Failed to fetch');
		return 'the code';
	});
	return { net, load, fetched: new Fetched<string>(load) };
}

describe('code someone has asked for', () => {
	it('is said to have failed, and what they asked for is put away', async () => {
		const { fetched } = code();
		const putAway = vi.fn();
		await fetched.ask(putAway);
		expect(fetched.failed).toBe(true);
		expect(putAway).toHaveBeenCalledOnce();
	});

	it('is fetched again as soon as they ask again, with the note still up', async () => {
		const { net, load, fetched } = code();
		await fetched.ask(() => {});
		net.up = true;
		const putAway = vi.fn();
		await fetched.ask(putAway);
		expect(fetched.code).toBe('the code');
		expect(fetched.failed).toBe(false);
		expect(putAway).not.toHaveBeenCalled();
		await fetched.ask(putAway);
		expect(load).toHaveBeenCalledTimes(2);
	});
});

describe('code fetched before it is asked for', () => {
	it('is tried until it arrives, and says nothing meanwhile', async () => {
		const { net, fetched } = code();
		void fetched.ahead(() => true);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(fetched.code).toBeNull();
		expect(fetched.failed).toBe(false);
		net.up = true;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetched.code).toBe('the code');
	});

	it('is not fetched again once asking for it has brought it', async () => {
		const { net, load, fetched } = code();
		void fetched.ahead(() => true);
		await vi.advanceTimersByTimeAsync(0);
		net.up = true;
		await fetched.ask(() => {});
		await vi.advanceTimersByTimeAsync(300_000);
		expect(load).toHaveBeenCalledTimes(2);
	});
});
