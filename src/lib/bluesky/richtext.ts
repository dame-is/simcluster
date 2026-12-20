/**
 * A Bluesky post's text: where its mentions, links and tags are, how long it
 * is, and the facets that mark them in the record.
 *
 * Detection follows Bluesky's own, `detectFacets` in @atproto/api (0.34), so a
 * post written here is marked up the way the Bluesky app would mark it up:
 * the same patterns, the same list of top-level domains for a link written
 * without https://, and the same trimming before it is sent. Two things
 * differ on purpose: domains are matched whatever their case (Bluesky's
 * check misses "@Alice.Bsky.Social"), and spans that would overlap are
 * dropped after the first, since a post's facets should not overlap.
 *
 * Counting comes from Anisota's composer: grapheme clusters (what a reader
 * sees as one character), and links shortened the way Bluesky shortens
 * them before counting and before writing, so a long address costs what it
 * will cost in the post.
 *
 * Offsets in spans are UTF-16 indexes into the text, as JavaScript strings
 * count. Facets in the record count UTF-8 bytes instead.
 *
 * Pure: no requests, no DOM.
 */

import TLDS from 'tlds';

/** What app.bsky.feed.post allows: 300 graphemes, and 3000 bytes. */
export const MAX_GRAPHEMES = 300;
export const MAX_BYTES = 3000;
/** The longest tag a facet may carry, in graphemes. */
export const MAX_TAG = 64;

export type Span =
	| { kind: 'mention'; start: number; end: number; handle: string }
	| { kind: 'link'; start: number; end: number; uri: string }
	| { kind: 'tag'; start: number; end: number; tag: string };

export type Facet = {
	index: { byteStart: number; byteEnd: number };
	features: (
		| { $type: 'app.bsky.richtext.facet#mention'; did: string }
		| { $type: 'app.bsky.richtext.facet#link'; uri: string }
		| { $type: 'app.bsky.richtext.facet#tag'; tag: string }
	)[];
};

// The patterns from @atproto/api (src/rich-text/util.ts).
const MENTION = /(^|\s|\()(@)([a-zA-Z0-9.-]+)(\b)/g;
const URL_PATTERN =
	/(^|\s|\()((https?:\/\/[\S]+)|((?<domain>[a-z][a-z0-9]*(\.[a-z0-9]+)+)[\S]*))/gim;
const TRAILING_PUNCTUATION = /\p{P}+$/gu;
// `\ufe0f` is the emoji presentation selector (#️⃣ is not a tag); the rest are zero-width.
// eslint-disable-next-line no-misleading-character-class
const TAG =
	/(^|\s)[#＃]((?!\ufe0f)[^\s\u00AD\u2060\u200A\u200B\u200C\u200D\u20e2]*[^\d\s\p{P}\u00AD\u2060\u200A\u200B\u200C\u200D\u20e2]+[^\s\u00AD\u2060\u200A\u200B\u200C\u200D\u20e2]*)?/gu;
const CASHTAG = /(^|\s|\()\$([A-Za-z][A-Za-z0-9]{0,4})(?=\s|$|[.,;:!?)"'\u2019])/gu;
// Three or more line breaks, with only blank space between them.
// eslint-disable-next-line no-misleading-character-class
const EXCESS_LINES = /[\r\n]([\u00AD\u2060\u200D\u200C\u200B\s]*[\r\n]){2,}/;

const TLD_SET: ReadonlySet<string> = new Set(TLDS);

/** Whether `domain` ends in a real top-level domain: what makes "example.com" a link and "e.g" not. */
export function isValidDomain(domain: string): boolean {
	const dot = domain.lastIndexOf('.');
	return dot > 0 && TLD_SET.has(domain.slice(dot + 1).toLowerCase());
}

const segmenter =
	typeof Intl !== 'undefined' && 'Segmenter' in Intl
		? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
		: null;

/** Length in grapheme clusters: a flag or an emoji with a skin tone is one. */
export function graphemes(text: string): number {
	if (!text) return 0;
	if (!segmenter) return [...text].length;
	let n = 0;
	for (const _ of segmenter.segment(text)) n++;
	return n;
}

const encoder = new TextEncoder();

/** Length in UTF-8 bytes. */
export const bytes = (text: string) => encoder.encode(text).length;

/**
 * Every mention, link and tag in `text`, in order, as Bluesky would find them.
 * A mention's handle is not looked up here: one that turns out to belong to
 * nobody is posted as plain text.
 */
export function detect(text: string): Span[] {
	const found: Span[] = [];
	let match: RegExpExecArray | null;

	const mentions = new RegExp(MENTION.source, MENTION.flags);
	while ((match = mentions.exec(text))) {
		const handle = match[3];
		if (!isValidDomain(handle) && !handle.endsWith('.test')) continue;
		const start = text.indexOf(handle, match.index) - 1;
		found.push({ kind: 'mention', start, end: start + handle.length + 1, handle });
	}

	const links = new RegExp(URL_PATTERN.source, URL_PATTERN.flags);
	while ((match = links.exec(text))) {
		let uri = match[2];
		if (!uri.startsWith('http')) {
			const domain = match.groups?.domain;
			if (!domain || !isValidDomain(domain)) continue;
			uri = `https://${uri}`;
		}
		const start = text.indexOf(match[2], match.index);
		let end = start + match[2].length;
		// A sentence's last mark is not part of the address.
		if (/[.,;:!?]$/.test(uri)) {
			uri = uri.slice(0, -1);
			end--;
		}
		if (uri.endsWith(')') && !uri.includes('(')) {
			uri = uri.slice(0, -1);
			end--;
		}
		found.push({ kind: 'link', start, end, uri });
	}

	const tags = new RegExp(TAG.source, TAG.flags);
	while ((match = tags.exec(text))) {
		const [, leading, raw] = match;
		if (!raw) continue;
		const tag = raw.trim().replace(TRAILING_PUNCTUATION, '');
		if (!tag || (tag.length > MAX_TAG && graphemes(tag) > MAX_TAG)) continue;
		const start = match.index + leading.length;
		found.push({ kind: 'tag', start, end: start + 1 + tag.length, tag });
	}

	const cashtags = new RegExp(CASHTAG.source, CASHTAG.flags);
	while ((match = cashtags.exec(text))) {
		const [, leading, ticker] = match;
		const start = match.index + leading.length;
		found.push({
			kind: 'tag',
			start,
			end: start + 1 + ticker.length,
			tag: `$${ticker.toUpperCase()}`
		});
	}

	found.sort((a, b) => a.start - b.start || b.end - a.end);
	const kept: Span[] = [];
	for (const span of found) {
		const last = kept[kept.length - 1];
		if (!last || span.start >= last.end) kept.push(span);
	}
	return kept;
}

/**
 * The text as it will be posted, before links are shortened: blank lines at
 * the top and space at the end cut (leading spaces on the first written line
 * are kept, for ASCII art), and more than one blank line in a row made one.
 * The Bluesky app does the same before it sends a post.
 */
export function tidy(raw: string): string {
	let text = raw.replace(/^(\s*\n)+/, '').trimEnd();
	let match = text.match(EXCESS_LINES);
	while (match?.index !== undefined) {
		const next = text.slice(0, match.index) + '\n\n' + text.slice(match.index + match[0].length);
		if (next === text) break;
		text = next;
		match = text.match(EXCESS_LINES);
	}
	return text;
}

/**
 * An address as Bluesky writes it into a post's text: no scheme, and a path
 * past 15 characters cut to 13 and an ellipsis. The facet keeps the whole
 * address, so the link still goes where it should. Text without a scheme
 * (example.com/a) is left as it is, as Bluesky leaves it.
 * From social-app's `toShortUrl` (src/lib/strings/url-helpers.ts).
 */
export function toShortUrl(url: string): string {
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return url;
		const path = (parsed.pathname === '/' ? '' : parsed.pathname) + parsed.search + parsed.hash;
		return path.length > 15 ? `${parsed.host}${path.slice(0, 13)}...` : parsed.host + path;
	} catch {
		return url;
	}
}

/** The text with each link's words shortened (toShortUrl), and the spans moved to match. */
export function shorten(text: string, spans: readonly Span[]): { text: string; spans: Span[] } {
	let out = '';
	let cursor = 0;
	let shift = 0;
	const moved: Span[] = [];
	for (const span of spans) {
		if (span.kind !== 'link') {
			moved.push({ ...span, start: span.start + shift, end: span.end + shift });
			continue;
		}
		const short = toShortUrl(text.slice(span.start, span.end));
		out += text.slice(cursor, span.start) + short;
		cursor = span.end;
		const start = span.start + shift;
		moved.push({ ...span, start, end: start + short.length });
		shift += short.length - (span.end - span.start);
	}
	return { text: out + text.slice(cursor), spans: moved };
}

/** A post ready to go: its text, what is in it, and how it measures against the limits. */
export type Prepared = {
	text: string;
	spans: Span[];
	graphemes: number;
	bytes: number;
	/** Over 300 graphemes, or over 3000 bytes. */
	over: boolean;
};

/** What `raw` becomes as a post: tidied, links shortened, measured. */
export function prepare(raw: string): Prepared {
	const tidied = tidy(raw);
	const short = shorten(tidied, detect(tidied));
	const g = graphemes(short.text);
	const b = bytes(short.text);
	return { ...short, graphemes: g, bytes: b, over: g > MAX_GRAPHEMES || b > MAX_BYTES };
}

/** The UTF-8 offset of each UTF-16 index in `text`, for turning spans into facets. */
function byteIndex(text: string): (i: number) => number {
	const at = new Uint32Array(text.length + 1);
	let b = 0;
	for (let i = 0; i < text.length;) {
		const code = text.codePointAt(i)!;
		const units = code > 0xffff ? 2 : 1;
		const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
		at[i] = b;
		if (units === 2) at[i + 1] = b + size;
		b += size;
		i += units;
	}
	at[text.length] = b;
	return (i) => at[i];
}

/**
 * The record's facets for `text`. A mention becomes a facet only with the
 * account it names: `dids` maps handles, in lower case, to DIDs, and a
 * handle missing from it is left as plain text, as Bluesky leaves it.
 */
export function facets(
	text: string,
	spans: readonly Span[],
	dids: ReadonlyMap<string, string>
): Facet[] {
	const at = byteIndex(text);
	return spans.flatMap((span): Facet[] => {
		const index = { byteStart: at(span.start), byteEnd: at(span.end) };
		if (span.kind === 'link') {
			return [{ index, features: [{ $type: 'app.bsky.richtext.facet#link', uri: span.uri }] }];
		}
		if (span.kind === 'tag') {
			return [{ index, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: span.tag }] }];
		}
		const did = dids.get(span.handle.toLowerCase());
		return did ? [{ index, features: [{ $type: 'app.bsky.richtext.facet#mention', did }] }] : [];
	});
}

/** A run of the text, and the span it belongs to if any: for drawing the text with its facets marked. */
export type Run = { text: string; span: Span | null };

export function runs(text: string, spans: readonly Span[]): Run[] {
	const out: Run[] = [];
	let cursor = 0;
	for (const span of spans) {
		if (span.start > cursor) out.push({ text: text.slice(cursor, span.start), span: null });
		out.push({ text: text.slice(span.start, span.end), span });
		cursor = span.end;
	}
	if (cursor < text.length) out.push({ text: text.slice(cursor), span: null });
	return out;
}

/** The mention being typed where the caret is: `@` and what follows it so far. */
export type Partial = { start: number; end: number; query: string };

/**
 * The handle being typed at `caret`, for suggesting accounts, or null. Only
 * where a mention can start (the beginning, after a space or an opening
 * bracket), so an email address or a path in a link offers nothing.
 */
export function partialMention(text: string, caret: number): Partial | null {
	let at = caret - 1;
	while (at >= 0 && /[a-zA-Z0-9.-]/.test(text[at])) at--;
	if (at < 0 || text[at] !== '@') return null;
	if (at > 0 && !/[\s(]/.test(text[at - 1])) return null;
	let end = caret;
	while (end < text.length && /[a-zA-Z0-9.-]/.test(text[end])) end++;
	return { start: at, end, query: text.slice(at + 1, end) };
}

/** `text` with the mention being typed replaced by `@handle` and a space, and where the caret goes. */
export function completeMention(
	text: string,
	partial: Partial,
	handle: string
): { text: string; caret: number } {
	const after = text.slice(partial.end);
	const insert = `@${handle}${/^\s/.test(after) ? '' : ' '}`;
	return {
		text: text.slice(0, partial.start) + insert + after,
		caret: partial.start + insert.length
	};
}
