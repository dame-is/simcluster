/**
 * How an album's photos are laid out on its page (src/routes/photos/+page.svelte):
 * in rows that run the width of the room, each photo whole, at its own
 * shape, and each row as tall as its photos need to fill it. Nothing is
 * cropped, as a photographer's own page would have it. Pure, so it can be
 * tested; the page measures the width and draws the rows.
 *
 * A row is filled photo by photo until it would be shorter than the height
 * aimed at, and then ends either with that photo or before it, whichever
 * leaves the row nearer that height. The last row is left at that height
 * rather than stretched to fill, unless the whole album fits in one row:
 * then it is shown as large as the width allows, up to `most`, so an album
 * of one or two photos fills the page.
 */

export type Row = {
	/** Its height, in pixels. */
	height: number;
	/** The photos in it, by their place in the album. */
	photos: number[];
	/** Whether it runs the full width; a last row that doesn't sits at its photos' own widths. */
	fills: boolean;
};

export type Fit = {
	/** The height a row aims at. */
	aim: number;
	/** The space between photos, across and down. */
	gap: number;
	/** The tallest a row may be. */
	most: number;
};

/** The heights to aim at for a gallery `width` pixels across: bigger on a wide page, never tiny on a phone. */
export function fitFor(width: number): Fit {
	const aim = Math.round(Math.min(340, Math.max(220, width * 0.3)));
	return { aim, gap: width < 520 ? 4 : 8, most: Math.round(aim * 1.8) };
}

/** A photo's shape, its width over its height, taken as 1, square, if that isn't a positive number. */
export const shapeOf = (ratio: number) => (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);

/** How tall `ratios` (width over height) must be to fill `width`, with `gap` between each. */
const heightFor = (ratios: number[], width: number, gap: number) =>
	(width - gap * (ratios.length - 1)) / ratios.reduce((sum, r) => sum + r, 0);

/**
 * The rows for photos of these shapes, each its width over its height, in
 * a gallery `width` pixels across. A shape that isn't a positive number is
 * taken as 1, square.
 */
export function rowsFor(ratios: number[], width: number, fit: Fit = fitFor(width)): Row[] {
	if (!(width > 0) || !ratios.length) return [];
	const shapes = ratios.map(shapeOf);
	const rows: Row[] = [];
	let row: number[] = [];
	const shapesOf = (photos: number[]) => photos.map((i) => shapes[i]);

	for (let i = 0; i < shapes.length; i++) {
		const tall = heightFor(shapesOf([...row, i]), width, fit.gap);
		if (tall > fit.aim) {
			row.push(i);
			continue;
		}
		// Adding this photo makes the row shorter than aimed at: end it with or without it.
		const without = row.length ? heightFor(shapesOf(row), width, fit.gap) : Infinity;
		if (Math.abs(without - fit.aim) < Math.abs(tall - fit.aim)) {
			rows.push(capped(row, without, fit.most));
			row = [i];
		} else {
			rows.push(capped([...row, i], tall, fit.most));
			row = [];
		}
	}

	if (row.length) {
		// One row for the whole album: as large as it will go. Otherwise the last row keeps to the aim.
		rows.push(
			capped(row, heightFor(shapesOf(row), width, fit.gap), rows.length ? fit.aim : fit.most)
		);
	}
	return rows;
}

/** A row `tall` pixels high to fill the width, kept to `most`: then it no longer fills. */
const capped = (photos: number[], tall: number, most: number): Row =>
	tall > most ? { height: most, photos, fills: false } : { height: tall, photos, fills: true };
