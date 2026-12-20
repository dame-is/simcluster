/**
 * A drawing for each page: what is in the room, in outline.
 *
 * The site shows a room's shape before the room has loaded, as bars and
 * discs in the room's colour where its lines and its people will be (the
 * bones in src/app.css). A card's scene is that idea made into a picture:
 * the chat as lines of talk, the forum as a list of threads, the Directory
 * as cards. Nothing in one is real content. There are no names, no posts
 * and no numbers, since the site has no sample content anywhere else
 * either. The two that are real are the Map, which is the saved graph
 * drawn by the Map room's own code, and an account's place on it.
 *
 * Every scene is drawn in a box SCENE_W by SCENE_H and placed by whatever
 * uses it.
 */

import { GROUP } from '#lib/atproto/config.ts';
import { outlinesIn } from '#lib/directory/ground.ts';
import type { Member } from '#lib/directory/members.ts';
import { SUBROOMS } from '#lib/rooms.ts';
import { SITE_NAME } from '#lib/site.ts';
import type { Card, Scene } from './cards.ts';
import { box, crown, disc, grid, mark, markInks, n, path, place, rule, within } from './draw.ts';
import { mix, type Inks } from './inks.ts';
import { plan, planSize } from './plan.ts';
import { write } from './type.ts';
import { world } from './world.ts';

export const SCENE_W = 480;
export const SCENE_H = 420;

/** The colours a scene is drawn in: the page's ink, and what that ink makes on the paper. */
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
	let out = '';
	let y = 4;
	for (const [who, name, text] of lines) {
		out += person(t, 20, y + 18, 18, who) + bar(52, y + 2, name, 10, t.strong);
		text.forEach((w, i) => (out += bar(52, y + 22 + i * 20, w, 12, t.soft)));
		y += 44 + text.length * 20;
	}
	return (
		out +
		panel(t, 0, 356, SCENE_W, 60) +
		bar(18, 380, 150, 12, t.soft) +
		box(390, 368, 74, 36, { fill: t.ink, r: 3 }) +
		bar(408, 382, 38, 8, t.on)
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

/** Things members have made, each with its votes. */
function lab(t: Tone): string {
	let out = '';
	for (let i = 0; i < 4; i++) {
		const x = (i % 2) * 248;
		const y = Math.floor(i / 2) * 218;
		const voted = i === 0 || i === 3;
		out +=
			panel(t, x, y, 232, 202) +
			box(x + 12, y + 12, 208, 96, { fill: t.faint, r: 3 }) +
			bar(x + 12, y + 124, [132, 96, 150, 110][i], 12, t.strong) +
			bar(x + 12, y + 148, 150, 9, t.soft) +
			bar(x + 12, y + 166, 104, 9, t.soft) +
			box(x + 172, y + 152, 48, 36, {
				fill: voted ? t.ink : t.paper,
				stroke: voted ? t.ink : t.edge,
				line: 1.5,
				r: 3
			}) +
			path(`M${x + 189} ${y + 174}l7 -9 7 9Z`, { fill: voted ? t.on : t.strong });
	}
	return out;
}

/** The art each game has on the Arcade's front page (src/routes/arcade/+page.svelte). */
const GAME_ART = {
	circle: 'M60 14c27 1 45 20 46 45 1 28-20 47-46 47-27 0-46-20-46-46 0-25 17-44 42-46',
	reaction: 'M60 30v30l20 12'
};

function gameArt(
	t: Tone,
	game: 'circle' | 'reaction',
	x: number,
	y: number,
	size: number,
	stroke: string
) {
	const s = size / 120;
	const round = { stroke, line: 5, cap: 'round' as const, join: 'round' as const };
	const inner =
		game === 'circle'
			? path(GAME_ART.circle, round)
			: disc(60, 60, 44, { stroke, line: 5 }) + path(GAME_ART.reaction, round);
	return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})">${inner}</g>`;
}

/** The two games side by side, each with its scoreboard under it. */
function arcade(t: Tone): string {
	let out = '';
	(['circle', 'reaction'] as const).forEach((game, g) => {
		const x = g * 248;
		out +=
			panel(t, x, 0, 232, SCENE_H) +
			box(x + 12, 12, 208, 196, { fill: t.faint, r: 3 }) +
			gameArt(t, game, x + 46, 40, 140, t.ink) +
			bar(x + 12, 226, g ? 124 : 140, 13, t.strong);
		for (let row = 0; row < 4; row++) {
			const y = 262 + row * 38;
			out +=
				bar(x + 12, y + 4, 12, 10, t.soft) +
				person(t, x + 46, y + 9, 11, row + g) +
				bar(x + 66, y + 4, [84, 64, 96, 72][row], 10, t.soft) +
				bar(x + 176, y + 4, 44, 10, row === 0 ? t.strong : t.soft);
		}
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
function whiteboard(t: Tone): string {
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

/** The three landmarks, as they stand on the Landmarks room's front: each a door in its own ink. */
function landmarks(t: Tone): string {
	let out = '';
	SUBROOMS.forEach((sub, i) => {
		const y = i * 146;
		const ink = t.set[`data-${sub.ink}`];
		const on = t.set[`on-data-${sub.ink}`];
		out +=
			box(0, y, SCENE_W, 128, { fill: t.paper, stroke: mix(ink, 45, t.paper), line: 1.5, r: 4 }) +
			path(`M0 ${y + 4}a4 4 0 0 1 4 -4h${SCENE_W - 8}a4 4 0 0 1 4 4v52H0Z`, { fill: ink }) +
			write(sub.name, { x: 20, y: y + 38, face: 'display', size: 26, fill: on }) +
			path(`M${SCENE_W - 46} ${y + 28}h18m-7 -7 7 7 -7 7`, { stroke: on, line: 2.5 }) +
			bar(20, y + 76, [330, 300, 350][i], 11, mix(ink, 24, t.paper)) +
			bar(20, y + 98, [210, 240, 180][i], 11, mix(ink, 24, t.paper));
	});
	return out;
}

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
		`<g transform="translate(60 30) scale(3)">${path(GAME_ART.circle, { stroke: t.ink, line: 3.6, cap: 'round' })}</g>`
	);
}

/** The reaction game: the block that changes colour, and the five rounds. */
function reaction(t: Tone): string {
	const go = t.set['go'];
	let out =
		panel(t, 0, 0, SCENE_W, SCENE_H) +
		box(20, 20, 440, 300, { fill: go, r: 4 }) +
		gameArt(t, 'reaction', 150, 80, 180, t.set['on-go']);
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
		write(SITE_NAME, { x: 116, y: 62, face: 'display', size: 34, fill: text }) +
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

/* ---------- The map ---------- */

/**
 * The map's ground. With no account it is the Map room's picture: each
 * community's territory in its ink, and its accounts. With one, it is the
 * small map on that account's card (src/lib/directory/Locator.svelte): its
 * community stronger, the finer ones it is in stronger again, and a ring
 * round its own place.
 */
export function mapScene(t: Tone, w: number, h: number, member?: Member): string {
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
	return `<g transform="translate(${n(ox)} ${n(oy)}) scale(${n(scale)})">${out}</g>`;
}

/** Home: the floor, every room in its tint. */
function home(t: Tone): string {
	const cell = SCENE_W / 36;
	return plan({ x: 0, y: (SCENE_H - planSize(cell).h) / 2, cell, set: t.set });
}

const SCENES: Record<Exclude<Scene, 'map' | 'account'>, (t: Tone) => string> = {
	home,
	chat,
	feed,
	forum,
	lab,
	arcade,
	icebreakers,
	directory,
	whiteboard,
	landmarks,
	'top-chicken': topChicken,
	museum,
	bisk,
	circle,
	reaction,
	about,
	group
};

/** Whether a card's scene is the map, which is drawn to the size it is given and has no panel of its own. */
export const isMap = (card: Card) => card.scene === 'map' || card.scene === 'account';

/**
 * A card's scene in a box w by h with its top left at 0, 0. The map is
 * drawn to the box. The rest are drawn at their own size and made to fit,
 * in the middle of it.
 */
export function scene(card: Card, t: Tone, w = SCENE_W, h = SCENE_H): string {
	if (card.scene === 'map' || card.scene === 'account') return mapScene(t, w, h, card.member);
	const scale = Math.min(w / SCENE_W, h / SCENE_H);
	return place((w - SCENE_W * scale) / 2, (h - SCENE_H * scale) / 2, scale, SCENES[card.scene](t));
}
