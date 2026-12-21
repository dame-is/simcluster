/**
 * The cluster's posts and reposts as the network sees them, from Bluesky's
 * public Jetstream (https://bsky.network/docs/jetstream): one WebSocket per
 * lane of accounts, each asked to start from a moment in the past, so it
 * replays what happened since and then carries on live.
 *
 * There are four hosts to listen to (hosts.ts), Bluesky's two and then
 * microcosm's two. Each lane finds its own way along them: two failed tries
 * in a row on one host, or one that is never answered, and it moves to the
 * next. A host has to hold a socket open for a while to count as working,
 * since one that opens and drops at once is as good as down. A lane on one
 * of microcosm's goes back to try Bluesky's after half an hour.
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

import { addressOf, fromV1, HOSTS, nextHost, protocolsOf } from './hosts.ts';
import type { Message } from './timeline.ts';

/** One message read, as far as a slice needs it: the change in it, when the network saw it, where it puts the stream. */
export type Heard<C> = Omit<Message, 'change'> & { change: C | null };

/** The most accounts in one lane: the address stays near 6 KB. */
export const MOST_PER_LANE = 150;

/**
 * A lane that has said nothing for this long has caught up with the
 * network, if it had read close to the end of its stretch (`CLOSE_MS`) or
 * another lane has got there. Quiet alone says nothing: Jetstream falls
 * silent for seconds at a time while it replays, the further back the
 * longer, and there is no heartbeat to tell a pause from the end. In
 * December 2026 an hour's replay went quiet for up to 8 seconds in its
 * first minutes, and a half hour's for over a second.
 */
const IDLE_MS = 1200;
/** How close to the end of its stretch (now, for a live slice) a lane must have read before falling quiet means it is done. */
const CLOSE_MS = 5 * 60_000;
/** A change seen this close to now means the lane is live. */
const NEAR_MS = 3000;
/**
 * The longest a live slice waits for its lanes before taking what has come
 * as all there is; anything a lane still brings from the past comes late.
 */
const WAIT_MS = 20_000;
/**
 * The longest an earlier slice waits without hearing anything. Not the
 * longest it may take: microcosm's hosts took about 75 seconds to replay two
 * hours in December 2026, where Bluesky's took 8.
 */
const EARLIER_WAIT_MS = 60_000;

/** A socket not open by now isn't going to be. In December 2026 every host opened one in under a second. */
const OPEN_MS = 10_000;
/** A socket open this long is a host that works: what failed before it is forgotten. */
const STEADY_MS = 10_000;
/** Tries that fail in a row on one host before moving to the next. */
const TRIES = 2;
/** Tries that fail in a row before every host has had its turn. */
const ROUND = TRIES * HOSTS.length;
/**
 * A live lane that has heard nothing for this long is opened again on
 * Bluesky's other host, in case its own has stopped sending without closing.
 * There is no telling that from accounts that have been quiet, and for those
 * it does no harm.
 */
const SILENT_MS = 10 * 60_000;
/** How long a lane stays on a host of microcosm's before trying Bluesky's again. */
const HOME_MS = 30 * 60_000;
/**
 * How far back a lane reaches when it goes by time, since each host's times
 * are its own. In December 2026 they differed by up to 0.8 seconds. What
 * comes twice is for the rooms to pass over.
 */
const OVERLAP_MS = 2000;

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
 * The host that last worked, for the next slice to start on rather than find
 * out again which are down. One of microcosm's is remembered only for so long.
 */
let lately = { host: 0, until: 0 };

const startingHost = (from: number, now: number): number => {
	const { keeps } = HOSTS[lately.host];
	return now < lately.until && (keeps === undefined || now - from <= keeps) ? lately.host : 0;
};

function remember(host: number, now: number) {
	if (host === lately.host && now < lately.until) return;
	lately = { host, until: now + HOME_MS };
}

/** Whether the browser knows it has no network: then no host is to blame. */
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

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
	/**
	 * Every lane has caught up with the network (live) or reached the end of
	 * the slice (earlier). `whole` is false when some of an earlier slice
	 * could not be read, so the stretch still has to be.
	 */
	onSettled?: (whole: boolean) => void;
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
	/** Whether it has been seen to reach the end of its stretch, rather than only fall quiet. */
	reached = false;
	/** Whether an earlier slice gave up on it before it reached the end. */
	missed = false;
	/** Which of `HOSTS` it is on. */
	host: number;
	/** Whether its socket is open. */
	open = false;
	/** Whether its socket has shown it works: something came, or it has stayed open. */
	works = false;
	/** Whether it can't reach a host just now. */
	trouble = false;
	/** Whether anything has come on it, on any host. */
	heard = false;
	/** Tries that failed in a row, on any host and on this one. A try nobody answered counts as both. */
	fails = 0;
	here = 0;
	/** The hosts that have failed since one last worked. */
	failed = new Set<number>();
	idle: ReturnType<typeof setTimeout> | undefined;
	retry: ReturnType<typeof setTimeout> | undefined;
	/** How long the socket has to open, and then to stay open. */
	steady: ReturnType<typeof setTimeout> | undefined;
	silent: ReturnType<typeof setTimeout> | undefined;
	home: ReturnType<typeof setTimeout> | undefined;

	constructor(
		readonly dids: readonly string[],
		from: number
	) {
		this.last = from;
		this.host = startingHost(from, Date.now());
	}
}

export class Slice<C> {
	readonly #options: SliceOptions<C>;
	readonly #lanes: Lane[];
	#stopped = false;
	#paused = false;
	#settled = false;
	#troubled = false;
	#wait: ReturnType<typeof setTimeout> | undefined;

	constructor(options: SliceOptions<C>) {
		this.#options = options;
		this.#lanes = lanesOf(options.dids).map((dids) => new Lane(dids, options.from));
	}

	get live() {
		return this.#options.until === null;
	}

	/** Whether every lane has caught up, or been taken as if it had. */
	get settled() {
		return this.#settled;
	}

	/** Whether some lane can't reach a host just now. */
	get troubled() {
		return this.#troubled;
	}

	start() {
		if (!this.#lanes.length) {
			this.#settle();
			return;
		}
		this.#arm();
		for (const lane of this.#lanes) this.#open(lane);
	}

	/** Close every socket for good. */
	stop() {
		this.#stopped = true;
		clearTimeout(this.#wait);
		for (const lane of this.#lanes) this.#close(lane);
	}

	/** Close the sockets for now, keeping where each lane had got to (the tab went out of sight). */
	pause() {
		if (this.#stopped || this.#paused) return;
		this.#paused = true;
		clearTimeout(this.#wait);
		for (const lane of this.#lanes) this.#close(lane);
	}

	/** Open them again from where they were. */
	resume() {
		if (this.#stopped || !this.#paused) return;
		this.#paused = false;
		this.#arm();
		for (const lane of this.#lanes) {
			if (lane.state === 'closed' && !this.live) continue;
			// A tab hidden often would never stay half an hour on one of microcosm's: go by when it was found.
			if (HOSTS[lane.host].backup) this.#move(lane, startingHost(lane.last, Date.now()));
			lane.state = 'opening';
			this.#open(lane);
		}
	}

	/** Start the longest wait for the lanes, unless they have all caught up already. */
	#arm() {
		clearTimeout(this.#wait);
		if (this.#settled) return;
		this.#wait = setTimeout(() => this.#giveUp(), this.live ? WAIT_MS : EARLIER_WAIT_MS);
	}

	/** Waited long enough: every lane still on its way is taken as there. */
	#giveUp() {
		if (this.#stopped || this.#paused || this.#settled) return;
		// With no lane connected, nothing has been waited for yet.
		if (this.live && !this.#lanes.some((lane) => lane.works)) {
			this.#arm();
			return;
		}
		for (const lane of this.#lanes) {
			if (!this.live) this.#abandon(lane);
			else if (lane.state === 'opening' || lane.state === 'replaying') {
				clearTimeout(lane.idle);
				lane.state = 'settled';
			}
		}
		this.#settle();
	}

	#open(lane: Lane) {
		if (this.#stopped || this.#paused) return;
		clearTimeout(lane.retry);
		const host = HOSTS[lane.host];
		// A sequence number belongs to the host that gave it; on another host, go by time.
		const cursor = lane.seq ?? (lane.last - (lane.heard ? OVERLAP_MS : 0)) * 1000;
		let socket: WebSocket;
		try {
			socket = new WebSocket(
				addressOf(host, lane.dids, cursor, this.#options.collections),
				protocolsOf(host)
			);
		} catch {
			this.#failed(lane);
			return;
		}
		lane.socket = socket;
		lane.steady = setTimeout(() => {
			// Nobody answered: another try here would only wait as long again.
			this.#close(lane);
			this.#failed(lane, true);
		}, OPEN_MS);
		socket.onopen = () => {
			lane.open = true;
			clearTimeout(lane.steady);
			lane.steady = setTimeout(() => this.#steady(lane), STEADY_MS);
			this.#listen(lane);
			if (lane.state === 'opening') lane.state = 'replaying';
			this.#heard(lane);
		};
		socket.onmessage = (event) => this.#message(lane, event.data);
		socket.onclose = () => {
			if (lane.socket !== socket) return;
			this.#close(lane);
			if (this.#stopped || this.#paused || lane.state === 'closed') return;
			this.#failed(lane);
		};
	}

	/** The lane's socket has shown that its host works. */
	#works(lane: Lane) {
		if (lane.works) return;
		// The longest wait is for a replay, so it starts when there is one.
		if (this.live && !this.#lanes.some((l) => l.works)) this.#arm();
		lane.works = true;
		lane.trouble = false;
		remember(lane.host, Date.now());
		this.#trouble();
	}

	/** The lane's socket has stayed open: its host is one to keep, and what failed before is forgotten. */
	#steady(lane: Lane) {
		this.#works(lane);
		lane.fails = lane.here = 0;
		lane.failed.clear();
		if (this.live && HOSTS[lane.host].backup)
			lane.home = setTimeout(() => {
				lately = { host: 0, until: 0 };
				this.#move(lane, 0);
				this.#open(lane);
			}, HOME_MS);
	}

	/** Start the wait for a live lane that says nothing again. */
	#listen(lane: Lane) {
		clearTimeout(lane.silent);
		if (!this.live) return;
		lane.silent = setTimeout(() => {
			const other = HOSTS.findIndex((host, i) => i !== lane.host && !host.backup);
			this.#move(lane, Math.max(0, other));
			this.#open(lane);
		}, SILENT_MS);
	}

	/** Leave the lane's host for another, where its sequence number means nothing. */
	#move(lane: Lane, host: number) {
		this.#close(lane);
		if (host === lane.host) return;
		lane.host = host;
		lane.here = 0;
		lane.seq = null;
	}

	#message(lane: Lane, data: unknown) {
		let raw: unknown;
		try {
			raw = JSON.parse(String(data));
		} catch {
			return;
		}
		const message = this.#options.read(HOSTS[lane.host].version === 1 ? fromV1(raw) : raw);
		if (message.info?.name === 'OutdatedCursor') this.#options.onFloor?.();
		if (message.time !== null) {
			lane.last = Math.max(lane.last, message.time);
			lane.heard = true;
			this.#works(lane);
			this.#listen(lane);
			if (!this.live) this.#arm();
		}
		if (message.seq !== null) lane.seq = message.seq;

		const until = this.#options.until;
		if (until !== null && message.time !== null && message.time >= until) {
			// An earlier slice has reached what the room already has.
			this.#caughtUp(lane);
			return;
		}
		if (message.change) this.#options.onChange(message.change);
		if (lane.state === 'replaying' && message.time !== null && message.time >= Date.now() - NEAR_MS)
			this.#caughtUp(lane);
		else this.#heard(lane);
		this.#progress();
	}

	/** Something arrived: whether the lane is done is looked at again once it falls quiet. */
	#heard(lane: Lane) {
		clearTimeout(lane.idle);
		// A lane that isn't connected is quiet for another reason.
		if (!lane.open || lane.state !== 'replaying') return;
		lane.idle = setTimeout(() => this.#quiet(lane), IDLE_MS);
	}

	/**
	 * A lane fell quiet. That means it is done if it had read close to the
	 * end of its stretch, or if another lane has reached the end: then its
	 * own accounts have only been quiet lately. Otherwise it is between two
	 * stretches of a replay, and is waited for.
	 */
	#quiet(lane: Lane) {
		if (lane.state !== 'replaying') return;
		const end = this.#options.until ?? Date.now();
		if (lane.last >= end - CLOSE_MS || this.#lanes.some((l) => l.reached)) this.#caughtUp(lane);
	}

	#caughtUp(lane: Lane) {
		clearTimeout(lane.idle);
		const first = !this.#lanes.some((l) => l.reached);
		lane.reached = true;
		// The first lane to reach the end shows the replay is through: the others are looked at again.
		if (first) for (const other of this.#lanes) if (other !== lane) this.#heard(other);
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

	/** Give up on a lane of an earlier slice: what it had not read is still to be read. */
	#abandon(lane: Lane) {
		if (lane.state === 'closed') return;
		lane.missed = true;
		this.#finish(lane);
	}

	#settle() {
		if (this.#settled) return;
		this.#settled = true;
		clearTimeout(this.#wait);
		this.#options.onProgress?.(1);
		this.#options.onSettled?.(!this.#lanes.some((lane) => lane.missed));
	}

	#close(lane: Lane) {
		clearTimeout(lane.idle);
		clearTimeout(lane.retry);
		clearTimeout(lane.steady);
		clearTimeout(lane.silent);
		clearTimeout(lane.home);
		lane.open = lane.works = false;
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

	/**
	 * A socket that would not open, or dropped: try again, on the next host
	 * once this one has had its tries, or at once if it never answered. Every
	 * host gets its turn quickly; after that, the waits grow.
	 */
	#failed(lane: Lane, unanswered = false) {
		const tries = unanswered ? TRIES : 1;
		lane.fails += tries;
		lane.here += tries;
		if (lane.fails >= 2) {
			lane.trouble = true;
			this.#trouble();
		}
		// An earlier slice that can't be read gives up once every host has been tried, rather than holding the room.
		if (!this.live && lane.fails >= ROUND) {
			this.#abandon(lane);
			return;
		}
		if (offline()) lane.here = 0;
		if (lane.here >= TRIES) {
			lane.failed.add(lane.host);
			if (lane.failed.size === HOSTS.length) lane.failed.clear();
			const now = Date.now();
			const next = nextHost(lane.failed, lane.last - OVERLAP_MS, now);
			// Only hosts that don't go back far enough are left: start over with the rest.
			if (lane.failed.has(next)) lane.failed.clear();
			this.#move(lane, next);
			lane.here = 0;
		}
		const wait =
			lane.fails < ROUND ? 1000 : Math.min(30_000, 1000 * 2 ** Math.min(lane.fails - ROUND + 1, 5));
		// Not all at once, when it is a host coming back that everyone is waiting for.
		lane.retry = setTimeout(() => this.#open(lane), wait + Math.random() * 500);
	}

	/** Say whether any lane is in trouble, when that changes. */
	#trouble() {
		const trouble = this.#lanes.some((lane) => lane.trouble);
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
