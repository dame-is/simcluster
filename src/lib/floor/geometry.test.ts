import { describe, expect, it } from 'vitest';
import { CELL } from '#lib/rooms.ts';
import {
	arrangementFor,
	beside,
	boxOf,
	focus,
	frame,
	hallSpots,
	inset,
	onScreen
} from './geometry.ts';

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

describe('frame, with something down one side', () => {
	it('fits and centres in what is clear of it', () => {
		const box = { x: 0, y: 0, w: 400, h: 400 };
		const t = frame(box, 1000, 400, 0, { top: 0, bottom: 0, right: 600 });
		// 400 clear, from the left edge.
		expect(t.k).toBeCloseTo(1);
		expect(t.x).toBeCloseTo(0);
		const other = frame(box, 1000, 400, 0, { top: 0, bottom: 0, left: 600 });
		expect(other.x).toBeCloseTo(600);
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

describe('focus, with a card to leave room for', () => {
	it('centres in what the card leaves clear', () => {
		const box = { x: 400, y: 200, w: 200, h: 100 };
		const t = focus(box, 1000, 800, { k: 1, x: 0, y: 0 }, 0.5, 3, {
			top: 0,
			bottom: 0,
			right: 400
		});
		expect((box.x + box.w / 2) * t.k + t.x).toBeCloseTo(300);
	});

	it('only moves the window when it is told not to zoom', () => {
		const box = { x: 400, y: 200, w: 20, h: 20 };
		const now = { k: 0.8, x: 0, y: 0 };
		const t = focus(box, 1000, 800, now, 0.5, now.k);
		expect(t.k).toBe(0.8);
		expect((box.x + box.w / 2) * t.k + t.x).toBeCloseTo(500);
	});
});

describe('onScreen', () => {
	it('says where a rectangle of the floor is drawn', () => {
		expect(onScreen({ x: 100, y: 50, w: 40, h: 20 }, { k: 2, x: 10, y: -30 })).toEqual({
			x: 210,
			y: 70,
			w: 80,
			h: 40
		});
	});
});

describe('beside', () => {
	const card = { w: 320, h: 300 };

	it('stands the card on the right of the thing, level with its top', () => {
		const at = beside({ x: 300, y: 200, w: 200, h: 160 }, card, 1200, 800);
		expect(at.side).toBe('right');
		expect(at.x).toBe(300 + 200 + 14);
		expect(at.y).toBe(200);
		expect(at.notch).toBe(30);
	});

	it('goes to the left when the right has no room', () => {
		const at = beside({ x: 800, y: 200, w: 300, h: 160 }, card, 1200, 800);
		expect(at.side).toBe('left');
		expect(at.x).toBe(800 - 14 - 320);
	});

	it('stays in the window, clear of what covers its top and bottom', () => {
		const high = beside({ x: 300, y: -500, w: 200, h: 160 }, card, 1200, 800, 14, 12, {
			top: 56,
			bottom: 46
		});
		expect(high.y).toBe(60);
		const low = beside({ x: 300, y: 700, w: 200, h: 160 }, card, 1200, 800, 14, 12, {
			top: 56,
			bottom: 46
		});
		expect(low.y).toBe(800 - 46 - 300 - 4);
	});

	it('points at the thing only while the two stand side by side', () => {
		// A window with no room on either side: the card is pushed over the thing.
		const over = beside({ x: 100, y: 100, w: 300, h: 160 }, card, 500, 800);
		expect(over.x).toBeGreaterThanOrEqual(12);
		expect(over.x + card.w).toBeLessThanOrEqual(500 - 12);
		expect(over.notch).toBeNull();
		// A thing far above the card: nothing on the card's edge is level with it.
		const far = beside({ x: 300, y: -500, w: 200, h: 160 }, card, 1200, 800);
		expect(far.notch).toBeNull();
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
