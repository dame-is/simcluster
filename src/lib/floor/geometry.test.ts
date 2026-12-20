import { describe, expect, it } from 'vitest';
import { CELL } from '#lib/rooms.ts';
import { arrangementFor, boxOf, focus, frame, hallSpots, inset } from './geometry.ts';

describe('boxOf', () => {
	it('turns cells into floor units', () => {
		expect(boxOf({ x: 1, y: 2, w: 3, h: 4 })).toEqual({
			x: CELL,
			y: 2 * CELL,
			w: 3 * CELL,
			h: 4 * CELL
		});
	});
});

describe('frame', () => {
	it('fits a wide floor to the width and centres it', () => {
		const t = frame({ x: 0, y: 0, w: 1000, h: 400 }, 500, 500);
		expect(t.k).toBeCloseTo(0.5);
		expect(t.x).toBeCloseTo(0);
		expect(t.y).toBeCloseTo(150);
	});

	it('leaves the padding clear', () => {
		const t = frame({ x: 0, y: 0, w: 1000, h: 400 }, 500, 500, 50);
		expect(t.k).toBeCloseTo(0.4);
		expect(t.x).toBeCloseTo(50);
	});

	it('centres a rectangle that is not at the origin', () => {
		const box = { x: 200, y: 100, w: 100, h: 100 };
		const t = frame(box, 400, 400);
		// The box's middle lands in the window's middle.
		expect((box.x + box.w / 2) * t.k + t.x).toBeCloseTo(200);
		expect((box.y + box.h / 2) * t.k + t.y).toBeCloseTo(200);
	});

	it('fits and centres between what covers the top and the bottom', () => {
		const box = { x: 0, y: 0, w: 400, h: 400 };
		const t = frame(box, 400, 800, 0, { top: 100, bottom: 300 });
		// 400 clear, from 100 down to 500.
		expect(t.k).toBeCloseTo(1);
		expect(t.y).toBeCloseTo(100);
		expect(box.h * t.k + t.y).toBeCloseTo(500);
	});
});

describe('inset', () => {
	it('takes the same off every side', () => {
		expect(inset({ x: 0, y: 0, w: 100, h: 60 }, 10)).toEqual({ x: 10, y: 10, w: 80, h: 40 });
	});
});

describe('focus', () => {
	const box = { x: 400, y: 200, w: 200, h: 100 };

	it('zooms in until the rectangle takes its share, centred', () => {
		const t = focus(box, 1000, 800, { k: 0.5, x: 0, y: 0 }, 0.5);
		expect(t.k).toBeCloseTo(2.5);
		expect((box.x + box.w / 2) * t.k + t.x).toBeCloseTo(500);
		expect((box.y + box.h / 2) * t.k + t.y).toBeCloseTo(400);
	});

	it('centres in what is left clear', () => {
		const t = focus(box, 1000, 800, { k: 1, x: 0, y: 0 }, 0.5, 3, { top: 0, bottom: 400 });
		expect((box.x + box.w / 2) * t.k + t.x).toBeCloseTo(500);
		expect((box.y + box.h / 2) * t.k + t.y).toBeCloseTo(200);
	});

	it('never zooms out from where the window already is', () => {
		expect(focus(box, 200, 200, { k: 2, x: 0, y: 0 }).k).toBe(2);
	});

	it('stops at the limit', () => {
		expect(focus(box, 4000, 4000, { k: 1, x: 0, y: 0 }, 0.5, 3).k).toBe(3);
	});
});

describe('arrangementFor', () => {
	it('stacks the rooms for a tall window', () => {
		expect(arrangementFor(390, 700)).toBe('tall');
		expect(arrangementFor(1440, 800)).toBe('wide');
		expect(arrangementFor(800, 800)).toBe('wide');
		expect(arrangementFor(0, 0)).toBe('wide');
	});
});

describe('hallSpots', () => {
	const halls = [
		{ x: 1, y: 7, w: 4, h: 2 },
		{ x: 10, y: 7, w: 4, h: 2 }
	];

	it('stands people along the first hall, then the next', () => {
		const spots = hallSpots(halls, 4);
		expect(spots).toHaveLength(4);
		expect(spots[0].x).toBeCloseTo(1.5 * CELL);
		expect(spots[1].x).toBeCloseTo(3 * CELL);
		expect(spots[2].x).toBeCloseTo(4.5 * CELL);
		expect(spots[3].x).toBeCloseTo(10.5 * CELL);
		expect(spots.every((s) => s.y === spots[0].y)).toBe(true);
	});

	it('keeps everyone inside the halls when there are more people than room', () => {
		const spots = hallSpots(halls, 20);
		expect(spots).toHaveLength(20);
		expect(Math.max(...spots.map((s) => s.x))).toBeLessThanOrEqual(14 * CELL);
	});

	it('has nowhere to put anyone without a hall', () => {
		expect(hallSpots([], 3)).toEqual([]);
	});
});
