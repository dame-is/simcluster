import { describe, expect, it } from 'vitest';
import {
	batch,
	below,
	BUDGET,
	lately,
	LATELY,
	LEAST,
	NEVER,
	timed,
	types,
	USUAL
} from './batches.ts';

/*
 * src/lib/directory/batches.ts says how many of the Directory's cards a
 * frame makes: 48, and fewer for half a second after a key once the cards
 * still to make are below the window. These check both, and that the whole
 * list is made whatever the pace.
 */

/** The sizes of the batches that make `cards` cards where one takes `each` milliseconds. */
function run(each: number, cards: number, small: boolean): { sizes: number[]; longest: number } {
	let known = 0;
	const sizes: number[] = [];
	let longest = 0;
	for (let left = cards; left > 0;) {
		const made = Math.min(left, batch(known, small));
		sizes.push(made);
		longest = Math.max(longest, made * each);
		left -= made;
		known = timed(known, made * each, made);
	}
	return { sizes, longest };
}

const sum = (sizes: number[]) => sizes.reduce((total, size) => total + size, 0);

describe('sizing the batches of cards', () => {
	it('makes 48 to a frame unless the batch may be small, as it always has', () => {
		expect(USUAL).toBe(48);
		for (const each of [0, 0.05, 0.5, 2.2, 5, 40]) {
			expect(batch(each, false), `${each}ms a card`).toBe(48);
			const { sizes } = run(each, 537, false);
			expect(sizes.slice(0, -1).every((size) => size === 48)).toBe(true);
			expect(sizes).toHaveLength(Math.ceil(537 / 48));
		}
	});

	it('makes as many as fit in the budget when the batch may be small', () => {
		// Two cards a millisecond.
		expect(batch(0.5, true)).toBe(BUDGET * 2);
		// A card every 0.55 of a millisecond, as a fast computer makes them.
		expect(batch(0.55, true)).toBe(18);
		// Never more than the usual.
		expect(batch(0.01, true)).toBe(USUAL);
	});

	it('keeps a slow phone to the least, and never to fewer', () => {
		// 2.2 milliseconds a card, as a phone four times slower than a laptop takes.
		const slow = run(2.2, 537, true);
		expect(slow.sizes.slice(0, -1).every((size) => size === LEAST)).toBe(true);
		// A quarter of the making a frame of 48 has to do.
		expect(slow.longest).toBeLessThanOrEqual((48 * 2.2) / 4);

		// Slower still: the least all the same, so the last card is not long after the first.
		expect(batch(40, true)).toBe(LEAST);
		// Before anything has been timed: the least, in case this is a slow device.
		expect(batch(0, true)).toBe(LEAST);
		expect(LEAST).toBeGreaterThanOrEqual(8);
		expect(LEAST).toBeLessThan(USUAL);
	});

	it('makes every card, whatever the pace, small batches or not', () => {
		for (const small of [false, true]) {
			for (const each of [0, 0.05, 0.4, 1.2, 4.7, 19, 400]) {
				expect(sum(run(each, 537, small).sizes), `${each}ms a card`).toBe(537);
			}
		}
	});
});

describe('how long a card takes', () => {
	it('is what the first batch says', () => {
		expect(timed(0, 24, 12)).toBe(2);
	});

	it('is the mean of what it was and what the latest batch says', () => {
		// One batch three times slower than the rest does not shrink the next by itself.
		const each = timed(1, 60, 20);
		expect(each).toBe(2);
		expect(batch(each, true)).toBeGreaterThan(Math.floor(BUDGET / 3));
		// And it comes back towards the usual with each batch after.
		expect(timed(timed(each, 12, 12), 12, 12)).toBe(1.25);
	});

	it('stays as it was when a batch says nothing', () => {
		expect(timed(2, 5, 0)).toBe(2);
		expect(timed(2, Number.NaN, 4)).toBe(2);
		expect(timed(2, -1, 4)).toBe(2);
		expect(timed(2, Infinity, 4)).toBe(2);
	});
});

describe('whether somebody is typing', () => {
	it('is a key in a field, and not one that scrolls the page or is a shortcut', () => {
		expect(types({ tagName: 'INPUT' })).toBe(true);
		expect(types({ tagName: 'TEXTAREA' })).toBe(true);
		expect(types({ tagName: 'DIV', isContentEditable: true })).toBe(true);

		// Space, Page Down or a shortcut with nothing in particular chosen.
		expect(types({ tagName: 'BODY', isContentEditable: false })).toBe(false);
		// A link or a button that has been tabbed to.
		expect(types({ tagName: 'A' })).toBe(false);
		expect(types({ tagName: 'BUTTON' })).toBe(false);
		expect(types(null)).toBe(false);
	});

	it('is nobody, before there has been a key', () => {
		expect(lately(NEVER, 0)).toBe(false);
		expect(lately(NEVER, 1e9)).toBe(false);
	});

	it('lasts half a second after a key', () => {
		expect(lately(1000, 1000)).toBe(true);
		expect(lately(1000, 1000 + LATELY - 1)).toBe(true);
		expect(lately(1000, 1000 + LATELY)).toBe(false);
	});

	it('goes on for as long as the keys do', () => {
		// A key every 300 milliseconds: never half a second without one.
		let last = NEVER;
		for (let now = 1000; now <= 4000; now += 300) {
			if (last !== NEVER) expect(lately(last, now)).toBe(true);
			last = now;
		}
		expect(lately(last, last + LATELY)).toBe(false);
	});
});

describe('whether the cards still to make are below the window', () => {
	it('is so when the next one starts at the foot of the window or lower', () => {
		expect(below(900, 900)).toBe(true);
		expect(below(4800, 915)).toBe(true);
	});

	it('is not while the next one is in the window, or above it after a scroll', () => {
		expect(below(899, 900)).toBe(false);
		expect(below(0, 900)).toBe(false);
		// Scrolled far down the list: the cards between here and the window come first.
		expect(below(-5000, 900)).toBe(false);
	});

	it('is not where the cell cannot be found, as in the ledger', () => {
		expect(below(undefined, 900)).toBe(false);
	});
});
