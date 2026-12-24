import { describe, expect, it } from 'vitest';
import type { Drawing, Note, Stroke } from '#lib/data/types.ts';
import {
	batchFull,
	BOARD,
	clampView,
	clipRuns,
	contentBox,
	drawingAt,
	frameBox,
	keepLine,
	MAX_PAIRS,
	MAX_ZOOM,
	minZoom,
	NOTE,
	noteFont,
	openingView,
	pathData,
	placeNote,
	simplify,
	toBoard,
	zoomAround,
	type Pt
} from './board.ts';

const pts = (...xy: number[]): Pt[] =>
	Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[i * 2], y: xy[i * 2 + 1] }));

const author = { id: 'did:plc:ada', name: 'Ada' };
const drawing = (...strokes: Stroke[]): Drawing => ({ id: 'd', by: author, at: 0, strokes });
const marker = (points: number[], width = 8): Stroke => ({
	tool: 'marker',
	color: 'ink',
	width,
	points
});

describe('drawingAt', () => {
	const by = (id: string, ...strokes: Stroke[]): Drawing => ({ ...drawing(...strokes), id });
	const eraser = (points: number[], width = 24): Stroke => ({
		...marker(points, width),
		tool: 'eraser'
	});
	const across = by('across', marker([0, 100, 200, 100]));

	it('finds the ink at a point, with some slack for a thin line and a finger', () => {
		expect(drawingAt([across], { x: 90, y: 103 })?.id).toBe('across');
		expect(drawingAt([across], { x: 90, y: 110 })).toBeNull();
		expect(drawingAt([across], { x: 90, y: 110 }, 8)?.id).toBe('across');
		expect(drawingAt([across], { x: 260, y: 100 }, 8)).toBeNull();
		expect(drawingAt([by('dot', marker([50, 50]))], { x: 52, y: 51 })?.id).toBe('dot');
		expect(drawingAt([], { x: 0, y: 0 })).toBeNull();
	});

	it('gives the drawing on top where two cross', () => {
		const down = by('down', marker([100, 0, 100, 200]));
		expect(drawingAt([across, down], { x: 100, y: 100 })?.id).toBe('down');
		expect(drawingAt([down, across], { x: 100, y: 100 })?.id).toBe('across');
	});

	it('finds nothing where the ink has been rubbed out, but does where more was drawn after', () => {
		const rubbed = by('rubbed', eraser([80, 100, 120, 100]));
		const again = by('again', marker([100, 90, 100, 110]));
		expect(drawingAt([across, rubbed], { x: 100, y: 100 })).toBeNull();
		expect(drawingAt([across, rubbed], { x: 20, y: 100 })?.id).toBe('across');
		expect(drawingAt([rubbed, across], { x: 100, y: 100 })?.id).toBe('across');
		expect(drawingAt([across, rubbed, again], { x: 100, y: 100 })?.id).toBe('again');
	});
});

describe('clipRuns', () => {
	it('keeps a line that stays on the board as it is', () => {
		const line = pts(10, 10, 20, 20, 30, 10);
		expect(clipRuns(line)).toEqual([line]);
	});

	it('ends a line where it goes off the edge, and starts it again where it comes back', () => {
		const runs = clipRuns(pts(10, 50, -10, 50, -10, 80, 10, 80), 100, 100);
		expect(runs).toEqual([pts(10, 50, 0, 50), pts(0, 80, 10, 80)]);
	});

	it('keeps the part of a segment that crosses the board with both ends off it', () => {
		expect(clipRuns(pts(-10, 50, 110, 50), 100, 100)).toEqual([pts(0, 50, 100, 50)]);
	});

	it('keeps nothing of a line wholly off the board', () => {
		expect(clipRuns(pts(-10, -10, -20, -30), 100, 100)).toEqual([]);
		expect(clipRuns(pts(-5, 5), 100, 100)).toEqual([]);
	});
});

describe('simplify', () => {
	it('takes a straight line down to its ends', () => {
		expect(simplify(pts(0, 0, 1, 1, 2, 2, 3, 3, 4, 4), 0.5)).toEqual(pts(0, 0, 4, 4));
	});

	it('keeps a corner, and points within the tolerance go', () => {
		expect(simplify(pts(0, 0, 5, 0.2, 10, 0, 10, 10), 0.5)).toEqual(pts(0, 0, 10, 0, 10, 10));
	});
});

describe('keepLine', () => {
	it('keeps whole units, once each', () => {
		expect(keepLine(pts(10.2, 10.4, 10.4, 10.2, 20.6, 20.4), 0.1)).toEqual([[10, 10, 21, 20]]);
	});

	it('keeps a tap as a dot', () => {
		expect(keepLine(pts(50, 50), 0.5)).toEqual([[50, 50]]);
		expect(keepLine(pts(50, 50, 50.2, 50.1), 0.5)).toEqual([[50, 50]]);
	});

	it('cuts a long line into pieces that meet end to end', () => {
		// A zigzag, so that simplifying keeps every point.
		const long = Array.from({ length: MAX_PAIRS * 2 + 10 }, (_, i) => ({ x: i, y: i % 2 ? 9 : 0 }));
		const pieces = keepLine(long, 0.5);
		expect(pieces).toHaveLength(3);
		for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(MAX_PAIRS * 2);
		for (let i = 1; i < pieces.length; i++)
			expect(pieces[i].slice(0, 2)).toEqual(pieces[i - 1].slice(-2));
		expect(pieces.reduce((n, p) => n + p.length / 2, 0)).toBe(long.length + pieces.length - 1);
	});

	it('keeps only what is on the board', () => {
		const pieces = keepLine(pts(-50, 20, 50, 20), 0.5);
		expect(pieces).toEqual([[0, 20, 50, 20]]);
		expect(keepLine(pts(BOARD.w + 10, 5, BOARD.w + 20, 5), 0.5)).toEqual([]);
	});
});

describe('pathData', () => {
	it('draws a dot with no path, a pair as a line, and more as curves', () => {
		expect(pathData([5, 5])).toBe('');
		expect(pathData([0, 0, 10, 0])).toBe('M0 0L10 0');
		expect(pathData([0, 0, 10, 0, 10, 10])).toBe('M0 0Q10 0 10 5L10 10');
	});
});

describe('contentBox', () => {
	it('is nothing on an empty board, and leaves erasers out', () => {
		expect(contentBox([], [])).toBeNull();
		expect(
			contentBox([drawing({ tool: 'eraser', color: 'ink', width: 60, points: [0, 0] })], [])
		).toBeNull();
	});

	it('takes in every marker line, with its width, and every note', () => {
		const note: Note = {
			id: 'n',
			by: author,
			text: 'hi',
			x: 1000,
			y: 1000,
			color: 'data-1',
			at: 0,
			moved: 0
		};
		expect(contentBox([drawing(marker([100, 200, 300, 400], 10))], [note])).toEqual({
			x: 95,
			y: 195,
			w: 1000 + NOTE - 95,
			h: 1000 + NOTE - 195
		});
	});
});

describe('notes', () => {
	it('stay wholly on the board, in whole units', () => {
		expect(placeNote(-20, 10.6)).toEqual({ x: 0, y: 11 });
		expect(placeNote(BOARD.w, BOARD.h)).toEqual({ x: BOARD.w - NOTE, y: BOARD.h - NOTE });
	});

	it('get smaller writing the more is on them', () => {
		const sizes = ['Hi', 'A note of a few more words than that, perhaps', 'x'.repeat(190)].map(
			noteFont
		);
		expect(sizes[0]).toBeGreaterThan(sizes[1]);
		expect(sizes[1]).toBeGreaterThan(sizes[2]);
		expect(noteFont('a\nb\nc\nd')).toBeLessThan(noteFont('abcd'));
	});
});

describe('batchFull', () => {
	it('sends strokes once there are many, or many points in them', () => {
		expect(batchFull([marker([1, 1])])).toBe(false);
		expect(batchFull(Array(64).fill(marker([1, 1])))).toBe(true);
		expect(batchFull([marker(Array(6000).fill(1))])).toBe(true);
	});
});

describe('the view', () => {
	const W = 1000;
	const H = 600;

	it('goes no further out than the whole board, and no further in than the most', () => {
		expect(clampView({ x: 0, y: 0, k: 0.001 }, W, H).k).toBe(minZoom(W, H));
		expect(clampView({ x: 0, y: 0, k: 99 }, W, H).k).toBe(MAX_ZOOM);
		expect(BOARD.w * minZoom(W, H)).toBeLessThanOrEqual(W);
		expect(BOARD.h * minZoom(W, H)).toBeLessThanOrEqual(H);
	});

	it('never lets the board go more than half out of the window', () => {
		const far = clampView({ x: 5000, y: -99_999, k: 1 }, W, H);
		expect(far.x).toBe(W / 2);
		expect(far.y).toBe(H / 2 - BOARD.h);
	});

	it('zooms round a point, which stays where it was', () => {
		const view = { x: -200, y: -100, k: 1 };
		const before = toBoard(view, 300, 200);
		const after = zoomAround(view, 2, 300, 200, W, H);
		expect(after.k).toBe(2);
		expect(toBoard(after, 300, 200)).toEqual(before);
	});

	it('frames a rectangle in the middle, no closer than asked', () => {
		const view = frameBox({ x: 1000, y: 1000, w: 100, h: 100 }, W, H, 0, 1);
		expect(view.k).toBe(1);
		expect(toBoard(view, W / 2, H / 2)).toEqual({ x: 1050, y: 1050 });
	});

	it('opens on the middle of an empty board at full size', () => {
		const view = openingView([], [], W, H);
		expect(view.k).toBe(1);
		expect(toBoard(view, W / 2, H / 2)).toEqual({ x: BOARD.w / 2, y: BOARD.h / 2 });
	});

	it('opens on whatever is on the board', () => {
		const view = openingView([drawing(marker([4000, 3000, 4100, 3100]))], [], W, H);
		const middle = toBoard(view, W / 2, H / 2);
		expect(middle.x).toBeCloseTo(4050);
		expect(middle.y).toBeCloseTo(3050);
	});
});
