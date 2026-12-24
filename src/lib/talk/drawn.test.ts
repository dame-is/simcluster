import { describe, expect, it } from 'vitest';
import type { Mark } from './channels.ts';
import {
	AHEAD,
	AT_A_TIME,
	AT_ONCE,
	fromAfterMore,
	fromAtFirst,
	fromToReach,
	heldBefore,
	wantsMore
} from './drawn.ts';

/** A line by where it stands: its number is its time. */
const mark = (n: number, id = `m${String(n).padStart(4, '0')}`): Mark => ({ key: id, at: n, id });

/** A log of this many lines, numbered from `first`. */
const log = (count: number, first = 0): Mark[] =>
	Array.from({ length: count }, (_, i) => mark(first + i));

describe('what is drawn when a log opens', () => {
	it('is all of a short one', () => {
		expect(fromAtFirst([])).toBeNull();
		expect(fromAtFirst(log(AT_ONCE))).toBeNull();
		expect(heldBefore(log(AT_ONCE), null)).toBe(0);
	});

	it('is the latest lines of a long one', () => {
		const lines = log(400);
		const from = fromAtFirst(lines);
		expect(from?.at).toBe(400 - AT_ONCE);
		expect(heldBefore(lines, from)).toBe(400 - AT_ONCE);
	});
});

describe('what is drawn as the log changes', () => {
	const lines = log(400);
	const from = fromAtFirst(lines);

	it('grows by a new line at the foot, and keeps the oldest drawn line where it was', () => {
		const more = [...lines, mark(400)];
		expect(heldBefore(more, from)).toBe(400 - AT_ONCE);
		expect(more.length - heldBefore(more, from)).toBe(AT_ONCE + 1);
	});

	it('loses nothing when the oldest line leaves the log', () => {
		const moved = [...lines.slice(1), mark(400)];
		expect(heldBefore(moved, from)).toBe(400 - AT_ONCE - 1);
		expect(moved.length - heldBefore(moved, from)).toBe(AT_ONCE + 1);
	});

	it('does not grow by an older line read late', () => {
		// Between two lines that are not drawn yet.
		const late = [
			...lines.slice(0, 100),
			{ key: 'late', at: 99.5, id: 'late' },
			...lines.slice(100)
		];
		expect(late.length - heldBefore(late, from)).toBe(AT_ONCE);
	});

	it('still starts where the line stood once that line has gone', () => {
		const without = lines.filter((line) => line.key !== from!.key);
		expect(heldBefore(without, from)).toBe(400 - AT_ONCE);
		expect(without[heldBefore(without, from)].at).toBe(400 - AT_ONCE + 1);
	});

	it('tells lines of the same moment apart by id', () => {
		const same = [mark(1, 'a'), mark(1, 'b'), mark(1, 'c')];
		expect(heldBefore(same, mark(1, 'b'))).toBe(1);
	});

	it('is never nothing: a log that now stands wholly before the line is drawn from its top', () => {
		// As when many lines join one stub, and what is left is older than the line.
		expect(heldBefore(log(50), mark(300))).toBe(0);
	});
});

describe('drawing more', () => {
	it('draws a batch of older lines each time, down to none left', () => {
		const lines = log(400);
		let from = fromAtFirst(lines);
		const seen: number[] = [];
		while (from) {
			from = fromAfterMore(lines, from);
			seen.push(heldBefore(lines, from));
		}
		expect(seen[0]).toBe(400 - AT_ONCE - AT_A_TIME);
		expect(seen.at(-1)).toBe(0);
		expect(seen).toHaveLength(Math.ceil((400 - AT_ONCE) / AT_A_TIME));
		expect(fromAfterMore(lines, null)).toBeNull();
	});

	it('is wanted while less than a few windows of lines stand above the window', () => {
		expect(wantsMore(100, 0, 600)).toBe(true);
		expect(wantsMore(100, AHEAD * 600 - 1, 600)).toBe(true);
		expect(wantsMore(100, AHEAD * 600, 600)).toBe(false);
		// Nothing left to draw.
		expect(wantsMore(0, 0, 600)).toBe(false);
	});
});

describe('a link to a line', () => {
	const lines = log(400);
	const from = fromAtFirst(lines);

	it('draws back to a line not drawn yet, and a batch past it', () => {
		const reached = fromToReach(lines, from, 200);
		expect(heldBefore(lines, reached)).toBe(200 - AT_A_TIME);
	});

	it('draws everything for one near the top', () => {
		expect(fromToReach(lines, from, 0)).toBeNull();
		expect(fromToReach(lines, from, AT_A_TIME)).toBeNull();
	});

	it('changes nothing for a line that is drawn, or not in the log', () => {
		expect(fromToReach(lines, from, 399)).toBe(from);
		expect(fromToReach(lines, from, 400 - AT_ONCE)).toBe(from);
		expect(fromToReach(lines, from, -1)).toBe(from);
		expect(fromToReach(lines, null, 10)).toBeNull();
	});
});
