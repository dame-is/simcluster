/**
 * Laying strokes on a canvas. Ink is drawn in the order it was put down,
 * and an eraser's stroke takes ink away where it passes (the canvas's
 * `destination-out`), so it rubs out what came before it and not what came
 * after. The ink has a canvas of its own, over the board's, so an eraser
 * never takes the board away with it.
 *
 * Every function here expects the canvas already transformed to board
 * units (src/lib/board/Board.svelte sets it from the view).
 */

import type { Ink, Stroke } from '#lib/data/types.ts';
import { BOARD, boundsOf, pathData, type Box, type Pt } from './board.ts';

/** The colour each ink is in the palette the page is wearing, read from its tokens. */
export type Colors = Record<Ink, string>;

type Shape = { path: Path2D | null; box: Box };

/**
 * Each kept stroke's path and extent, made once. A stroke read from the
 * rooms keeps the same points from one rebuild of the rooms to the next
 * (src/lib/atproto/records.ts), so they can be kept by those points.
 */
const SHAPES = new WeakMap<readonly number[], Shape>();

function shapeOf(points: readonly number[]): Shape {
	let shape = SHAPES.get(points);
	if (!shape) {
		const d = pathData(points);
		shape = { path: d ? new Path2D(d) : null, box: boundsOf(points) };
		SHAPES.set(points, shape);
	}
	return shape;
}

type Pen = Pick<Stroke, 'tool' | 'color' | 'width'>;

function take(ctx: CanvasRenderingContext2D, pen: Pen, colors: Colors) {
	ctx.globalCompositeOperation = pen.tool === 'eraser' ? 'destination-out' : 'source-over';
	const color = pen.tool === 'eraser' ? '#000' : colors[pen.color];
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = pen.width;
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
}

function dot(ctx: CanvasRenderingContext2D, at: Pt, width: number) {
	ctx.beginPath();
	ctx.arc(at.x, at.y, width / 2, 0, Math.PI * 2);
	ctx.fill();
}

/** Keep what follows on the board: nothing is drawn past its edge. */
export function clipToBoard(ctx: CanvasRenderingContext2D) {
	ctx.beginPath();
	ctx.rect(0, 0, BOARD.w, BOARD.h);
	ctx.clip();
}

/** Lay kept strokes down in order, leaving out any wholly outside `seen` (in board units). */
export function paintStrokes(
	ctx: CanvasRenderingContext2D,
	strokes: Iterable<Stroke>,
	colors: Colors,
	seen: Box
) {
	for (const stroke of strokes) {
		const { path, box } = shapeOf(stroke.points);
		const r = stroke.width / 2;
		if (
			box.x - r > seen.x + seen.w ||
			box.x + box.w + r < seen.x ||
			box.y - r > seen.y + seen.h ||
			box.y + box.h + r < seen.y
		)
			continue;
		take(ctx, stroke, colors);
		if (path) ctx.stroke(path);
		else dot(ctx, { x: stroke.points[0], y: stroke.points[1] }, stroke.width);
	}
}

/** The stroke being drawn, whole: straight from point to point, as it was laid down while drawing. */
export function paintLive(
	ctx: CanvasRenderingContext2D,
	pen: Pen,
	points: readonly Pt[],
	colors: Colors
) {
	if (!points.length) return;
	take(ctx, pen, colors);
	if (points.length === 1) return dot(ctx, points[0], pen.width);
	ctx.beginPath();
	ctx.moveTo(points[0].x, points[0].y);
	for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
	ctx.stroke();
}

/** The next piece of the stroke being drawn, laid straight over what is there; a lone point is a dot. */
export function paintStep(
	ctx: CanvasRenderingContext2D,
	pen: Pen,
	from: Pt | null,
	to: Pt,
	colors: Colors
) {
	take(ctx, pen, colors);
	if (!from) return dot(ctx, to, pen.width);
	ctx.beginPath();
	ctx.moveTo(from.x, from.y);
	ctx.lineTo(to.x, to.y);
	ctx.stroke();
}
