import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SvelteMap } from 'svelte/reactivity';
import type { Sight } from '#lib/blocks/hidden.ts';
import { Opening } from './opening.svelte.ts';

/** When a space can be shown, and that what changed since the last visit shows at once. */

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const CY = 'did:plc:cy';

/** Whether Cy is hidden never comes to be known. */
const notCy = (did: string): Sight => (did === CY ? 'wait' : null);

describe('Opening', () => {
	it('is ready once it is known of everyone in it whether they are hidden', () => {
		const known = new SvelteMap<string, Sight>();
		const opening = new Opening({ sight: (did) => known.get(did) ?? 'wait' });
		expect(opening.ready).toBe(false);
		opening.deal([ADA, BO]);
		expect(opening.ready).toBe(false);
		known.set(ADA, 'block');
		expect(opening.ready).toBe(false);
		known.set(BO, 'mute');
		expect(opening.ready).toBe(true);
		opening.close();
	});

	it('says that it has opened the once, when it first has something whole to show', () => {
		const known = new SvelteMap<string, Sight>();
		const opened = vi.fn();
		const opening = new Opening({ sight: (did) => known.get(did) ?? 'wait', opened });
		opening.deal([ADA]);
		expect(opening.ready).toBe(false);
		expect(opened).not.toHaveBeenCalled();
		known.set(ADA, 'mute');
		expect(opening.ready).toBe(true);
		expect(opening.ready).toBe(true);
		opening.anyway();
		expect(opened).toHaveBeenCalledTimes(1);
		opening.close();
	});

	it('says that it has opened when it is opened with whatever there is', () => {
		const opened = vi.fn();
		const opening = new Opening({ opened });
		opening.anyway();
		expect(opening.ready).toBe(true);
		expect(opened).toHaveBeenCalledTimes(1);
		opening.close();
	});

	it('waits for something to call people by', () => {
		const names = new SvelteMap<string, boolean>();
		const opening = new Opening({ named: () => names.has('read') });
		opening.deal([ADA]);
		expect(opening.ready).toBe(false);
		names.set('read', true);
		expect(opening.ready).toBe(true);
		opening.close();
	});

	it('does not wait long for either, if it is known of most', () => {
		const opening = new Opening({ sight: notCy, named: () => false });
		opening.deal([ADA, BO, CY]);
		vi.advanceTimersByTime(4_999);
		expect(opening.ready).toBe(false);
		vi.advanceTimersByTime(1);
		expect(opening.ready).toBe(true);
		expect(opening.awaited).toEqual([CY]);
		opening.close();
	});

	it('stays shut for longer while most are missing, and then opens with whatever there is', () => {
		const known = new SvelteMap<string, 'block' | null>();
		const waiting = () => {
			const opening = new Opening({
				sight: (did) => (known.has(did) ? (known.get(did) ?? null) : 'wait')
			});
			opening.deal([ADA, BO, CY]);
			return opening;
		};
		const slow = waiting();
		vi.advanceTimersByTime(14_999);
		expect(slow.ready).toBe(false);
		vi.advanceTimersByTime(1);
		expect(slow.ready).toBe(true);
		expect(slow.awaited).toEqual([ADA, BO, CY]);

		const opening = waiting();
		vi.advanceTimersByTime(6_000);
		known.set(ADA, null);
		expect(opening.ready).toBe(false);
		known.set(BO, 'block');
		expect(opening.ready).toBe(true);
		opening.close();
	});

	it('counts whose records have not been read among the missing', () => {
		const unread = new Set([ADA, BO]);
		const opening = new Opening({ coming: (did) => unread.has(did) });
		opening.begin(3, [ADA, BO, CY]);
		opening.deal([CY]);
		expect(opening.ready).toBe(false);
		unread.delete(ADA);
		opening.changed();
		// The one still to come is not waited for, but is owned up to.
		expect(opening.ready).toBe(true);
		expect(opening.awaited).toEqual([BO]);
		unread.delete(BO);
		opening.changed();
		expect(opening.awaited).toEqual([]);
		opening.close();
	});

	it('counts that wait from when it was known who is in it, and leaves a second for the rest', () => {
		const opened = (reading: number) => {
			const opening = new Opening({ sight: notCy });
			opening.begin(3);
			vi.advanceTimersByTime(reading);
			opening.deal([ADA, BO, CY]);
			let ms = 0;
			for (; !opening.ready; ms += 100) vi.advanceTimersByTime(100);
			return ms;
		};
		expect(opened(500)).toBe(4_500);
		expect(opened(20_000)).toBe(1_000);
	});

	it('stays shut with nothing read, but opens to say it could not be', () => {
		const opening = new Opening();
		vi.advanceTimersByTime(60_000);
		expect(opening.ready).toBe(false);
		opening.anyway();
		expect(opening.ready).toBe(true);
	});

	it('is not shut again by people who turn up later', () => {
		const opening = new Opening({ sight: (did) => (did === ADA ? null : 'wait') });
		opening.deal([ADA]);
		expect(opening.ready).toBe(true);
		opening.begin(2, [BO, CY]);
		opening.deal([ADA, BO, CY]);
		expect(opening.ready).toBe(true);
		expect(opening.awaited).toEqual([BO, CY]);
		opening.close();
	});

	it('shows what has changed since the last visit together', () => {
		const opening = new Opening();
		opening.from(() => [ADA]);
		const before = opening.watch();
		opening.changed();
		opening.changed();
		expect(opening.watch()).toBe(before);
		opening.together();
		expect(opening.watch()).toBe(before + 1);
		// From then on each shows as it comes, and there is nothing left to show in a while.
		opening.changed();
		expect(opening.watch()).toBe(before + 2);
		vi.advanceTimersByTime(60_000);
		expect(opening.watch()).toBe(before + 2);
	});

	it('goes on saying how far the read has got when it opened with only some of what there is', () => {
		const opening = new Opening();
		opening.begin(3);
		opening.step();
		opening.from(() => [ADA], true);
		expect(opening.ready).toBe(true);
		vi.advanceTimersByTime(60_000);
		opening.step();
		expect(opening.progress).toEqual({ done: 2, of: 3 });
		opening.together();
		expect(opening.progress).toBeNull();

		const kept = new Opening();
		kept.from(() => [ADA]);
		kept.begin(3);
		expect(kept.progress).toBeNull();
		kept.close();
	});

	it('shows what is still to come every so often until there is no more, when it opened with some of it', () => {
		const opening = new Opening();
		opening.from(() => [ADA], true);
		let before = opening.watch();
		for (let i = 0; i < 3; i++) {
			opening.changed();
			opening.changed();
			vi.advanceTimersByTime(1_499);
			expect(opening.watch()).toBe(before);
			vi.advanceTimersByTime(1);
			expect(opening.watch()).toBe(++before);
		}
		opening.together();
		// From then on each shows as it comes.
		opening.changed();
		expect(opening.watch()).toBe(before + 1);
		vi.advanceTimersByTime(60_000);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('holds what has changed back for a moment at most, and says nothing if nothing has', () => {
		const slow = new Opening();
		slow.from(() => [ADA]);
		const before = slow.watch();
		slow.changed();
		vi.advanceTimersByTime(1_499);
		expect(slow.watch()).toBe(before);
		vi.advanceTimersByTime(1);
		expect(slow.watch()).toBe(before + 1);

		const still = new Opening();
		still.from(() => [ADA]);
		const then = still.watch();
		still.together();
		expect(still.watch()).toBe(then);
	});
});
