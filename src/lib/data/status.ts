/**
 * A status: one emoji and a few words a member shows beside their name
 * while they are around ("🎧 Listening to records"), for a while or until
 * they clear it.
 *
 * It is kept in their settings (src/lib/settings), so every device they
 * sign in on has the same one, and copied into the presence record each of
 * their tabs writes in the rooms space (src/lib/atproto/rooms.svelte.ts), so
 * the other members see it where they see them. A member who hides where
 * they are writes no presence record, so their status is hidden with it.
 *
 * What is here reads one, checks it and says when it runs out. Pure, so it
 * can be tested without a browser.
 */

import { toEmoji } from '#lib/talk/reactions.ts';

/** The most characters (graphemes) a status may have, as the lexicon says. */
export const STATUS_MAX = 60;
/** The most UTF-8 bytes, as the lexicon says. */
const STATUS_BYTES = 600;
/** The emoji a status starts with, until another is picked. */
export const STATUS_EMOJI = '💬';

/** A status as the site works with it. */
export type Status = {
	/** One emoji, fully qualified (toEmoji). */
	emoji: string;
	/** On one line; empty for a status that is the emoji alone. */
	text: string;
	/** When it stops being shown, in milliseconds: null for until it is cleared. */
	until: number | null;
};

/** A status as the records hold it (net.simcluster.presence#status). */
export type StatusRecord = { emoji: string; text?: string; until?: string };

const segmenter =
	typeof Intl !== 'undefined' && 'Segmenter' in Intl
		? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
		: null;

/** How many characters a reader sees: a flag, or an emoji with a skin tone, is one. */
export function graphemes(text: string): number {
	if (!text) return 0;
	if (!segmenter) return [...text].length;
	let n = 0;
	for (const _ of segmenter.segment(text)) n++;
	return n;
}

const encoder = new TextEncoder();

/** Words as a status keeps them: on one line, with runs of space made one, and trimmed. */
export const statusText = (raw: string) => raw.replace(/\s+/g, ' ').trim();

/** Whether words (as statusText leaves them) are short enough for a status. */
export const fits = (text: string) =>
	graphemes(text) <= STATUS_MAX && encoder.encode(text).length <= STATUS_BYTES;

/**
 * A status as a record holds it, checked, or null when there is none or it
 * is not one. Whether it has run out is not asked here (liveAt).
 */
export function statusOf(raw: unknown): Status | null {
	if (!raw || typeof raw !== 'object') return null;
	const v = raw as Record<string, unknown>;
	const emoji = typeof v.emoji === 'string' ? toEmoji(v.emoji) : null;
	if (!emoji) return null;
	let text = '';
	if (v.text !== undefined) {
		if (typeof v.text !== 'string') return null;
		text = statusText(v.text);
		if (!fits(text)) return null;
	}
	let until: number | null = null;
	if (v.until !== undefined) {
		const at = typeof v.until === 'string' && v.until.length <= 64 ? Date.parse(v.until) : NaN;
		if (!Number.isFinite(at)) return null;
		until = at;
	}
	return { emoji, text, until };
}

/** The status as a record holds it. */
export function statusRecord({ emoji, text, until }: Status): StatusRecord {
	return {
		emoji,
		...(text ? { text } : {}),
		...(until !== null ? { until: new Date(until).toISOString() } : {})
	};
}

/** The status, while it still stands at `now`; null once its time is up. */
export const liveAt = (status: Status | null | undefined, now: number): Status | null =>
	status && (status.until === null || now < status.until) ? status : null;

/** Whether two statuses say the same thing for the same time. */
export const sameStatus = (a: Status | null, b: Status | null) =>
	a === b || (!!a && !!b && a.emoji === b.emoji && a.text === b.text && a.until === b.until);

/** The status in words, for a label or a title: "🎧 Listening to records". */
export const statusLine = (status: Status) =>
	status.text ? `${status.emoji} ${status.text}` : status.emoji;

/**
 * How long a status can be set for: so many milliseconds from now, the end
 * of today, or (null) until it is cleared.
 */
export type StatusSpan = { id: string; name: string; ms: number | 'today' | null };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Each as it reads after "Clear it". */
export const STATUS_SPANS: readonly StatusSpan[] = [
	{ id: 'always', name: 'Never, until I clear it', ms: null },
	{ id: '30m', name: 'After 30 minutes', ms: 30 * MINUTE },
	{ id: '1h', name: 'After 1 hour', ms: HOUR },
	{ id: '4h', name: 'After 4 hours', ms: 4 * HOUR },
	{ id: 'today', name: 'At the end of today', ms: 'today' },
	{ id: '1w', name: 'After 1 week', ms: 7 * 24 * HOUR }
];

/** When a status set at `now` for `span` runs out: null for until it is cleared. */
export function untilOf(span: StatusSpan, now: number): number | null {
	if (span.ms === null) return null;
	if (span.ms !== 'today') return now + span.ms;
	// The end of the day where this browser is: the first moment of tomorrow.
	const end = new Date(now);
	end.setHours(24, 0, 0, 0);
	return end.getTime();
}
