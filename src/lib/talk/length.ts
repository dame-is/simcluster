/**
 * How far over its limit what someone is writing is, for a box that says so
 * instead of cutting it off (./MentionField.svelte) and the form that holds
 * it until it fits.
 */

import { bytes, cleanText, graphemes } from '#lib/data/text.ts';

/** The most UTF-8 bytes a reply can be, whatever its characters, as its lexicon says (net.simcluster.reply). */
const REPLY_BYTES = 20_000;

/** The most a line of chat can be, in characters and in bytes (net.simcluster.message). */
export const LINE = 2_000;
export const LINE_BYTES = 10_000;

/**
 * How many characters over `max` some words are, counted as a reader sees
 * them and as they would be sent; 0 when they fit. Words that are over in
 * bytes alone are counted at their own bytes to a character.
 */
export function overBy(raw: string, max: number, maxBytes = REPLY_BYTES): number {
	const text = cleanText(raw, Infinity);
	const n = graphemes(text);
	const size = bytes(text);
	return Math.max(0, n - max, size > maxBytes ? Math.ceil(n * (1 - maxBytes / size)) : 0);
}

/** The same for a line of chat. */
export const lineOverBy = (raw: string) => overBy(raw, LINE, LINE_BYTES);
