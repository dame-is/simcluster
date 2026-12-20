/**
 * Card: every page given the card the Directory gives every account
 * (src/lib/directory/IdCard.svelte). A band with the site's mark, an edge
 * in the page's ink, what it is on the left in labelled fields, where it
 * is on the right, and a strip of small print. For a room, where it is
 * means the floor. An account's card is the Directory's own, without the
 * name and picture the site does not keep.
 */

import { ROOMS, SUBROOMS, type SubroomId } from '#lib/rooms.ts';
import type { Card } from '../cards.ts';
import { box, card as sheet, grid, H, place, rule, W, within } from '../draw.ts';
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
import { capHeight, width, write } from '../type.ts';
import { world } from '../world.ts';

/** A day in the file's own form (YYYY-MM-DD) as "19 Dec 2026", as the Directory's cards print it. */
function shortDate(day: string): string {
	const [y, m, d] = day.split('-').map(Number);
	const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
		month: 'short',
		timeZone: 'UTC'
	});
	return `${d} ${month} ${y}`;
}

/** A badge for each place on the way to a page, the last one in the page's ink. */
function wayBadges(
	names: string[],
	x: number,
	y: number,
	size: number,
	colours: { ink: string; on: string; paper: string; text: string; arrow: string; edge: string }
): string {
	const high = size * 1.9;
	let at = x;
	let svg = '';
	names.forEach((name, i) => {
		if (i) {
			svg += write('›', { x: at, y: y + high * 0.68, face: 'mono', size, fill: colours.arrow });
			at += size * 1.1;
		}
		const last = i === names.length - 1;
		const wide = width(name, 'monoBold', size) + size * 1.4;
		svg +=
			box(at, y, wide, high, {
				fill: last ? colours.ink : colours.paper,
				stroke: last ? colours.ink : colours.edge,
				line: Math.max(1.5, size * 0.12),
				r: high / 2
			}) +
			write(name, {
				x: at + wide / 2,
				y: y + high / 2 + capHeight('monoBold', size) / 2,
				face: 'monoBold',
				size,
				fill: last ? colours.on : colours.text,
				anchor: 'middle'
			});
		at += wide + size * 0.6;
	});
	return svg;
}

export function card(page: Card, set: Inks): string {
	const ground = set['bg-primary'];
	const paper = set['bg-elevated'];
	const text = set['text-primary'];
	const dim = set['text-tertiary'];
	const member = page.member;
	const facts = member ? factsOf(member) : null;
	const ink = set[facts ? facts.ink : page.ink];
	const on = set[facts ? facts.on : page.on];
	const colours = roomInks(set, ink, on);
	const hair = over(set['border-subtle'], paper);
	const c = { x: 54, y: 42, w: W - 108, h: H - 84, r: 6 };
	const band = c.y + 8 + 76;
	const strip = c.y + c.h - 48;
	const left = c.x + 34;
	const right = c.x + c.w - 34;
	const split = 596;
	const second = split + 36;
	const max = split - 34 - left;

	let out =
		grid(set, ground, { x: 0, y: 0, w: W, h: H }, 30) +
		box(c.x, c.y, c.w, c.h, { fill: paper, r: c.r }) +
		within(
			c.x,
			c.y,
			c.w,
			c.h,
			c.r,
			box(c.x, c.y, c.w, 8, { fill: ink }) +
				box(c.x, strip, c.w, 48, { fill: set['bg-secondary'] }) +
				rule(c.x, strip + 0.5, c.x + c.w, strip + 0.5, hair) +
				rule(c.x, band + 0.5, c.x + c.w, band + 0.5, hair)
		) +
		box(c.x, c.y, c.w, c.h, { stroke: over(set['border-medium'], ground), line: 1.5, r: c.r }) +
		rule(split + 0.5, band + 30, split + 0.5, strip - 30, hair);

	// The band: the site's mark and name, and on the right who the page is for, or an account's number.
	const mid = c.y + 8 + 38;
	out += lockup(set, left, mid - 21, 42, undefined, facts?.community);
	if (facts) {
		const number = facts.number.replace('No. ', '');
		out +=
			write(number, {
				x: right,
				y: mid + 12,
				face: 'monoBold',
				size: 34,
				fill: text,
				anchor: 'end'
			}) +
			write('No.', {
				x: right - width(number, 'monoBold', 34) - 12,
				y: mid + 12,
				face: 'mono',
				size: 18,
				fill: dim,
				anchor: 'end'
			});
	} else {
		out += standing(page, right, mid + 8, 20, set['text-secondary'], 'end');
	}

	// The face, left: what it is called, and what the site says about it.
	let y = band + 38;
	if (page.within) {
		out += label(page.within, left, y + 13, 17, dim);
		y += 34;
	}
	const head = headline(page.name, {
		x: left,
		y,
		max,
		size: 66,
		least: 24,
		fill: page.room === null || member ? text : colours.name,
		lines: 2
	});
	out += head.svg;
	y = head.bottom + 52;

	if (member && facts) {
		const { directory } = world();
		out += label('Label', left, y, 16, dim) + label('Mutuals here', left + 216, y, 16, dim);
		y += 38;
		out +=
			tierSign(member, left, y, 27, 'semi', { ink, paper, text }) +
			write(`${member.mutuals} of ${directory.members.length - 1}`, {
				x: left + 216,
				y,
				face: 'monoBold',
				size: 22,
				fill: text
			});
		y += 54;
		if (member.hosting) {
			out += label('Hosted on', left, y, 16, dim);
			y += 38;
			out += write(member.hosting, { x: left, y, face: 'semi', size: 27, fill: text });
		}
	} else {
		out += label('What it is', left, y, 16, dim);
		y += 37;
		out += passage(page.line, {
			x: left,
			y,
			max,
			until: strip - 34,
			sizes: [27, 24, 21],
			fill: set['text-secondary']
		}).svg;
	}

	// The face, right: where it is.
	const top = band + 38;
	const badges = {
		ink,
		on,
		paper,
		text,
		arrow: set['text-faint'],
		edge: over(set['border-medium'], paper)
	};
	if (member) {
		out += label('Community', second, top + 13, 16, dim);
		out += place(second, top + 30, 1, mapScene(tone(set, ink, on), right - second, 282, member));
		out += pathBadges(set, member, second, strip - 62, 16, { ...badges, count: dim }).svg;
	} else {
		out += label('On the floor', second, top + 13, 16, dim);
		const cell = Math.min((right - second) / 36, 290 / 22);
		const size = planSize(cell);
		const sub = SUBROOMS.some((s) => s.id === page.scene) ? (page.scene as SubroomId) : undefined;
		const home = page.scene === 'home';
		out += plan({
			x: second + (right - second - size.w) / 2,
			y: top + 32,
			cell,
			set,
			lit: home ? undefined : (page.room ?? 'centre'),
			sub
		});
		const room = ROOMS.find((r) => r.id === page.room);
		const way = home
			? ['Home']
			: [
					'Home',
					...(room && room.name !== page.name ? [room.name] : []),
					page.room ? page.name : page.within === 'About' ? 'About' : page.name
				];
		out += wayBadges(way, second, strip - 62, 16, badges);
	}

	// The strip: the small print.
	const small = { face: 'mono' as const, size: 15, fill: dim, tracking: 0.03 };
	if (member) {
		out +=
			write(member.did, { x: left, y: strip + 30, ...small }) +
			write(`As labelled ${shortDate(world().directory.gathered)}`, {
				x: right,
				y: strip + 30,
				...small,
				anchor: 'end'
			});
	} else {
		out += write(page.path === '/' ? 'Home' : page.path, {
			x: right,
			y: strip + 30,
			...small,
			anchor: 'end'
		});
		const home = page.scene === 'home';
		out += write(home ? `${ROOMS.length} rooms on one grid` : page.title, {
			x: left,
			y: strip + 30,
			...small
		});
	}
	return sheet(ground, out);
}
