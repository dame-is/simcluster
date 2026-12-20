import { describe, expect, it } from 'vitest';
import { barsFor, barsLaidOut } from './bars.ts';

const ME = 'did:plc:abqp36iodrdpajuied3h3spq';
const YOU = 'did:plc:abqp36iodrdpajuied3h3spr';

describe('barsFor', () => {
	it('gives an account the same bars every time, and another account different ones', () => {
		expect(barsFor(ME)).toEqual(barsFor(ME));
		expect(barsFor(YOU)).not.toEqual(barsFor(ME));
	});

	it('starts and ends on a bar, whatever number of runs is asked for', () => {
		expect(barsFor(ME).length % 2).toBe(1);
		expect(barsFor(ME, 12)).toHaveLength(13);
	});

	it('keeps every bar and gap between one stripe and four', () => {
		for (const did of [ME, YOU, 'did:web:example.com', '']) {
			for (const width of barsFor(did)) {
				expect(width).toBeGreaterThanOrEqual(1);
				expect(width).toBeLessThanOrEqual(4);
			}
		}
	});
});

describe('barsLaidOut', () => {
	it('lays the bars out left to right without overlapping, inside the row', () => {
		const { bars, width } = barsLaidOut(ME);
		expect(bars).toHaveLength(21);
		expect(bars[0].x).toBe(0);
		bars.forEach((bar, i) => {
			if (i) expect(bar.x).toBeGreaterThan(bars[i - 1].x + bars[i - 1].w);
		});
		const last = bars[bars.length - 1];
		expect(last.x + last.w).toBe(width);
	});
});
