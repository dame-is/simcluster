import { describe, expect, it } from 'vitest';
import { PREFERENCES } from '#lib/atproto/config.ts';
import { isEmpty, merge, prefsOf, recordOf } from './prefs.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');

describe('prefsOf', () => {
	it('reads the choices it knows', () => {
		expect(
			prefsOf({
				$type: PREFERENCES,
				presence: 'hidden',
				theme: 'dark',
				palette: 'mono',
				blueskyClient: 'bluesky',
				updatedAt: '2026-12-20T12:00:00.000Z'
			})
		).toEqual({ presence: 'hidden', theme: 'dark', palette: 'mono', blueskyClient: 'bluesky' });
	});

	it('reads what it does not know as not chosen', () => {
		expect(
			prefsOf({
				presence: 'invisible',
				theme: 'sepia',
				palette: 42,
				blueskyClient: 'not-an-app',
				future: 'thing'
			})
		).toEqual({});
		expect(prefsOf(null)).toEqual({});
		expect(prefsOf('dark')).toEqual({});
	});
});

describe('merge', () => {
	it('lets what is laid over win, and leaves the rest', () => {
		expect(merge({ theme: 'dark', palette: 'mono' }, { theme: 'light' })).toEqual({
			theme: 'light',
			palette: 'mono'
		});
		expect(merge({ theme: 'dark' }, { theme: undefined })).toEqual({ theme: 'dark' });
	});

	it('knows when nothing is chosen', () => {
		expect(isEmpty({})).toBe(true);
		expect(isEmpty({ presence: undefined })).toBe(true);
		expect(isEmpty({ presence: 'shown' })).toBe(false);
	});
});

describe('recordOf', () => {
	it('puts the change over the record there, and dates it', () => {
		expect(
			recordOf(
				{ $type: PREFERENCES, theme: 'dark', updatedAt: '2026-01-01T00:00:00.000Z' },
				{ presence: 'hidden' },
				NOW
			)
		).toEqual({
			$type: PREFERENCES,
			theme: 'dark',
			presence: 'hidden',
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});

	it('keeps choices a newer copy of the site made', () => {
		const record = recordOf({ theme: 'dark', fontSize: 'large' }, { theme: 'light' }, NOW);
		expect(record).toMatchObject({ theme: 'light', fontSize: 'large' });
	});

	it('starts from nothing the first time', () => {
		expect(recordOf(null, { theme: 'light' }, NOW)).toEqual({
			$type: PREFERENCES,
			theme: 'light',
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});
});

describe('the app Bluesky links open in', () => {
	it('keeps asking each time as a choice', () => {
		expect(prefsOf({ blueskyClient: 'ask' })).toEqual({ blueskyClient: 'ask' });
	});

	it('takes a choice out of the record when it is set to null', () => {
		const record = recordOf(
			{ $type: PREFERENCES, blueskyClient: 'mu', theme: 'dark' },
			{ blueskyClient: null },
			NOW
		);
		expect(record).not.toHaveProperty('blueskyClient');
		expect(record.theme).toBe('dark');
	});

	it('lets a null laid over win, and counts it as a change', () => {
		expect(merge({ blueskyClient: 'mu' }, { blueskyClient: null })).toEqual({
			blueskyClient: null
		});
		expect(isEmpty({ blueskyClient: null })).toBe(false);
	});
});
