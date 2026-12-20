import { describe, expect, it } from 'vitest';
import { CELL, ROOMS } from '#lib/rooms.ts';
import { hasView, SKETCHES, type Shape } from './views.ts';

/** The lowest point a shape reaches, and whether all its numbers are numbers. */
const bottomOf = (shape: Shape) =>
	shape.kind === 'rect' ? shape.y + shape.h : shape.kind === 'circle' ? shape.cy + shape.r : 0;

const finite = (shape: Shape) =>
	Object.values(shape).every((value) => typeof value !== 'number' || Number.isFinite(value));

describe('hasView', () => {
	it('gives every room a glimpse but Landmarks, whose tile has its doors instead', () => {
		const without = ROOMS.filter((room) => !hasView(room.id)).map((room) => room.id);
		expect(without).toEqual(['landmarks']);
	});
});

describe('SKETCHES', () => {
	// Every tile's size on the floor, and a pane a little smaller than each.
	const sizes = ROOMS.map((room) => ({ w: room.cells.w * CELL - 28, h: room.cells.h * CELL - 60 }));

	for (const [id, sketch] of Object.entries(SKETCHES)) {
		it(`draws ${id} to the foot of any pane, with nothing that is not a number`, () => {
			for (const size of sizes) {
				const shapes = sketch(size);
				expect(shapes.length).toBeGreaterThan(0);
				expect(shapes.every(finite)).toBe(true);
				// It fills the pane: something reaches its last fifth, so a tall tile is not left half empty.
				expect(Math.max(...shapes.map(bottomOf))).toBeGreaterThan(size.h * 0.8);
			}
		});

		it(`draws ${id} the same every time`, () => {
			expect(sketch({ w: 300, h: 200 })).toEqual(sketch({ w: 300, h: 200 }));
		});
	}
});
