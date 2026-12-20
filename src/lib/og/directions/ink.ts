/**
 * Ink: the page's colour from edge to edge, and its name as large as the
 * card will take. The Landmarks room sets its three landmarks' names this
 * way on its front, white on their inks. The floor is in the corner in
 * outline, with the room filled in.
 */

import type { Card } from '../cards.ts';
import { box, card as sheet, grid, H, mark, markInks, place, W } from '../draw.ts';
import { inks, mix, type Inks, type Shade } from '../inks.ts';
import { factsOf, headline, label, standing } from '../parts.ts';
import { outlinePlan, planSize } from '../plan.ts';
import { mapScene, tone } from '../scenes.ts';
import { block, clamp, capHeight, width, wrap, write } from '../type.ts';
import { SITE_NAME } from '#lib/site.ts';

export function ink(card: Card, set: Inks, shade: Shade): string {
	const member = card.member;
	const facts = member ? factsOf(member) : null;
	const ground = set[facts ? facts.ink : card.ink];
	const on = set[facts ? facts.on : card.on];
	const soft = (shareOf: number) => mix(on, shareOf, ground);
	const left = 60;
	const right = W - 60;

	// The grid, in the colour of the type: faint, and stronger at every fifth line.
	const lines: Inks = {
		...set,
		'grid-rgb': hexToRgb(on),
		'grid-alpha': '0.07',
		'grid-line-strong': `rgba(${hexToRgb(on)}, 0.13)`
	};
	let out = grid(lines, ground, { x: 0, y: 0, w: W, h: H }, 30, { every: 5 });

	const home = card.scene === 'home';
	if (home) {
		// On the ink the text is set in, the mark wears the other shade's inks, which are made to show on it.
		const other = inks(shade === 'dark' ? 'light' : 'dark');
		out += mark(left - 8, 46, 190, { ...markInks(other), tie: on });
	} else {
		out +=
			box(left, 52, 60, 60, { fill: set['bg-elevated'], r: 5 }) +
			mark(left + 7, 59, 46, markInks(set)) +
			write(SITE_NAME, {
				x: left + 78,
				y: 82 + capHeight('display', 30) / 2,
				face: 'display',
				size: 30,
				fill: on
			});
	}

	// Where it is, in the corner: the floor in outline, or an account's place on the map.
	let corner: { x: number; bottom: number };
	if (member) {
		const whites: Inks = { ...set, 'text-primary': on };
		const t = tone(whites, ground, on);
		t.paper = ground;
		t.people = [soft(92), soft(72), soft(56), soft(44)];
		corner = { x: right - 330, bottom: 250 };
		out += place(corner.x, 44, 1, mapScene(t, 330, 206, member));
	} else {
		const cell = 7.5;
		const size = planSize(cell);
		corner = { x: right - size.w, bottom: 52 + size.h };
		out += outlinePlan({
			x: corner.x,
			y: 52,
			cell,
			line: soft(46),
			soft: soft(home ? 16 : 7),
			fill: on,
			lit: home ? undefined : (card.room ?? 'centre')
		});
	}

	// From the bottom up: the line, then the name over it.
	const text =
		facts && member
			? `${facts.tier}, in community ${member.path.at(-1)}. ${facts.mutuals}.`
			: card.line;
	// A room for members says so at the end of the last line, so its line stops short of that.
	const wide = card.open && !facts ? 1000 : 800;
	const blurb = clamp(wrap(text, 'sans', 30, wide), 3, 'sans', 30, wide);
	const last = H - 60;
	const first = last - (blurb.length - 1) * 41;
	// The name, as large as leaves the mark above it alone, and the corner where it reaches under it.
	const foot = first - 62;
	const named = (size: number, y: number) =>
		headline(card.name, { x: left, y, max: right - left, size, least: 44, fill: on, lines: 2 });
	let name = named(150, 0);
	for (let size = 146; size >= 56; size -= 4) {
		const reach = left + width(name.lines[0], 'display', name.size);
		const clear = reach > corner.x - 30 ? corner.bottom + 34 : card.within ? 180 : 140;
		if (foot - name.bottom >= clear) break;
		name = named(size, 0);
	}
	const top = foot - name.bottom;
	out += named(name.size, top).svg;
	if (card.within) out += label(card.within, left, top - 26, 20, soft(78));
	out += block(blurb, { x: left, y: first, face: 'sans', size: 30, fill: soft(88) }, 41).svg;
	out += facts
		? write(facts.number, {
				x: right,
				y: last,
				face: 'monoBold',
				size: 24,
				fill: soft(84),
				anchor: 'end'
			})
		: standing(card, right, last, 23, soft(84), 'end');
	return sheet(ground, out);
}

/** A plain colour as the three numbers an rgba() takes. */
function hexToRgb(color: string): string {
	const hex = color.replace('#', '');
	return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ');
}
