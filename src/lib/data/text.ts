/** Small pure helpers for what people type and when they typed it. */

/** A post's text: line ends normalised, trailing space cut, never more than `max` characters. */
export function cleanText(raw: string, max = 4000): string {
	return raw
		.replace(/\r\n?/g, '\n')
		.replace(/[ \t]+$/gm, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim()
		.slice(0, max);
}

/** Stands in for the site's own address, to tell whether a link stays on it. */
const HERE = 'https://here.invalid';

/**
 * A link someone gave, if it is one we will make
 * clickable: an http(s) address, or a path on this site. Anything else
 * (javascript:, data:, a bare word) is null.
 */
export function safeUrl(raw: string): string | null {
	const text = raw.trim();
	if (!text) return null;
	if (text.startsWith('/')) {
		// Not every text that starts with a slash is a path to a browser: "//host" is an address.
		try {
			return new URL(text, HERE).origin === HERE ? text : null;
		} catch {
			return null;
		}
	}
	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
	try {
		const url = new URL(withScheme);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
		return url.href;
	} catch {
		return null;
	}
}

/** The host of a link, for showing where it goes; a path on this site reads as "this site". */
export function hostOf(url: string): string {
	if (url.startsWith('/')) return 'this site';
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return url;
	}
}

export function timeAgo(at: number, now: number): string {
	const s = Math.max(0, Math.round((now - at) / 1000));
	if (s < 45) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h} h ago`;
	const d = Math.round(h / 24);
	if (d < 30) return d === 1 ? 'yesterday' : `${d} days ago`;
	return new Date(at).toLocaleDateString(undefined, {
		year: 'numeric',
		month: 'short',
		day: 'numeric'
	});
}

/** When `at`, still to come, will be, in a few words: "4:12 PM", "tomorrow at 9:30 AM", "Sat, Dec 27 at 4:12 PM". */
export function timeAhead(at: number, now: number): string {
	const when = new Date(at);
	const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	if (when.toDateString() === new Date(now).toDateString()) return time;
	if (when.toDateString() === tomorrow.toDateString()) return `tomorrow at ${time}`;
	const day = when.toLocaleDateString(undefined, {
		weekday: 'short',
		month: 'short',
		day: 'numeric'
	});
	return `${day} at ${time}`;
}

/**
 * When `at`, still to come, will be, as short as it can be said, for a row
 * with little room: the time for later today ("4:12 PM"), then "tomorrow",
 * then the date ("Dec 27"). `timeAhead` says the whole of it.
 */
export function dayAhead(at: number, now: number): string {
	const when = new Date(at);
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	if (when.toDateString() === new Date(now).toDateString())
		return when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
	if (when.toDateString() === tomorrow.toDateString()) return 'tomorrow';
	return when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Up to two letters to stand for a name on a disc. */
export function initials(name: string): string {
	const words = name
		.trim()
		.split(/[\s._-]+/)
		.filter(Boolean);
	if (!words.length) return '?';
	const letters =
		words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[1]][0]];
	return letters.join('').toUpperCase();
}

// What tells one character from the next, made the first time something is counted: a
// browser takes a while to make one, and every page waited for it as the site's code arrived.
let segmenter: Intl.Segmenter | null | undefined;
const bySight = () =>
	(segmenter ??=
		typeof Intl !== 'undefined' && 'Segmenter' in Intl
			? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
			: null);

/** How many characters a reader sees (graphemes), as the lexicons' `maxGraphemes` counts them: a flag or an emoji with a skin tone is one. */
export function graphemes(text: string): number {
	if (!text) return 0;
	const split = bySight();
	if (!split) return [...text].length;
	let n = 0;
	for (const _ of split.segment(text)) n++;
	return n;
}

const encoder = new TextEncoder();

/** A text's length in UTF-8 bytes, as the lexicons' `maxLength` counts it. */
export const bytes = (text: string) => encoder.encode(text).length;

/** How many inks a palette has for drawings: --data-1 to --data-4 (src/palettes.css). */
export const INKS = 4;

/** An ink for a person, 1 to INKS, the same every time for the same id. */
export function inkFor(id: string): number {
	let h = 0;
	for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
	return (h % INKS) + 1;
}

/** An ink as a colour, and the colour of what is written on it. Both follow the palette. */
export const inkColor = (ink: number) => `var(--data-${ink})`;
export const onInk = (ink: number) => `var(--on-data-${ink})`;

/** "1 thread", "3 threads". */
export const count = (n: number, one: string, many = `${one}s`) =>
	`${n.toLocaleString()} ${n === 1 ? one : many}`;

/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(n: number): string {
	const tens = n % 100;
	const ending = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
	return `${n.toLocaleString()}${ending}`;
}
