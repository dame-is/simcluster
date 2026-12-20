/**
 * Home's floor, drawn for a share card: every room where src/lib/rooms.ts
 * puts it, at any size. With one room lit it says where that room is, the
 * way the small map on an account's card says where the account is.
 */

import { FLOOR, ROOMS, subroomsOf, type Cells, type RoomId, type SubroomId } from '#lib/rooms.ts';
import { SITE_NAME } from '#lib/site.ts';
import { box, disc, mark, markInks, n } from './draw.ts';
import { mix, over, roomInks, share, type Inks } from './inks.ts';
import { fit, write } from './type.ts';

export type Plan = {
	/** Where the floor's own top left corner goes, and how big a cell is. */
	x: number;
	y: number;
	cell: number;
	set: Inks;
	/**
	 * The room to light, or the mark's square. With one lit, it alone wears
	 * its ink and the rest are drawn pale. Left out, every room wears its tint
	 * as on Home.
	 */
	lit?: RoomId | 'centre';
	/** A room inside the lit one to light instead of the whole of it. */
	sub?: SubroomId;
	/** Whether the rooms that are not lit are drawn pale, so the lit one is all there is to look at. */
	pale?: boolean;
	/** Whether the lit one has a ring round it, as whatever is picked on Home has. */
	ring?: boolean;
	/** Whether the rooms' names are written on them. */
	names?: boolean;
	/** The mark's square taken this many cells taller each way, into the halls, so the site's name can be read. */
	grow?: number;
};

/** How big the floor is at a cell size. */
export const planSize = (cell: number) => ({ w: FLOOR.cols * cell, h: FLOOR.rows * cell });

export function plan(o: Plan): string {
	const { set, cell } = o;
	const paper = set['bg-elevated'];
	const at = (c: Cells) => ({
		x: o.x + c.x * cell,
		y: o.y + c.y * cell,
		w: c.w * cell,
		h: c.h * cell
	});
	const line = Math.max(1.25, cell * 0.04);
	const r = Math.max(2, cell * 0.1);
	const one = o.lit !== undefined && o.pale !== false;
	let out = '';
	let ring = '';
	// The ring Home draws round whatever is picked: the text's colour, a little way off.
	const picked = (b: { x: number; y: number; w: number; h: number }, round: number) =>
		box(b.x - 6, b.y - 6, b.w + 12, b.h + 12, {
			stroke: set['text-primary'],
			line: 3,
			r: round + 5
		});

	for (const room of ROOMS) {
		const b = at(room.cells);
		const ink = set[`room-${room.id}`];
		const tint = roomInks(set, ink, set[`on-room-${room.id}`]);
		const lit = o.lit === room.id;
		const whole = lit && !o.sub;
		// Lit: the room in its own ink. Pale: only enough of its ink to say a room is there.
		const fill = whole ? ink : one && !lit ? mix(ink, 5, paper) : tint.tile;
		const edge = whole ? ink : one && !lit ? mix(ink, 26, set['bg-primary']) : tint.edge;
		out += box(b.x, b.y, b.w, b.h, { fill, stroke: edge, line: lit ? line * 1.4 : line, r });
		if (whole && o.ring) ring += picked(b, r);

		if (o.names) {
			const size = Math.min(cell * 0.75, b.w * 0.115);
			out += write(room.name, {
				x: b.x + cell * 0.35,
				y: b.y + cell * 0.3 + size * 0.82,
				face: 'display',
				size,
				fill: whole ? tint.on : one && !lit ? mix(tint.name, 40, paper) : tint.name
			});
		}

		// The rooms inside it are doors in its middle, side by side.
		const inner = subroomsOf(room.id);
		if (inner.length && cell >= 12) {
			const pad = cell * 0.3;
			const gap = cell * 0.15;
			const top = b.y + (o.names ? cell * 1.65 : cell * 1.2);
			const high = b.h - (top - b.y) - cell * (o.names ? 1.25 : 0.8);
			const wide = (b.w - 2 * pad - gap * (inner.length - 1)) / inner.length;
			inner.forEach((sub, i) => {
				const dx = b.x + pad + i * (wide + gap);
				const subInk = set[`data-${sub.ink}`];
				const on = o.sub === sub.id;
				const faint = one && !lit;
				// In a room that is lit whole, its doors are drawn in what is written on its ink.
				out += box(dx, top, wide, high, {
					fill: on ? subInk : whole ? mix(tint.on, 12, ink) : faint ? mix(subInk, 4, paper) : paper,
					stroke: on
						? subInk
						: whole
							? mix(tint.on, 50, ink)
							: mix(subInk, faint ? 22 : 55, set['bg-primary']),
					line: on ? line * 1.4 : line,
					r: r * 0.75
				});
				if (on && o.ring) ring += picked({ x: dx, y: top, w: wide, h: high }, r * 0.75);
				if (!on) {
					out += disc(dx + cell * 0.32, top + high / 2, Math.max(1.5, cell * 0.11), {
						fill: whole ? tint.on : faint ? mix(subInk, 35, paper) : subInk
					});
				}
				if (o.names && cell >= 24) {
					const size = fit(sub.name, 'bold', cell * 0.36, wide - cell * 0.75);
					out += write(sub.name, {
						x: dx + cell * 0.55,
						y: top + high / 2 + size * 0.35,
						face: 'bold',
						size,
						fill: on
							? set[`on-data-${sub.ink}`]
							: whole
								? tint.on
								: mix(subInk, share(set['name-mix']), set['text-primary'])
					});
				}
			});
		}
	}

	// The square in the middle, where the mark stands.
	const grow = o.grow ?? 0;
	const c = at({
		x: FLOOR.centre.x,
		y: FLOOR.centre.y - grow,
		w: FLOOR.centre.w,
		h: FLOOR.centre.h + 2 * grow
	});
	const here = o.lit === 'centre';
	const dim = one && !here;
	if (here && o.ring) ring += picked(c, r);
	out += box(c.x, c.y, c.w, c.h, {
		fill: paper,
		stroke: over(set[dim ? 'border-medium' : 'border-strong'], paper),
		line: here ? line * 1.4 : line,
		r
	});
	const named = o.names && cell >= 20;
	const size = c.w * (named ? 0.56 : 0.62);
	const nameSize = named ? fit(SITE_NAME, 'display', c.w * 0.125, c.w * 0.84) : 0;
	const top = c.y + (c.h - size - (named ? nameSize * 1.25 : 0)) / 2;
	out += `<g${dim ? ' opacity="0.45"' : ''}>${mark(c.x + (c.w - size) / 2, top, size, markInks(set))}</g>`;
	if (named) {
		out += write(SITE_NAME, {
			x: c.x + c.w / 2,
			y: top + size + nameSize * 1.05,
			face: 'display',
			size: nameSize,
			fill: set['text-primary'],
			anchor: 'middle'
		});
	}
	return `<g data-plan="${n(cell)}">${out}${ring}</g>`;
}

/**
 * The floor in outline, for a card whose ground is a colour: every room a
 * box in one line, and the lit one filled. `soft` fills the rest.
 */
export function outlinePlan(o: {
	x: number;
	y: number;
	cell: number;
	line: string;
	soft: string;
	fill: string;
	lit?: RoomId | 'centre';
}): string {
	const r = Math.max(1, o.cell * 0.14);
	const width = Math.max(1.5, o.cell * 0.16);
	const draw = (c: Cells, lit: boolean) =>
		box(o.x + c.x * o.cell, o.y + c.y * o.cell, c.w * o.cell, c.h * o.cell, {
			fill: lit ? o.fill : o.soft,
			stroke: lit ? o.fill : o.line,
			line: width,
			r
		});
	return (
		ROOMS.map((room) => draw(room.cells, o.lit === room.id)).join('') +
		draw(FLOOR.centre, o.lit === 'centre')
	);
}
