/**
 * The Jetstream hosts the site can listen to, in the order they are tried,
 * and what differs between them: where a socket is opened, and the shape of
 * the messages. The sockets themselves are in jetstream.ts, which reads this.
 *
 * Bluesky's two come first. They run Jetstream v2
 * (https://bsky.network/docs/jetstream). The other two are microcosm's
 * (https://www.microcosm.blue), run by one person and kept up by donations,
 * so they are used only when neither of Bluesky's can be, and left again
 * when one can. They run Jetstream v1: another address, other names for what
 * is asked, no sequence numbers, and messages of another shape, which
 * `fromV1` turns into v2's, so the rooms read one kind. `openMessage` reads
 * what every message of that kind has, before a room reads what is in it.
 *
 * Pure, so it can be tested.
 */

import { isObject } from '#lib/data/json.ts';
import type { Message } from './timeline.ts';

const HOUR_MS = 60 * 60 * 1000;

export type Host = {
	name: string;
	/** Which Jetstream it runs. */
	version: 1 | 2;
	/** Run by someone other than Bluesky, for when Bluesky's can't be reached. */
	backup?: true;
	/**
	 * How far back it goes, in milliseconds, for a host that doesn't say when
	 * it is asked for more: v1 starts at the oldest it has and leaves out the
	 * rest without a word. So it isn't asked for anything older than this.
	 */
	keeps?: number;
};

/**
 * What microcosm's hosts keep is a little under what they went back to on 21
 * December 2026: 24 hours in Montreal and 6 in Germany.
 */
export const HOSTS: readonly Host[] = [
	{ name: 'jetstream.us-east.bsky.network', version: 2 },
	{ name: 'jetstream.us-west.bsky.network', version: 2 },
	{ name: 'jetstream.fire.hose.cam', version: 1, backup: true, keeps: 23 * HOUR_MS },
	{ name: 'jetstream2.fr.hose.cam', version: 1, backup: true, keeps: 5.5 * HOUR_MS }
];

/**
 * The first host, in order, that hasn't just failed and still has what
 * happened at `from` (milliseconds). When every one has failed, the first
 * again.
 */
export function nextHost(
	failed: ReadonlySet<number>,
	from: number,
	now: number,
	hosts: readonly Host[] = HOSTS
): number {
	const at = hosts.findIndex(
		(host, i) => !failed.has(i) && (host.keeps === undefined || now - from <= host.keeps)
	);
	return Math.max(0, at);
}

/**
 * The address of one lane's socket. `cursor` is either a sequence number
 * from the stream (v2 only) or a time in microseconds; Jetstream tells them
 * apart by size.
 */
export function addressOf(
	host: Host,
	dids: readonly string[],
	cursor: number | null,
	collections: readonly string[]
): string {
	const v1 = host.version === 1;
	const query = new URLSearchParams();
	// v1 has no way to leave out account and identity events; there are few, and the rooms pass them over.
	if (!v1) query.append('kinds', 'commit');
	for (const collection of collections)
		query.append(v1 ? 'wantedCollections' : 'collections', collection);
	for (const did of dids) query.append(v1 ? 'wantedDids' : 'dids', did);
	if (cursor !== null) query.set('cursor', String(Math.floor(cursor)));
	const path = v1 ? '/subscribe' : '/xrpc/network.bsky.jetstream.subscribeEvents';
	return `wss://${host.name}${path}?${query}`;
}

/** The subprotocols to ask for: v2 names one, and a browser drops the socket if v1 is asked for it and doesn't answer. */
export const protocolsOf = (host: Host): string[] => (host.version === 1 ? [] : ['xrpc.v1.json']);

/** A v1 message in v2's shape. One that isn't v1's comes back as null, which every reader passes over. */
export function fromV1(raw: unknown): unknown {
	if (!isObject(raw) || typeof raw.kind !== 'string') return null;
	const seen = typeof raw.time_us === 'number' ? new Date(raw.time_us / 1000) : null;
	const payload: Record<string, unknown> = {
		$type: `network.bsky.jetstream.subscribeEvents#${raw.kind}`,
		did: raw.did,
		time: seen && Number.isFinite(seen.getTime()) ? seen.toISOString() : undefined
	};
	if (raw.kind === 'commit') {
		if (!isObject(raw.commit)) return null;
		const { rev, operation, collection, rkey, cid, record } = raw.commit;
		Object.assign(payload, { rev, operation, collection, rkey, cid, record });
	}
	return { $type: 'message', payload };
}

/**
 * A v2 message (`{ $type: 'message', payload }`), opened: `base` is what a
 * room's reader answers when there is nothing in it for that room, and
 * `commit` is what it reads on, or null for a message that isn't one.
 */
export function openMessage(raw: unknown): {
	base: Message & { change: null };
	commit: Record<string, unknown> | null;
} {
	const base = { change: null, time: null, seq: null, info: null };
	if (!isObject(raw) || !isObject(raw.payload)) return { base, commit: null };
	const p = raw.payload;
	const type = typeof p.$type === 'string' ? p.$type : '';
	if (type.endsWith('#info')) {
		const info = { name: String(p.name ?? ''), message: String(p.message ?? '') };
		return { base: { ...base, info }, commit: null };
	}
	const time = typeof p.time === 'string' ? Date.parse(p.time) : NaN;
	const seq = typeof p.seq === 'number' ? p.seq : null;
	return {
		base: { ...base, time: Number.isFinite(time) ? time : null, seq },
		commit: type.endsWith('#commit') ? p : null
	};
}
