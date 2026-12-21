/**
 * Where a poem's tiles go: the order a poem is read in, its text, and how to
 * lay a poem hung on the wall out again at any size with the gaps the poet
 * left. Ported from Anisota (src/utils/poemLayout.js in atpota-to/anisota),
 * so a poem copied there is laid out the same way.
 *
 * Tile centres are kept as thousandths of the field. A tile's size is not
 * tied to the field, so the centres alone cannot give back the gaps: a poem
 * also keeps the box its tiles took up when it was hung, and the size of
 * their type against that box (PoemBoard). Records hold no fractions, so the
 * two ratios are kept multiplied up.
 */

import type { PoemBoard, PoemTile } from '#lib/data/types.ts';

export const BOARD_ASPECT_SCALE = 1000;
export const BOARD_FONT_SCALE = 100_000;

/** The field's units: thousandths of its width and of its height. */
export const FIELD = 1000;

/** The studio's field: its width over its height. */
export const FIELD_ASPECT = 4 / 3;

/**
 * How far apart, in thousandths of the field's height, two tiles can be
 * and still be read as one row: about half a tile's height in the studio.
 */
export const ROW = 35;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** A tile's place as the record keeps it: whole thousandths, inside the field. */
export const onField = (n: number) => clamp(Math.round(n), 0, FIELD);

/**
 * Tiles in reading order: in rows from the top, each row from the left. A
 * row is the tiles within ROW of the highest tile not yet read.
 */
export function readingOrder<T extends { x: number; y: number }>(tiles: readonly T[]): T[][] {
	const left = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x);
	const rows: T[][] = [];
	while (left.length) {
		const top = left[0].y;
		const row = left.filter((t) => t.y - top <= ROW);
		rows.push(row.sort((a, b) => a.x - b.x));
		for (const t of row) left.splice(left.indexOf(t), 1);
	}
	return rows;
}

/**
 * A poem's text: a line to each row, words with a space between them, and
 * an ending (ing, ed) joined to the word before it in its row.
 */
export function poemText(tiles: readonly Pick<PoemTile, 'word' | 'fragment' | 'x' | 'y'>[]) {
	return readingOrder(tiles)
		.map((row) =>
			row.reduce(
				(line, tile) =>
					tile.fragment && line ? line + tile.word : line ? `${line} ${tile.word}` : tile.word,
				''
			)
		)
		.join('\n');
}

/** The size of a placed tile, in pixels, measured on the page. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * The board a poem keeps, from its tiles' boxes on a field `width` by
 * `height` pixels, with type `fontPx` high. Null when there is nothing to
 * measure.
 */
export function measureBoard(
	boxes: readonly Box[],
	width: number,
	height: number,
	fontPx: number
): PoemBoard | null {
	if (!boxes.length || width <= 0 || height <= 0 || fontPx <= 0) return null;
	const minX = Math.max(0, Math.min(...boxes.map((b) => b.x)));
	const minY = Math.max(0, Math.min(...boxes.map((b) => b.y)));
	const maxX = Math.min(width, Math.max(...boxes.map((b) => b.x + b.w)));
	const maxY = Math.min(height, Math.max(...boxes.map((b) => b.y + b.h)));
	const w = maxX - minX;
	const h = maxY - minY;
	if (w <= 0 || h <= 0) return null;
	const bx = onField((minX / width) * FIELD);
	const by = onField((minY / height) * FIELD);
	return {
		aspect: Math.max(1, Math.round((w / h) * BOARD_ASPECT_SCALE)),
		font: Math.max(1, Math.round((fontPx / w) * BOARD_FONT_SCALE)),
		bx,
		by,
		bw: clamp(Math.round((w / width) * FIELD), 1, FIELD - bx),
		bh: clamp(Math.round((h / height) * FIELD), 1, FIELD - by)
	};
}

/** A tile as the wall lays it out: its centre as a percentage of the frame. */
export type LaidTile = PoemTile & { left: number; top: number };

export type Laid = {
	/** The frame's width over its height. */
	aspect: number;
	/** The tiles' type size, as a percentage of the frame's width (cqw). */
	font: number;
	tiles: LaidTile[];
};

/**
 * A poem laid out in a frame: its board fitted inside, centred and not
 * stretched, with `pad` of the frame left round it. The frame takes the
 * board's shape, held between `minAspect` and `maxAspect` so that a poem is
 * never a thin strip. A poem with no board (one from another app) is laid
 * out from its tiles alone, with its type a guess.
 */
export function layOut(
	tiles: readonly PoemTile[],
	board: PoemBoard | null,
	{ pad = 0.08, minAspect = 0.75, maxAspect = 2.2 } = {}
): Laid | null {
	if (!tiles.length) return null;
	const b = board ?? guessBoard(tiles);
	const aspect = b.aspect / BOARD_ASPECT_SCALE;
	const font = b.font / BOARD_FONT_SCALE;
	if (!(aspect > 0 && font > 0 && b.bw > 0 && b.bh > 0)) return null;
	const frame = clamp(aspect, minAspect, maxAspect);
	const avail = 1 - 2 * pad;
	const [contentW, contentH] =
		aspect >= frame ? [avail, (avail * frame) / aspect] : [(avail * aspect) / frame, avail];
	const left0 = (1 - contentW) / 2;
	const top0 = (1 - contentH) / 2;
	return {
		aspect: frame,
		font: font * contentW * 100,
		tiles: tiles.map((t) => ({
			...t,
			left: (left0 + ((t.x - b.bx) / b.bw) * contentW) * 100,
			top: (top0 + ((t.y - b.by) / b.bh) * contentH) * 100
		}))
	};
}

/**
 * A board for tiles that came without one: the box round their centres,
 * with half a tile's room each side, on a field of the studio's shape, and
 * type an eighteenth of its width.
 */
function guessBoard(tiles: readonly PoemTile[]): PoemBoard {
	const xs = tiles.map((t) => t.x);
	const ys = tiles.map((t) => t.y);
	const bx = clamp(Math.min(...xs) - 60, 0, FIELD - 1);
	const by = clamp(Math.min(...ys) - 30, 0, FIELD - 1);
	const bw = clamp(Math.max(...xs) + 60 - bx, 1, FIELD - bx);
	const bh = clamp(Math.max(...ys) + 30 - by, 1, FIELD - by);
	return {
		aspect: Math.max(1, Math.round((bw / bh) * FIELD_ASPECT * BOARD_ASPECT_SCALE)),
		font: Math.round((1 / 18) * BOARD_FONT_SCALE),
		bx,
		by,
		bw,
		bh
	};
}
