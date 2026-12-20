/**
 * Floor: Home, with the page's room picked. The whole floor is the card,
 * the room is in its ink with the ring Home draws round what is picked,
 * and a sheet beside it says what the room is, as the card beside a picked
 * room does on Home (src/lib/floor/Inspector.svelte). Home's own card is
 * the floor with nothing picked, and an account's has the map in the
 * floor's place, with the account's place ringed.
 */

import { FLOOR, ROOMS, SUBROOMS, type Cells, type SubroomId } from '#lib/rooms.ts';
import { SITE_NAME } from '#lib/site.ts';
import type { Card } from '../cards.ts';
import { box, card as sheet, grid, H, mark, markInks, place, raised, rule, W } from '../draw.ts';
import { mix, over, roomInks, type Inks } from '../inks.ts';
import {
	factsOf,
	headline,
	label,
	lockup,
	passage,
	pathBadges,
	standing,
	tierSign
} from '../parts.ts';
import { plan, planSize } from '../plan.ts';
import { mapScene, tone } from '../scenes.ts';
import { write } from '../type.ts';

type Box = { x: number; y: number; w: number; h: number };

/** How much of two boxes is shared. */
const shared = (a: Box, b: Box) =>
	Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
	Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Where the sheet goes: to one side of the card, at the top, the middle or
 * the bottom, wherever it covers least of what is picked and sits nearest
 * the middle.
 */
function beside(picked: Box, w: number, h: number): Box {
	const clear = { x: picked.x - 22, y: picked.y - 22, w: picked.w + 44, h: picked.h + 44 };
	const middle = picked.x + picked.w / 2;
	let best: Box | undefined;
	let least = Infinity;
	for (const x of [W - 40 - w, 40]) {
		for (const y of [(H - h) / 2, 36, H - 36 - h]) {
			const at = { x, y, w, h };
			// Covering the room counts most, then being on its own side, then being off the middle.
			const cost =
				shared(at, clear) * 10 +
				(x + w / 2 < W / 2 === middle < W / 2 ? 4000 : 0) +
				Math.abs(y - (H - h) / 2);
			if (cost < least) {
				least = cost;
				best = at;
			}
		}
	}
	return best!;
}

export function floor(card: Card, set: Inks): string {
	const ground = set['bg-primary'];
	const paper = set['bg-elevated'];
	const text = set['text-primary'];
	let out = grid(set, ground, { x: 0, y: 0, w: W, h: H }, 30, { every: 5 });

	if (card.scene === 'home') {
		// The whole floor with nothing picked, and the mark and the site's name beside it.
		const cell = 20;
		const size = planSize(cell);
		const x = W - 50 - size.w;
		const left = 56;
		const wide = x - left - 36;
		out += plan({ x, y: (H - size.h) / 2, cell, set, names: true });
		out += mark(left - 6, 128, 150, markInks(set));
		const name = headline(SITE_NAME, {
			x: left,
			y: 310,
			max: wide,
			size: 60,
			least: 30,
			fill: text
		});
		out += name.svg;
		out += passage(card.line, {
			x: left,
			y: name.bottom + 50,
			max: wide,
			until: H - 60,
			sizes: [25, 22],
			fill: set['text-secondary']
		}).svg;
		return sheet(ground, out);
	}

	const member = card.member;
	if (member) {
		const facts = factsOf(member);
		const ink = set[facts.ink];
		const colours = roomInks(set, ink, set[facts.on]);
		const left = 60;
		out += lockup(set, left, 54, 44);
		let y = 176;
		out += label(card.within ?? '', left, y + 16, 20, set['text-tertiary']);
		y += 46;
		const head = headline(card.name, { x: left, y, max: 452, size: 84, least: 24, fill: text });
		out += head.svg;
		y = head.bottom + 48;
		out += write(facts.number, { x: left, y, face: 'monoBold', size: 24, fill: text });
		out += tierSign(member, left + 150, y, 26, 'semi', { ink, paper, text });
		y += 26;
		out += pathBadges(set, member, left, y, 17, {
			ink,
			on: colours.on,
			paper,
			text,
			count: set['text-tertiary'],
			arrow: set['text-faint']
		}).svg;
		y += 82;
		out += write(facts.mutuals, {
			x: left,
			y,
			face: 'sans',
			size: 27,
			fill: set['text-secondary']
		});
		// Its place on the map, on a sheet of its own.
		const m = { x: 548, y: 100, w: 604, h: 430 };
		out +=
			box(m.x, m.y, m.w, m.h, {
				fill: paper,
				stroke: over(set['border-medium'], paper),
				line: 1.5,
				r: 6
			}) +
			place(
				m.x + 16,
				m.y + 16,
				1,
				mapScene(tone(set, ink, colours.on), m.w - 32, m.h - 32, member)
			);
		return sheet(ground, out);
	}

	// The floor fills the card, a cell of it to a cell of the card's grid.
	const cell = 30;
	const size = planSize(cell);
	const fx = (W - size.w) / 2;
	const fy = (H - size.h) / 2;
	const sub = SUBROOMS.find((s) => s.id === card.scene);
	out += plan({
		x: fx,
		y: fy,
		cell,
		set,
		names: true,
		lit: card.room ?? 'centre',
		sub: sub?.id as SubroomId | undefined,
		pale: false,
		ring: true
	});

	// The sheet beside it: what the room is.
	const ink = set[card.ink];
	const colours = roomInks(set, ink, set[card.on]);
	const name = card.room === null ? text : colours.name;
	const pad = 32;
	const w = 472;
	const max = w - 2 * pad;
	let inner = '';
	let y = pad;
	if (card.within) {
		inner += label(card.within, pad, y + 14, 18, mix(name, 76, paper));
		y += 38;
	}
	const head = headline(card.name, { x: pad, y, max, size: 76, least: 34, fill: name });
	inner += head.svg;
	y = head.bottom + 36;
	if (!card.open) {
		inner += standing(card, pad, y, 20, set['text-secondary']);
		y += 44;
	} else {
		y += 8;
	}
	const said = passage(card.line, {
		x: pad,
		y,
		max,
		until: y + 4 * 36,
		sizes: [26, 23],
		fill: set['text-secondary']
	});
	inner += said.svg;
	y = said.end + 30;
	inner += rule(pad, y + 0.5, w - pad, y + 0.5, over(set['border-subtle'], paper));
	y += 20;
	inner += lockup(set, pad, y, 36);
	const h = y + 36 + pad - 6;

	const cells: Cells = ROOMS.find((room) => room.id === card.room)?.cells ?? FLOOR.centre;
	const at = beside(
		{ x: fx + cells.x * cell, y: fy + cells.y * cell, w: cells.w * cell, h: cells.h * cell },
		w,
		h
	);
	out +=
		raised(
			at.x,
			at.y,
			w,
			h,
			{ fill: paper, stroke: over(set['border-strong'], paper), line: 1.5, r: 6 },
			text
		) + place(at.x, at.y, 1, inner);
	return sheet(ground, out);
}
