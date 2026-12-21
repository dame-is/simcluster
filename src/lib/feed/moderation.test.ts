import { describe, expect, it } from 'vitest';
import { decide, signedOutOnly } from './moderation.ts';
import type { Viewer } from '#lib/labels/labels.ts';
import type { Author, Label } from './types.ts';

const author = (labels: string[] = [], viewer?: Author['viewer']): Author => ({
	did: 'did:plc:a',
	handle: 'a.test',
	labels: labels.map((val) => ({ src: 'did:plc:a', val })),
	viewer
});
const labels = (...vals: string[]): Label[] => vals.map((val) => ({ src: 'did:plc:mod', val }));

const OUT: Viewer = { did: null, choices: null };
const IN: Viewer = { did: 'did:plc:me', choices: null };

describe('decide', () => {
	it('shows an ordinary post as it is', () => {
		expect(decide({ author: author() }, OUT)).toEqual({
			hide: false,
			leaveOut: false,
			cover: null,
			media: null
		});
	});

	it('leaves out an account that asks not to be shown to people signed out, until they sign in', () => {
		const shy = author(['!no-unauthenticated']);
		expect(signedOutOnly(shy)).toBe(true);
		expect(decide({ author: shy }, OUT).hide).toBe(true);
		expect(decide({ author: shy }, IN).hide).toBe(false);
	});

	it('leaves out what moderation hides, and accounts blocked either way', () => {
		expect(decide({ author: author(), labels: labels('!hide') }, IN).hide).toBe(true);
		expect(decide({ author: author([], { blocking: 'at://x' }) }, IN).hide).toBe(true);
		expect(decide({ author: author([], { blockedBy: true }) }, IN).hide).toBe(true);
	});

	it('covers a post with a warning, or from a muted account', () => {
		expect(decide({ author: author(), labels: labels('!warn') }, IN).cover).toBe('Content warning');
		expect(decide({ author: author([], { muted: true }) }, IN).cover).toBe('An account you muted');
	});

	it('covers pictures that are labelled, and keeps adult ones covered when signed out', () => {
		expect(decide({ author: author(), labels: labels('porn') }, OUT).media).toEqual({
			says: 'Adult content',
			shut: 'signed-out',
			leaveOut: false
		});
		expect(decide({ author: author(), labels: labels('porn') }, IN).media?.shut).toBeNull();
		expect(decide({ author: author(), labels: labels('graphic-media') }, OUT).media).toMatchObject({
			says: 'Graphic media',
			shut: null
		});
	});

	it('follows what the person has chosen on Bluesky, once that is known', () => {
		const on: Viewer = { did: 'did:plc:me', choices: { adult: true, labels: { sexual: 'show' } } };
		const shown = decide({ author: author(), labels: labels('sexual') }, on);
		expect(shown).toMatchObject({ leaveOut: false, media: null });
		const off: Viewer = { did: 'did:plc:me', choices: { adult: false, labels: {} } };
		const left = decide({ author: author(), labels: labels('sexual') }, off);
		// Left out of lists, and not hidden: a link to it still opens it.
		expect(left).toMatchObject({ hide: false, leaveOut: true, media: { shut: 'adult-off' } });
	});

	it('covers nothing for a label that isn’t about pictures', () => {
		expect(
			decide({ author: author(), labels: labels('spam', '!no-promote') }, IN).media
		).toBeNull();
	});

	it('ignores a label that has been taken back', () => {
		const taken: Label[] = [{ src: 'did:plc:mod', val: '!hide', neg: true }];
		expect(decide({ author: author(), labels: taken }, IN).hide).toBe(false);
	});
});
