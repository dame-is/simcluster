/**
 * Jetstream's messages, read into what the consumer stores: one row per
 * record made, changed or deleted, with the account it is about where the
 * record says (whose post was liked, who was followed).
 *
 * The record names its subject itself, so nothing has to be looked up: a
 * like or repost points at a post's at:// address, which starts with its
 * author's DID; a reply at the post it answers; a quote embeds the quoted
 * post's address; a follow, block or list item names the DID. A delete
 * names only the record's key; simcluster.ingest() finds what it was about.
 *
 * Messages are Jetstream v2's: { $type: 'message', payload: { $type:
 * 'network.bsky.jetstream.subscribeEvents#commit', did, collection, rkey,
 * operation, record, rev, seq, time } }, and #identity, #account, #info.
 */

/** A create made more than this long before Jetstream saw it is an old record sent again, not news. */
export const LATE_MS = 24 * 60 * 60 * 1000;
/** The most mentions kept from one post. */
const MOST_MENTIONS = 50;

export const POST = 'app.bsky.feed.post';
export const LIKE = 'app.bsky.feed.like';
export const REPOST = 'app.bsky.feed.repost';
export const FOLLOW = 'app.bsky.graph.follow';
export const BLOCK = 'app.bsky.graph.block';
export const LISTITEM = 'app.bsky.graph.listitem';

export type Op = 'create' | 'update' | 'delete';

/** One record, as simcluster.ingest() takes it (the type simcluster.incoming). */
export type Row = {
	/** When it happened: Jetstream's time for the stream, the record's createdAt for a backfill. */
	at: string;
	/** The record's createdAt, as its app wrote it. */
	made: string | null;
	actor: string;
	collection: string;
	rkey: string;
	op: Op;
	kind: string;
	subject: string | null;
	quoted: string | null;
	mentions: string[] | null;
	rev: string | null;
	/** An old record sent again: it updates the graph but isn't stored as news. */
	late: boolean;
};

export type Message =
	| { type: 'commit'; us: number; seq: number | null; row: Row }
	| {
			type: 'account';
			us: number;
			seq: number | null;
			did: string;
			active: boolean;
			status: string | null;
	  }
	| { type: 'identity'; us: number; seq: number | null; did: string }
	| { type: 'info'; name: string; message: string }
	| { type: 'skip'; us: number | null; seq: number | null };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, most = 2048): string | null =>
	typeof v === 'string' && v.length > 0 && v.length <= most ? v : null;

const DID = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
/** A DID, or null for anything else. */
export function didOrNull(v: unknown): string | null {
	const s = str(v, 2048);
	return s && DID.test(s) ? s : null;
}

/** The repo (author) and collection of an at:// address, when the repo is a DID. */
export function partsOf(uri: unknown): { did: string; collection: string } | null {
	const s = str(uri, 8192);
	if (!s) return null;
	const m = /^at:\/\/([^/]+)\/([^/]+)\//.exec(s);
	if (!m) return null;
	const did = didOrNull(m[1]);
	return did ? { did, collection: m[2] } : null;
}

/**
 * Microseconds since 1970 from one of Jetstream's times, which carry six
 * decimal places ("2026-12-19T03:11:35.293708Z"); Date.parse would keep
 * three. NaN for anything that isn't a time.
 */
export function microsOf(iso: unknown): number {
	if (typeof iso !== 'string') return NaN;
	const m = /^(.*?)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/.exec(iso);
	if (!m) return NaN;
	const seconds = Date.parse(m[1] + m[3]);
	if (!Number.isFinite(seconds)) return NaN;
	const fraction = (m[2] ?? '').padEnd(6, '0').slice(0, 6);
	return seconds * 1000 + Number(fraction);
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

/** Accounts a post's text mentions, without its author, each once. */
function mentionsOf(facets: unknown, author: string): string[] | null {
	if (!Array.isArray(facets)) return null;
	const found = new Set<string>();
	for (const facet of facets) {
		if (!isObject(facet) || !Array.isArray(facet.features)) continue;
		for (const feature of facet.features) {
			if (!isObject(feature) || feature.$type !== 'app.bsky.richtext.facet#mention') continue;
			const did = didOrNull(feature.did);
			if (did && did !== author) found.add(did);
			if (found.size >= MOST_MENTIONS) break;
		}
	}
	return found.size ? [...found] : null;
}

const UNDO: Record<string, string> = {
	[POST]: 'unpost',
	[LIKE]: 'unlike',
	[REPOST]: 'unrepost',
	[FOLLOW]: 'unfollow',
	[BLOCK]: 'unblock',
	[LISTITEM]: 'unlistitem'
};

/** What a record is and whom it is about. */
export function describe(
	actor: string,
	collection: string,
	op: Op,
	record: unknown
): Pick<Row, 'kind' | 'subject' | 'quoted' | 'mentions'> {
	const none = { subject: null, quoted: null, mentions: null };
	if (op === 'delete') return { kind: UNDO[collection] ?? 'delete', ...none };
	if (op === 'update') return { kind: 'update', ...none };
	if (!isObject(record)) return { kind: 'other', ...none };

	switch (collection) {
		case POST: {
			const parent =
				isObject(record.reply) && isObject(record.reply.parent) ? record.reply.parent.uri : null;
			const answered = partsOf(parent)?.did ?? null;
			const quoted = quotedAuthor(record.embed);
			const mentions = mentionsOf(record.facets, actor);
			if (answered) return { kind: 'reply', subject: answered, quoted, mentions };
			if (quoted) return { kind: 'quote', subject: quoted, quoted: null, mentions };
			return { kind: 'post', subject: null, quoted: null, mentions };
		}
		case LIKE:
		case REPOST: {
			const subject = isObject(record.subject) ? (partsOf(record.subject.uri)?.did ?? null) : null;
			return { kind: collection === LIKE ? 'like' : 'repost', ...none, subject };
		}
		case FOLLOW:
		case BLOCK:
		case LISTITEM:
			return {
				kind: collection === FOLLOW ? 'follow' : collection === BLOCK ? 'block' : 'listitem',
				...none,
				subject: didOrNull(record.subject)
			};
		default:
			return { kind: 'other', ...none };
	}
}

const YEAR_1 = Date.parse('0001-01-01T00:00:00Z');
const YEAR_9999 = Date.parse('9999-12-31T23:59:59.999Z');

/**
 * createdAt as a time, or null. Date reads years that Postgres can't store,
 * and those count as no time at all.
 */
export function madeOf(record: unknown): { iso: string; ms: number } | null {
	if (!isObject(record) || typeof record.createdAt !== 'string') return null;
	const ms = Date.parse(record.createdAt);
	return ms >= YEAR_1 && ms <= YEAR_9999 ? { iso: new Date(ms).toISOString(), ms } : null;
}

/**
 * One record seen on the stream at `at` (Jetstream's time, as it gave it)
 * as a row. Null when the commit is missing what every row needs.
 */
export function rowOf(input: {
	actor: unknown;
	collection: unknown;
	rkey: unknown;
	op: unknown;
	record: unknown;
	rev: unknown;
	at: string;
	atMs: number;
}): Row | null {
	const actor = didOrNull(input.actor);
	const collection = str(input.collection, 317);
	const rkey = str(input.rkey, 512);
	const op = input.op;
	if (!actor || !collection || !rkey) return null;
	if (op !== 'create' && op !== 'update' && op !== 'delete') return null;
	const made = op === 'delete' ? null : madeOf(input.record);
	return {
		at: input.at,
		made: made?.iso ?? null,
		actor,
		collection,
		rkey,
		op,
		...describe(actor, collection, op, input.record),
		rev: str(input.rev, 64),
		late: op === 'create' && !!made && input.atMs - made.ms > LATE_MS
	};
}

/**
 * A record read from a repo (the backfill) as a row: it happened when it
 * says it was made, as far as anyone can tell. Null without a createdAt,
 * and a date in the future counts as now.
 */
export function storedRowOf(
	actor: string,
	collection: string,
	rkey: string,
	record: unknown,
	now = Date.now()
): Row | null {
	const made = madeOf(record);
	if (!made) return null;
	const at = new Date(Math.min(made.ms, now)).toISOString();
	const row = rowOf({
		actor,
		collection,
		rkey,
		op: 'create',
		record,
		rev: null,
		at,
		atMs: made.ms
	});
	return row && { ...row, late: false };
}

/** One message from the socket, already parsed from JSON. */
export function readMessage(raw: unknown): Message {
	if (!isObject(raw) || !isObject(raw.payload)) return { type: 'skip', us: null, seq: null };
	const p = raw.payload;
	const type = typeof p.$type === 'string' ? p.$type : '';
	if (type.endsWith('#info')) {
		return { type: 'info', name: String(p.name ?? ''), message: String(p.message ?? '') };
	}
	const us = microsOf(p.time);
	const seq = typeof p.seq === 'number' && Number.isFinite(p.seq) ? p.seq : null;
	if (!Number.isFinite(us)) return { type: 'skip', us: null, seq };

	if (type.endsWith('#commit')) {
		const row = rowOf({
			actor: p.did,
			collection: p.collection,
			rkey: p.rkey,
			op: p.operation,
			record: p.record,
			rev: p.rev,
			at: String(p.time),
			atMs: us / 1000
		});
		return row ? { type: 'commit', us, seq, row } : { type: 'skip', us, seq };
	}
	if (type.endsWith('#account')) {
		const account = isObject(p.account) ? p.account : {};
		const did = didOrNull(p.did ?? account.did);
		if (!did) return { type: 'skip', us, seq };
		return {
			type: 'account',
			us,
			seq,
			did,
			active: account.active !== false,
			status: str(account.status, 64)
		};
	}
	if (type.endsWith('#identity')) {
		const did = didOrNull(p.did);
		return did ? { type: 'identity', us, seq, did } : { type: 'skip', us, seq };
	}
	return { type: 'skip', us, seq };
}
