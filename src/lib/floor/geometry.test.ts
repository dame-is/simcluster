import { describe, expect, it } from 'vitest';
import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
import {
	beside,
	beyond,
	bounds,
	boxOf,
	focus,
	frame,
	hallSpots,
	inset,
	into,
	middleOf,
	near,
	nearestTo,
	onScreen,
	READABLE,
	resting,
	scaled,
	settle,
	type Insets,
	type Thing,
	type Transform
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

describe('near', () => {
	// The floor as the page hands it over: without half of the clear cell round the rooms.
	const floor = inset({ x: 0, y: 0, w: FLOOR.cols * CELL, h: FLOOR.rows * CELL }, CELL / 2);
	const heart = boxOf(FLOOR.heart);
	const room = (id: string) => boxOf(ROOMS.find((r) => r.id === id)!.cells);
	/** What part of the floor a window shows, in cells, under a transform. */
	const seen = (t: { k: number; x: number; y: number }, width: number, height: number) => ({
		left: -t.x / t.k / CELL,
		right: (width - t.x) / t.k / CELL,
		top: -t.y / t.k / CELL,
		bottom: (height - t.y) / t.k / CELL
	});

	it('opens a phone on the heart: as wide as the screen, the mark in the middle', () => {
		const t = near(floor, heart, heart, 390, 844, { top: 0, bottom: 76 });
		expect(t.k).toBeCloseTo(390 / heart.w);
		const view = seen(t, 390, 844);
		expect(view.left).toBeCloseTo(FLOOR.heart.x);
		expect(view.right).toBeCloseTo(FLOOR.heart.x + FLOOR.heart.w);
		// The floor is shorter than the screen at that size, and stands in the middle of what is clear.
		const above = t.y + floor.y * t.k;
		const below = 844 - 76 - (t.y + (floor.y + floor.h) * t.k);
		expect(above).toBeCloseTo(below);
		expect(above).toBeGreaterThan(0);
	});

	it('shows the same part of the floor on a narrow phone and a wide one', () => {
		for (const [width, height] of [
			[360, 740],
			[390, 844],
			[430, 932]
		]) {
			const view = seen(near(floor, heart, heart, width, height, { top: 0, bottom: 76 }), width, 0);
			expect(view.left).toBeCloseTo(FLOOR.heart.x);
			expect(view.right).toBeCloseTo(FLOOR.heart.x + FLOOR.heart.w);
		}
	});

	it('draws the floor smaller for a short screen, so the heart is still whole', () => {
		const t = near(floor, heart, heart, 320, 568, { top: 0, bottom: 76 });
		expect(t.k).toBeCloseTo((568 - 76) / heart.h);
		const view = seen(t, 320, 568 - 76);
		expect(view.top).toBeCloseTo(FLOOR.heart.y);
		expect(view.bottom).toBeCloseTo(FLOOR.heart.y + FLOOR.heart.h);
	});

	it('never draws it smaller than can be read, or larger than life', () => {
		// A phone on its side: too short for the heart at any size that can be read.
		expect(near(floor, heart, heart, 844, 390, { top: 56, bottom: 46 }).k).toBe(READABLE);
		// A tall, fairly wide window: the heart would fit at more than full size.
		expect(near(floor, heart, heart, 740, 1400).k).toBe(1);
	});

	it('opens beside the room someone has come out of', () => {
		const map = room('map');
		const t = near(floor, heart, map, 390, 844, { top: 0, bottom: 76 });
		expect(map.x * t.k + t.x + (map.w * t.k) / 2).toBeCloseTo(195);
		// At the same size as it opens on the heart.
		expect(t.k).toBe(near(floor, heart, heart, 390, 844, { top: 0, bottom: 76 }).k);
	});

	it('stops at the floor’s edge', () => {
		const chat = near(floor, heart, room('chat'), 390, 844, { top: 0, bottom: 76 });
		expect(seen(chat, 390, 844).left).toBeCloseTo(0.5);
		const directory = near(floor, heart, room('directory'), 390, 844, { top: 0, bottom: 76 });
		expect(seen(directory, 390, 844).right).toBeCloseTo(FLOOR.cols - 0.5);
	});

	it('keeps clear of what covers the window', () => {
		const t = near(floor, heart, heart, 390, 844, { top: 50, bottom: 400 });
		// What is clear is 394 tall: the floor is drawn to fit it, and sits in it.
		expect(t.k).toBe(READABLE);
		const mark = boxOf(FLOOR.centre);
		expect(mark.y * t.k + t.y + (mark.h * t.k) / 2).toBeCloseTo(50 + 394 / 2);
	});
});

describe('bounds and into', () => {
	const floor = { x: 0, y: 0, w: 1000, h: 400 };

	it('lets the window go as far as the floor’s edges, a way the floor is longer than it', () => {
		expect(bounds(floor, 1, 500, 500).x).toEqual([-500, 0]);
		expect(bounds(floor, 2, 500, 500).x).toEqual([-1500, 0]);
	});

	it('stands the floor in the middle, a way it is shorter than the window', () => {
		expect(bounds(floor, 1, 500, 500).y).toEqual([50, 50]);
		// In the middle of what is clear, not of the whole window.
		expect(bounds(floor, 1, 500, 500, { top: 60, bottom: 20 }).y).toEqual([70, 70]);
	});

	it('moves a transform the least it has to', () => {
		expect(into(floor, { k: 1, x: 100, y: 0 }, 500, 500)).toEqual({ k: 1, x: 0, y: 50 });
		expect(into(floor, { k: 1, x: -640, y: 90 }, 500, 500)).toEqual({ k: 1, x: -500, y: 50 });
	});

	it('leaves one that is already somewhere the floor may rest', () => {
		const at = { k: 1, x: -220, y: 50 };
		expect(into(floor, at, 500, 500)).toEqual(at);
	});
});

describe('settle', () => {
	const floor = { x: 0, y: 0, w: 2000, h: 2000 };
	const thing = { x: 800, y: 800, w: 200, h: 200 };

	it('puts a thing that fits the window in the middle of it', () => {
		const to = settle(floor, thing, { k: 1, x: -333, y: -1200 }, 500, 500);
		expect(to).toEqual({ k: 1, x: -650, y: -650 });
	});

	it('puts it in the middle of what is clear', () => {
		const to = settle(floor, thing, { k: 1, x: 0, y: 0 }, 500, 500, { top: 0, bottom: 100 });
		expect(to.y).toBe(-700);
	});

	it('leaves a window that is looking at nothing but a thing too large for it', () => {
		// Three times life: the thing is 600 across in a window of 500.
		const at = { k: 3, x: -2400, y: -2500 };
		expect(settle(floor, thing, at, 500, 500)).toEqual(at);
	});

	it('moves a window that is looking past a thing too large for it, the least it can', () => {
		// Half a cell of margin either side of the thing is the furthest it shows.
		expect(settle(floor, thing, { k: 3, x: -2000, y: -2500 }, 500, 500).x).toBe(-(800 - 20) * 3);
		expect(settle(floor, thing, { k: 3, x: -3000, y: -2500 }, 500, 500).x).toBe(
			500 - (1000 + 20) * 3
		);
	});

	it('stops at the floor’s edge, for a thing by the edge', () => {
		const corner = { x: 0, y: 0, w: 200, h: 200 };
		expect(settle(floor, corner, { k: 1, x: -400, y: -400 }, 500, 500)).toEqual({
			k: 1,
			x: 0,
			y: 0
		});
	});
});

describe('scaled', () => {
	it('keeps the same point of the floor under a point of the window', () => {
		const at = { k: 1, x: 10, y: 20 };
		const to = scaled(at, 2, { x: 100, y: 100 });
		expect(to).toEqual({ k: 2, x: -80, y: -60 });
		// The point of the floor that was under (100, 100) still is.
		expect((100 - to.x) / to.k).toBe((100 - at.x) / at.k);
		expect((100 - to.y) / to.k).toBe((100 - at.y) / at.k);
	});
});

describe('middleOf', () => {
	it('is the middle of what is clear', () => {
		expect(middleOf(500, 400)).toEqual({ x: 250, y: 200 });
		expect(middleOf(500, 400, { top: 50, bottom: 150, right: 100 })).toEqual({ x: 200, y: 150 });
	});
});

describe('the things the window rests on', () => {
	const floor = inset({ x: 0, y: 0, w: FLOOR.cols * CELL, h: FLOOR.rows * CELL }, CELL / 2);
	const heart = boxOf(FLOOR.heart);
	const things: Thing[] = [
		{ id: 'centre', box: boxOf(FLOOR.centre) },
		...ROOMS.map((room) => ({ id: room.id as string, box: boxOf(room.cells) }))
	];
	const by = (id: string) => things.find((thing) => thing.id === id)!;
	const at = (x: number, y: number) => ({ x: x * CELL, y: y * CELL });

	it('finds the thing a point is on', () => {
		expect(nearestTo(things, at(25, 12)).id).toBe('map');
		expect(nearestTo(things, at(18, 11)).id).toBe('centre');
	});

	it('finds the nearest, for a point in a hall or off the floor', () => {
		// In the hall over the mark, nearer the mark than redth.at.
		expect(nearestTo(things, at(18, 7.4)).id).toBe('centre');
		expect(nearestTo(things, at(18, 6.4)).id).toBe('redthat');
		expect(nearestTo(things, at(-3, -3)).id).toBe('chat');
	});

	// A phone held upright, which sees the floor's whole height, and one on its side, which sees its whole width.
	type Window = [width: number, height: number, insets: Insets];
	const upright: Window = [390, 844, { top: 0, bottom: 76 }];
	const onSide: Window = [844, 390, { top: 56, bottom: 46 }];
	const beside = (id: string, window: Window) =>
		near(floor, heart, id === 'centre' ? heart : by(id).box, ...window);
	const rest = (from: Transform, window: Window) => resting(floor, things, from, ...window);

	it('rests on what is in the middle of the window', () => {
		for (const id of ['centre', 'feed', 'arcade', 'map', 'directory']) {
			const from = beside(id, upright);
			expect(rest(from, upright).thing.id).toBe(id);
			// It is there already.
			expect(rest(from, upright).to).toEqual(from);
		}
	});

	it('goes to the nearer thing from between two', () => {
		const mark = beside('centre', upright);
		const map = beside('map', upright);
		const part = (share: number) => ({ ...mark, x: mark.x + (map.x - mark.x) * share });
		expect(rest(part(0.3), upright)).toEqual({ thing: by('centre'), to: mark });
		expect(rest(part(0.7), upright)).toEqual({ thing: by('map'), to: map });
	});

	it('passes over a room that would not be in the middle, for one that is', () => {
		// redth.at is over the mark on an upright phone, in view and not in the middle.
		expect(rest(beside('redthat', upright), upright).thing.id).toBe('centre');
	});

	it('is not moved by a pull past the floor’s edge', () => {
		const mark = beside('centre', upright);
		expect(rest({ ...mark, y: mark.y + 200 }, upright)).toEqual({ thing: by('centre'), to: mark });
		const edge = beside('directory', upright);
		expect(rest({ ...edge, x: edge.x - 300 }, upright)).toEqual({
			thing: by('directory'),
			to: edge
		});
	});

	it('rests at the floor’s edge on a room the edge keeps out of the middle', () => {
		// On its side, a phone goes up and down the floor a little way: not far enough to put redth.at in the middle.
		const mark = beside('centre', onSide);
		const top = beside('redthat', onSide);
		const foot = beside('whiteboard', onSide);
		expect(rest(mark, onSide).thing.id).toBe('centre');
		expect(rest(top, onSide)).toEqual({ thing: by('redthat'), to: top });
		expect(rest(foot, onSide)).toEqual({ thing: by('whiteboard'), to: foot });
		// Most of the way there is enough, and a little way is not.
		const part = (share: number) => ({ ...mark, y: mark.y + (foot.y - mark.y) * share });
		expect(rest(part(0.85), onSide).thing.id).toBe('whiteboard');
		expect(rest(part(0.4), onSide)).toEqual({ thing: by('centre'), to: mark });
	});

	it('stays where it is across a room wider than the window', () => {
		// Twice life, the Chat room is 800 across in a window of 390: anywhere along it will do.
		const chat = by('chat').box;
		for (const along of [0.3, 0.5, 0.7]) {
			const at = { k: 2, x: 195 - (chat.x + chat.w * along) * 2, y: -40 };
			expect(rest(at, upright)).toEqual({ thing: by('chat'), to: at });
		}
	});

	it('goes from the mark to the room on each side of it', () => {
		const mark = by('centre');
		expect(beyond(things, mark, 1, 0)?.id).toBe('map');
		expect(beyond(things, mark, -1, 0)?.id).toBe('arcade');
		expect(beyond(things, mark, 0, -1)?.id).toBe('redthat');
		expect(beyond(things, mark, 0, 1)?.id).toBe('whiteboard');
	});

	it('goes nowhere from a room at the floor’s edge', () => {
		expect(beyond(things, by('directory'), 1, 0)).toBeNull();
		expect(beyond(things, by('chat'), 0, -1)).toBeNull();
	});

	it('reaches every room from the mark, and the mark from every room', () => {
		const ways = [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		];
		const reached = (from: string) => {
			const seen = new Set([from]);
			const queue = [from];
			while (queue.length) {
				const here = by(queue.shift()!);
				for (const [dx, dy] of ways) {
					const next = beyond(things, here, dx, dy);
					if (next && !seen.has(next.id)) {
						seen.add(next.id);
						queue.push(next.id);
					}
				}
			}
			return seen;
		};
		expect(reached('centre').size).toBe(things.length);
		for (const thing of things) expect(reached(thing.id).has('centre')).toBe(true);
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
