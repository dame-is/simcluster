import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Lane from './Lane.svelte';
import { blank, trackOf, type Tape, type Track } from './tape.ts';

const tape: Tape = blank('t', 0);
const on = (module: Parameters<typeof trackOf>[0], more: Partial<Track>): Track => ({
	...trackOf(module, tape, 'a'),
	...more
});
const marks = (track: Track) => render(Lane, { props: { track, tape } }).body;

describe('Lane', () => {
	it('is as wide as the tape is long, in steps', () => {
		expect(marks(on('drums', {}))).toContain('viewBox="0 0 32 100"');
	});

	it('draws a mark for each hit, where it falls', () => {
		const body = marks(
			on('drums', {
				notes: [
					[0, 0, 1, 0.85],
					[8, 1, 1, 0.85]
				]
			})
		);
		expect(body.match(/<rect/g)).toHaveLength(2);
		expect(body).toMatch(/<rect[^>]*x="8"/);
	});

	it('draws a note as long as it lasts, and stops it at the end of the tape', () => {
		const body = marks(
			on('synth', {
				notes: [
					[4, 0, 4, 0.8],
					[30, 2, 8, 0.8]
				]
			})
		);
		expect(body).toMatch(/<rect[^>]*x="4"[^>]*width="3.85"/);
		expect(body).toMatch(/<rect[^>]*x="30"[^>]*width="1.85"/);
	});

	it('draws a theremin’s sweep as a line', () => {
		const body = marks(
			on('theremin', {
				sweeps: [
					[
						[0, 0.5, 0.7],
						[4, 1, 0.7]
					]
				]
			})
		);
		expect(body).toContain('d="M0 50.0L4 8.0"');
	});

	it('is hidden from anything that reads the page aloud', () => {
		expect(marks(on('pads', {}))).toMatch(/class="lane[^"]*"[^>]*aria-hidden="true"/);
	});
});
