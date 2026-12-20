/**
 * Home's floor, drawn for a share card: every room where src/lib/rooms.ts
 * puts it, in its tint, round the site's mark. It is the floor as someone
 * who has not signed in sees it, which is who a share card is shown to: the
 * rooms for members are hatched (src/lib/floor/RoomTile.svelte).
 */

import { FLOOR, OPEN_ROOMS, ROOMS, subroomsOf, type Cells } from '#lib/rooms.ts';
import { box, disc, hatch, mark, markInks } from './draw.ts';
import { mix, over, roomInks, type Inks } from './inks.ts';
import { capHeight, fit, write } from './type.ts';

export type Plan = {
	/** Where the floor's own top left corner goes, and how big a cell is. */
	x: number;
	y: number;
	cell: number;
	set: Inks;
	/** Whether each room's name is written on it, as on Home. */
	names?: boolean;
};

/** The floor without the clear cell round its edge: the box the rooms themselves fill. */
export const PLAN_ROOMS: Cells = { x: 1, y: 1, w: FLOOR.cols - 2, h: FLOOR.rows - 2 };

export function plan(o: Plan): string {
	const { set, cell } = o;
	const paper = set['bg-elevated'];
	const at = (c: Cells) => ({
		x: o.x + c.x * cell,
		y: o.y + c.y * cell,
		w: c.w * cell,
		h: c.h * cell
	});
	const line = Math.max(1.25, cell * 0.05);
	const r = Math.max(2, cell * 0.1);
	let out = '';

	for (const room of ROOMS) {
		const b = at(room.cells);
		const ink = set[`room-${room.id}`];
		const tint = roomInks(set, ink, set[`on-room-${room.id}`]);
		out += box(b.x, b.y, b.w, b.h, { fill: tint.tile, r });
		if (!OPEN_ROOMS.has(room.id)) {
			out += hatch(b.x, b.y, b.w, b.h, r, mix(ink, 14, tint.tile), cell * 0.36, cell * 0.05);
		}
		out += box(b.x, b.y, b.w, b.h, { stroke: tint.edge, line, r });

		if (o.names) {
			// One size for every name, as on Home, and smaller only where a name would not fit its room.
			const inset = cell * 0.36;
			const size = fit(room.name, 'display', cell * 0.68, b.w - 2 * inset);
			out += write(room.name, {
				x: b.x + inset,
				y: b.y + cell * 0.34 + capHeight('display', size),
				face: 'display',
				size,
				fill: tint.name
			});
		}

		// The rooms inside it are doors, side by side under its name.
		const inner = subroomsOf(room.id);
		if (inner.length) {
			const pad = cell * 0.3;
			const gap = cell * 0.15;
			const top = b.y + (o.names ? cell * 1.5 : cell * 1.2);
			const high = b.h - (top - b.y) - cell * 0.8;
			const wide = (b.w - 2 * pad - gap * (inner.length - 1)) / inner.length;
			inner.forEach((sub, i) => {
				const dx = b.x + pad + i * (wide + gap);
				const subInk = set[`data-${sub.ink}`];
				out +=
					box(dx, top, wide, high, {
						fill: paper,
						stroke: mix(subInk, 55, set['bg-primary']),
						line,
						r: r * 0.75
					}) + disc(dx + cell * 0.36, top + high / 2, Math.max(1.5, cell * 0.12), { fill: subInk });
			});
		}
	}

	// The square in the middle, where the mark stands.
	const c = at(FLOOR.centre);
	const size = c.w * 0.66;
	out +=
		box(c.x, c.y, c.w, c.h, { fill: paper, stroke: over(set['border-strong'], paper), line, r }) +
		mark(c.x + (c.w - size) / 2, c.y + (c.h - size) / 2, size, markInks(set));
	return out;
}
