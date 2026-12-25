/**
 * A drawing for each page: what is in the room, in outline, as bars and
 * discs where its lines and its people would be, like the bones a room shows
 * while it loads. No names, posts or numbers are made up: what is real is
 * what the site itself holds, such as the Map, an account's place on it and
 * the landmarks' names.
 *
 * Every scene but the Map and Home's floor is drawn in a box SCENE_W by
 * SCENE_H and made to fit wherever it is put (tile.ts).
 */

import { GAME_IDS, GAMES, type Art } from '#lib/arcade/board.ts';
import { ELSEWHERE, ELSEWHERE_IDS } from '#lib/arcade/elsewhere.ts';
import { GROUP } from '#lib/atproto/config.ts';
import type { GameId } from '#lib/data/types.ts';
import { outlinesIn } from '#lib/directory/ground.ts';
import type { Member } from '#lib/directory/members.ts';
import { subColor, subOn, subroomsOf, type RoomId } from '#lib/rooms.ts';
import { GROUP_NAME } from '#lib/site.ts';
import type { Card, Scene } from './cards.ts';
import { box, crown, disc, grid, mark, markInks, n, path, place, rule, within } from './draw.ts';
import { mix, type Inks } from './inks.ts';
import { plan, PLAN_ROOMS } from './plan.ts';
import { write } from './type.ts';
import { world } from './world.ts';

export const SCENE_W = 480;
export const SCENE_H = 420;

export type Tone = {
	set: Inks;
	ink: string;
	on: string;
	/** A panel, and its edge. */
	paper: string;
	edge: string;
	/** A bar that stands for a name or a title, one that stands for a line of text, and a tint for a block. */
	strong: string;
	soft: string;
	faint: string;
	/** The inks people's discs wear. */
	people: string[];
};

export function tone(set: Inks, ink: string, on: string): Tone {
	const paper = set['bg-elevated'];
	return {
		set,
		ink,
		on,
		paper,
		edge: mix(ink, 36, paper),
		strong: mix(ink, 62, paper),
		soft: mix(ink, 22, paper),
		faint: mix(ink, 10, paper),
		people: [1, 2, 3, 4].map((i) => set[`data-${i}`])
	};
}

const bar = (x: number, y: number, w: number, h: number, fill: string) =>
	box(x, y, w, h, { fill, r: Math.min(3, h / 2) });

const panel = (t: Tone, x: number, y: number, w: number, h: number) =>
	box(x, y, w, h, { fill: t.paper, stroke: t.edge, line: 1.5, r: 4 });

const person = (t: Tone, x: number, y: number, r: number, who: number) =>
	disc(x, y, r, { fill: t.people[who % t.people.length] });

/* ---------- The rooms ---------- */

/** Lines of talk, each with whoever said it, and the box to say something in. */
function chat(t: Tone): string {
	const lines: [number, number, number[]][] = [
		[0, 84, [250]],
		[1, 60, [330, 190]],
		[2, 104, [150]],
		[0, 84, [290]],
		[3, 70, [220, 300]]
	];
	let out = panel(t, 0, 0, SCENE_W, SCENE_H);
	let y = 20;
	for (const [who, name, text] of lines) {
		out += person(t, 38, y + 18, 18, who) + bar(70, y + 2, name, 10, t.strong);
		text.forEach((w, i) => (out += bar(70, y + 22 + i * 20, w, 12, t.soft)));
		y += 40 + text.length * 20;
	}
	return (
		out +
		rule(1, 356, SCENE_W - 1, 356, t.edge, 1.5) +
		bar(20, 383, 150, 12, t.soft) +
		box(388, 370, 74, 36, { fill: t.ink, r: 3 }) +
		bar(406, 384, 38, 8, t.on)
	);
}

/** One post in the feed: who, what they said, and the row of things to do with it. */
function post(t: Tone, y: number, h: number, who: number, text: number[], picture = 0): string {
	let out =
		panel(t, 0, y, SCENE_W, h) +
		person(t, 34, y + 34, 18, who) +
		bar(64, y + 20, 116, 10, t.strong) +
		bar(64, y + 38, 78, 8, t.soft);
	let at = y + 68;
	for (const w of text) {
		out += bar(20, at, w, 12, t.soft);
		at += 20;
	}
	if (picture) {
		out += box(20, at + 4, SCENE_W - 40, picture, { fill: t.faint, r: 3 });
		at += picture + 14;
	}
	for (let i = 0; i < 4; i++) out += bar(20 + i * 104, at + 8, 36, 10, i === 2 ? t.strong : t.soft);
	return out;
}

function feed(t: Tone): string {
	return post(t, 0, 148, 1, [420, 300]) + post(t, 164, 280, 2, [360], 136);
}

/** A list of threads: a title, who started it and when, and how many replies. */
function forum(t: Tone): string {
	const titles = [300, 220, 336, 180, 268];
	let out = panel(t, 0, 0, SCENE_W, SCENE_H);
	titles.forEach((w, i) => {
		const y = i * 84;
		if (i) out += rule(1, y, SCENE_W - 1, y, t.edge, 1.5);
		out +=
			bar(22, y + 24, w, 13, t.strong) +
			bar(22, y + 50, 96 + (i % 3) * 22, 9, t.soft) +
			box(404, y + 26, 54, 32, {
				stroke: t.edge,
				line: 1.5,
				r: 3,
				fill: i === 0 ? t.ink : t.paper
			}) +
			bar(420, y + 37, 22, 9, i === 0 ? t.on : t.soft);
	});
	return out;
}

/** A picture from the Arcade (src/lib/arcade/GameArt.svelte draws the same on the site), `size` across, in one ink. */
function artwork(art: Art, x: number, y: number, size: number, stroke: string, line = 5) {
	const s = size / 120;
	const round = { stroke, line, cap: 'round' as const, join: 'round' as const };
	const inner =
		(art.rings ?? []).map(([cx, cy, r]) => disc(cx, cy, r, { stroke, line })).join('') +
		(art.lines ?? []).map((d) => path(d, round)).join('') +
		(art.dots ?? []).map(([cx, cy, r]) => disc(cx, cy, r, { fill: stroke })).join('');
	return place(x, y, s, inner);
}

/** A game's picture from the Arcade's front page (GAMES in src/lib/arcade/board.ts). */
const gameArt = (game: GameId, x: number, y: number, size: number, stroke: string, line = 5) =>
	artwork(GAMES[game].art, x, y, size, stroke, line);

/**
 * The Arcade's front page: the standings in one line, the wide cabinet of a
 * game made elsewhere with its high scores on the screen, and a cabinet for
 * each game made here.
 */
function arcade(t: Tone): string {
	const screen = t.set['fill-primary'];
	const lit = t.set['text-on-accent'];
	const dim = mix(lit, 62, screen);

	let out =
		box(0, 0, SCENE_W, 40, { fill: t.faint, stroke: t.edge, line: 1.5, r: 4 }) +
		bar(16, 14, 84, 12, t.strong) +
		bar(404, 15, 60, 10, t.soft);
	for (let i = 0; i < 3; i++)
		out += bar(120 + i * 60, 15, 8, 10, t.soft) + person(t, 146 + i * 60, 20, 10, i);

	const top = 54;
	out +=
		box(0, top, SCENE_W, 132, { fill: screen, r: 4 }) +
		box(1.5, top + 92, SCENE_W - 3, 38.5, { fill: t.paper, r: 2 }) +
		box(16, top + 16, 60, 60, { fill: t.ink, r: 3 }) +
		artwork(ELSEWHERE[ELSEWHERE_IDS[0]].art, 26, top + 26, 40, t.on, 8) +
		bar(92, top + 26, 196, 14, lit) +
		bar(92, top + 52, 128, 8, dim) +
		box(16, top + 101, 56, 21, { fill: screen, r: 3 }) +
		bar(30, top + 108, 28, 7, lit) +
		bar(86, top + 107, 150, 9, t.soft) +
		bar(398, top + 107, 66, 9, t.soft);
	for (let row = 0; row < 2; row++) {
		const y = top + 30 + row * 26;
		out +=
			bar(326, y, 38, 9, dim) +
			bar(374, y, 54 - row * 6, 9, lit) +
			person(t, 448, y + 4.5, 7, row + 1);
	}

	const gap = 12;
	const across = 3;
	const w = (SCENE_W - gap * (across - 1)) / across;
	const h = (SCENE_H - 198 - gap) / 2;
	GAME_IDS.forEach((game, g) => {
		const x = (g % across) * (w + gap);
		const y = 198 + Math.floor(g / across) * (h + gap);
		out +=
			panel(t, x, y, w, h) +
			box(x + 1.5, y + 1.5, w - 3, 55, { fill: t.faint, r: 2 }) +
			rule(x + 1, y + 57, x + w - 1, y + 57, t.edge, 1.5) +
			gameArt(game, x + w / 2 - 19, y + 10, 38, t.ink, 8) +
			disc(x + w - 15, y + 43, 6, { fill: t.ink }) +
			bar(x + 12, y + 68, 88 - (g % 2) * 16, 10, t.strong) +
			bar(x + 12, y + 86, 34, 8, t.soft) +
			person(t, x + 59, y + 90, 5.5, g + 1) +
			bar(x + 70, y + 86, 58 - (g % 3) * 9, 8, t.soft);
	});
	return out;
}

/** The day's question, and a few answers under it. */
function icebreakers(t: Tone): string {
	let out =
		panel(t, 0, 0, SCENE_W, 152) +
		box(0, 0, SCENE_W, 6, { fill: t.ink, r: 3 }) +
		bar(22, 30, 112, 9, t.soft) +
		bar(22, 58, 396, 22, t.strong) +
		bar(22, 92, 250, 22, t.strong);
	[336, 250, 384].forEach((w, i) => {
		const y = 170 + i * 86;
		out +=
			panel(t, 0, y, SCENE_W, 72) +
			person(t, 34, y + 36, 17, i + 1) +
			bar(64, y + 20, 88 + i * 12, 10, t.strong) +
			bar(64, y + 42, w, 12, t.soft);
	});
	return out;
}

/** Two polls: the question, who asked it, and each answer with the share of the votes it has. */
function polls(t: Tone): string {
	const poll = (
		y: number,
		h: number,
		who: number,
		question: number,
		answers: [number, number][]
	) => {
		let out =
			panel(t, 0, y, SCENE_W, h) +
			bar(20, y + 22, question, 15, t.strong) +
			person(t, 30, y + 60, 10, who) +
			bar(48, y + 56, 104, 9, t.soft);
		answers.forEach(([share, name], i) => {
			const top = y + 82 + i * 38;
			// The answer in front is filled in the room's ink, as the one that won is.
			const first = i === 0;
			out +=
				box(20, top, 440, 30, { fill: t.faint, r: 3 }) +
				box(20, top, 440 * share, 30, { fill: first ? t.ink : t.soft, r: 3 }) +
				bar(32, top + 10, name, 10, first ? t.on : t.strong) +
				bar(418, top + 10, 30, 10, t.strong);
		});
		return out + bar(20, y + h - 26, 118, 9, t.soft);
	};
	return (
		poll(0, 236, 2, 316, [
			[0.58, 132],
			[0.27, 84],
			[0.15, 40]
		]) +
		poll(252, 168, 0, 244, [
			[0.64, 150],
			[0.36, 96]
		])
	);
}

/** What is playing now, as two cards; the listens by hour; and the most played, with a bar for its plays and who played it. */
function listening(t: Tone): string {
	let out = '';
	[0, 248].forEach((x, i) => {
		out +=
			panel(t, x, 0, 232, 116) +
			box(x, 0, 232, 6, { fill: t.ink, r: 3 }) +
			box(x + 14, 22, 64, 64, { fill: t.faint, r: 3 });
		// The bars on a cover that say it is playing.
		[14, 22, 10].forEach((h, b) => (out += bar(x + 54 + b * 7, 80 - h, 4, h, t.ink)));
		out +=
			bar(x + 92, 26, [104, 86][i], 12, t.strong) +
			bar(x + 92, 48, [72, 94][i], 9, t.soft) +
			person(t, x + 100, 72, 8, i + 1) +
			bar(x + 114, 68, 64, 8, t.soft) +
			box(x + 92, 88, 52, 16, { stroke: t.edge, line: 1.5, r: 3 }) +
			box(x + 150, 88, 66, 16, { stroke: t.edge, line: 1.5, r: 3 });
	});
	const columns = [70, 42, 46, 60, 38, 34, 18, 10, 8, 12, 22, 30, 46, 28, 24, 36];
	columns.forEach((h, i) => (out += bar(8 + i * 29, 236 - h, 22, h, t.ink)));
	out += box(0, 236, SCENE_W, 1.5, { fill: t.edge });
	[
		[168, 96, 1, 2],
		[132, 120, 0.7, 1],
		[150, 80, 0.55, 3]
	].forEach(([name, by, share, who], i) => {
		const y = 262 + i * 54;
		out +=
			bar(0, y + 6, 10, 10, t.soft) +
			box(22, y, 40, 40, { fill: t.faint, r: 3 }) +
			bar(76, y + 4, name, 11, t.strong) +
			bar(76, y + 22, by, 9, t.soft) +
			box(300, y + 14, 120, 12, { fill: t.faint, r: 2 }) +
			box(300, y + 14, 120 * share, 12, { fill: t.soft, r: 2 }) +
			box(300, y + 14, 3, 12, { fill: t.ink }) +
			person(t, 446, y + 20, 9, who) +
			person(t, 466, y + 20, 9, who + 1);
	});
	return out;
}

/** The Directory's cards: the mark lit where the account is, its number, its picture, its name. */
function directory(t: Tone): string {
	let out = '';
	for (let i = 0; i < 6; i++) {
		const x = (i % 2) * 248;
		const y = Math.floor(i / 2) * 145;
		out +=
			panel(t, x, y, 232, 130) +
			rule(x + 1, y + 34, x + 231, y + 34, t.edge, 1.5) +
			mark(x + 9, y + 6, 23, markInks(t.set), i % 3) +
			bar(x + 40, y + 13, 46, 9, t.soft) +
			bar(x + 166, y + 13, 54, 9, t.soft) +
			box(x + 12, y + 48, 66, 66, { fill: t.people[(i * 3 + 1) % 4], r: 3 }) +
			bar(x + 92, y + 56, [112, 84, 120, 96, 74, 104][i], 13, t.strong) +
			bar(x + 92, y + 80, 86, 9, t.soft) +
			bar(x + 92, y + 98, 118, 9, t.soft);
	}
	return out;
}

/** The board: its grid, a few strokes, notes stuck on it, and the tools along the bottom. */
function board(t: Tone): string {
	const [violet, orange, green, slate] = t.people;
	const pen = (d: string, stroke: string, line = 5) =>
		path(d, { stroke, line, cap: 'round', join: 'round' });
	const note = (x: number, y: number, size: number, ink: string, lines: number[]) =>
		box(x, y, size, size, { fill: mix(ink, 24, t.paper), r: 2 }) +
		lines.map((w, i) => bar(x + 12, y + 16 + i * 20, w, 9, mix(ink, 62, t.paper))).join('');
	return (
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		within(
			1,
			1,
			SCENE_W - 2,
			SCENE_H - 2,
			3,
			grid(t.set, t.paper, { x: 0, y: 0, w: SCENE_W, h: SCENE_H }, 30) +
				pen('M36 150c26-58 62-70 84-26s50 44 78-6 58-56 84-10', violet) +
				pen('M66 250c-4-34 30-54 60-40s40 52 10 70-64 6-70-30Z', green) +
				pen('M214 300c40-12 78-42 112-92M300 206l28 0-6 28', slate, 4) +
				note(326, 34, 118, orange, [84, 60, 72]) +
				note(346, 250, 100, violet, [64, 48])
		) +
		panel(t, 150, 362, 180, 44) +
		[0, 1, 2, 3]
			.map((i) => box(164 + i * 40, 372, 24, 24, { fill: i ? t.soft : t.ink, r: 3 }))
			.join('')
	);
}

/** Posts, each with its votes down the side (up, the score, down). The first is voted up and wears the room's ink. */
function redthat(t: Tone): string {
	const titles = [300, 236, 330, 204];
	let out = '';
	titles.forEach((w, i) => {
		const y = i * 109;
		const up = i === 0;
		out +=
			panel(t, 0, y, SCENE_W, 93) +
			path(`M30 ${y + 16}l-10 12h20Z`, { fill: up ? t.ink : t.soft }) +
			bar(22, y + 40, 16, 10, up ? t.strong : t.soft) +
			path(`M30 ${y + 76}l-10 -12h20Z`, { fill: t.faint }) +
			bar(62, y + 18, w, 14, t.strong) +
			bar(62, y + 40, 76 + (i % 3) * 18, 8, t.faint) +
			person(t, 72, y + 68, 9, i + 2) +
			bar(88, y + 64, 84, 9, t.soft) +
			box(384, y + 56, 76, 24, { fill: t.paper, stroke: t.edge, line: 1.5, r: 12 }) +
			bar(398, y + 64, 48, 8, t.soft);
	});
	return out;
}

/** The board's asks: what each one wants, who asked and where it lives, and how far along it is. */
function rainshare(t: Tone): string {
	const titles = [286, 214, 318, 190];
	let out = '';
	titles.forEach((w, i) => {
		const y = i * 109;
		// The first is open and wears the room's ink. The rest are taken or done.
		const open = i === 0;
		out +=
			panel(t, 0, y, SCENE_W, 93) +
			bar(20, y + 22, w, 14, t.strong) +
			person(t, 30, y + 63, 10, i + 1) +
			bar(48, y + 59, 92, 9, t.soft) +
			bar(152, y + 59, 64 + (i % 2) * 28, 9, t.soft) +
			box(366, y + 30, 94, 32, {
				fill: open ? t.ink : t.paper,
				stroke: open ? t.ink : t.edge,
				line: 1.5,
				r: 16
			}) +
			bar(386, y + 41, 54, 10, open ? t.on : t.soft);
	});
	return out;
}

/** Albums: each one's cover (a hill and a sun), its title and who shared it. The newest wears the room's ink. */
function photos(t: Tone): string {
	let out = '';
	[
		[0, 0],
		[248, 0],
		[0, 214],
		[248, 214]
	].forEach(([x, y], i) => {
		const first = i === 0;
		out +=
			panel(t, x, y, 232, 206) +
			box(x, y, 232, 128, { fill: first ? t.ink : t.faint, r: 4 }) +
			disc(x + 176, y + 38, 14, { fill: first ? t.on : t.soft }) +
			path(`M${x} ${y + 128}V${y + 100}l52-40 40 30 46-48 94 70v16Z`, {
				fill: first ? t.on : t.soft
			}) +
			bar(x + 16, y + 146, [150, 118, 170, 104][i], 13, t.strong) +
			person(t, x + 24, y + 182, 8, i + 1) +
			bar(x + 40, y + 178, [72, 90, 64, 84][i], 9, t.soft);
	});
	return out;
}

/**
 * Two people and what ties them together, over a card with the note and the
 * two answers: you in the room's ink, and whoever it is still in outline, as
 * the room draws them (src/lib/pairwise/Pair.svelte).
 */
function pairwise(t: Tone): string {
	const ties = ['M176 76 384 62', 'M196 130 366 134', 'M168 182 392 194']
		.map((d) => path(d, { fill: 'none', stroke: t.set['data-3'], line: 8, cap: 'round' }))
		.join('');
	const you = path(
		'M58 58C74 22 122 34 150 30c40-6 66 20 58 54-6 24 12 40 6 72-8 40-46 32-66 52-26 24-74 22-92-8-14-24 2-42-8-68-8-22-2-50 10-74Z',
		{ fill: t.ink }
	);
	const them = path(
		'M364 40c26-22 58-4 86-10 38-8 70 14 66 50-2 24-20 34-12 62 10 38-14 74-52 72-26-2-42 14-72 4-36-12-38-44-28-68 8-20-14-34-12-60 2-22 8-38 24-50Z',
		{ fill: mix(t.set['data-2'], 12, t.paper), stroke: t.set['data-2'], line: 4, dash: '10 10' }
	);
	const dots = (at: [number, number][], fill: string) =>
		at.map(([x, y]) => disc(x, y, 11, { fill })).join('');
	const drawn =
		ties +
		you +
		them +
		dots(
			[
				[96, 80],
				[176, 76],
				[196, 130],
				[104, 176],
				[168, 182]
			],
			t.on
		) +
		dots(
			[
				[384, 62],
				[462, 84],
				[366, 134],
				[468, 160],
				[392, 194]
			],
			mix(t.set['data-2'], 45, t.paper)
		);
	return (
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		place(8, 12, 0.83, drawn) +
		rule(1, 222, SCENE_W - 1, 222, t.edge, 1.5) +
		bar(24, 250, 300, 18, t.strong) +
		bar(24, 290, 410, 12, t.soft) +
		bar(24, 312, 340, 12, t.soft) +
		box(24, 352, 150, 42, { fill: t.ink, r: 3 }) +
		bar(46, 368, 106, 10, t.on) +
		box(186, 352, 84, 42, { fill: t.paper, stroke: t.edge, line: 1.5, r: 3 }) +
		bar(208, 368, 40, 10, t.strong)
	);
}

/**
 * Music's board: a tape deck with its two reels, a row of knobs, a drum
 * machine's steps with the ones that sound in the room's ink, and keys along
 * the foot.
 */
function music(t: Tone): string {
	let out = panel(t, 0, 0, SCENE_W, 112) + box(0, 0, SCENE_W, 6, { fill: t.ink, r: 3 });
	// The deck: the tape runs from one reel to the other, with its name and the ways to play it beside.
	[62, 150].forEach((x, i) => {
		out +=
			disc(x, 60, 30, { fill: t.faint, stroke: t.edge, line: 1.5 }) +
			disc(x, 60, i ? 14 : 21, { fill: t.soft }) +
			disc(x, 60, 5, { fill: t.paper, stroke: t.edge, line: 1.5 });
	});
	out +=
		rule(62, 90, 150, 90, t.strong, 2) +
		bar(214, 30, 150, 14, t.strong) +
		bar(214, 54, 96, 9, t.soft) +
		box(214, 74, 54, 24, { fill: t.ink, r: 3 }) +
		path('M236 80v12l10-6z', { fill: t.on }) +
		box(276, 74, 54, 24, { stroke: t.edge, line: 1.5, r: 3 }) +
		disc(303, 86, 6, { fill: t.ink });
	[14, 30, 22, 38, 18].forEach((h, i) => (out += bar(392 + i * 14, 98 - h, 8, h, t.soft)));

	// The knobs, each turned a different way.
	out += panel(t, 0, 124, SCENE_W, 84);
	[-2.2, -0.9, 0.4, 1.6, -1.4, 0.9, 2.1].forEach((turn, i) => {
		const x = 42 + i * 66;
		out +=
			disc(x, 158, 19, { fill: t.paper, stroke: t.edge, line: 1.5 }) +
			rule(
				x,
				158,
				x + Math.sin(turn) * 15,
				158 - Math.cos(turn) * 15,
				i === 2 ? t.ink : t.strong,
				3
			) +
			bar(x - 16, 188, 32, 7, t.soft);
	});

	// The drum machine: four sounds down, sixteen steps across.
	out += panel(t, 0, 220, SCENE_W, 116);
	const beats = [[0, 4, 8, 12], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14, 15], [10]];
	beats.forEach((row, r) => {
		for (let step = 0; step < 16; step++) {
			const on = row.includes(step);
			out += box(14 + step * 28.5, 232 + r * 24, 24, 19, {
				fill: on ? t.ink : step % 4 ? t.faint : t.soft,
				r: 2
			});
		}
	});

	// The keys, with the ones the scale starts on tinted.
	for (let key = 0; key < 11; key++)
		out += box(key * 44, 348, 40, 72, {
			fill: key % 5 ? t.paper : t.faint,
			stroke: t.edge,
			line: 1.5,
			r: 3
		});
	return out;
}

/** Tangled: the code's files, folders first, and the line of changes that made them, the newest in the room's ink. */
function forge(t: Tone): string {
	const names = [132, 96, 160, 118, 84];
	let out =
		panel(t, 0, 0, SCENE_W, 282) +
		bar(20, 22, 168, 14, t.strong) +
		box(372, 14, 88, 30, { fill: t.ink, r: 15 }) +
		bar(390, 24, 52, 10, t.on);
	names.forEach((w, i) => {
		const y = 62 + i * 42;
		const folder = i < 2;
		out +=
			rule(0, y, SCENE_W, y, t.edge, 1) +
			(folder
				? path(`M20 ${y + 14}h7l3 3h12v13h-22Z`, { fill: t.soft })
				: box(22, y + 11, 16, 20, { fill: t.paper, stroke: t.strong, line: 1.5, r: 2 })) +
			bar(54, y + 16, w, 10, folder ? t.strong : t.soft) +
			bar(244, y + 16, 140 - (i % 3) * 22, 10, t.faint) +
			bar(410, y + 16, 50, 10, t.soft);
	});
	const line = 362;
	out += panel(t, 0, 304, SCENE_W, 116) + rule(40, line, 440, line, t.edge, 3);
	[40, 140, 240, 340].forEach((x) => {
		out += disc(x, line, 9, { fill: t.paper, stroke: t.strong, line: 3 });
	});
	return out + disc(440, line, 13, { fill: t.ink });
}

/** The name of the token a colour is: `data-2` for `var(--data-2)`. */
const token = (color: string) => color.slice('var(--'.length, -1);

/**
 * The doors on a room's front page, each in its own ink, as they stand
 * there: the three landmarks, or the Whiteboard and Music in Create.
 */
function doors(t: Tone, room: RoomId): string {
	const list = subroomsOf(room);
	const gap = 18;
	const h = (SCENE_H - gap * (list.length - 1)) / list.length;
	const widths = [
		[330, 210],
		[300, 240],
		[350, 180]
	];
	let out = '';
	list.forEach((door, i) => {
		const y = i * (h + gap);
		const ink = t.set[token(subColor(door))];
		const on = t.set[token(subOn(door))];
		out +=
			box(0, y, SCENE_W, h, { fill: t.paper, stroke: mix(ink, 45, t.paper), line: 1.5, r: 4 }) +
			path(`M0 ${y + 4}a4 4 0 0 1 4 -4h${SCENE_W - 8}a4 4 0 0 1 4 4v52H0Z`, { fill: ink }) +
			write(door.name, { x: 20, y: y + 38, face: 'display', size: 26, fill: on }) +
			path(`M${SCENE_W - 46} ${y + 28}h18m-7 -7 7 7 -7 7`, { stroke: on, line: 2.5 });
		// As many lines under the name as the door has room for.
		for (let line = 0; y + 76 + line * 22 + 11 < y + h - 12; line++) {
			out += bar(20, y + 76 + line * 22, widths[i % 3][line % 2], 11, mix(ink, 24, t.paper));
		}
	});
	return out;
}

const landmarks = (t: Tone) => doors(t, 'landmarks');
/** Create's front. Its id is the Whiteboard's, which was the whole room (src/lib/rooms.ts). */
const whiteboard = (t: Tone) => doors(t, 'whiteboard');

/** The reigning chicken's post under its crown, and the figures the room keeps. */
function topChicken(t: Tone): string {
	let out =
		panel(t, 0, 0, SCENE_W, 250) +
		box(0, 0, SCENE_W, 6, { fill: t.ink, r: 3 }) +
		crown(22, 28, 60, t.ink) +
		bar(98, 34, 230, 18, t.strong) +
		person(t, 42, 124, 22, 1) +
		bar(78, 108, 124, 11, t.strong) +
		bar(78, 130, 88, 9, t.soft) +
		bar(22, 172, 190, 11, t.soft) +
		bar(22, 196, 150, 11, t.soft) +
		box(260, 88, 198, 140, { fill: t.faint, r: 3 }) +
		bar(276, 106, 150, 10, t.soft) +
		bar(276, 126, 110, 10, t.soft);
	for (let i = 0; i < 3; i++) {
		const x = i * 164;
		out +=
			panel(t, x, 268, 152, 152) +
			bar(x + 16, 288, 72, 9, t.soft) +
			bar(x + 16, 314, [70, 54, 96][i], 32, t.strong) +
			bar(x + 16, 366, 110, 9, t.soft);
	}
	return out;
}

/** A wall of the museum: pieces hung side by side, each with its label. */
function museum(t: Tone): string {
	const frames: [number, number, number, number][] = [
		[0, 0, 150, 204],
		[0, 220, 150, 200],
		[165, 0, 150, 142],
		[165, 158, 150, 166],
		[165, 340, 150, 80],
		[330, 0, 150, 232],
		[330, 248, 150, 172]
	];
	return frames
		.map(([x, y, w, h], i) => {
			const ink = t.people[(i * 2 + 1) % 3];
			const label = h > 120;
			return (
				panel(t, x, y, w, h) +
				box(x + 10, y + 10, w - 20, h - (label ? 42 : 20), {
					fill: mix(ink, 26 + (i % 3) * 8, t.paper),
					r: 2
				}) +
				(label ? bar(x + 10, y + h - 22, 60 + (i % 3) * 18, 9, t.soft) : '')
			);
		})
		.join('');
}

/** Sites the bot has built: each a small window with a page in it. */
function bisk(t: Tone): string {
	let out = '';
	for (let i = 0; i < 4; i++) {
		const x = (i % 2) * 248;
		const y = Math.floor(i / 2) * 218;
		out +=
			panel(t, x, y, 232, 202) +
			rule(x + 1, y + 28, x + 231, y + 28, t.edge, 1.5) +
			[0, 1, 2].map((d) => disc(x + 16 + d * 13, y + 14, 4, { fill: t.soft })).join('') +
			bar(x + 64, y + 9, 120, 10, t.faint) +
			box(x + 12, y + 40, 208, 74, { fill: i % 3 === 0 ? t.soft : t.faint, r: 3 }) +
			bar(x + 12, y + 128, [150, 118, 96, 140][i], 12, t.strong) +
			bar(x + 12, y + 152, 190, 9, t.soft) +
			bar(x + 12, y + 170, 126, 9, t.soft);
	}
	return out;
}

/** The circle game: a circle drawn by hand on squared paper, and the true one it is held against. */
function circle(t: Tone): string {
	return (
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		within(
			1,
			1,
			SCENE_W - 2,
			SCENE_H - 2,
			3,
			grid(t.set, t.paper, { x: 0, y: 0, w: SCENE_W, h: SCENE_H }, 30)
		) +
		disc(240, 210, 132, { stroke: t.edge, line: 2, dash: '7 9' }) +
		place(60, 30, 3, path(GAMES.circle.art.lines![0], { stroke: t.ink, line: 3.6, cap: 'round' }))
	);
}

/** The reaction game: the block that changes colour, and the five rounds. */
function reaction(t: Tone): string {
	const go = t.set['go'];
	let out =
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		box(20, 20, 440, 300, { fill: go, r: 4 }) +
		gameArt('reaction', 150, 80, 180, t.set['on-go']);
	for (let i = 0; i < 5; i++) {
		out += box(20 + i * 90, 346, 80, 54, {
			fill: i < 3 ? mix(go, 18, t.paper) : t.paper,
			stroke: i < 3 ? mix(go, 60, t.paper) : t.edge,
			line: 1.5,
			r: 3
		});
		if (i < 3) out += bar(36 + i * 90, 368, 48, 10, mix(go, 70, t.paper));
	}
	return out;
}

/** Ten seconds: the pad while the clock runs out of sight, a stopwatch on it, and the last few tries. */
function seconds(t: Tone): string {
	let out =
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		box(20, 20, 440, 300, { fill: t.faint, stroke: t.edge, line: 1.5, r: 4 }) +
		gameArt('seconds', 150, 74, 180, t.ink);
	for (let i = 0; i < 5; i++) {
		const done = i < 3;
		out += box(20 + i * 90, 346, 80, 54, {
			fill: t.paper,
			stroke: done ? t.strong : t.edge,
			line: 1.5,
			r: 3
		});
		if (done) out += bar(36 + i * 90, 368, 48, 10, t.strong);
	}
	return out;
}

/** Number memory: a number as a row of boxes, the time it has left on show, and the box to type it back in. */
function numbers(t: Tone): string {
	let out = panel(t, 0, 0, SCENE_W, SCENE_H);
	for (let i = 0; i < 7; i++) {
		const x = 35 + i * 60;
		out +=
			box(x, 56, 50, 74, { fill: t.paper, stroke: t.edge, line: 1.5, r: 4 }) +
			bar(x + 17, 74, 16, 38, t.strong);
	}
	out +=
		box(35, 152, 410, 8, { fill: t.faint, r: 4 }) +
		box(35, 152, 250, 8, { fill: t.ink, r: 4 }) +
		box(70, 222, 340, 60, { fill: t.paper, stroke: t.strong, line: 2, r: 4 });
	for (let i = 0; i < 4; i++) out += bar(150 + i * 34, 244, 22, 16, t.soft);
	return (
		out +
		rule(292, 238, 292, 266, t.ink, 2.5) +
		box(176, 314, 128, 46, { fill: t.ink, r: 4 }) +
		bar(206, 333, 68, 9, t.on)
	);
}

/** Target practice: a square of squared paper, a target on it, and where the last few were hit. */
function targets(t: Tone): string {
	const ring = (x: number, y: number, r: number, look: { fill?: string; stroke?: string }) =>
		disc(x, y, r, { line: 3, ...look });
	let out =
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		within(
			1,
			1,
			SCENE_W - 2,
			SCENE_H - 2,
			3,
			grid(t.set, t.paper, { x: 0, y: 0, w: SCENE_W, h: SCENE_H }, 42)
		);
	(
		[
			[96, 92, 0.25],
			[170, 300, 0.45],
			[392, 120, 0.7]
		] as const
	).forEach(([x, y, o]) => (out += disc(x, y, 30, { stroke: t.ink, line: 3, opacity: o })));
	return (
		out +
		ring(300, 250, 46, { fill: t.ink }) +
		ring(300, 250, 34, { fill: t.on }) +
		ring(300, 250, 22, { fill: t.ink }) +
		ring(300, 250, 10, { fill: t.on })
	);
}

/** Typing speed: lines of words, the ones typed gone quiet and the one in hand marked, the time left, and the field they go into. */
function typing(t: Tone): string {
	const rows = [
		[58, 34, 82, 46, 70, 40],
		[40, 76, 58, 90, 46],
		[66, 44, 84, 38, 60, 48]
	];
	let out = panel(t, 0, 0, SCENE_W, SCENE_H);
	rows.forEach((row, r) => {
		const y = 46 + r * 52;
		let x = 35;
		row.forEach((w, i) => {
			// The first line and the start of the second have been typed; the third word of the second is in hand.
			const hand = r === 1 && i === 2;
			const done = r === 0 || (r === 1 && i < 2);
			if (hand) {
				out +=
					box(x - 8, y - 11, w + 16, 38, { fill: t.soft, r: 4 }) +
					bar(x, y, 30, 16, t.ink) +
					rule(x + 34, y - 5, x + 34, y + 21, t.ink, 2.5) +
					bar(x + 38, y, w - 38, 16, t.strong);
			} else {
				out += bar(x, y, w, 16, done ? t.soft : t.strong);
			}
			x += w + 14;
		});
	});
	out +=
		box(35, 206, 410, 8, { fill: t.faint, r: 4 }) +
		box(35, 206, 250, 8, { fill: t.ink, r: 4 }) +
		box(35, 240, 410, 62, { fill: t.paper, stroke: t.strong, line: 2, r: 4 }) +
		bar(55, 263, 30, 16, t.soft) +
		rule(92, 257, 92, 285, t.ink, 2.5);
	for (let i = 0; i < 5; i++) {
		const kept = i < 3;
		out += box(35 + i * 84, 334, 74, 50, {
			fill: t.paper,
			stroke: kept ? t.strong : t.edge,
			line: 1.5,
			r: 3
		});
		if (kept) out += bar(50 + i * 84, 354, 44, 10, t.strong);
	}
	return out;
}

/* ---------- The pages that are not rooms ---------- */

/** About: the mark, which is the simcluster in small, eleven accounts in three communities. */
function about(t: Tone): string {
	return panel(t, 0, 0, SCENE_W, SCENE_H) + mark(60, 30, 360, markInks(t.set));
}

/** The group: its face, and its members. */
function group(t: Tone): string {
	const text = t.set['text-primary'];
	let out =
		panel(t, 0, 0, SCENE_W, 178) +
		mark(22, 22, 76, markInks(t.set)) +
		write(GROUP_NAME, { x: 116, y: 62, face: 'display', size: 34, fill: text }) +
		write(`@${GROUP.handle}`, {
			x: 116,
			y: 88,
			face: 'mono',
			size: 15,
			fill: t.set['text-tertiary']
		}) +
		bar(22, 124, 400, 11, t.soft) +
		bar(22, 146, 270, 11, t.soft) +
		panel(t, 0, 196, SCENE_W, 224) +
		bar(22, 218, 96, 10, t.strong);
	for (let row = 0; row < 3; row++) {
		for (let i = 0; i < 8; i++) {
			out += person(t, 46 + i * 55.5, 268 + row * 52, 20, row * 3 + i * 5 + ((i * row) % 2));
		}
	}
	return out;
}

/** Settings: who sees where you are, then the look of the site, light or dark and the palette it wears. */
function settings(t: Tone): string {
	let out =
		panel(t, 0, 0, SCENE_W, 104) +
		bar(20, 22, 196, 14, t.strong) +
		bar(20, 52, 400, 10, t.soft) +
		bar(20, 72, 268, 10, t.soft) +
		panel(t, 0, 120, SCENE_W, 300) +
		bar(20, 142, 132, 14, t.strong);
	// System, light or dark: the one that is on is tinted.
	for (let i = 0; i < 3; i++) {
		const x = 20 + i * 148;
		out +=
			box(x, 172, 144, 34, {
				fill: i ? t.paper : t.soft,
				stroke: i ? t.edge : t.strong,
				line: 1.5,
				r: 3
			}) + bar(x + 46, 184, 52, 10, i ? t.soft : t.strong);
	}
	// The palettes, each a row of its four inks. The site's own is the one picked.
	const rows = [
		t.people,
		...[62, 40, 24].map((share) => [16, 9, -4, -12].map((d) => mix(t.ink, share + d, t.paper)))
	];
	rows.forEach((row, i) => {
		const y = 220 + i * 48;
		if (!i) out += box(12, y, 456, 44, { fill: t.faint, stroke: t.edge, line: 1.5, r: 3 });
		out += box(20, y + 6, 70, 32, { fill: t.paper, stroke: t.edge, line: 1.5, r: 3 });
		row.forEach((ink, k) => (out += box(27 + k * 15, y + 12, 11, 20, { fill: ink, r: 1.5 })));
		out +=
			bar(104, y + 10, [84, 132, 100, 124][i], 11, t.strong) +
			bar(104, y + 28, [210, 180, 196, 150][i], 8, t.soft);
	});
	return out;
}

/** Notifications: an announcement across the top, then a list, the newest marked as new. */
function notifications(t: Tone): string {
	let out =
		box(0, 0, SCENE_W, 96, { fill: t.faint, stroke: t.strong, line: 1.5, r: 4 }) +
		bar(20, 20, 120, 10, t.strong) +
		bar(20, 44, 410, 11, t.soft) +
		bar(20, 64, 300, 11, t.soft) +
		panel(t, 0, 112, SCENE_W, 308);
	const rows: [number, number, number, boolean][] = [
		[0, 150, 260, true],
		[2, 110, 300, true],
		[1, 170, 220, false],
		[3, 130, 280, false],
		[0, 96, 240, false]
	];
	rows.forEach(([who, name, text, fresh], i) => {
		const y = 124 + i * 58;
		if (fresh) out += box(8, y, SCENE_W - 16, 52, { fill: t.faint, r: 3 });
		out +=
			person(t, 40, y + 26, 16, who) +
			bar(68, y + 12, name, 10, t.strong) +
			bar(68, y + 30, text, 9, t.soft);
		if (fresh) out += disc(SCENE_W - 28, y + 26, 5, { fill: t.ink });
		if (i < rows.length - 1) out += rule(20, y + 55, SCENE_W - 20, y + 55, t.faint, 1);
	});
	return out;
}

/* ---------- The map ---------- */

/**
 * The map's ground. With no account it is the Map room's picture. With one,
 * it is the small map on that account's card (src/lib/directory/Locator.svelte):
 * its communities stronger, and a ring round its own place.
 */
function mapScene(t: Tone, w: number, h: number, member?: Member): string {
	const { directory, ground } = world();
	if (!ground) return '';
	const edge = 14;
	const scale = Math.min(w / (ground.width + 2 * edge), h / (ground.height + 2 * edge));
	const ox = (w - ground.width * scale) / 2;
	const oy = (h - ground.height * scale) / 2;
	// A width on the card, in the map's own units.
	const px = (v: number) => v / scale;
	const inkOf = (c: number) => t.people[c % t.people.length];
	const mine = member ? directory.communities.indexOf(member.community) : -1;
	const own = mine < 0 ? t.ink : inkOf(mine);
	let out = '';

	ground.broad.forEach((d, c) => {
		const ink = inkOf(c);
		const lit = !member || c === mine;
		out += path(d, {
			fill: mix(ink, member ? (lit ? 16 : 7) : 15, t.paper),
			stroke: lit ? ink : mix(ink, 40, t.paper),
			line: px(lit ? 1.75 : 1.25)
		});
	});

	if (member) {
		member.path.slice(1).forEach((name, depth) => {
			const fill = depth ? own : mix(own, 42, t.paper);
			for (const d of outlinesIn(ground, name)) out += path(d, { fill, stroke: fill, line: px(1) });
		});
	}

	const finest = directory.levels.at(-1)?.cluster ?? [];
	const near = (i: number) =>
		!!member && member.path.length > 1 && finest[i] === finest[member.index];
	const text = t.set['text-primary'];
	let dots = '';
	let close = '';
	ground.x.forEach((x, i) => {
		if (member && i === member.index) return;
		if (near(i)) {
			close += disc(x, ground.y[i], 6.5, { fill: own, stroke: t.paper, line: px(1) });
		} else if (member) {
			dots += `<circle cx="${n(x)}" cy="${n(ground.y[i])}" r="4.5"/>`;
		} else {
			const c = directory.communities.indexOf(directory.members[i].community);
			dots += `<circle cx="${n(x)}" cy="${n(ground.y[i])}" r="5" fill="${inkOf(Math.max(0, c))}"/>`;
		}
	});
	out += member ? `<g fill="${text}" opacity="0.26">${dots}</g>${close}` : `<g>${dots}</g>`;

	if (member) {
		const [x, y] = [ground.x[member.index], ground.y[member.index]];
		out +=
			disc(x, y, 30, { stroke: text, line: px(2) }) +
			disc(x, y, 10, { fill: t.paper, stroke: text, line: px(2) });
	}
	return place(ox, oy, scale, out);
}

/** Home: the floor, without the clear cell round its edge, so it is the rooms that fill the box. */
function floor(t: Tone, w: number, h: number): string {
	const cell = Math.min(w / PLAN_ROOMS.w, h / PLAN_ROOMS.h);
	return plan({
		x: (w - PLAN_ROOMS.w * cell) / 2 - PLAN_ROOMS.x * cell,
		y: (h - PLAN_ROOMS.h * cell) / 2 - PLAN_ROOMS.y * cell,
		cell,
		set: t.set,
		names: true
	});
}

const SCENES: Record<Exclude<Scene, 'home' | 'map' | 'account'>, (t: Tone) => string> = {
	chat,
	feed,
	listening,
	forum,
	arcade,
	icebreakers,
	polls,
	directory,
	whiteboard,
	redthat,
	rainshare,
	forge,
	landmarks,
	photos,
	pairwise,
	board,
	music,
	'top-chicken': topChicken,
	museum,
	bisk,
	circle,
	reaction,
	seconds,
	numbers,
	targets,
	typing,
	about,
	group,
	settings,
	notifications
};

/** Whether a card's scene is the map, which is drawn to the size it is given and has no panel of its own. */
export const isMap = (card: Card) => card.scene === 'map' || card.scene === 'account';

/** A card's scene in a box w by h with its top left at 0, 0. */
export function scene(card: Card, t: Tone, w = SCENE_W, h = SCENE_H): string {
	if (card.scene === 'map' || card.scene === 'account') return mapScene(t, w, h, card.member);
	if (card.scene === 'home') return floor(t, w, h);
	const scale = Math.min(w / SCENE_W, h / SCENE_H);
	return place((w - SCENE_W * scale) / 2, (h - SCENE_H * scale) / 2, scale, SCENES[card.scene](t));
}
