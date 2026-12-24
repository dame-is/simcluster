/**
 * A Colibri message's words, for showing them and for writing them. Colibri
 * keeps the words plain and says beside them what each part is, in facets
 * over their bytes (`social.colibri.beta.richtext.facet`): a link, a
 * mention, bold, a spoiler and so on.
 *
 * Its facets may lie over each other, which Bluesky's don't, so the words
 * are cut wherever one begins or ends, and each piece carries all that lies
 * over it. What this site has no way to show (a role, a time, a custom emoji)
 * stays as the words Colibri wrote for it.
 *
 * Pure, so it can be tested without a browser.
 */

import { detect, facets as markUp } from '#lib/bluesky/richtext.ts';
import { obj } from '#lib/data/json.ts';
import { safeUrl } from '#lib/data/text.ts';

const FACET = 'social.colibri.beta.richtext.facet';

/** How a piece of the words is set, besides being a link or a mention. */
export type Style =
	'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'codeblock' | 'quote' | 'heading';

const STYLES: ReadonlySet<string> = new Set<Style>([
	'bold',
	'italic',
	'underline',
	'strikethrough',
	'code',
	'codeblock',
	'quote',
	'heading'
]);

type Feature = { $type: string; [field: string]: unknown };
export type ColibriFacet = {
	index: { byteStart: number; byteEnd: number };
	features: readonly Feature[];
};

export type Piece = { text: string; styles: Style[]; href?: string; did?: string };

/** Some of the words in a row, and whether whoever wrote them hid them as a spoiler. */
export type Stretch = { spoiler: boolean; pieces: Piece[] };

/** The most facets read from one message: far more than 2,048 bytes of words need. */
const MOST = 500;

/** A record's facets, as far as they are well made and fit the words; the rest are dropped. */
export function facetsOf(value: unknown, text: string): ColibriFacet[] {
	if (!Array.isArray(value)) return [];
	const bytes = new TextEncoder().encode(text);
	/** Whether a byte offset starts a character, rather than falling inside one. */
	const onEdge = (at: number) => at === bytes.length || (bytes[at] & 0xc0) !== 0x80;
	const out: ColibriFacet[] = [];
	for (const item of value.slice(0, MOST)) {
		const facet = obj(item);
		const index = obj(facet?.index);
		const [start, end] = [index?.byteStart, index?.byteEnd];
		if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
		const [from, to] = [Number(start), Number(end)];
		if (from < 0 || to <= from || to > bytes.length || !onEdge(from) || !onEdge(to)) continue;
		const features = (Array.isArray(facet?.features) ? facet.features : []).filter(
			(feature): feature is Feature => typeof obj(feature)?.$type === 'string'
		);
		if (features.length) out.push({ index: { byteStart: from, byteEnd: to }, features });
	}
	return out;
}

/** `text` cut into pieces as its facets (facetsOf) have it, those in a spoiler apart from the rest. */
export function stretches(text: string, facets: readonly ColibriFacet[]): Stretch[] {
	const bytes = new TextEncoder().encode(text);
	const decoder = new TextDecoder();
	const edges = new Set([0, bytes.length]);
	for (const { index } of facets) edges.add(index.byteStart).add(index.byteEnd);
	const cuts = [...edges].sort((a, b) => a - b);
	const out: Stretch[] = [];
	for (let i = 0; i + 1 < cuts.length; i++) {
		const piece: Piece = { text: decoder.decode(bytes.subarray(cuts[i], cuts[i + 1])), styles: [] };
		let spoiler = false;
		for (const { index, features } of facets) {
			if (index.byteStart > cuts[i] || index.byteEnd < cuts[i + 1]) continue;
			for (const feature of features) {
				if (!feature.$type.startsWith(`${FACET}#`)) continue;
				const kind = feature.$type.slice(FACET.length + 1);
				if (kind === 'spoiler') spoiler = true;
				else if (STYLES.has(kind)) {
					if (!piece.styles.includes(kind as Style)) piece.styles.push(kind as Style);
				} else if (kind === 'link' && typeof feature.uri === 'string') {
					const href = /^https?:\/\//i.test(feature.uri) ? safeUrl(feature.uri) : null;
					if (href) piece.href = href;
				} else if (kind === 'mention' && typeof feature.did === 'string') {
					if (/^did:[a-z]+:\S+$/.test(feature.did)) piece.did = feature.did;
				}
			}
		}
		const last = out.at(-1);
		if (last?.spoiler === spoiler) last.pieces.push(piece);
		else out.push({ spoiler, pieces: [piece] });
	}
	return out;
}

/**
 * The facets for words written here: links, and mentions by handle of the
 * members `members` has (handles in lower case, to DIDs). They are found the
 * way the rest of the site finds them, and are read this way too in a
 * message that came with none.
 */
export function facetsFor(text: string, members: ReadonlyMap<string, string>): ColibriFacet[] {
	const spans = detect(text).filter((span) => span.kind !== 'tag');
	return markUp(text, spans, members).map(({ index, features }) => ({
		index,
		features: features.map((feature) =>
			feature.$type === 'app.bsky.richtext.facet#mention'
				? { $type: `${FACET}#mention`, did: feature.did }
				: { $type: `${FACET}#link`, uri: 'uri' in feature ? feature.uri : '' }
		)
	}));
}
