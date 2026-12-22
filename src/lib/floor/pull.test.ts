import { describe, expect, it } from 'vitest';
import { GAP, MARGIN, pullsFor, shareIn, TAG, tagOf, type Target } from './pull.ts';

const ID = { k: 1, x: 0, y: 0 };
const W = 400;
const H = 800;
const NONE = { top: 0, bottom: 0 };

const target = (id: string, x: number, y: number, w = 200, h = 160): Target => ({
	id,
	box: { x, y, w, h },
	w: 90,
	h: 30
});

describe('shareIn', () => {
	it('is how much of a box is inside another', () => {
		const clear = { left: 0, top: 0, right: 100, bottom: 100 };
		expect(shareIn({ x: 10, y: 10, w: 20, h: 20 }, clear)).toBe(1);
		expect(shareIn({ x: 90, y: 0, w: 20, h: 10 }, clear)).toBe(0.5);
		expect(shareIn({ x: 200, y: 0, w: 20, h: 10 }, clear)).toBe(0);
	});
});

describe('tagOf', () => {
	it('is on the tile’s top edge, at its right end', () => {
		const tag = tagOf({ x: 100, y: 200, w: 400, h: 160 });
		expect(tag.x + tag.w).toBe(500 - TAG.right);
		expect(tag.y + tag.h / 2).toBe(200);
	});
});

describe('pullsFor', () => {
	it('points at nothing that is in view', () => {
		expect(pullsFor([target('chat', 100, 300)], ID, W, H, NONE)).toEqual([]);
	});

	it('puts a chip just inside the edge the room is beyond, level with it and facing it', () => {
		const [pull] = pullsFor([target('map', 900, 320)], ID, W, H, NONE);
		expect(pull.side).toBe('right');
		expect(pull.x).toBeCloseTo(W - MARGIN - 45);
		expect(pull.y).toBeCloseTo(400);
		expect(pull.dx).toBeCloseTo(1);
		// The glow is on the edge itself, beside the chip.
		expect(pull.ex).toBeCloseTo(W);
		expect(pull.ey).toBeCloseTo(400);
	});

	it('takes the edge the room is furthest beyond, and goes as near it as that edge goes', () => {
		const [up] = pullsFor([target('forum', 100, -900)], ID, W, H, NONE);
		expect(up.side).toBe('top');
		expect(up.y).toBeCloseTo(MARGIN + 15);
		expect(up.x).toBeCloseTo(200);
		const [left] = pullsFor([target('chat', -900, 320)], ID, W, H, NONE);
		expect(left.side).toBe('left');
		// Off both ways: into the corner, pointing out past it.
		const [corner] = pullsFor([target('map', 900, -700)], ID, W, H, NONE);
		expect(corner.side).toBe('top');
		expect(corner.x).toBeCloseTo(W - MARGIN - 45);
		expect(corner.dx).toBeGreaterThan(0);
		expect(corner.dy).toBeLessThan(0);
	});

	it('points at a tag that is only partly in view', () => {
		// Most of the tile is in the window, but its tag, at its right end, runs off the edge.
		const tile = { x: 100, y: 300, w: 400, h: 160 };
		const [pull] = pullsFor([{ id: 'map', box: tagOf(tile), w: 90, h: 30 }], ID, W, H, NONE);
		expect(pull.side).toBe('right');
		// Level with the tag: where it would come in, dragged across.
		expect(pull.y).toBeCloseTo(300);
	});

	it('goes by the transform: a room off the window at one zoom is in view at another', () => {
		const map = target('map', 900, 320);
		expect(pullsFor([map], ID, W, H, NONE)).toHaveLength(1);
		expect(pullsFor([map], { k: 0.35, x: 0, y: 0 }, W, H, NONE)).toEqual([]);
	});

	it('keeps clear of what covers the window', () => {
		// The room is in the window, but under the dock and a sheet.
		const covered = { top: 56, bottom: 300 };
		const [pull] = pullsFor([target('polls', 100, 560)], ID, W, H, covered);
		expect(pull.side).toBe('bottom');
		expect(pull.y).toBeCloseTo(H - 300 - MARGIN - 15);
	});

	it('moves chips on one edge apart', () => {
		const pulls = pullsFor(
			[target('map', 900, 330), target('rainshare', 900, 340), target('arcade', 900, 350)],
			ID,
			W,
			H,
			NONE
		);
		const ys = pulls.map((p) => p.y).sort((a, b) => a - b);
		expect(pulls.every((p) => p.side === 'right')).toBe(true);
		expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(30 + GAP - 1e-9);
		expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(30 + GAP - 1e-9);
	});

	it('keeps chips moved apart inside the edge they are on', () => {
		// Twelve rooms the same way: moved apart they would run off the foot of the edge.
		const low = Array.from({ length: 12 }, (_, i) => target(`r${i}`, 900, 700 + i));
		const pulls = pullsFor(low, ID, W, H, NONE);
		expect(pulls.every((p) => p.side === 'right')).toBe(true);
		const ys = pulls.map((p) => p.y).sort((a, b) => a - b);
		expect(ys.at(-1)! + 15).toBeCloseTo(H - MARGIN);
		expect(ys[0] - 15).toBeGreaterThanOrEqual(MARGIN);
		for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeCloseTo(30 + GAP);
	});

	it('draws none in a window too small to stand a chip in', () => {
		expect(pullsFor([target('map', 900, 320)], ID, 80, 40, NONE)).toEqual([]);
	});
});
