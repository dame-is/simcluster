/**
 * What a room's tile on Home shows of what is inside it: a glimpse of the
 * room's page, in outline, as if seen through the tile. Like the share
 * cards' sketches (src/lib/og/scenes.ts), it is bars and discs where the
 * room's lines and people would be, the way a room looks while it loads.
 * Nothing in one is made up to look like content: no names, no posts, no
 * numbers. What is real is what the site itself holds, such as the Arcade's
 * games, drawn with their own pictures. The Map's tile draws the map itself
 * (RoomView.svelte), so it is not here.
 *
 * A sketch fills whatever box it is given, at one density, so a tall tile
 * shows more of its room and a small one less, rather than the same picture
 * at different sizes. Pure, so it can be tested without a browser.
 */

import { GAME_IDS, GAMES } from '#lib/arcade/board.ts';
import type { RoomId } from '#lib/rooms.ts';

/**
 * The colours a sketch is drawn in, each one a class the tile styles from
 * its room's colour: the ink itself, what is written on it, a bar that
 * stands for a name or a title, one for a line of text, a tint for a block,
 * the paper and its edge, and the four inks people's discs wear.
 */
export type Tone =
	'ink' | 'on' | 'strong' | 'soft' | 'faint' | 'paper' | 'edge' | 'p1' | 'p2' | 'p3' | 'p4';

type Paint = { fill?: Tone; stroke?: Tone; line?: number };

export type Shape =
	| ({ kind: 'rect'; x: number; y: number; w: number; h: number; r: number } & Paint)
	| ({ kind: 'circle'; cx: number; cy: number; r: number } & Paint)
	| ({ kind: 'path'; d: string; at?: { x: number; y: number; s: number } } & Paint);

const rect = (x: number, y: number, w: number, h: number, paint: Paint, r = 2): Shape => ({
	kind: 'rect',
	x,
	y,
	w: Math.max(0, w),
	h: Math.max(0, h),
	r,
	...paint
});

/** A bar that stands for a run of words, rounded at both ends. */
const bar = (x: number, y: number, w: number, h: number, fill: Tone): Shape =>
	rect(x, y, w, h, { fill }, h / 2);

const disc = (cx: number, cy: number, r: number, paint: Paint): Shape => ({
	kind: 'circle',
	cx,
	cy,
	r,
	...paint
});

const rule = (x: number, y: number, w: number): Shape => rect(x, y, w, 1, { fill: 'faint' }, 0);

const PEOPLE: Tone[] = ['p1', 'p2', 'p3', 'p4'];
const person = (cx: number, cy: number, r: number, who: number): Shape =>
	disc(cx, cy, r, { fill: PEOPLE[who % PEOPLE.length] });

/**
 * Lengths that look like a page's and come out the same every time: a
 * fraction between 0 and 1 for each step, from a seed. Not random, so a
 * tile is drawn alike on every visit and on the server.
 */
function lengths(seed: number) {
	let s = seed * 9301 + 49297;
	return () => {
		s = (s * 9301 + 49297) % 233280;
		return s / 233280;
	};
}

/** The box a sketch fills, in the floor's units. */
type Size = { w: number; h: number };

/** How far in from the pane's sides things start. */
const PAD = 14;

/** Lines of talk, each with whoever said it. */
function chat({ w, h }: Size): Shape[] {
	const next = lengths(1);
	const out: Shape[] = [];
	const room = w - PAD - 30;
	for (let y = 8, i = 0; y < h; i++) {
		const lines = next() > 0.6 ? 2 : 1;
		out.push(person(PAD + 8, y + 8, 8, i), bar(PAD + 22, y + 1, 30 + next() * 34, 5, 'strong'));
		for (let j = 0; j < lines; j++) {
			out.push(bar(PAD + 22, y + 11 + j * 9, room * (0.35 + next() * 0.55), 5, 'soft'));
		}
		y += 22 + lines * 9;
	}
	return out;
}

/** Posts, one under another: who, what they said, sometimes a picture, and the row of things to do. */
function feed({ w, h }: Size): Shape[] {
	const next = lengths(2);
	const out: Shape[] = [];
	const room = w - 2 * PAD;
	for (let y = 0, i = 0; y < h; i++) {
		if (i) out.push(rule(0, y, w));
		out.push(
			person(PAD + 9, y + 15, 9, i + 1),
			bar(PAD + 24, y + 9, 40 + next() * 30, 5, 'strong'),
			bar(PAD + 24, y + 18, 30 + next() * 20, 4, 'soft')
		);
		let at = y + 32;
		const lines = 1 + Math.round(next() * 2);
		for (let j = 0; j < lines; j++) {
			out.push(bar(PAD, at, room * (j === lines - 1 ? 0.4 + next() * 0.4 : 0.9), 5, 'soft'));
			at += 9;
		}
		if (i % 2 === 1) {
			out.push(rect(PAD, at + 2, room, 54, { fill: 'faint' }, 3));
			at += 62;
		}
		for (let a = 0; a < 4; a++) out.push(bar(PAD + a * 38, at + 4, 14, 4, 'soft'));
		y = at + 16;
	}
	return out;
}

/** What is playing: covers in a row, the listens by hour as columns, and the most played. */
function listening({ w, h }: Size): Shape[] {
	const next = lengths(3);
	const out: Shape[] = [];
	for (let x = PAD, i = 0; x < w; x += 52, i++) {
		out.push(rect(x, 10, 42, 42, { fill: 'faint' }, 2));
		if (i === 0) {
			[7, 11, 5].forEach((bh, b) => out.push(bar(x + 26 + b * 4, 46 - bh, 2.5, bh, 'ink')));
		}
		out.push(bar(x, 58, 26 + next() * 14, 4, 'strong'), bar(x, 66, 18 + next() * 14, 3.5, 'soft'));
	}
	const base = 120;
	for (let x = PAD; x < w - PAD; x += 10) {
		const bh = 6 + Math.abs(Math.sin(x / 37)) * 28 + next() * 6;
		out.push(rect(x, base - bh, 7, bh, { fill: x + 20 >= w - PAD ? 'ink' : 'soft' }, 1));
	}
	out.push(rect(0, base, w, 1, { fill: 'edge' }, 0));
	for (let y = base + 12, i = 0; y < h; y += 28, i++) {
		const share = 0.9 - i * 0.12;
		out.push(
			rect(PAD, y, 20, 20, { fill: 'faint' }, 2),
			bar(PAD + 28, y + 3, 50 + next() * 30, 5, 'strong'),
			bar(PAD + 28, y + 12, 30 + next() * 20, 4, 'soft'),
			rect(w - PAD - 60, y + 7, 60 * Math.max(0.2, share), 6, { fill: 'soft' }, 1)
		);
	}
	return out;
}

/** Threads: a title, who started it and when, and how many replies. */
function forum({ w, h }: Size): Shape[] {
	const next = lengths(4);
	const out: Shape[] = [];
	for (let y = 0, i = 0; y < h; y += 40, i++) {
		if (i) out.push(rule(0, y, w));
		out.push(
			bar(PAD, y + 12, (w - 60) * (0.45 + next() * 0.45), 6.5, 'strong'),
			bar(PAD, y + 25, 40 + next() * 34, 4.5, 'soft'),
			rect(
				w - PAD - 26,
				y + 11,
				26,
				17,
				i === 0 ? { fill: 'ink' } : { fill: 'paper', stroke: 'edge', line: 1 }
			),
			bar(w - PAD - 18, y + 17, 10, 4.5, i === 0 ? 'on' : 'soft')
		);
	}
	return out;
}

/** Things members have made, each with a picture, a name and its votes. */
function lab({ w, h }: Size): Shape[] {
	const next = lengths(5);
	const out: Shape[] = [];
	const across = Math.max(1, Math.round((w - PAD) / 120));
	const cw = (w - PAD * (across + 1)) / across;
	for (let y = PAD, row = 0; y < h; y += 104, row++) {
		for (let c = 0; c < across; c++) {
			const x = PAD + c * (cw + PAD);
			const voted = (row + c) % 3 === 0;
			out.push(
				rect(x, y, cw, 94, { fill: 'paper', stroke: 'edge', line: 1 }, 3),
				rect(x + 6, y + 6, cw - 12, 42, { fill: 'faint' }, 2),
				bar(x + 6, y + 56, (cw - 12) * (0.5 + next() * 0.4), 5.5, 'strong'),
				bar(x + 6, y + 68, (cw - 40) * (0.5 + next() * 0.5), 4, 'soft'),
				rect(
					x + cw - 28,
					y + 64,
					22,
					22,
					voted ? { fill: 'ink' } : { fill: 'paper', stroke: 'edge', line: 1 }
				),
				{
					kind: 'path',
					d: `M${x + cw - 22} ${y + 78}l5 -6 5 6Z`,
					fill: voted ? 'on' : 'strong'
				}
			);
		}
	}
	return out;
}

/** The games, each with its own picture from the Arcade's front, and the standings under them. */
function arcade({ w, h }: Size): Shape[] {
	const next = lengths(6);
	const out: Shape[] = [];
	const size = 56;
	GAME_IDS.forEach((game, i) => {
		const x = PAD + i * (size + 8);
		const art = GAMES[game].art;
		const at = { x: x + 8, y: PAD + 8, s: (size - 16) / 120 };
		const ink = { stroke: 'ink' as const, line: 6 };
		out.push(rect(x, PAD, size, size, { fill: 'faint' }, 3));
		for (const [cx, cy, r] of art.rings ?? []) {
			out.push({ kind: 'path', d: circlePath(cx, cy, r), at, ...ink });
		}
		for (const d of art.lines ?? []) out.push({ kind: 'path', d, at, ...ink });
		for (const [cx, cy, r] of art.dots ?? []) {
			out.push({ kind: 'path', d: circlePath(cx, cy, r), at, fill: 'ink' });
		}
		out.push(bar(x, PAD + size + 6, size * (0.55 + next() * 0.4), 4.5, 'strong'));
	});
	for (let y = PAD + size + 24, row = 0; y < h; y += 20, row++) {
		out.push(
			person(PAD + 7, y + 7, 7, row),
			bar(PAD + 20, y + 4, 50 + next() * 40, 5, row === 0 ? 'strong' : 'soft')
		);
		for (let m = 0; m < 3; m++) {
			out.push(bar(w - PAD - 60 + m * 22, y + 4, 12, 5, m <= 2 - (row % 3) ? 'strong' : 'faint'));
		}
	}
	return out;
}

/** A circle as a path, so a game's rings can be drawn at the picture's own scale. */
const circlePath = (cx: number, cy: number, r: number) =>
	`M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** The day's question, large, and answers under it. */
function icebreakers({ w, h }: Size): Shape[] {
	const next = lengths(7);
	const room = w - 2 * PAD;
	const out: Shape[] = [
		rect(0, 0, w, 3, { fill: 'ink' }, 0),
		bar(PAD, 12, 44, 4, 'soft'),
		bar(PAD, 24, room * 0.92, 10, 'strong'),
		bar(PAD, 39, room * 0.6, 10, 'strong'),
		rule(0, 60, w)
	];
	for (let y = 68, i = 0; y < h; y += 34, i++) {
		out.push(
			person(PAD + 9, y + 11, 9, i + 1),
			bar(PAD + 24, y + 4, 36 + next() * 24, 5, 'strong'),
			bar(PAD + 24, y + 14, (room - 24) * (0.4 + next() * 0.55), 5, 'soft')
		);
	}
	return out;
}

/** Polls: the question, and each answer with the share of the votes it has. */
function polls({ w, h }: Size): Shape[] {
	const next = lengths(8);
	const out: Shape[] = [];
	const room = w - 2 * PAD;
	for (let y = 0, p = 0; y < h; p++) {
		if (p) out.push(rule(0, y, w));
		out.push(bar(PAD, y + 12, room * (0.5 + next() * 0.4), 7, 'strong'));
		const answers = p % 2 ? 2 : 3;
		let left = 1;
		for (let a = 0; a < answers; a++) {
			const share = a === answers - 1 ? left : left * (0.45 + next() * 0.3);
			left -= share;
			const top = y + 28 + a * 19;
			out.push(
				rect(PAD, top, room, 15, { fill: 'faint' }, 2),
				rect(PAD, top, room * share, 15, { fill: a === 0 ? 'ink' : 'soft' }, 2),
				bar(PAD + 6, top + 5, 24 + next() * 30, 5, a === 0 ? 'on' : 'strong')
			);
		}
		y += 28 + answers * 19 + 12;
	}
	return out;
}

/** The Directory's cards: a band across the top, a picture, a name and two lines. */
function directory({ w, h }: Size): Shape[] {
	const next = lengths(9);
	const out: Shape[] = [];
	const across = Math.max(1, Math.round((w - PAD) / 110));
	const cw = (w - PAD * (across + 1)) / across;
	for (let y = PAD, row = 0; y < h; y += 72, row++) {
		for (let c = 0; c < across; c++) {
			const x = PAD + c * (cw + PAD);
			const i = row * across + c;
			out.push(
				rect(x, y, cw, 64, { fill: 'paper', stroke: 'edge', line: 1 }, 3),
				rect(x, y + 16, cw, 1, { fill: 'edge' }, 0),
				...[0, 1, 2].map((d) => disc(x + 8 + d * 6, y + 8, 2.5, { fill: PEOPLE[(i + d) % 3] })),
				bar(x + cw - 30, y + 6, 22, 4, 'soft'),
				rect(x + 6, y + 23, 34, 34, { fill: PEOPLE[(i * 3 + 1) % 4] }, 2),
				bar(x + 46, y + 26, (cw - 52) * (0.6 + next() * 0.4), 6, 'strong'),
				bar(x + 46, y + 38, (cw - 52) * 0.7, 4, 'soft'),
				bar(x + 46, y + 47, (cw - 52) * (0.4 + next() * 0.5), 4, 'soft')
			);
		}
	}
	return out;
}

/** The board: squared paper, a few strokes in the drawing inks, and notes stuck up. */
function whiteboard({ w, h }: Size): Shape[] {
	const out: Shape[] = [];
	for (let x = 15; x < w; x += 15) out.push(rect(x, 0, 0.6, h, { fill: 'faint' }, 0));
	for (let y = 15; y < h; y += 15) out.push(rect(0, y, w, 0.6, { fill: 'faint' }, 0));
	const pen = (d: string, stroke: Tone, line = 2.6): Shape => ({ kind: 'path', d, stroke, line });
	const note = (x: number, y: number, s: number, fill: Tone): Shape[] => [
		rect(x, y, s, s, { fill }, 1.5),
		bar(x + 6, y + 8, s * 0.6, 4, 'paper'),
		bar(x + 6, y + 17, s * 0.45, 4, 'paper')
	];
	out.push(
		pen('M18 50c13-29 31-35 42-13s25 22 39-3 29-28 42-5', 'p1'),
		pen('M36 118c-2-17 15-27 30-20s20 26 5 35-32 3-35-15Z', 'p3'),
		pen('M120 130c20-6 39-21 56-46M163 82l14 0-3 14', 'p4', 2.2),
		...note(170, 16, 50, 'p2'),
		...note(w - 70, 96, 44, 'p1'),
		pen(`M${w - 120} 30c10 18 30 24 50 8`, 'p3')
	);
	return out;
}

/** The board's asks: what each wants, who asked, and how far along it is. */
function rainshare({ w, h }: Size): Shape[] {
	const next = lengths(10);
	const out: Shape[] = [];
	for (let y = 0, i = 0; y < h; y += 44, i++) {
		if (i) out.push(rule(0, y, w));
		const open = i % 3 === 0;
		out.push(
			bar(PAD, y + 11, (w - 80) * (0.5 + next() * 0.45), 6.5, 'strong'),
			person(PAD + 5, y + 29, 5, i + 1),
			bar(PAD + 14, y + 27, 34 + next() * 20, 4.5, 'soft'),
			bar(PAD + 64, y + 27, 24 + next() * 20, 4.5, 'soft'),
			rect(
				w - PAD - 44,
				y + 13,
				44,
				17,
				open ? { fill: 'ink' } : { fill: 'paper', stroke: 'edge', line: 1 },
				8.5
			),
			bar(w - PAD - 34, y + 19, 24, 4.5, open ? 'on' : 'soft')
		);
	}
	return out;
}

/**
 * Each room's sketch. Landmarks has none: its tile already has a door to each
 * of its landmarks where a sketch would be. The Map's is the map itself.
 */
export const SKETCHES: Partial<Record<RoomId, (size: Size) => Shape[]>> = {
	chat,
	feed,
	listening,
	forum,
	lab,
	arcade,
	icebreakers,
	polls,
	directory,
	whiteboard,
	rainshare
};

/** Whether a room's tile shows a glimpse of what is in it. */
export const hasView = (id: RoomId) => id === 'map' || id in SKETCHES;
