/**
 * The share cards' type (type.ts) against the page's: a card has no
 * stylesheet, so its mono has to be given the spacing src/app.css names.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { width, type Face } from './type.ts';

const app = readFileSync('src/app.css', 'utf8');
const token = (name: string) => Number(app.match(new RegExp(`--${name}:\\s*(-?[\\d.]+)em;`))?.[1]);

describe('the mono on a card', () => {
	const faces: Face[] = ['mono', 'monoBold'];

	it('draws its letters together as --mono-tracking says', () => {
		for (const face of faces) {
			const loose = width('ago', face, 100, 0);
			expect(width('ago', face, 100)).toBeCloseTo(loose + 2 * token('mono-tracking') * 100, 5);
		}
	});

	it('draws its spaces in as --mono-word says, whatever the letter spacing', () => {
		for (const face of faces) {
			// Every character's box is as wide, so a space differs from a letter by the token alone.
			const letter = width('hxa', face, 100, 0.07);
			expect(width('h a', face, 100, 0.07)).toBeCloseTo(letter + token('mono-word') * 100, 5);
		}
	});
});
