/**
 * Type for a share card: the site's own two families, set as outlines.
 *
 * A card is drawn where there is no browser, so nothing there knows the
 * fonts. Each line is laid out here with the font files the site ships
 * (@fontsource-variable, the ones src/app.css brings in) and written into
 * the drawing as the shapes of its letters. The faces are the ones
 * src/app.css names: the heaviest weight for names, the reading weight, and
 * the mono for labels and counts.
 *
 * Read from the project's root, where the site is built and the tests run.
 */

import { readFileSync } from 'node:fs';
import * as fontkit from 'fontkit';

const FILES = {
	sans: 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2',
	mono: 'node_modules/@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2'
};

type Cut = {
	file: keyof typeof FILES;
	axes: Record<string, number>;
	tracking: number;
	/** What is added to each space, in ems. */
	word?: number;
};

/**
 * The cuts a card is set in. `display` is src/app.css's --font-display with its weight and tracking,
 * and the mono takes its --mono-tracking and --mono-word, since a card sets it as words.
 */
const FACES = {
	display: { file: 'sans', axes: { wght: 800 }, tracking: -0.02 },
	sans: { file: 'sans', axes: { wght: 400 }, tracking: 0 },
	semi: { file: 'sans', axes: { wght: 600 }, tracking: 0 },
	/** No card uses this one: src/lib/floor/minimap.test.ts measures the small map's names with it. */
	bold: { file: 'sans', axes: { wght: 700 }, tracking: -0.01 },
	mono: { file: 'mono', axes: { wght: 500 }, tracking: -0.03, word: -0.32 },
	monoBold: { file: 'mono', axes: { wght: 700 }, tracking: -0.03, word: -0.32 }
} satisfies Record<string, Cut>;

export type Face = keyof typeof FACES;

type Step = { command: string; args: number[] };
type Loaded = {
	font: fontkit.Font;
	unitsPerEm: number;
	capHeight: number;
	shapes: Map<number, Step[]>;
};

const loaded = new Map<Face, Loaded>();

function face(name: Face): Loaded {
	let made = loaded.get(name);
	if (!made) {
		const cut: Cut = FACES[name];
		const whole = fontkit.create(readFileSync(FILES[cut.file])) as fontkit.Font;
		const font = whole.getVariation(cut.axes);
		made = { font, unitsPerEm: font.unitsPerEm, capHeight: font.capHeight, shapes: new Map() };
		loaded.set(name, made);
	}
	return made;
}

type Laid = { ids: number[]; shapes: Step[][]; advance: number[]; dx: number[]; dy: number[] };

/** A line laid out: its letters' shapes and how far each moves the pen, in the font's own units. */
function lay(text: string, name: Face): Laid {
	const { font, shapes, unitsPerEm } = face(name);
	const word = ((FACES[name] as Cut).word ?? 0) * unitsPerEm;
	const run = font.layout(text);
	const laid: Laid = { ids: [], shapes: [], advance: [], dx: [], dy: [] };
	run.glyphs.forEach((glyph, i) => {
		// A letter the font has no shape for would be drawn as an empty box. Better to stop.
		if (glyph.id === 0) throw new Error(`The ${name} face has no letter for part of "${text}"`);
		let shape = shapes.get(glyph.id);
		if (!shape) {
			shape = glyph.path.commands as Step[];
			shapes.set(glyph.id, shape);
		}
		laid.ids.push(glyph.id);
		laid.shapes.push(shape);
		const space = glyph.codePoints.includes(32);
		laid.advance.push(run.positions[i].xAdvance + (space ? word : 0));
		laid.dx.push(run.positions[i].xOffset);
		laid.dy.push(run.positions[i].yOffset);
	});
	return laid;
}

const spacing = (name: Face, tracking?: number) => tracking ?? FACES[name].tracking;

/** How wide a line is, set at a size. Letter-spacing counts between letters, not after the last. */
export function width(text: string, name: Face, size: number, tracking?: number): number {
	const { unitsPerEm } = face(name);
	const laid = lay(text, name);
	const pen = laid.advance.reduce((sum, a) => sum + a, 0) * (size / unitsPerEm);
	return pen + Math.max(0, laid.advance.length - 1) * spacing(name, tracking) * size;
}

/** How tall a capital stands, at a size: for setting a line level with something beside it. */
export const capHeight = (name: Face, size: number) =>
	(face(name).capHeight / face(name).unitsPerEm) * size;

const n = (value: number) => String(Math.round(value * 10) / 10);

export type Line = {
	x: number;
	/** The baseline. */
	y: number;
	face: Face;
	size: number;
	fill: string;
	/** Which end of the line `x` is: its start, its middle or its end. */
	anchor?: 'start' | 'middle' | 'end';
	/** Letter-spacing in ems, where the face's own is not wanted. */
	tracking?: number;
	opacity?: number;
};

/** A line of type, as one path. */
export function write(text: string, line: Line): string {
	if (!text) return '';
	const { unitsPerEm } = face(line.face);
	const scale = line.size / unitsPerEm;
	const gap = spacing(line.face, line.tracking) * line.size;
	const laid = lay(text, line.face);
	let pen = line.x;
	if (line.anchor === 'middle' || line.anchor === 'end') {
		const wide = width(text, line.face, line.size, line.tracking);
		pen -= line.anchor === 'middle' ? wide / 2 : wide;
	}
	let d = '';
	laid.shapes.forEach((shape, i) => {
		const ox = pen + laid.dx[i] * scale;
		const oy = line.y - laid.dy[i] * scale;
		for (const { command, args } of shape) {
			if (command === 'closePath') {
				d += 'Z';
				continue;
			}
			const letter =
				command === 'moveTo'
					? 'M'
					: command === 'lineTo'
						? 'L'
						: command === 'quadraticCurveTo'
							? 'Q'
							: 'C';
			d += letter;
			for (let a = 0; a < args.length; a += 2) {
				d += `${a ? ' ' : ''}${n(ox + args[a] * scale)} ${n(oy - args[a + 1] * scale)}`;
			}
		}
		pen += laid.advance[i] * scale + gap;
	});
	const fade = line.opacity === undefined ? '' : ` opacity="${line.opacity}"`;
	return `<path d="${d}" fill="${line.fill}"${fade}/>`;
}

/** A passage broken into lines no wider than `max`, at a size. A word too long for a line gets one to itself. */
export function wrap(text: string, name: Face, size: number, max: number): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/).filter(Boolean)) {
		const longer = line ? `${line} ${word}` : word;
		if (line && width(longer, name, size) > max) {
			lines.push(line);
			line = word;
		} else {
			line = longer;
		}
	}
	if (line) lines.push(line);
	return lines;
}

/** The largest size, up to `size`, at which a line is no wider than `max`. Never under `least`. */
export function fit(text: string, name: Face, size: number, max: number, least = 0): number {
	const wide = width(text, name, size);
	return wide <= max ? size : Math.max(least, Math.floor((size * max) / wide));
}

/** A passage cut to at most `count` lines, the last ending in an ellipsis where something was left out. */
export function clamp(lines: string[], count: number, name: Face, size: number, max: number) {
	if (lines.length <= count) return lines;
	const kept = lines.slice(0, count);
	let last = kept[count - 1];
	while (last && width(`${last}…`, name, size) > max) last = last.slice(0, -1).trimEnd();
	kept[count - 1] = `${last.replace(/[\s,.;:]+$/, '')}…`;
	return kept;
}

/** A passage set as lines under one another. Returns the drawing and where the last baseline is. */
export function block(lines: string[], first: Line, leading: number): { svg: string; end: number } {
	const svg = lines.map((text, i) => write(text, { ...first, y: first.y + i * leading })).join('');
	return { svg, end: first.y + Math.max(0, lines.length - 1) * leading };
}
