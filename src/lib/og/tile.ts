/**
 * The look every share card wears: the page as its room's tile on Home,
 * drawn large. The tile wears the room's tint and its edge, the name is
 * where Home writes it, and what is in the room shows inside it. A room for
 * members is hatched, as it is on Home for someone who is not one. An
 * account's tile wears its community's ink, and what shows inside it is the
 * account's place on the map. Home and the pages that are not rooms stand
 * on the square the mark has in the middle of the floor: white, edged in ink.
 */

import type { Card } from './cards.ts';
import { box, card as sheet, grid, H, hatch, mark, markInks, place, W } from './draw.ts';
import { mix, roomInks, type Inks } from './inks.ts';
import {
	factsOf,
	headline,
	label,
	lockup,
	passage,
	pathBadges,
	standing,
	tierSign
} from './parts.ts';
import { isMap, scene, SCENE_H, SCENE_W, tone } from './scenes.ts';
import { write } from './type.ts';

/** The tile, and how far inside it things are kept. */
const TILE = { x: 30, y: 30, w: W - 60, h: H - 60, r: 8 };
const PAD = 50;
/** Where the words start, and where the mark and the site's name stand at the tile's foot. */
const LEFT = TILE.x + PAD;
const FOOT = TILE.y + TILE.h - PAD - 44;

export function tile(card: Card, set: Inks): string {
	const ground = set['bg-primary'];
	const paper = set['bg-elevated'];
	const member = card.member;
	const facts = member ? factsOf(member) : null;
	const ink = set[facts ? facts.ink : card.ink];
	const on = set[facts ? facts.on : card.on];
	const colours = roomInks(set, ink, on);
	const plain = card.room === null;
	const fill = plain ? paper : colours.tile;
	const edge = plain ? mix(set['text-primary'], 40, ground) : colours.edge;
	const name = plain ? set['text-primary'] : colours.name;

	let out =
		grid(set, ground, { x: 0, y: 0, w: W, h: H }, 30, 5) +
		box(TILE.x, TILE.y, TILE.w, TILE.h, { fill, r: TILE.r });
	if (!card.open) out += hatch(TILE.x, TILE.y, TILE.w, TILE.h, TILE.r, mix(ink, 9, fill), 22, 3);
	out += box(TILE.x, TILE.y, TILE.w, TILE.h, { stroke: edge, line: 3, r: TILE.r });

	// What is in the room, on the right, as large as the tile has room for.
	// Home's is the floor, which is wider than it is tall and is given the room for it.
	const home = card.scene === 'home';
	const w = home ? 610 : SCENE_W * 1.06;
	const h = SCENE_H * 1.06;
	const sx = TILE.x + TILE.w - PAD - w;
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

	const max = Math.min(470, sx - LEFT - 40);
	if (home) return sheet(ground, out + front(card, set, max));

	let y = TILE.y + 56;
	if (card.within) {
		out += label(card.within, LEFT, y + 16, 19, mix(name, 72, fill));
		y += 44;
	}
	const head = headline(card.name, { x: LEFT, y, max, size: 92, least: 24, fill: name });
	out += head.svg;
	y = head.bottom;
	if (member && facts) {
		y += 56;
		out += write(facts.number, { x: LEFT, y, face: 'monoBold', size: 26, fill: name });
		out += tierSign(member, LEFT + 164, y, 28, 'semi', { ink, paper: fill, text: name });
		y += 32;
		out += pathBadges(set, member, LEFT, y, 20, {
			ink,
			on,
			paper: fill,
			text: name,
			count: set['text-secondary'],
			arrow: set['text-tertiary']
		}).svg;
		y += 92;
		if (y <= FOOT - 26) {
			out += write(facts.mutuals, {
				x: LEFT,
				y,
				face: 'sans',
				size: 28,
				fill: set['text-secondary']
			});
		}
	} else {
		if (!card.open) {
			y += 42;
			out += standing(card, LEFT, y, 21, set['text-secondary']);
		}
		y += 52;
		out += passage(card.line, {
			x: LEFT,
			y,
			max,
			until: FOOT - 26,
			sizes: [28, 25, 22],
			fill: set['text-secondary']
		}).svg;
	}
	return sheet(ground, out + lockup(set, LEFT, FOOT, 44));
}

/**
 * Home's words. Its name is the site's, so it is not written a second time
 * beside the mark at the tile's foot: the mark stands over the name, as it
 * does in the middle of the floor, with the site's line under them, and the
 * three are set in the middle of the tile's height. The name is the site's
 * address and is kept on one line, as it is on the floor.
 */
function front(card: Card, set: Inks, max: number): string {
	const size = 108;
	const head = headline(card.name, {
		x: LEFT,
		y: size + 34,
		max,
		size: 92,
		least: 24,
		fill: set['text-primary'],
		oneLine: true
	});
	const line = passage(card.line, {
		x: LEFT,
		y: head.bottom + 54,
		max,
		until: head.bottom + 54 + 3 * 39,
		sizes: [28, 25],
		fill: set['text-secondary']
	});
	return place(
		0,
		(H - line.end) / 2,
		1,
		mark(LEFT - 4, 0, size, markInks(set)) + head.svg + line.svg
	);
}
