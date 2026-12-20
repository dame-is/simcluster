import { describe, expect, it } from 'vitest';
import { decide, signedOutOnly } from './moderation.ts';
import type { Author, Label } from './types.ts';

const author = (labels: string[] = [], viewer?: Author['viewer']): Author => ({
	did: 'did:plc:a',
	handle: 'a.test',
	labels: labels.map((val) => ({ src: 'did:plc:a', val })),
	viewer
});
const labels = (...vals: string[]): Label[] => vals.map((val) => ({ src: 'did:plc:mod', val }));

describe('decide', () => {
	it('shows an ordinary post as it is', () => {
		expect(decide({ author: author() }, false)).toEqual({
			hide: false,
			cover: null,
			media: null,
			canShowMedia: true
		});
	});

	it('leaves out an account that asks not to be shown to people signed out, until they sign in', () => {
		const shy = author(['!no-unauthenticated']);
		expect(signedOutOnly(shy)).toBe(true);
		expect(decide({ author: shy }, false).hide).toBe(true);
		expect(decide({ author: shy }, true).hide).toBe(false);
	});

	it('leaves out what moderation hides, and accounts blocked either way', () => {
		expect(decide({ author: author(), labels: labels('!hide') }, true).hide).toBe(true);
		expect(decide({ author: author([], { blocking: 'at://x' }) }, true).hide).toBe(true);
		expect(decide({ author: author([], { blockedBy: true }) }, true).hide).toBe(true);
	});

	it('covers a post with a warning, or from a muted account', () => {
		expect(decide({ author: author(), labels: labels('!warn') }, true).cover).toBe(
			'Content warning'
		);
		expect(decide({ author: author([], { muted: true }) }, true).cover).toBe(
			'An account you muted'
		);
	});

	it('covers pictures that are labelled, and keeps adult ones covered when signed out', () => {
		const adult = decide({ author: author(), labels: labels('porn') }, false);
		expect(adult.media).toBe('Adult content');
		expect(adult.canShowMedia).toBe(false);
		expect(decide({ author: author(), labels: labels('porn') }, true).canShowMedia).toBe(true);
		const graphic = decide({ author: author(), labels: labels('graphic-media') }, false);
		expect(graphic).toMatchObject({ media: 'Graphic media', canShowMedia: true });
	});

	it('ignores a label that has been taken back', () => {
		const taken: Label[] = [{ src: 'did:plc:mod', val: '!hide', neg: true }];
		expect(decide({ author: author(), labels: taken }, true).hide).toBe(false);
	});
});
