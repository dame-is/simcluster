/**
 * The cluster's posts and reposts as the network sees them, from Bluesky's
 * public Jetstream (https://bsky.network/docs/jetstream): one WebSocket per
 * lane of accounts, each asked to start from a moment in the past, so it
 * replays what happened since and then carries on live.
 *
 * Why lanes: Jetstream takes the accounts it is asked about in the address,
 * and an address much over 8 KB is refused, which is about 180 DIDs. So the
 * cluster's accounts are split into lanes of no more than 150 each, every
 * lane its own socket, and their changes go into one timeline.
 *
 * A slice is one stretch of time. The live slice starts a little in the
 * past and stays open. An earlier slice replays the stretch before what the
 * room already has and closes when it reaches it. Jetstream keeps about a
 * day and a half; asked for more, it says so and starts where its history
 * does.
 *
 * Nothing here is sent anywhere but Jetstream, and what it is sent is
 * public: the DIDs in the Directory and the two collections.
 *
 * The listening room reads its own collections the same way
 * (src/lib/listening/), so a slice is told which collections to ask for and
 * how to read a message; the Feed's are the defaults below.
 */

import type { Message } from './timeline.ts';

/** Bluesky's public Jetstream v2 hosts, tried in turn when one can't be reached. */
export const HOSTS = ['jetstream.us-east.bsky.network', 'jetstream.us-west.bsky.network'];

const PATH = '/xrpc/network.bsky.jetstream.subscribeEvents';

/** One message read, as far as a slice needs it: the change in it, when the network saw it, where it puts the stream. */
export type Heard<C> = Omit<Message, 'change'> & { change: C | null };

/** The most accounts in one lane: the address stays near 6 KB. */
export const MOST_PER_LANE = 150;

/** A lane that has said nothing for this long has caught up with the network. */
const IDLE_MS = 1200;
/** A change seen this close to now means the lane is live. */
const NEAR_MS = 3000;

/** The accounts split into as few lanes as hold them, as even as they can be. */
export function lanesOf<T>(all: readonly T[], most = MOST_PER_LANE): T[][] {
	if (!all.length) return [];
	const count = Math.ceil(all.length / most);
	const size = Math.ceil(all.length / count);
	const lanes: T[][] = [];
	for (let i = 0; i < all.length; i += size) lanes.push(all.slice(i, i + size));
	return lanes;
}

/**
 * The address of one lane's socket. `cursor` is either a sequence number
 * from the stream or a time in microseconds; Jetstream tells them apart by
 * size.
 */
export function addressOf(
	host: string,
	dids: readonly string[],
	cursor: number | null,
	collections: readonly string[]
): string {
	const query = new URLSearchParams();
	query.append('kinds', 'commit');
	for (const collection of collections) query.append('collections', collection);
	for (const did of dids) query.append('dids', did);
	if (cursor !== null) query.set('cursor', String(Math.floor(cursor)));
	return `wss://${host}${PATH}?${query}`;
}

export type SliceOptions<C> = {
	dids: readonly string[];
	/** The record types to ask for. */
	collections: readonly string[];
	/** How to read one message from the stream. */
	read: (raw: unknown) => Heard<C>;
	/** Where the slice starts, in milliseconds. */
	from: number;
	/** Where it ends, or null to stay live. */
	until: number | null;
	onChange: (change: C) => void;
	/** How far the slice has got, 0 to 1, as it goes. */
	onProgress?: (fraction: number) => void;
	/** Every lane has caught up with the network (live) or reached the end of the slice (earlier). */
	onSettled?: () => void;
	/** Jetstream's history starts later than `from`: there is nothing further back to ask for. */
	onFloor?: () => void;
	/** Whether the slice can't reach Jetstream just now. */
	onTrouble?: (trouble: boolean) => void;
};

type LaneState = 'opening' | 'replaying' | 'settled' | 'closed';

class Lane {
	socket: WebSocket | null = null;
	state: LaneState = 'opening';
	/** The latest moment this lane has seen, in milliseconds. */
	last: number;
	/** The latest sequence number, to pick up from on the same host. */
	seq: number | null = null;
	host = 0;
	fails = 0;
	idle: ReturnType<typeof setTimeout> | undefined;
	retry: ReturnType<typeof setTimeout> | undefined;

	constructor(
		readonly dids: readonly string[],
		from: number
	) {
		this.last = from;
	}
}

export class Slice<C> {
	readonly #options: SliceOptions<C>;
	readonly #lanes: Lane[];
	#stopped = false;
	#paused = false;
	#settled = false;
	#troubled = false;

	constructor(options: SliceOptions<C>) {
		this.#options = options;
		this.#lanes = lanesOf(options.dids).map((dids) => new Lane(dids, options.from));
	}

	get live() {
		return this.#options.until === null;
	}

	start() {
		if (!this.#lanes.length) {
			this.#settle();
			return;
		}
		for (const lane of this.#lanes) this.#open(lane);
	}

	/** Close every socket for good. */
	stop() {
		this.#stopped = true;
		for (const lane of this.#lanes) this.#close(lane);
	}

	/** Close the sockets for now, keeping where each lane had got to (the tab went out of sight). */
	pause() {
		if (this.#stopped || this.#paused) return;
		this.#paused = true;
		for (const lane of this.#lanes) this.#close(lane);
	}

	/** Open them again from where they were. */
	resume() {
		if (this.#stopped || !this.#paused) return;
		this.#paused = false;
		for (const lane of this.#lanes) {
			if (lane.state === 'closed' && !this.live) continue;
			lane.state = 'opening';
			this.#open(lane);
		}
	}

	#open(lane: Lane) {
		if (this.#stopped || this.#paused) return;
		clearTimeout(lane.retry);
		const host = HOSTS[lane.host % HOSTS.length];
		// A sequence number belongs to the host that gave it; on another host, go by time.
		const cursor = lane.seq ?? lane.last * 1000;
		let socket: WebSocket;
		try {
			socket = new WebSocket(addressOf(host, lane.dids, cursor, this.#options.collections), [
				'xrpc.v1.json'
			]);
		} catch {
			this.#failed(lane);
			return;
		}
		lane.socket = socket;
		socket.onopen = () => {
			lane.fails = 0;
			this.#trouble(false);
			if (lane.state === 'opening') lane.state = 'replaying';
			this.#heard(lane);
		};
		socket.onmessage = (event) => this.#message(lane, event.data);
		socket.onclose = () => {
			if (lane.socket !== socket) return;
			lane.socket = null;
			clearTimeout(lane.idle);
			if (this.#stopped || this.#paused || lane.state === 'closed') return;
			this.#failed(lane);
		};
	}

	#message(lane: Lane, data: unknown) {
		let raw: unknown;
		try {
			raw = JSON.parse(String(data));
		} catch {
			return;
		}
		const message = this.#options.read(raw);
		if (message.info?.name === 'OutdatedCursor') this.#options.onFloor?.();
		if (message.time !== null) lane.last = Math.max(lane.last, message.time);
		if (message.seq !== null) lane.seq = message.seq;

		const until = this.#options.until;
		if (until !== null && message.time !== null && message.time >= until) {
			// An earlier slice has reached what the room already has.
			this.#finish(lane);
			return;
		}
		if (message.change) this.#options.onChange(message.change);
		if (lane.state === 'replaying' && message.time !== null && message.time >= Date.now() - NEAR_MS)
			this.#caughtUp(lane);
		else this.#heard(lane);
		this.#progress();
	}

	/** Something arrived: a lane that falls quiet after this has caught up. */
	#heard(lane: Lane) {
		clearTimeout(lane.idle);
		if (lane.state !== 'replaying') return;
		lane.idle = setTimeout(() => this.#caughtUp(lane), IDLE_MS);
	}

	#caughtUp(lane: Lane) {
		clearTimeout(lane.idle);
		if (!this.live) {
			this.#finish(lane);
			return;
		}
		if (lane.state !== 'replaying') return;
		lane.state = 'settled';
		this.#progress();
		if (this.#lanes.every((l) => l.state === 'settled')) this.#settle();
	}

	#finish(lane: Lane) {
		if (lane.state === 'closed') return;
		lane.state = 'closed';
		this.#close(lane);
		this.#progress();
		if (this.#lanes.every((l) => l.state === 'closed')) this.#settle();
	}

	#settle() {
		if (this.#settled) return;
		this.#settled = true;
		this.#options.onProgress?.(1);
		this.#options.onSettled?.();
	}

	#close(lane: Lane) {
		clearTimeout(lane.idle);
		clearTimeout(lane.retry);
		const socket = lane.socket;
		lane.socket = null;
		if (socket) {
			socket.onopen = socket.onmessage = socket.onclose = null;
			try {
				socket.close();
			} catch {
				// Already closed.
			}
		}
	}

	/** A socket that would not open, or dropped: try again, after longer each time, on the other host every second try. */
	#failed(lane: Lane) {
		lane.fails++;
		if (lane.fails >= 2) this.#trouble(true);
		if (lane.fails % 2 === 0) {
			lane.host++;
			lane.seq = null;
		}
		// An earlier slice that can't be read gives up after a few tries rather than holding the room.
		if (!this.live && lane.fails > 4) {
			this.#finish(lane);
			return;
		}
		const wait = Math.min(30_000, 1000 * 2 ** Math.min(lane.fails - 1, 5));
		lane.retry = setTimeout(() => this.#open(lane), wait);
	}

	#trouble(trouble: boolean) {
		if (this.#troubled === trouble) return;
		this.#troubled = trouble;
		this.#options.onTrouble?.(trouble);
	}

	#progress() {
		const { from, until } = this.#options;
		const to = until ?? Date.now();
		const span = Math.max(1, to - from);
		const parts = this.#lanes.map((lane) =>
			lane.state === 'settled' || lane.state === 'closed'
				? 1
				: Math.min(1, Math.max(0, (lane.last - from) / span))
		);
		const fraction = parts.reduce((a, b) => a + b, 0) / Math.max(1, parts.length);
		this.#options.onProgress?.(fraction);
	}
}
