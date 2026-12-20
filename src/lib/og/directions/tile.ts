/**
 * Tile: the page as its room's tile on Home, drawn large. The tile wears
 * the room's tint and its edge, the name is where Home writes it, and what
 * is in the room shows inside it. A room for members is hatched, as it is
 * on Home for someone who is not one. An account's tile wears its
 * community's ink, and what shows inside it is the account's place on the map.
 */

import type { Card } from '../cards.ts';
import { box, card as sheet, grid, H, hatch, place, W } from '../draw.ts';
import { mix, roomInks, type Inks } from '../inks.ts';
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
import { isMap, scene, SCENE_H, SCENE_W, tone } from '../scenes.ts';
import { write } from '../type.ts';

export function tile(card: Card, set: Inks): string {
	const ground = set['bg-primary'];
	const paper = set['bg-elevated'];
	const member = card.member;
	const facts = member ? factsOf(member) : null;
	const ink = set[facts ? facts.ink : card.ink];
	const on = set[facts ? facts.on : card.on];
	const colours = roomInks(set, ink, on);
	// Home and the pages that are not rooms stand on the mark's own square: white, edged in ink.
	const plain = card.room === null;
	const fill = plain ? paper : colours.tile;
	const edge = plain ? mix(set['text-primary'], 40, set['bg-primary']) : colours.edge;
	const name = plain ? set['text-primary'] : colours.name;
	const t = { x: 30, y: 30, w: W - 60, h: H - 60, r: 8 };

	let out =
		grid(set, ground, { x: 0, y: 0, w: W, h: H }, 30, { every: 5 }) +
		box(t.x, t.y, t.w, t.h, { fill, r: t.r });
	if (!card.open) out += hatch(t.x, t.y, t.w, t.h, t.r, mix(ink, 9, fill), 22, 3);
	out += box(t.x, t.y, t.w, t.h, { stroke: edge, line: 3, r: t.r });

	const left = 80;
	const max = 470;
	// The mark and the site's name stand at the foot of the tile, and nothing above comes lower than this.
	const foot = H - 30 - 50 - 44;
	let y = 86;
	if (card.within) {
		out += label(card.within, left, y + 16, 19, mix(name, 72, fill));
		y += 44;
	}
	const head = headline(card.name, { x: left, y, max, size: 92, least: 24, fill: name });
	out += head.svg;
	y = head.bottom;
	if (member && facts) {
		y += 52;
		out += write(facts.number, { x: left, y, face: 'monoBold', size: 24, fill: name });
		out += tierSign(member, left + 150, y, 26, 'semi', { ink, paper: fill, text: name });
		y += 28;
		out += pathBadges(set, member, left, y, 17, {
			ink,
			on,
			paper: fill,
			text: name,
			count: set['text-secondary'],
			arrow: set['text-tertiary']
		}).svg;
		y += 80;
		if (y <= foot - 26) {
			out += write(facts.mutuals, {
				x: left,
				y,
				face: 'sans',
				size: 27,
				fill: set['text-secondary']
			});
		}
	} else {
		if (!card.open) {
			y += 40;
			out += standing(card, left, y, 21, set['text-secondary']);
		}
		y += 50;
		out += passage(card.line, {
			x: left,
			y,
			max,
			until: foot - 26,
			sizes: [28, 25, 22],
			fill: set['text-secondary']
		}).svg;
	}
	out += lockup(set, left, foot, 44);

	// What is in the room, on the right, as large as the tile has room for.
	const w = SCENE_W * 1.06;
	const h = SCENE_H * 1.06;
	const sx = t.x + t.w - 50 - w;
	const sy = (H - h) / 2;
	const drawn = tone(set, ink, on);
	if (isMap(card)) {
		// The map has no panel of its own, so it is given one: the white a room's panels are.
		out +=
			box(sx, sy, w, h, { fill: paper, stroke: mix(ink, 36, paper), line: 1.5, r: 4 }) +
			place(sx + 14, sy + 14, 1, scene(card, drawn, w - 28, h - 28));
	} else {
		out += place(sx, sy, 1, scene(card, drawn, w, h));
	}
	return sheet(ground, out);
}
