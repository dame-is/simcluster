/**
 * The Map's live layer: interactions between the accounts on the map as
 * they happen, read from Bluesky's Jetstream in the browser with the Feed's
 * sockets (src/lib/feed/jetstream.ts), and how many members are active now,
 * from the cluster's database (`rpc/pulse`, src/lib/simcluster/client.ts).
 *
 * An interaction is worked out from its record the way the consumer works
 * it out (consumer/lib/parse.ts and the `simcluster.interactions` view), so
 * the live layer and the database count the same things: a reply is about
 * the author of the post it answers, a quote about the quoted post's author
 * (a reply can quote as well), each mention about the account mentioned, a
 * repost or like about the author of what it reposts or likes, and a follow
 * about the account followed. Interactions with oneself are left out.
 *
 * Blocks are never asked for: the Map shows blocks only between
 * communities, and never live. Deletes and edits draw nothing.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Heard } from '#lib/feed/jetstream.ts';
import { OLD_MS } from '#lib/feed/timeline.ts';
import { DAY_KIND_WORDS, type DayKind } from './networkDays.ts';

export const POST = 'app.bsky.feed.post';
export const LIKE = 'app.bsky.feed.like';
export const REPOST = 'app.bsky.feed.repost';
export const FOLLOW = 'app.bsky.graph.follow';

/** What the live layer asks Jetstream for. Not blocks, ever. */
export const LIVE_COLLECTIONS = [POST, LIKE, REPOST, FOLLOW] as const;

export type LiveKind = Exclude<DayKind, 'blocks'>;
export const LIVE_KINDS: readonly LiveKind[] = [
	'replies',
	'quotes',
	'mentions',
	'reposts',
	'likes',
	'follows'
];
export type LiveChoice = LiveKind | 'all';

/** The kind the address asks for: one the live layer shows, or all of them. */
export const liveChoiceOf = (asked: string): LiveChoice =>
	(LIVE_KINDS as readonly string[]).includes(asked) ? (asked as LiveKind) : 'all';

/** The most mentions read from one post, as the consumer keeps. */
const MOST_MENTIONS = 50;

/** One account doing something to another, as the network saw it. */
export type Interaction = {
	kind: LiveKind;
	actor: string;
	subject: string;
	/** When Jetstream saw it, in milliseconds. */
	at: number;
	/** The record it came from. A post can make more than one interaction. */
	uri: string;
};

const EMPTY: Heard<Interaction[]> = { change: null, time: null, seq: null, info: null };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
	!!value && typeof value === 'object' && !Array.isArray(value);

const DID = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
const didOrNull = (value: unknown): string | null =>
	typeof value === 'string' && value.length <= 2048 && DID.test(value) ? value : null;

/** The author and collection of an at:// address whose repo is a DID. */
function partsOf(uri: unknown): { did: string; collection: string } | null {
	if (typeof uri !== 'string' || uri.length > 8192) return null;
	const m = /^at:\/\/([^/]+)\/([^/]+)\//.exec(uri);
	const did = m ? didOrNull(m[1]) : null;
	return m && did ? { did, collection: m[2] } : null;
}

/** The author of the post a record embeds as a quote, if it embeds one. */
function quotedAuthor(embed: unknown): string | null {
	if (!isObject(embed)) return null;
	let ref: unknown = null;
	if (embed.$type === 'app.bsky.embed.record')
		ref = isObject(embed.record) ? embed.record.uri : null;
	else if (embed.$type === 'app.bsky.embed.recordWithMedia') {
		const outer = isObject(embed.record) ? embed.record : null;
		ref = outer && isObject(outer.record) ? outer.record.uri : null;
	}
	const parts = partsOf(ref);
	return parts && parts.collection === POST ? parts.did : null;
}

/** The accounts a post's text mentions, each once. */
function mentionsOf(facets: unknown): string[] {
	if (!Array.isArray(facets)) return [];
	const found = new Set<string>();
	for (const facet of facets) {
		if (!isObject(facet) || !Array.isArray(facet.features)) continue;
		for (const feature of facet.features) {
			if (!isObject(feature) || feature.$type !== 'app.bsky.richtext.facet#mention') continue;
			const did = didOrNull(feature.did);
			if (did) found.add(did);
			if (found.size >= MOST_MENTIONS) return [...found];
		}
	}
	return [...found];
}

/** Whom a new record is about, and how: none, one, or (for a post) several. */
export function interactionsOf(
	collection: string,
	record: Json
): { kind: LiveKind; subject: string }[] {
	switch (collection) {
		case POST: {
			const parent =
				isObject(record.reply) && isObject(record.reply.parent) ? record.reply.parent.uri : null;
			const answered = partsOf(parent)?.did ?? null;
			const quoted = quotedAuthor(record.embed);
			const found: { kind: LiveKind; subject: string }[] = [];
			if (answered) found.push({ kind: 'replies', subject: answered });
			if (quoted) found.push({ kind: 'quotes', subject: quoted });
			for (const did of mentionsOf(record.facets)) found.push({ kind: 'mentions', subject: did });
			return found;
		}
		case LIKE:
		case REPOST: {
			const subject = isObject(record.subject) ? partsOf(record.subject.uri)?.did : null;
			return subject ? [{ kind: collection === LIKE ? 'likes' : 'reposts', subject }] : [];
		}
		case FOLLOW: {
			const subject = didOrNull(record.subject);
			return subject ? [{ kind: 'follows', subject }] : [];
		}
		default:
			return [];
	}
}

/**
 * A Jetstream v2 message, read as the interactions it makes. A record dated
 * more than a day before Jetstream saw it is an old one sent again (an
 * archive imported, an account moved), not news, so it makes none, as in
 * the Feed and the consumer.
 */
export function readLive(raw: unknown): Heard<Interaction[]> {
	if (!isObject(raw) || !isObject(raw.payload)) return EMPTY;
	const p = raw.payload;
	const type = typeof p.$type === 'string' ? p.$type : '';
	if (type.endsWith('#info'))
		return { ...EMPTY, info: { name: String(p.name ?? ''), message: String(p.message ?? '') } };
	const time = typeof p.time === 'string' ? Date.parse(p.time) : NaN;
	const seq = typeof p.seq === 'number' ? p.seq : null;
	const base = { ...EMPTY, time: Number.isFinite(time) ? time : null, seq };
	if (!type.endsWith('#commit')) return base;

	const { collection, rkey, operation, record } = p;
	const actor = didOrNull(p.did);
	if (!actor || typeof collection !== 'string' || typeof rkey !== 'string') return base;
	if (operation !== 'create' || !isObject(record)) return base;
	const seen = base.time ?? Date.now();
	const made = typeof record.createdAt === 'string' ? Date.parse(record.createdAt) : NaN;
	if (Number.isFinite(made) && seen - made > OLD_MS) return base;

	const uri = `at://${actor}/${collection}/${rkey}`;
	const change = interactionsOf(collection, record)
		.filter((found) => found.subject !== actor)
		.map((found) => ({ ...found, actor, at: seen, uri }));
	return change.length ? { ...base, change } : base;
}

/** An interaction between two accounts on the map, as the live layer keeps it. */
export type LiveHeard = Interaction & {
	/** A number of its own, for drawing it. */
	id: number;
	/** When this browser heard it, in milliseconds: what the marks fade by. */
	heard: number;
};

/** How long a mark stays on the map after it is heard. */
export const MARK_MS = 6000;
/** The most marks on the map at once: a burst draws its latest. */
export const MOST_MARKS = 60;
/** How many interactions the panel lists. */
export const RECENT_SHOWN = 12;

/** Whether an interaction is one the layer is showing: of the kind chosen, and to or from the account picked where there is one. */
export const liveShows = (
	h: Pick<Interaction, 'kind' | 'actor' | 'subject'>,
	choice: LiveChoice,
	picked: string | null
) =>
	(choice === 'all' || h.kind === choice) &&
	(picked === null || h.actor === picked || h.subject === picked);

/** The interactions that are marks on the map now: heard in the last `MARK_MS`, the latest `most`, oldest first. */
export function marksNow(
	heard: readonly LiveHeard[],
	now: number,
	choice: LiveChoice,
	picked: string | null,
	most = MOST_MARKS
): LiveHeard[] {
	const out: LiveHeard[] = [];
	for (let i = heard.length - 1; i >= 0 && out.length < most; i--) {
		const h = heard[i];
		if (now - h.heard >= MARK_MS) break;
		if (liveShows(h, choice, picked)) out.push(h);
	}
	return out.reverse();
}

/** The latest interactions shown, newest first, for the panel's list. */
export function recentShown(
	heard: readonly LiveHeard[],
	choice: LiveChoice,
	picked: string | null,
	most = RECENT_SHOWN
): LiveHeard[] {
	const out: LiveHeard[] = [];
	for (let i = heard.length - 1; i >= 0 && out.length < most; i--) {
		const h = heard[i];
		if (liveShows(h, choice, picked)) out.push(h);
	}
	return out;
}

/** What has been heard since the layer opened, counted. */
export type LiveCounts = {
	/** By kind. */
	kinds: Record<LiveKind, number>;
	/** Of the kind chosen, the ones between two communities, and inside one. */
	between: number;
	inside: number;
};

export const zeros = () =>
	Object.fromEntries(LIVE_KINDS.map((kind) => [kind, 0])) as Record<LiveKind, number>;

/**
 * Everything heard, counted by kind, and by whether it crossed between
 * communities (`groupOf` gives an account's, or -1 where the map has none).
 * The account picked narrows all of it; the kind chosen narrows `between`
 * and `inside` but not the counts by kind, which the panel offers as the
 * choices.
 */
export function countHeard(
	heard: readonly LiveHeard[],
	groupOf: (did: string) => number,
	choice: LiveChoice,
	picked: string | null
): LiveCounts {
	const counts: LiveCounts = { kinds: zeros(), between: 0, inside: 0 };
	for (const h of heard) {
		if (picked !== null && h.actor !== picked && h.subject !== picked) continue;
		counts.kinds[h.kind]++;
		if (choice !== 'all' && h.kind !== choice) continue;
		const a = groupOf(h.actor);
		const b = groupOf(h.subject);
		if (a < 0 || b < 0) continue;
		if (a === b) counts.inside++;
		else counts.between++;
	}
	return counts;
}

/** One interaction in words, as the panel and the map's titles say it. */
export const liveSentence = (h: Pick<Interaction, 'kind'>, actor: string, subject: string) =>
	`${actor} ${DAY_KIND_WORDS[h.kind].did} ${subject}`;

/** How long ago, in a few characters. */
export function agoText(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	if (s < 5) return 'just now';
	if (s < 60) return `${s} s ago`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m} min ago`;
	const h = Math.floor(m / 60);
	return `${h} h ago`;
}

/** How long the page has been listening, in words, for "since …". */
export function spanText(ms: number): string {
	const m = Math.floor(Math.max(0, ms) / 60000);
	if (m < 1) return 'under a minute';
	if (m < 60) return m === 1 ? 'a minute' : `${m} minutes`;
	const h = Math.floor(m / 60);
	const rest = m % 60;
	const hours = h === 1 ? 'an hour' : `${h} hours`;
	return rest ? `${hours} and ${rest === 1 ? 'a minute' : `${rest} minutes`}` : hours;
}

/**
 * Where the listening stands: `off` while the page is out of sight or the
 * layer closed, `paused` while the visitor has paused it.
 */
export type StreamState = 'off' | 'paused' | 'connecting' | 'live' | 'trouble';

/** One line on where the listening stands, and for how long it has gone on. */
export function streamText(stream: StreamState, listened: number, gapped: boolean): string {
	switch (stream) {
		case 'connecting':
			return 'Connecting to Jetstream…';
		case 'trouble':
			return 'Can’t reach Jetstream just now. Trying again.';
		case 'paused':
			return `Paused after listening for ${spanText(listened)}.`;
		case 'off':
			return 'Paused while the page is out of sight.';
		case 'live':
			return gapped
				? `Listening: ${spanText(listened)} in all, not counting time paused or out of sight.`
				: `Listening for ${spanText(listened)}.`;
	}
}

/** How often the pulse is asked again while the layer is open and in view. */
export const PULSE_EVERY_MS = 60_000;
/** The window the pulse counts over, in minutes. */
export const PULSE_MINUTES = 30;
