import { describe, expect, it } from 'vitest';
import { hang } from './hang.ts';

/** Where an emoji picker hangs, in a wide window, on a phone and with a phone's keyboard up. */

const size = { width: 330, height: 380 };
const wide = { seen: { top: 0, width: 1280, height: 800 }, windowHeight: 800 };
const phone = { seen: { top: 0, width: 390, height: 664 }, windowHeight: 664 };

describe('hanging an emoji picker', () => {
	it('goes under its button, right edge to right edge, where there is room', () => {
		const button = { top: 100, bottom: 130, right: 700 };
		expect(hang({ button, size, ...wide, least: 160 })).toEqual({
			x: 370,
			top: 136,
			bottom: null,
			fits: 656
		});
	});

	it('goes over it where there is not, held by its foot', () => {
		const button = { top: 700, bottom: 740, right: 700 };
		expect(hang({ button, size, ...wide, least: 160 })).toEqual({
			x: 370,
			top: null,
			bottom: 106,
			fits: 686
		});
	});

	it('keeps clear of a box that reaches higher than its button', () => {
		const button = { top: 616, bottom: 656, right: 780 };
		const at = hang({ button, clearOf: { top: 560 }, size, ...wide, least: 120 });
		expect(800 - at.bottom!).toBe(554);
		expect(at.fits).toBe(546);
	});

	it('stays inside the sides of the window', () => {
		const button = { top: 600, bottom: 640, right: 60 };
		expect(hang({ button, size, ...phone, least: 120 }).x).toBe(8);
		expect(hang({ button: { ...button, right: 389 }, size, ...phone, least: 120 }).x).toBe(52);
	});

	it('comes up over a phone’s keyboard that covers the box', () => {
		const button = { top: 600, bottom: 640, right: 300 };
		const seen = { top: 0, width: 390, height: 364 };
		const at = hang({ button, size, seen, windowHeight: 664, least: 120 });
		// Its foot is over the keys, and its head in sight.
		expect(664 - at.bottom!).toBe(356);
		expect(at.fits).toBe(348);
	});

	it('keeps its head in sight where an iPhone has slid the part in sight down', () => {
		const button = { top: 585, bottom: 625, right: 300 };
		const seen = { top: 300, width: 390, height: 364 };
		const at = hang({ button, size, seen, windowHeight: 664, least: 120 });
		const foot = 664 - at.bottom!;
		expect(foot).toBe(579);
		expect(foot - at.fits).toBe(308);
	});

	it('starts in sight where its button has gone off the top', () => {
		const button = { top: 210, bottom: 250, right: 300 };
		const seen = { top: 300, width: 390, height: 364 };
		const at = hang({ button, size, seen, windowHeight: 664, least: 120 });
		expect(at.top).toBe(308);
		expect(at.fits).toBe(348);
	});

	it('is made no shorter than the least', () => {
		const button = { top: 80, bottom: 120, right: 300 };
		const seen = { top: 0, width: 390, height: 200 };
		expect(hang({ button, size, seen, windowHeight: 200, least: 120 }).fits).toBe(120);
	});
});
