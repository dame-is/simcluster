/**
 * The few shapes every share card is drawn from: boxes, rules, the drawn
 * grid, the site's mark, and the small signs the site already uses (the
 * padlock, the way in, the crown).
 */

import { readFileSync } from 'node:fs';
import { CUT, HOME, LINKS } from '#lib/ui/mark.ts';
import { over, type Inks } from './inks.ts';

/** A card's size: the 1.91 to 1 picture link cards are made for. */
export const W = 1200;
export const H = 630;

export const n = (value: number) => String(Math.round(value * 100) / 100);

type Look = {
	fill?: string;
	stroke?: string;
	/** How thick the stroke is. */
	line?: number;
	/** How round the corners are. */
	r?: number;
	opacity?: number;
	dash?: string;
};

const look = ({ fill = 'none', stroke, line = 1, opacity, dash }: Look) =>
	`fill="${fill}"` +
	(stroke ? ` stroke="${stroke}" stroke-width="${n(line)}"` : '') +
	(opacity === undefined ? '' : ` opacity="${n(opacity)}"`) +
	(dash ? ` stroke-dasharray="${dash}"` : '');

/** A box. Its stroke is drawn inside its edge, as a border is. */
export function box(x: number, y: number, w: number, h: number, style: Look): string {
	const inset = style.stroke ? (style.line ?? 1) / 2 : 0;
	const r = style.r ? ` rx="${n(Math.max(0, style.r - inset))}"` : '';
	return `<rect x="${n(x + inset)}" y="${n(y + inset)}" width="${n(w - 2 * inset)}" height="${n(h - 2 * inset)}"${r} ${look(style)}/>`;
}

export const disc = (x: number, y: number, r: number, style: Look) =>
	`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${look(style)}/>`;

export const path = (d: string, style: Look & { cap?: 'round' | 'butt'; join?: 'round' }) =>
	`<path d="${d}" ${look(style)}${style.cap ? ` stroke-linecap="${style.cap}"` : ''}${style.join ? ` stroke-linejoin="${style.join}"` : ''}/>`;

/** A straight rule. */
export const rule = (x1: number, y1: number, x2: number, y2: number, stroke: string, line = 1) =>
	`<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" fill="none" stroke="${stroke}" stroke-width="${n(line)}"/>`;

/** Something moved, and drawn larger or smaller, as one group. */
export const place = (x: number, y: number, scale: number, inner: string) =>
	`<g transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})">${inner}</g>`;

/** A drawing kept inside a box, with the box's corners. */
export function within(
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
	inner: string
): string {
	const id = `clip-${[x, y, w, h, r].map((v) => Math.round(v)).join('-')}`;
	return `<clipPath id="${id}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`;
}

/**
 * The drawn grid: a line at every cell, and where `every` is given a
 * stronger one at each of that many, as Home's canvas has at every fifth
 * (src/lib/floor/Floor.svelte). `ground` is the colour under it, which the
 * palette's see-through grid lines are worked out against.
 */
export function grid(
	set: Inks,
	ground: string,
	area: { x: number; y: number; w: number; h: number },
	cell: number,
	options: { every?: number; ox?: number; oy?: number; strength?: number } = {}
): string {
	const { every = 0, ox = 0, oy = 0, strength = 1 } = options;
	const fine = over(`rgba(${set['grid-rgb']}, ${Number(set['grid-alpha']) * strength})`, ground);
	const strong = over(set['grid-line-strong'], ground);
	let light = '';
	let heavy = '';
	const first = (from: number, start: number) => Math.ceil((from - start) / cell);
	for (let i = first(area.x, ox); ox + i * cell <= area.x + area.w; i++) {
		const x = n(Math.round(ox + i * cell) + 0.5);
		const d = `M${x} ${n(area.y)}V${n(area.y + area.h)}`;
		if (every && i % every === 0) heavy += d;
		else light += d;
	}
	for (let j = first(area.y, oy); oy + j * cell <= area.y + area.h; j++) {
		const y = n(Math.round(oy + j * cell) + 0.5);
		const d = `M${n(area.x)} ${y}H${n(area.x + area.w)}`;
		if (every && j % every === 0) heavy += d;
		else light += d;
	}
	return (
		(light ? `<path d="${light}" fill="none" stroke="${fine}" stroke-width="1"/>` : '') +
		(heavy ? `<path d="${heavy}" fill="none" stroke="${strong}" stroke-width="1"/>` : '')
	);
}

/** Hatching, as a room that is shut is hatched on Home (src/lib/floor/RoomTile.svelte). */
export function hatch(
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
	stroke: string,
	gap = 21,
	line = 3
): string {
	let d = '';
	for (let at = -h; at < w + gap; at += gap) d += `M${n(x + at)} ${n(y + h)}l${n(h)} ${n(-h)}`;
	return within(
		x,
		y,
		w,
		h,
		r,
		`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(line)}"/>`
	);
}

/** The padlock (src/lib/ui/Lock.svelte), `size` square with its top left at x, y. */
export const lock = (x: number, y: number, size: number, fill: string) =>
	place(
		x,
		y,
		size / 16,
		`<rect x="3" y="7" width="10" height="7.5" rx="1.2" fill="${fill}"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="${fill}" stroke-width="1.6"/>`
	);

/** The crown (src/lib/landmarks/Crown.svelte), `size` wide with its top left at x, y. */
export const crown = (x: number, y: number, size: number, fill: string) =>
	place(
		x,
		y,
		size / 16,
		`<path d="M1 3.5 4.5 7 8 1.5 11.5 7 15 3.5 13.5 11h-11Z" fill="${fill}"/>`
	);

/** The way in: the arrow on a room's tile, on a filled square `size` across. */
export function wayIn(x: number, y: number, size: number, fill: string, on: string, r = 3): string {
	return (
		box(x, y, size, size, { fill, r }) +
		place(
			x + size / 2 - (8 * size) / 30,
			y + size / 2 - (8 * size) / 30,
			size / 30,
			`<path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="${on}" stroke-width="1.6"/>`
		)
	);
}

/* ---------- The mark ---------- */

type Drawing = { ties: string; hulls: string[] };
let drawing: Drawing | undefined;

/**
 * The mark's shapes, read out of the component that draws it on a page
 * (src/lib/ui/Logo.svelte), so a card's mark is that drawing and not a copy
 * of it: the strokes between the communities, and the three outlines.
 */
function shapes(): Drawing {
	if (drawing) return drawing;
	const logo = readFileSync('src/lib/ui/Logo.svelte', 'utf8');
	const svg = logo.slice(logo.lastIndexOf('<svg'), logo.lastIndexOf('</svg>'));
	const ties = /class="ties"\s+d="([^"]+)"/.exec(svg)?.[1];
	const hulls = [...svg.matchAll(/class="hull"\s+d="([^"]+)"/g)].map(([, d]) => d);
	if (!ties || hulls.length !== 3)
		throw new Error('The mark in src/lib/ui/Logo.svelte has changed shape');
	return (drawing = { ties, hulls });
}

/**
 * The site's mark, standing still, `size` square with its top left at x, y.
 * `inks` are the three communities' colours and `tie` the colour of the
 * strokes between them. With `lit`, only that community keeps its ink, as
 * on a card in the Directory.
 */
export function mark(
	x: number,
	y: number,
	size: number,
	colours: { inks: [string, string, string]; tie: string },
	lit?: number
): string {
	const { ties, hulls } = shapes();
	const id = `mark-${[x, y, size].map((v) => Math.round(v)).join('-')}`;
	// A follow is cut out of an outline only where both its accounts are in one community.
	const cuts = LINKS.map(([u, v], l) =>
		HOME[u][2] === HOME[v][2]
			? `<path d="M${HOME[u][0]} ${HOME[u][1]}L${HOME[v][0]} ${HOME[v][1]}" stroke-width="${CUT[l][0]}"/>`
			: ''
	).join('');
	const holes = HOME.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="5.2"/>`).join('');
	const off = (community: number) => lit !== undefined && lit !== community;
	return (
		`<svg x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" viewBox="5 5 88 88">` +
		`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="98" height="98">` +
		`<rect x="0" y="0" width="98" height="98" fill="white"/>` +
		`<g fill="none" stroke="black" stroke-linecap="round">${cuts}</g>${holes}</mask>` +
		`<g mask="url(#${id})">` +
		`<path d="${ties}" fill="none" stroke="${colours.tie}" stroke-width="2.6"${lit === undefined ? '' : ' opacity="0.3"'}/>` +
		hulls
			.map((d, c) => `<path d="${d}" fill="${colours.inks[c]}"${off(c) ? ' opacity="0.22"' : ''}/>`)
			.join('') +
		`</g></svg>`
	);
}

/** The colours the mark wears on a palette's paper. */
export const markInks = (set: Inks) => ({
	inks: [set['data-1'], set['data-2'], set['data-3']] as [string, string, string],
	tie: set['text-primary']
});

/**
 * A sheet raised off the page, with the shadow the site puts under whatever
 * pops up (--shadow-pop): a box, and the soft dark under it.
 */
export function raised(
	x: number,
	y: number,
	w: number,
	h: number,
	style: Look,
	shadow: string,
	depth = 1
): string {
	const id = `shadow-${[x, y, w, h].map((v) => Math.round(v)).join('-')}`;
	return (
		`<filter id="${id}" x="-20%" y="-20%" width="140%" height="150%">` +
		`<feDropShadow dx="0" dy="${n(14 * depth)}" stdDeviation="${n(18 * depth)}" flood-color="${shadow}" flood-opacity="0.2"/></filter>` +
		`<g filter="url(#${id})">${box(x, y, w, h, { fill: style.fill, r: style.r })}</g>` +
		box(x, y, w, h, { ...style, fill: 'none' })
	);
}

/** A whole card: its drawing, on a ground. */
export const card = (ground: string, inner: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
	`<rect width="${W}" height="${H}" fill="${ground}"/>${inner}</svg>`;
