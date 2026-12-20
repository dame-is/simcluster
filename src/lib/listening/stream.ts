/**
 * The listening room's messages from Jetstream: plays made and deleted, and
 * "now playing" records changed, for the accounts that listen. The sockets
 * themselves are the Feed's (src/lib/feed/jetstream.ts), asked for these
 * collections instead.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Heard } from '#lib/feed/jetstream.ts';
import { PLAY_COLLECTIONS, readPlay, STATUS_COLLECTIONS, WEEK_MS, type Play } from './plays.ts';

export type MusicChange =
	| { kind: 'play'; play: Play }
	| { kind: 'unplay'; uri: string }
	/** A "now playing" record written (`value`) or deleted (null). */
	| { kind: 'status'; did: string; collection: string; value: unknown };

/** What the room asks Jetstream for. */
export const STREAM_COLLECTIONS = [...PLAY_COLLECTIONS, ...STATUS_COLLECTIONS];

const PLAYS = new Set<string>(PLAY_COLLECTIONS);
const STATUSES = new Set<string>(STATUS_COLLECTIONS);

const EMPTY: Heard<MusicChange> = { change: null, time: null, seq: null, info: null };

const isObject = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object';

/**
 * A Jetstream v2 message, read as far as the room needs it. A play from
 * further back than the week the room covers is skipped: it is history
 * being imported, and none of the room's windows would show it.
 */
export function readMusic(raw: unknown): Heard<MusicChange> {
	if (!isObject(raw) || !isObject(raw.payload)) return EMPTY;
	const p = raw.payload;
	const type = typeof p.$type === 'string' ? p.$type : '';
	if (type.endsWith('#info'))
		return { ...EMPTY, info: { name: String(p.name ?? ''), message: String(p.message ?? '') } };
	const time = typeof p.time === 'string' ? Date.parse(p.time) : NaN;
	const seq = typeof p.seq === 'number' ? p.seq : null;
	const base = { ...EMPTY, time: Number.isFinite(time) ? time : null, seq };
	if (!type.endsWith('#commit')) return base;

	const { did, collection, rkey, operation, record } = p;
	if (typeof did !== 'string' || typeof collection !== 'string' || typeof rkey !== 'string')
		return base;
	const uri = `at://${did}/${collection}/${rkey}`;

	if (STATUSES.has(collection)) {
		if (rkey !== 'self') return base;
		if (operation === 'delete')
			return { ...base, change: { kind: 'status', did, collection, value: null } };
		if ((operation === 'create' || operation === 'update') && isObject(record))
			return { ...base, change: { kind: 'status', did, collection, value: record } };
		return base;
	}

	if (!PLAYS.has(collection)) return base;
	if (operation === 'delete') return { ...base, change: { kind: 'unplay', uri } };
	if ((operation !== 'create' && operation !== 'update') || !isObject(record)) return base;
	const play = readPlay(collection, uri, did, record);
	if (!play) return base;
	const seen = base.time ?? Date.now();
	if (seen - play.at > WEEK_MS + 24 * 60 * 60 * 1000) return base;
	return { ...base, change: { kind: 'play', play } };
}
