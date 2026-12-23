/**
 * Where a picture starts from when the viewer opens out of its place on the
 * page, and where it goes back to (./Viewer.svelte): the move that puts the
 * picture, standing at full size, over the box it is shown in on the page.
 * Pure, so it can be tested.
 */

/** A box on the screen, in pixels. */
export type Box = { left: number; top: number; width: number; height: number };

/** The largest box of `shape` (width over height) that fits in `box`, in its middle. */
export function fitIn(box: Box, shape: number): Box {
	if (!(shape > 0) || !Number.isFinite(shape)) return box;
	const width = Math.min(box.width, box.height * shape);
	const height = width / shape;
	return {
		left: box.left + (box.width - width) / 2,
		top: box.top + (box.height - height) / 2,
		width,
		height
	};
}

/**
 * The transform that puts something standing at `to` over `from`: moved so
 * their middles meet, made as wide, and turned by `tilt` degrees, as a print
 * in a pile is. For an element turned and scaled about its middle. Null when
 * either box has no size, so there is nowhere to fly from or to.
 */
export function flightFrom(from: Box, to: Box, tilt = 0): string | null {
	if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return null;
	const across = from.left + from.width / 2 - (to.left + to.width / 2);
	const down = from.top + from.height / 2 - (to.top + to.height / 2);
	const scale = from.width / to.width;
	const turn = Number.isFinite(tilt) && tilt ? ` rotate(${round(tilt)}deg)` : '';
	return `translate(${round(across)}px, ${round(down)}px)${turn} scale(${round(scale)})`;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
