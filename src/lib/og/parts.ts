/**
 * The parts more than one direction of card uses: the page's name set as
 * large as it fits, the site's mark with its name beside it, and the line
 * that says who a room is for.
 */

import { TIER_NAME, type Member } from '#lib/directory/members.ts';
import { SITE_NAME } from '#lib/site.ts';
import type { Card } from './cards.ts';
import { box, lock, mark, markInks } from './draw.ts';
import { mix, type Inks } from './inks.ts';
import { block, capHeight, clamp, width, wrap, write, type Face } from './type.ts';
import { world } from './world.ts';

/** Where a name may be broken: at its spaces, and a handle before each of its dots, or a DID after each colon. */
function pieces(text: string): string[] {
	return text.includes(' ') ? text.split(/\s+/) : text.split(/(?=\.)|(?<=:)/);
}

/** A line cut short until it fits with an ellipsis after it. */
function cut(line: string, face: Face, size: number, max: number): string {
	let kept = line;
	while (kept && width(`${kept}…`, face, size) > max) kept = kept.slice(0, -1);
	return `${kept.replace(/[\s.:-]+$/, '')}…`;
}

function broken(text: string, face: Face, size: number, max: number): string[] {
	const spaced = text.includes(' ');
	const lines: string[] = [];
	let line = '';
	for (const piece of pieces(text)) {
		const longer = line ? (spaced ? `${line} ${piece}` : line + piece) : piece;
		if (line && width(longer, face, size) > max) {
			lines.push(line);
			line = piece;
		} else {
			line = longer;
		}
	}
	if (line) lines.push(line);
	return lines;
}

export type Headline = {
	/** The left edge, and the top of the first line's capitals. */
	x: number;
	y: number;
	/** How wide it may be. */
	max: number;
	/** The size it is set at when it fits, and the least it may be set at. */
	size: number;
	least: number;
	fill: string;
	face?: Face;
	/** How many lines it may take. */
	lines?: number;
	anchor?: 'start' | 'middle';
};

/**
 * A page's name, as large as fits: on one line where that is no smaller
 * than three quarters of the size asked for, and broken over more lines
 * where it is. Returns the drawing, the size it came to, where its last
 * baseline is, and the lines it was set in.
 */
export function headline(
	text: string,
	o: Headline
): { svg: string; size: number; bottom: number; lines: string[] } {
	const face = o.face ?? 'display';
	const most = o.lines ?? 3;
	let size = o.size;
	let lines = [text];
	const fits = (at: number) => {
		const tried = broken(text, face, at, o.max);
		return tried.length <= most && tried.every((line) => width(line, face, at) <= o.max)
			? tried
			: null;
	};
	const whole = width(text, face, o.size);
	if (whole > o.max && (o.size * o.max) / whole < o.size * 0.75 && most > 1) {
		// Broken: the largest size at which it takes no more lines than it may.
		for (size = o.size; size >= o.least; size -= 2) {
			const tried = fits(size);
			if (tried) {
				lines = tried;
				break;
			}
		}
		if (size < o.least) {
			size = o.least;
			lines = broken(text, face, size, o.max);
		}
	} else if (whole > o.max) {
		size = Math.max(o.least, Math.floor((o.size * o.max) / whole));
	}
	// What does not fit at the least size either is cut short, and shows that it is.
	if (lines.length > most) {
		lines = lines.slice(0, most);
		lines[most - 1] = cut(lines[most - 1], face, size, o.max);
	}
	lines = lines.map((line) =>
		width(line, face, size) > o.max ? cut(line, face, size, o.max) : line
	);
	const cap = capHeight(face, size);
	const leading = size * 1.02;
	const svg = lines
		.map((line, i) =>
			write(line, {
				x: o.x,
				y: o.y + cap + i * leading,
				face,
				size,
				fill: o.fill,
				anchor: o.anchor
			})
		)
		.join('');
	return { svg, size, bottom: o.y + cap + (lines.length - 1) * leading, lines };
}

export type Passage = {
	/** The left edge, and the first line's baseline. */
	x: number;
	y: number;
	max: number;
	/** The lowest a baseline may be. */
	until: number;
	/** The sizes it may be set at, largest first. */
	sizes: number[];
	fill: string;
	face?: Face;
	/** How many lines it may take, where that is fewer than there is room for. */
	most?: number;
};

/**
 * A page's line, set at the largest of the sizes given at which all of it
 * fits above `until`. Where it fits at none of them it is set at the
 * smallest and cut short. Returns the drawing and where its last baseline is.
 */
export function passage(text: string, o: Passage): { svg: string; end: number } {
	const face = o.face ?? 'sans';
	for (const [i, size] of o.sizes.entries()) {
		const leading = Math.round(size * 1.39);
		const room = Math.max(1, Math.min(o.most ?? 6, Math.floor((o.until - o.y) / leading) + 1));
		const lines = wrap(text, face, size, o.max);
		if (lines.length <= room || i === o.sizes.length - 1) {
			return block(
				clamp(lines, room, face, size, o.max),
				{ x: o.x, y: o.y, face, size, fill: o.fill },
				leading
			);
		}
	}
	return { svg: '', end: o.y };
}

/** The site's mark with its name beside it, as the band of a card in the Directory has them. */
export function lockup(
	set: Inks,
	x: number,
	y: number,
	size: number,
	colours: { inks: [string, string, string]; tie: string; name: string } = {
		...markInks(set),
		name: set['text-primary']
	},
	lit?: number
): string {
	const type = size * 0.62;
	return (
		mark(x, y, size, colours, lit) +
		write(SITE_NAME, {
			x: x + size * 1.22,
			y: y + size / 2 + capHeight('display', type) / 2,
			face: 'display',
			size: type,
			fill: colours.name
		})
	);
}

/** How wide a lockup is, for setting one from the right. */
export const lockupWidth = (size: number) => size * 1.22 + width(SITE_NAME, 'display', size * 0.62);

/**
 * Who a room is for, where it is for members: "Members only" with the
 * padlock, as Home says it on a room's tile. A page anyone may open says
 * nothing: being open is not something to call out. Returns nothing for one.
 */
export function standing(
	card: Card,
	x: number,
	y: number,
	size: number,
	fill: string,
	anchor: 'start' | 'end' = 'start'
): string {
	if (card.open) return '';
	const words = 'Members only';
	const sign = size * 1.25;
	const left = anchor === 'end' ? x - sign - width(words, 'mono', size) : x;
	return (
		lock(left - size * 0.12, y - size * 0.98, size * 1.12, fill) +
		write(words, { x: left + sign, y, face: 'mono', size, fill })
	);
}

/** A label in small capitals, as a field on a card in the Directory is labelled. */
export const label = (
	text: string,
	x: number,
	y: number,
	size: number,
	fill: string,
	anchor: 'start' | 'end' | 'middle' = 'start'
) => write(text.toUpperCase(), { x, y, face: 'monoBold', size, fill, tracking: 0.07, anchor });

/* ---------- An account ---------- */

/** What the saved list says about an account, worded as its card in the Directory words it. */
export type Facts = {
	/** "No. 094" */
	number: string;
	/** "Simcluster" or "Simfriends" */
	tier: string;
	/** "135 mutuals here" */
	mutuals: string;
	/** Its community's place among the file's own, for its ink: 0 for A. */
	community: number;
	/** The ink its community wears, and what is written on that, as token names. */
	ink: string;
	on: string;
};

export function factsOf(member: Member): Facts {
	const { directory } = world();
	const community = Math.max(0, directory.communities.indexOf(member.community));
	const ink = (community % 4) + 1;
	return {
		number: `No. ${String(member.number).padStart(3, '0')}`,
		tier: TIER_NAME[member.tier],
		mutuals: `${member.mutuals} ${member.mutuals === 1 ? 'mutual' : 'mutuals'} here`,
		community,
		ink: `data-${ink}`,
		on: `on-data-${ink}`
	};
}

/**
 * The communities an account sits in, coarsest first, as the badges under
 * the small map on its card (src/lib/directory/GroupPath.svelte): each a
 * little stronger than the one it is in, with how many accounts it holds.
 * Returns the drawing and how wide it came to.
 */
export function pathBadges(
	set: Inks,
	member: Member,
	x: number,
	y: number,
	size: number,
	colours: { ink: string; on: string; paper: string; text: string; count: string; arrow: string }
): { svg: string; width: number } {
	const { directory } = world();
	const high = size * 1.9;
	let at = x;
	let svg = '';
	member.path.forEach((name, depth) => {
		if (depth) {
			svg += write('›', { x: at, y: y + high * 0.68, face: 'mono', size, fill: colours.arrow });
			at += size * 1.1;
		}
		const wide = Math.max(high * 1.1, width(name, 'monoBold', size) + size * 1.1);
		const last = depth === 2;
		svg +=
			box(at, y, wide, high, {
				fill: last ? colours.ink : mix(colours.ink, depth ? 42 : 16, colours.paper),
				stroke: colours.ink,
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
		at += wide + size * 0.5;
		const held = String(directory.groups.get(name)?.size ?? '');
		svg += write(held, {
			x: at,
			y: y + high / 2 + capHeight('mono', size * 0.9) / 2,
			face: 'mono',
			size: size * 0.9,
			fill: colours.count
		});
		at += width(held, 'mono', size * 0.9) + size * 0.7;
	});
	return { svg, width: at - x };
}

/** The label an account carries, with its swatch: solid for simcluster, an outline for simfriends (src/lib/directory/Tier.svelte). */
export function tierSign(
	member: Member,
	x: number,
	y: number,
	size: number,
	face: Face,
	colours: { ink: string; paper: string; text: string }
): string {
	const cap = capHeight(face, size);
	return (
		box(x, y - cap, cap, cap, {
			fill: member.tier === 'simcluster' ? colours.ink : mix(colours.ink, 18, colours.paper),
			stroke: colours.ink,
			line: Math.max(1.5, size * 0.09),
			r: 2
		}) + write(TIER_NAME[member.tier], { x: x + cap * 1.55, y, face, size, fill: colours.text })
	);
}
