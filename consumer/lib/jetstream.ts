/**
 * Every record the tracked accounts make in the collections asked for, from
 * Bluesky's public Jetstream: one WebSocket per lane of accounts, with
 * account and identity events too.
 *
 * Lanes for the same reason as the Feed's (src/lib/feed/jetstream.ts):
 * Jetstream takes the accounts it is asked about in the address, and an
 * address much over 8 KB is refused, which is about 180 DIDs. Jetstream v2
 * has no way to change the accounts once a socket is open, so a change of
 * membership closes every lane and opens new ones from the stored cursor.
 *
 * A lane remembers the last sequence number and time it saw. On the same
 * host it picks up from the sequence number; on the other host, from a
 * couple of seconds before the time (sequence numbers are per host). Both
 * replay a little, and simcluster.ingest() keeps each record once.
 *
 * A lane never waits to be told that its socket is gone. Node doesn't always
 * say: closing a socket whose other end has died sends no close event, and on
 * Node 22.19 a refused connection sends only an error. So a lane lets go of its
 * socket on whichever comes first of a close, an error and ten minutes of
 * silence, and opens another.
 *
 * A host can also hold a socket open and send nothing. After its outage on 22
 * December 2026, us-east replayed five minutes from the stored cursor and
 * then went quiet, each time it was asked, while us-west replayed the lot. So
 * a lane that is well behind gives a silent host half a minute, not ten. If
 * the other host stops at the same place, the accounts were only quiet.
 */

import { readMessage, type Message } from './parse.ts';
import type { Log } from './log.ts';

/** Bluesky's public Jetstream v2 hosts, tried in turn when one can't be reached. */
export const HOSTS = ['jetstream.us-east.bsky.network', 'jetstream.us-west.bsky.network'];
const PATH = '/xrpc/network.bsky.jetstream.subscribeEvents';

/** The most accounts in one lane: the address stays near 6 KB. */
export const MOST_PER_LANE = 150;
/** A lane silent this long is reopened on the other host, in case its socket died without closing. */
const SILENT_MS = 10 * 60 * 1000;
/** A lane more than SILENT_MS behind should be hearing its replay: silent this long, it tries the other host. */
const STUCK_MS = 30 * 1000;
/** How often the lanes are looked at for silence. */
const CHECK_MS = 10 * 1000;
/** An event seen this close to now means the lane has caught up. */
const NEAR_MS = 10 * 1000;
/** How far back a lane reaches when it changes host. */
const OVERLAP_US = 2_000_000;

/** The accounts split into as few lanes as hold them, as even as they can be (as the Feed does). */
export function lanesOf<T>(all: readonly T[], most = MOST_PER_LANE): T[][] {
	if (!all.length) return [];
	const count = Math.ceil(all.length / most);
	const size = Math.ceil(all.length / count);
	const lanes: T[][] = [];
	for (let i = 0; i < all.length; i += size) lanes.push(all.slice(i, i + size));
	return lanes;
}

/**
 * One lane's socket address. `cursor` is a sequence number or microseconds;
 * Jetstream tells them apart by size. `collections` narrows the commits
 * (a name, or a prefix ending in .*); account and identity events come
 * whatever it says. Without it, every collection.
 */
export function addressOf(
	host: string,
	dids: readonly string[],
	cursor: number | null,
	collections: readonly string[] = []
): string {
	const query = new URLSearchParams();
	for (const kind of ['commit', 'identity', 'account']) query.append('kinds', kind);
	for (const collection of collections) query.append('collections', collection);
	for (const did of dids) query.append('dids', did);
	if (cursor !== null) query.set('cursor', String(Math.floor(cursor)));
	return `wss://${host}${PATH}?${query}`;
}

export type StreamOptions = {
	hosts?: readonly string[];
	/** The collections to ask for; all of them if empty. */
	collections?: readonly string[];
	log: Log;
	/** Every message, with the lane it came on and the lanes' generation (it changes when they are rebuilt). */
	onMessage: (message: Message, lane: number, generation: number) => void;
	/** The stream could not reach back as far as asked: nothing between `fromUs` and `toUs` was replayed. */
	onGap?: (fromUs: number, toUs: number) => void;
	/** For tests. */
	socket?: (url: string) => WebSocket;
	now?: () => number;
};

type Lane = {
	dids: string[];
	socket: WebSocket | null;
	host: number;
	seq: number | null;
	/** The latest Jetstream time this lane has seen, in microseconds. */
	lastUs: number;
	/** Whether the latest event was close to now when it came. */
	live: boolean;
	fails: number;
	/** Where an OutdatedCursor said the replay could not start. */
	gapFrom: number | null;
	lastMessageAt: number;
	/** How far it had got when it last left a host that stopped replaying, in microseconds. */
	stuckUs: number | null;
	retry: ReturnType<typeof setTimeout> | undefined;
};

export class Stream {
	#options: StreamOptions;
	#hosts: readonly string[];
	#lanes: Lane[] = [];
	#generation = 0;
	#stopped = true;
	#watchdog: ReturnType<typeof setInterval> | undefined;

	constructor(options: StreamOptions) {
		this.#options = options;
		this.#hosts = options.hosts?.length ? options.hosts : HOSTS;
	}

	get generation() {
		return this.#generation;
	}

	get laneCount() {
		return this.#lanes.length;
	}

	/** Each lane's latest time, for the cursor. */
	lastTimes(): number[] {
		return this.#lanes.map((l) => l.lastUs);
	}

	/**
	 * How far every lane has caught up, in microseconds: its latest event,
	 * or close to now for a lane that is open, caught up and simply quiet.
	 */
	seenUs(): number {
		const now = (this.#options.now ?? Date.now)();
		const each = this.#lanes.map((l) =>
			l.socket?.readyState === 1 && l.live ? Math.max(l.lastUs, (now - NEAR_MS) * 1000) : l.lastUs
		);
		return each.length ? Math.min(...each) : 0;
	}

	/** Open lanes for these accounts, starting at `fromUs`. Closes any already open. */
	start(dids: readonly string[], fromUs: number) {
		this.#closeAll();
		this.#stopped = false;
		this.#generation += 1;
		this.#lanes = lanesOf([...dids].sort()).map((list) => ({
			dids: list,
			socket: null,
			host: 0,
			seq: null,
			lastUs: fromUs,
			live: false,
			fails: 0,
			gapFrom: null,
			lastMessageAt: (this.#options.now ?? Date.now)(),
			stuckUs: null,
			retry: undefined
		}));
		this.#options.log.info(
			`stream: ${dids.length} accounts in ${this.#lanes.length} lanes from ${new Date(fromUs / 1000).toISOString()}`
		);
		this.#lanes.forEach((lane) => this.#open(lane, fromUs));
		clearInterval(this.#watchdog);
		this.#watchdog = setInterval(() => this.#checkSilence(), CHECK_MS);
		this.#watchdog.unref?.();
	}

	stop() {
		this.#stopped = true;
		clearInterval(this.#watchdog);
		this.#closeAll();
	}

	#closeAll() {
		for (const lane of this.#lanes) {
			clearTimeout(lane.retry);
			const s = lane.socket;
			lane.socket = null;
			if (s && s.readyState <= 1) s.close();
		}
	}

	#open(lane: Lane, cursor: number | null) {
		if (this.#stopped) return;
		const generation = this.#generation;
		const host = this.#hosts[lane.host % this.#hosts.length];
		const url = addressOf(host, lane.dids, cursor, this.#options.collections);
		const socket = this.#options.socket ? this.#options.socket(url) : new WebSocket(url);
		lane.socket = socket;
		lane.lastMessageAt = (this.#options.now ?? Date.now)();
		const asked = cursor;

		socket.onmessage = (event) => {
			if (lane.socket !== socket || generation !== this.#generation) return;
			const now = (this.#options.now ?? Date.now)();
			lane.lastMessageAt = now;
			let message: Message;
			try {
				message = readMessage(JSON.parse(String(event.data)));
			} catch {
				return;
			}
			if (message.type === 'info') {
				if (message.name === 'OutdatedCursor') {
					// Asked for more than Jetstream keeps: the replay starts later than asked.
					lane.gapFrom = asked !== null && asked > 1e15 ? asked : lane.lastUs;
				}
				this.#options.log.warn(
					`stream: lane ${this.#lanes.indexOf(lane)}: ${message.name}: ${message.message}`
				);
				return;
			}
			lane.fails = 0;
			if (message.us !== null) {
				if (lane.gapFrom !== null) {
					if (message.us > lane.gapFrom) this.#options.onGap?.(lane.gapFrom, message.us);
					lane.gapFrom = null;
				}
				lane.lastUs = Math.max(lane.lastUs, message.us);
				lane.live = now * 1000 - message.us < NEAR_MS * 1000;
			}
			if (message.seq !== null) lane.seq = message.seq;
			this.#options.onMessage(message, this.#lanes.indexOf(lane), generation);
		};

		socket.onclose = () => this.#lost(lane, socket, 'closed');
		socket.onerror = () => this.#lost(lane, socket, 'failed');
	}

	/**
	 * Let go of a lane's socket and open another in a while: on the same host
	 * the first time, on the other every second time in a row, and on the
	 * other at once if the host went silent. Only the first word about a
	 * socket counts, so an error with a close after it is one failure.
	 */
	#lost(lane: Lane, socket: WebSocket, how: 'closed' | 'failed' | 'silent' | 'stuck') {
		if (lane.socket !== socket) return;
		lane.socket = null;
		lane.live = false;
		// After an error, or with nobody at the other end, it may still be half open.
		if (socket.readyState <= 1) socket.close();
		if (this.#stopped) return;
		lane.fails += 1;
		const silent = how === 'silent' || how === 'stuck';
		const switching = silent || lane.fails % 2 === 0;
		if (switching) lane.host += 1;
		const wait = Math.min(30_000, 1000 * 2 ** Math.min(lane.fails, 5)) + Math.random() * 500;
		const what =
			how === 'silent'
				? 'silent for 10 minutes'
				: how === 'stuck'
					? `replayed to ${new Date(lane.lastUs / 1000).toISOString()} and went silent`
					: how;
		this.#options.log.warn(
			`stream: lane ${this.#lanes.indexOf(lane)} ${what} (${lane.fails} in a row); again in ${Math.round(wait / 1000)}s`
		);
		lane.retry = setTimeout(() => {
			const next = !switching && lane.seq !== null ? lane.seq : lane.lastUs - OVERLAP_US;
			if (switching) lane.seq = null;
			this.#open(lane, next);
		}, wait);
	}

	#checkSilence() {
		const now = (this.#options.now ?? Date.now)();
		for (const lane of this.#lanes) {
			if (!lane.socket) continue;
			const silent = now - lane.lastMessageAt;
			if (silent > SILENT_MS) this.#lost(lane, lane.socket, 'silent');
			else if (silent > STUCK_MS && this.#behind(lane, now)) {
				lane.stuckUs = lane.lastUs;
				this.#lost(lane, lane.socket, 'stuck');
			}
		}
	}

	/**
	 * Whether a lane is well behind and has got further since it last left a
	 * host for going silent. If it hasn't, both hosts stopped at the same place,
	 * so there is nothing more to hear. The two date one record a little apart.
	 */
	#behind(lane: Lane, now: number) {
		return (
			now * 1000 - lane.lastUs > SILENT_MS * 1000 &&
			(lane.stuckUs === null || lane.lastUs > lane.stuckUs + OVERLAP_US)
		);
	}
}
