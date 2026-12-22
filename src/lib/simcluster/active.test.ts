import { describe, expect, it } from 'vitest';
import { activeWords, lookOf } from './active.ts';

describe('lookOf', () => {
	it('is reading until there is a count, and trouble once reading it has failed', () => {
		expect(lookOf(null, false)).toBe('reading');
		expect(lookOf(null, true)).toBe('trouble');
	});

	it('is live for a fresh count, and behind when reading it again failed', () => {
		expect(lookOf({ fresh: true }, false)).toBe('live');
		expect(lookOf({ fresh: true }, true)).toBe('behind');
	});

	it('is stale for a count the database says may be behind, whether or not the last read failed', () => {
		expect(lookOf({ fresh: false }, false)).toBe('stale');
		expect(lookOf({ fresh: false }, true)).toBe('stale');
	});
});

describe('activeWords', () => {
	it('says how many, of how many, over how long', () => {
		expect(activeWords({ active: 98, members: 568, minutes: 30 })).toBe(
			'98 of the cluster’s 568 accounts active on Bluesky in the last 30 minutes'
		);
	});

	it('writes a count in the thousands the way the page does', () => {
		const words = activeWords({ active: 1204, members: 5680, minutes: 30 });
		expect(words).toContain((1204).toLocaleString());
		expect(words).toContain((5680).toLocaleString());
	});
});
