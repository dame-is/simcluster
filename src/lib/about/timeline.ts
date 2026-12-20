/**
 * The About page's timeline: every dated thing the page says, in the order it
 * happened, and where each is drawn on the canvas behind the essay. Pure, so
 * it can be tested without a browser.
 *
 * A moment says nothing the essay does not. It names the sources the essay
 * cites for it, and the section that tells it, so pressing it can find the
 * place in the essay, and reading the essay can find it on the line.
 *
 * The line is not drawn to scale: six years with almost everything in the
 * last few weeks would be one long empty line and a smudge. Days are spaced
 * by how far apart they are, more slowly the further that is, and a stretch
 * of more than ten months is cut out of the line and drawn hatched, with the
 * year it comes back in written large after it. The ruler under the canvas
 * is to scale, and shows how much of the six years the window is looking at.
 *
 * Everything is laid out in cells, the site's grid, and handed back in pixels.
 * A day stands on a line of the grid, and each moment that day has a tile of
 * its own, above or below the line, kept clear of every other tile.
 */

import { CELL } from '#lib/rooms.ts';
import type { SourceKey } from './sources.ts';

/** What a moment is: something someone said, something someone made, or a step in the label's story. */
export type Kind = 'said' | 'made' | 'label';

/** How much of its date the page gives: the day, the month or only the year. */
export type Precision = 'day' | 'month' | 'year';

/** The essay's sections, by the id each one has on the page. */
export type SectionId = 'name' | 'bluesky' | 'scene' | 'label' | 'limits' | 'site' | 'joining';

export type Moment = {
	id: string;
	/**
	 * The day it is drawn at, as YYYY-MM-DD. Where the page gives only the
	 * month or the year, only that is shown, and the day just puts it in order.
	 */
	on: string;
	precision: Precision;
	kind: Kind;
	/** What it was, in a few words. */
	title: string;
	/** Who, or a line more: what the tile says under the title. */
	line?: string;
	/** Whose it is, where the same person has other moments on the line. */
	who?: string;
	/** What the essay cites for it, in the order it cites them. */
	sources: SourceKey[];
	/** The section of the essay that tells it. */
	section: SectionId;
};

/** The three kinds, in the order the key gives them, each in one of the drawings' inks. */
export const KINDS: readonly { kind: Kind; name: string; ink: string }[] = [
	{ kind: 'said', name: 'Said', ink: 'var(--data-1)' },
	{ kind: 'made', name: 'Made', ink: 'var(--data-2)' },
	{ kind: 'label', name: 'The label', ink: 'var(--data-3)' }
];

export const inkOf = (kind: Kind) => KINDS.find((k) => k.kind === kind)?.ink ?? 'var(--data-4)';

/**
 * Every moment, in the order it happened. Two that the page dates only
 * loosely are put in order by their sources: Twitter's code (the page says
 * 2023) went up on 31 March 2023, before the first Bluesky post here, and the
 * labeler's history (`plc`) shows @mods.ver.ooo was made on 16 October 2026,
 * before the two posts later that month.
 */
export const MOMENTS: readonly Moment[] = [
	{
		id: 'paper',
		on: '2020-08-15',
		precision: 'month',
		kind: 'made',
		title: 'The SimClusters paper, at KDD',
		line: 'Communities found from who follows whom',
		sources: ['paper'],
		section: 'name'
	},
	{
		id: 'dimension',
		on: '2020-09-27',
		precision: 'day',
		kind: 'said',
		title: '“the influencer dimension”',
		line: 'deepfates, on Twitter',
		who: 'deepfates',
		sources: ['dimension'],
		section: 'name'
	},
	{
		id: 'mythologies',
		on: '2022-02-02',
		precision: 'day',
		kind: 'said',
		title: '“names and mythologies”',
		line: 'deepfates, on Twitter',
		who: 'deepfates',
		sources: ['mythologies'],
		section: 'name'
	},
	{
		id: 'code',
		on: '2023-03-31',
		precision: 'year',
		kind: 'made',
		title: 'Twitter publishes the code',
		line: 'Around 145,000 communities',
		sources: ['code'],
		section: 'name'
	},
	{
		id: 'drag',
		on: '2023-04-09',
		precision: 'day',
		kind: 'said',
		title: '“drag the whole simcluster over here”',
		line: 'deepfates: the earliest use found on Bluesky',
		who: 'deepfates',
		sources: ['drag'],
		section: 'bluesky'
	},
	{
		id: 'tpot',
		on: '2023-05-04',
		precision: 'day',
		kind: 'said',
		title: '“TPOT was one such simcluster”',
		line: 'prerat, on Bluesky',
		sources: ['tpot'],
		section: 'bluesky'
	},
	{
		id: 'curating',
		on: '2023-05-07',
		precision: 'day',
		kind: 'said',
		title: '“curating my simcluster”',
		line: 'deepfates, on Bluesky',
		who: 'deepfates',
		sources: ['curating'],
		section: 'bluesky'
	},
	{
		id: 'clamclaw',
		on: '2026-05-30',
		precision: 'day',
		kind: 'made',
		title: 'ClamClaw’s network analysis',
		line: 'Shared by Samantha: “I don’t think it’s accurate.”',
		who: 'Samantha',
		sources: ['clamclaw'],
		section: 'scene'
	},
	{
		id: 'account',
		on: '2026-10-16',
		precision: 'month',
		kind: 'label',
		title: 'Ver creates @mods.ver.ooo',
		who: 'Ver',
		sources: ['plc'],
		section: 'label'
	},
	{
		id: 'channel',
		on: '2026-10-20',
		precision: 'day',
		kind: 'made',
		title: 'The Simcluster Channel',
		line: 'Samantha posts about the weather channel',
		who: 'Samantha',
		sources: ['channel'],
		section: 'scene'
	},
	{
		id: 'owns',
		on: '2026-10-26',
		precision: 'day',
		kind: 'said',
		title: '“no-one owns the simcluster”',
		line: 'Amber, on Bluesky',
		sources: ['owns'],
		section: 'scene'
	},
	{
		id: 'labeler',
		on: '2026-11-02',
		precision: 'day',
		kind: 'label',
		title: '@mods.ver.ooo becomes a labeler',
		line: 'Anyone can choose to see its labels',
		who: 'Ver',
		sources: ['plc'],
		section: 'label'
	},
	{
		id: 'agents',
		on: '2026-12-09',
		precision: 'day',
		kind: 'made',
		title: '“Agents of the Simcluster”',
		line: 'A starter pack, older than the label',
		sources: ['agents'],
		section: 'label'
	},
	{
		id: 'method',
		on: '2026-12-18',
		precision: 'day',
		kind: 'label',
		title: 'The label goes on',
		line: '229 simcluster and 308 simfriends, from 31 seeds',
		who: 'Ver',
		sources: ['method'],
		section: 'label'
	},
	{
		id: 'nate',
		on: '2026-12-18',
		precision: 'day',
		kind: 'made',
		title: 'nate’s map of the 229',
		line: 'An interactive map, the same day',
		sources: ['nate'],
		section: 'label'
	},
	{
		id: 'compare',
		on: '2026-12-18',
		precision: 'day',
		kind: 'label',
		title: 'Ver compares the label with the channel’s map',
		line: '11% of the pool, 48% of its replies, reposts and quotes',
		who: 'Ver',
		sources: ['compare'],
		section: 'joining'
	},
	{
		id: 'made-from',
		on: '2026-12-19',
		precision: 'day',
		kind: 'made',
		title: 'A starter pack and a feed',
		line: 'Made from the labels',
		sources: ['pack', 'feed'],
		section: 'label'
	},
	{
		id: 'heuristics',
		on: '2026-12-19',
		precision: 'day',
		kind: 'label',
		title: '“How do I get labeled?”',
		line: 'Ver: “May iterate on heuristics…”',
		who: 'Ver',
		sources: ['heuristics', 'interaction'],
		section: 'joining'
	},
	{
		id: 'list',
		on: '2026-12-19',
		precision: 'day',
		kind: 'made',
		title: 'This site saves its list',
		line: '537 accounts, for the Map and the Directory',
		sources: [],
		section: 'site'
	}
];

/** The day the page's sources were read, where the line ends. */
export const READ_ON = '2026-12-20';

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** A YYYY-MM-DD date as a time, at midnight UTC. */
export const timeOf = (on: string) => {
	const [y, m, d] = on.split('-').map(Number);
	return Date.UTC(y, m - 1, d);
};

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((timeOf(b) - timeOf(a)) / DAY);

/** A moment's date as its tile shows it: as much of it as the page gives, with the month cut short. */
export function dateLabel(m: Pick<Moment, 'on' | 'precision'>, long = false): string {
	const [y, mo, d] = m.on.split('-').map(Number);
	const month = long ? MONTHS[mo - 1] : MONTHS[mo - 1].slice(0, 3);
	if (m.precision === 'year') return `${y}`;
	if (m.precision === 'month') return `${month} ${y}`;
	return `${d} ${month} ${y}`;
}

/* ─── The layout ─── */

/** A tile's size, in cells, and how far in from its left edge the day's stem reaches it. */
export const TILE = { w: 6, h: 3, in: 1 } as const;
/** Cells between the line and the nearest tile, and between two tiles in a stack. */
const ROW_GAP = 1;
/** Cells between two tiles side by side. */
const AIR = 1;
/** How long a stretch, in days, is cut out of the line. */
export const CUT_AFTER = 300;
/** How wide the hatched band that stands for a cut is, in cells. */
const BAND = 2;
/** How wide the year written after a cut is, in cells. */
export const YEAR_W = 5;

/** Above the line is -1, below it 1. */
export type Side = -1 | 1;

export type Box = { x: number; y: number; w: number; h: number };

export type Placed = {
	moment: Moment;
	/** Its place in MOMENTS. */
	index: number;
	/** Where its day stands on the line, in pixels from the line's start. */
	x: number;
	side: Side;
	/** 0 is the tile nearest the line. */
	level: number;
	/** Its tile, in pixels, with the line at y = 0. */
	box: Box;
};

export type Day = {
	on: string;
	x: number;
	/** That day's moments, in the order they are listed. */
	moments: Placed[];
	/** How far its stem reaches above and below the line, in pixels (0 where it has no tile that way). */
	up: number;
	down: number;
};

/** A stretch cut out of the line: where the hatched band is, in pixels. */
export type Cut = { from: number; to: number };

/** Where a year is written on the line, at the start of each stretch of it. */
export type Year = { year: number; x: number };

export type Layout = {
	days: Day[];
	placed: Placed[];
	cuts: Cut[];
	years: Year[];
	/** Where the line ends: the day the sources were read. */
	end: number;
	/** Everything drawn, with room round it: the canvas's extent. */
	world: Box;
	/** Dates and where they are on the line, in order, for going from one to the other. */
	knots: { time: number; x: number }[];
};

/** How far apart two days are drawn, in cells, from how many days apart they are. */
const spacing = (days: number) => 2 + Math.round(Math.log2(1 + days));

/** A tile's box in cells, from its day, its side and how far out it is. */
function tileCells(x: number, side: Side, level: number): Box {
	const out = ROW_GAP + level * (TILE.h + ROW_GAP);
	return {
		x: x - TILE.in,
		y: side < 0 ? -(out + TILE.h) : out,
		w: TILE.w,
		h: TILE.h
	};
}

const px = (box: Box): Box => ({
	x: box.x * CELL,
	y: box.y * CELL,
	w: box.w * CELL,
	h: box.h * CELL
});

/**
 * Where everything goes. Days are taken in order. Each goes as far along
 * as its distance from the day before says, and further if a tile of its
 * would come too near one already placed on the same side. A day with one
 * moment takes whichever side is clearer; a day with more shares them out,
 * starting with the clearer side, and stacks them outward from the line.
 */
export function layout(moments: readonly Moment[] = MOMENTS): Layout {
	const groups: { on: string; items: { moment: Moment; index: number }[] }[] = [];
	moments.forEach((moment, index) => {
		const last = groups.at(-1);
		if (last?.on === moment.on) last.items.push({ moment, index });
		else groups.push({ on: moment.on, items: [{ moment, index }] });
	});

	const days: Day[] = [];
	const placed: Placed[] = [];
	const cuts: Cut[] = [];
	const years: Year[] = [];
	const knots: { time: number; x: number }[] = [];
	/** The right edge of the last tile on each side, in cells. */
	const reach: Record<Side, number> = { [-1]: -Infinity, [1]: -Infinity };
	let prefer: Side = -1;
	let prev: { on: string; x: number } | null = null;

	for (const group of groups) {
		const first: Side = reach[-1] < reach[1] ? -1 : reach[1] < reach[-1] ? 1 : prefer;
		const sides = group.items.map((_, i) => (i % 2 === 0 ? first : (-first as Side)));
		const used = [...new Set(sides)];
		const clear = Math.max(...used.map((side) => reach[side] + AIR + TILE.in));

		const year = Number(group.on.slice(0, 4));
		const cut = prev !== null && daysBetween(prev.on, group.on) > CUT_AFTER;
		const newYear = prev === null || Number(prev.on.slice(0, 4)) !== year;
		let x: number;
		if (prev === null) {
			x = Math.max(YEAR_W + 1, clear);
		} else if (cut) {
			// The band, then the year, then the day.
			const least = prev.x + 1 + BAND + 1 + (newYear ? YEAR_W + 1 : 0);
			x = Math.max(least, clear);
		} else {
			x = Math.max(prev.x + spacing(daysBetween(prev.on, group.on)), clear);
		}

		if (prev === null || cut) {
			// The year stands just before its stretch's first day, and the band in the middle of what is left.
			const yearX = x - 1 - YEAR_W;
			if (newYear) {
				years.push({ year, x: yearX * CELL });
				knots.push({ time: Date.UTC(year, 0, 1), x: yearX * CELL });
			}
			if (prev !== null) {
				const room = (newYear ? yearX : x) - prev.x;
				const from = prev.x + (room - BAND) / 2;
				cuts.push({ from: from * CELL, to: (from + BAND) * CELL });
			}
		}

		const levels: Record<Side, number> = { [-1]: 0, [1]: 0 };
		const day: Day = { on: group.on, x: x * CELL, moments: [], up: 0, down: 0 };
		group.items.forEach(({ moment, index }, i) => {
			const side = sides[i];
			const level = levels[side]++;
			const box = px(tileCells(x, side, level));
			const one: Placed = { moment, index, x: x * CELL, side, level, box };
			placed.push(one);
			day.moments.push(one);
			// The stem reaches the nearest tile on each side: further tiles are stacked on it.
			if (level === 0) {
				if (side < 0) day.up = ROW_GAP * CELL;
				else day.down = ROW_GAP * CELL;
			}
		});
		for (const side of used) reach[side] = x - TILE.in + TILE.w;
		knots.push({ time: timeOf(group.on), x: x * CELL });
		days.push(day);
		prefer = -first as Side;
		prev = { on: group.on, x };
	}

	const lastX = prev?.x ?? 0;
	const end = Math.max(lastX + 2, reach[-1] + AIR, reach[1] + AIR);
	knots.push({ time: timeOf(READ_ON), x: end * CELL });

	const top = Math.min(0, ...placed.map((p) => p.box.y));
	const bottom = Math.max(0, ...placed.map((p) => p.box.y + p.box.h));
	const world: Box = {
		x: -2 * CELL,
		y: top - 2 * CELL,
		// Room after the end for what is written there.
		w: (end + 9) * CELL,
		h: bottom - top + 4 * CELL
	};

	return { days, placed, cuts, years, end: end * CELL, world, knots };
}

/** Where a time falls on the line, between the dates either side of it. Before the first or after the last, it is held at the end. */
export function xOfTime(at: Layout, time: number): number {
	const { knots } = at;
	if (time <= knots[0].time) return knots[0].x;
	for (let i = 1; i < knots.length; i++) {
		const a = knots[i - 1];
		const b = knots[i];
		if (time <= b.time) return a.x + ((time - a.time) / (b.time - a.time || 1)) * (b.x - a.x);
	}
	return knots[knots.length - 1].x;
}

/** The time at a place on the line: the other way from `xOfTime`. */
export function timeOfX(at: Layout, x: number): number {
	const { knots } = at;
	if (x <= knots[0].x) return knots[0].time;
	for (let i = 1; i < knots.length; i++) {
		const a = knots[i - 1];
		const b = knots[i];
		if (x <= b.x) return a.time + ((x - a.x) / (b.x - a.x || 1)) * (b.time - a.time);
	}
	return knots[knots.length - 1].time;
}

/** What the ruler covers, to scale: from the start of the first year to the end of the last. */
export function rulerSpan(moments: readonly Moment[] = MOMENTS) {
	const first = Number(moments[0].on.slice(0, 4));
	const last = Number(READ_ON.slice(0, 4));
	return { from: Date.UTC(first, 0, 1), to: Date.UTC(last + 1, 0, 1), first, last };
}

/** The other moments of whoever a moment is: the ones its arcs go to. */
export const sameWho = (moments: readonly Moment[], m: Moment | undefined) =>
	m?.who ? moments.filter((other) => other.who === m.who && other.id !== m.id) : [];
