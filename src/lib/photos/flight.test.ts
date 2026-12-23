import { describe, expect, it } from 'vitest';
import { fitIn, flightFrom } from './flight.ts';

describe('fitIn', () => {
	it('is the box itself for a picture of the box’s shape', () => {
		const box = { left: 10, top: 20, width: 300, height: 200 };
		expect(fitIn(box, 1.5)).toEqual(box);
	});

	it('fits a taller picture by its height, in the middle', () => {
		expect(fitIn({ left: 0, top: 0, width: 300, height: 200 }, 1)).toEqual({
			left: 50,
			top: 0,
			width: 200,
			height: 200
		});
	});

	it('fits a wider picture by its width, in the middle', () => {
		expect(fitIn({ left: 0, top: 0, width: 200, height: 200 }, 2)).toEqual({
			left: 0,
			top: 50,
			width: 200,
			height: 100
		});
	});

	it('leaves the box alone for a shape that isn’t one', () => {
		const box = { left: 0, top: 0, width: 200, height: 100 };
		expect(fitIn(box, 0)).toBe(box);
		expect(fitIn(box, NaN)).toBe(box);
	});
});

describe('flightFrom', () => {
	const big = { left: 100, top: 50, width: 800, height: 600 };

	it('moves the middles together and scales to the smaller box’s width', () => {
		const small = { left: 40, top: 500, width: 200, height: 150 };
		// Middles: (140, 575) and (500, 350).
		expect(flightFrom(small, big)).toBe('translate(-360px, 225px) scale(0.25)');
	});

	it('turns as the print it comes from is turned', () => {
		const small = { left: 400, top: 275, width: 200, height: 150 };
		expect(flightFrom(small, big, -0.62)).toBe('translate(0px, 0px) rotate(-0.62deg) scale(0.25)');
	});

	it('is nothing when either box has no size', () => {
		expect(flightFrom({ left: 0, top: 0, width: 0, height: 0 }, big)).toBeNull();
		expect(flightFrom(big, { left: 0, top: 0, width: 0, height: 10 })).toBeNull();
	});
});
