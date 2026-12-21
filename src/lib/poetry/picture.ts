/**
 * A poem drawn as a picture, to post to Bluesky with it: the tiles on their
 * paper, laid out as the wall lays them out (./layout.ts), in the colours
 * and type the poem is shown in on the page (./tiles.css). The picture's
 * description is the poem's words, a line to a row.
 */

import { prepareImage } from '#lib/bluesky/images.ts';
import type { SharedPicture } from '#lib/bluesky/composer.svelte.ts';
import type { Poem } from '#lib/data/types.ts';
import { layOut } from './layout.ts';

/** The colours and type of a poem as drawn. */
export type Look = {
	paper: string;
	tile: string;
	ink: string;
	edge: string;
	shadow: string;
	font: string;
	weight: string;
	italic: string;
};

/** Used for whatever cannot be read off the page. */
export const PLAIN: Look = {
	paper: 'rgb(243, 239, 230)',
	tile: 'rgb(255, 255, 255)',
	ink: 'rgb(28, 27, 25)',
	edge: 'rgb(207, 200, 184)',
	shadow: 'rgba(28, 27, 25, 0.16)',
	font: 'system-ui, sans-serif',
	weight: '600',
	italic: '500'
};

const clear = (c: string) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c);

/** The look of a poem drawn on the page: its paper (`frame`) and the first tile in it. */
export function lookOf(frame: Element | null): Look {
	if (!frame) return PLAIN;
	const paper = getComputedStyle(frame).backgroundColor;
	const tile = frame.querySelector('.poem-tile:not([data-fragment])');
	if (!tile) return { ...PLAIN, paper: clear(paper) ? PLAIN.paper : paper };
	const t = getComputedStyle(tile);
	const shadow = /^(rgba?\([^)]*\)|color\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\))/.exec(t.boxShadow);
	return {
		paper: clear(paper) ? PLAIN.paper : paper,
		tile: clear(t.backgroundColor) ? PLAIN.tile : t.backgroundColor,
		ink: t.color || PLAIN.ink,
		edge: t.borderTopColor || PLAIN.edge,
		shadow: shadow?.[0] ?? PLAIN.shadow,
		font: t.fontFamily || PLAIN.font,
		weight: t.fontWeight || PLAIN.weight,
		italic: PLAIN.italic
	};
}

/**
 * Set a colour that canvas may not read (a newer colour space): the plain
 * one goes first, so that an unread value leaves it there.
 */
function paint(
	ctx: CanvasRenderingContext2D,
	key: 'fillStyle' | 'strokeStyle',
	c: string,
	or: string
) {
	ctx[key] = or;
	ctx[key] = c;
}

/** The poem as a PNG `width` pixels across, or null when it has no tiles or canvas can't be used. */
export async function drawPoem(
	poem: Pick<Poem, 'tiles' | 'board'>,
	look: Look = PLAIN,
	width = 1600
): Promise<Blob | null> {
	const laid = layOut(poem.tiles, poem.board);
	if (!laid) return null;
	const w = Math.round(width);
	const h = Math.round(width / laid.aspect);
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	const size = (laid.font / 100) * w;
	const fontOf = (fragment: boolean) =>
		`${fragment ? `italic ${look.italic}` : look.weight} ${size}px ${look.font}`;
	try {
		await Promise.all([document.fonts.load(fontOf(false)), document.fonts.load(fontOf(true))]);
	} catch {
		// Drawn in whatever face is there.
	}

	paint(ctx, 'fillStyle', look.paper, PLAIN.paper);
	ctx.fillRect(0, 0, w, h);

	const padX = 0.45 * size;
	const tall = 1.56 * size;
	const lip = Math.max(1, 0.08 * size);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineWidth = Math.max(1, size / 24);
	for (const tile of laid.tiles) {
		ctx.font = fontOf(tile.fragment);
		const wide = ctx.measureText(tile.word).width + 2 * padX;
		ctx.save();
		ctx.translate((tile.left / 100) * w, (tile.top / 100) * h);
		ctx.rotate((tile.rot * Math.PI) / 180);
		paint(ctx, 'fillStyle', look.shadow, PLAIN.shadow);
		ctx.fillRect(-wide / 2, -tall / 2 + lip, wide, tall);
		paint(ctx, 'fillStyle', look.tile, PLAIN.tile);
		ctx.fillRect(-wide / 2, -tall / 2, wide, tall);
		paint(ctx, 'strokeStyle', look.edge, PLAIN.edge);
		ctx.strokeRect(-wide / 2, -tall / 2, wide, tall);
		paint(ctx, 'fillStyle', look.ink, PLAIN.ink);
		ctx.fillText(tile.word, 0, size * 0.04);
		ctx.restore();
	}

	return new Promise((done) => canvas.toBlob((blob) => done(blob), 'image/png'));
}

/** The poem as a picture ready to go in a post, described by its words; null if it can't be drawn. */
export async function poemPicture(
	poem: Pick<Poem, 'tiles' | 'board' | 'text' | 'name'>,
	look: Look
): Promise<SharedPicture | null> {
	const blob = await drawPoem(poem, look);
	if (!blob) return null;
	const ready = await prepareImage(blob);
	return { ...ready, alt: altOf(poem) };
}

/** How long a picture's description can be on Bluesky (MAX_ALT in src/lib/bluesky/images.ts). */
const ALT = 2000;

/** What the picture shows, for anyone who can't see it. */
export function altOf(poem: Pick<Poem, 'text' | 'name'>): string {
	const head = poem.name ? `A poem of word tiles, “${poem.name}”:` : 'A poem of word tiles:';
	const all = `${head}\n\n${poem.text}`;
	return all.length <= ALT ? all : `${all.slice(0, ALT - 1)}…`;
}
