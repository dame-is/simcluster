import { describe, expect, it } from 'vitest';
import { beatText, due, inLoop, placed, positionAt, retimed, started, timeOf } from './clock.ts';

describe('the clock', () => {
	it('starts on the first step, or a bar early for a count-in', () => {
		expect(started(10, false)).toEqual({ anchorTime: 10, anchorStep: 0, next: 0 });
		expect(started(10, true)).toEqual({ anchorTime: 10, anchorStep: -16, next: -16 });
	});

	it('says where it is at a time, and when a step sounds', () => {
		const clock = started(10, false);
		expect(positionAt(clock, 10.5, 0.125)).toBe(4);
		expect(timeOf(clock, 8, 0.125)).toBe(11);
	});

	it('hands out each step once, as its time comes near', () => {
		const first = due(started(10, false), 10.3, 0.125);
		expect(first.steps.map((s) => s.step)).toEqual([0, 1, 2]);
		expect(first.steps[2].time).toBeCloseTo(10.25);
		const second = due(first.clock, 10.3, 0.125);
		expect(second.steps).toEqual([]);
		expect(due(second.clock, 10.45, 0.125).steps.map((s) => s.step)).toEqual([3]);
	});

	it('does not hand out a thousand steps to a tab that slept', () => {
		const late = due(started(10, false), 500, 0.125);
		expect(late.steps.length).toBe(32);
		expect(late.clock.next).toBe(32);
	});

	it('goes on from where it was when the tempo changes', () => {
		const clock = { ...started(10, false), next: 6 };
		const faster = retimed(clock, 10.5, 0.125);
		expect(positionAt(faster, 10.5, 0.0625)).toBe(4);
		expect(positionAt(faster, 10.625, 0.0625)).toBe(6);
		expect(faster.next).toBe(6);
	});
});

describe('where in the loop', () => {
	it('a count of steps falls, and which time round', () => {
		expect(inLoop(5, 32)).toEqual({ at: 5, pass: 0 });
		expect(inLoop(37.5, 32)).toEqual({ at: 5.5, pass: 1 });
	});

	it('a played note is written: on the nearest step, half or quarter', () => {
		expect(placed(4.4, 32, 1)).toEqual({ at: 4, pass: 0 });
		expect(placed(4.4, 32, 0.5)).toEqual({ at: 4.5, pass: 0 });
		expect(placed(4.4, 32, 0.25)).toEqual({ at: 4.5, pass: 0 });
		expect(placed(4.1, 32, 0)).toEqual({ at: 4, pass: 0 });
	});

	it('a note played just before the loop comes round belongs to the next pass', () => {
		expect(placed(31.7, 32, 1)).toEqual({ at: 0, pass: 1 });
		expect(placed(63.9, 32, 1)).toEqual({ at: 0, pass: 2 });
	});

	it('nothing is written during the count-in', () => {
		expect(placed(-3, 32, 1)).toBeNull();
	});

	it('reads as a bar and a beat', () => {
		expect(beatText(0)).toBe('1.1');
		expect(beatText(7)).toBe('1.2');
		expect(beatText(30)).toBe('2.4');
	});
});
