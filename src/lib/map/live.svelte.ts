/**
 * The live layer's listening: Jetstream's sockets for the accounts on the
 * map (src/lib/feed/jetstream.ts), the interactions heard between them, a
 * clock the marks fade by, and the pulse from the cluster's database, asked
 * again every minute.
 *
 * Out of sight, the page stops listening: the sockets close and the pulse
 * isn't asked. Back in sight, it starts again from that moment rather than
 * replaying what it missed in one burst, and the counts say they cover only
 * the time it listened.
 *
 * A pause does the same to the sockets, at the visitor's asking, and holds
 * the marks on the map as they were; the clock and the pulse go on.
 *
 * Each pulse it reads is handed to the one the menus of who is around show
 * (src/lib/simcluster/pulse.svelte.ts), so they don't ask for it as well.
 */

import { Slice } from '#lib/feed/jetstream.ts';
import { readPulse, ReadError, type Pulse } from '#lib/simcluster/client.ts';
import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
import {
	LIVE_COLLECTIONS,
	PULSE_EVERY_MS,
	PULSE_MINUTES,
	readLive,
	zeros,
	type Interaction,
	type LiveHeard,
	type LiveKind,
	type StreamState
} from './live.ts';

/**
 * The most interactions kept between accounts on the map. At the rate the
 * consumer measured in December 2026 (about 24,000 a day between cluster
 * accounts) that is most of a day; past it the oldest are let go.
 */
const MOST_KEPT = 20_000;
/** Start this far back, so what happens while the sockets open isn't missed. */
const BACK_MS = 5000;
/**
 * How many records are remembered as heard already. A socket opened again,
 * on the same host or another, repeats the last few seconds
 * (src/lib/feed/jetstream.ts), and each record is to be counted once.
 */
const MOST_KNOWN = 2000;

export type { StreamState } from './live.ts';

export class LiveListener {
	/** Bumped whenever something is heard, so whatever reads `heard` reads it again. */
	#version = $state(0);
	/** The browser's clock, moved on every second while listening. */
	now = $state(Date.now());
	stream = $state<StreamState>('off');
	/** Interactions with accounts that aren't on the map, by kind: counted, not kept. */
	off = $state.raw<Record<LiveKind, number>>(zeros());
	pulse = $state.raw<Pulse | null>(null);
	pulseError = $state<string | null>(null);
	/** Whether the visitor has paused the listening. */
	paused = $state(false);
	/** Whether it has stopped listening for a while, paused or out of sight, since it opened. */
	gapped = $state(false);

	#heard: LiveHeard[] = [];
	/** The records heard lately, the oldest first, so one that comes twice counts once. */
	#known = new Set<string>();
	#dids: ReadonlySet<string> = new Set();
	#slice: Slice<Interaction[]> | null = null;
	#settled = false;
	#open = false;
	#visible = true;
	#pausedAt = 0;
	#id = 0;
	/** Time listened before the stretch going on now, and when that stretch began. */
	#banked = 0;
	#since = 0;
	#tick: ReturnType<typeof setInterval> | undefined;
	#nextPulse: ReturnType<typeof setTimeout> | undefined;
	#asking: AbortController | null = null;

	/** The interactions heard between accounts on the map, oldest first. */
	get heard(): readonly LiveHeard[] {
		void this.#version;
		return this.#heard;
	}

	/** The time the marks are drawn for: the moment of the pause while paused, so they hold still. */
	get markTime(): number {
		return this.paused ? this.#pausedAt : this.now;
	}

	/** How long the page has listened, in milliseconds, leaving out pauses and time out of sight. */
	get listened(): number {
		return this.#banked + (this.#since ? Math.max(0, this.now - this.#since) : 0);
	}

	/** Start listening for these accounts, from now, with nothing heard yet. */
	open(dids: readonly string[]) {
		this.close();
		this.#dids = new Set(dids);
		this.#open = true;
		this.#heard = [];
		this.#known.clear();
		this.#version++;
		this.off = zeros();
		this.#banked = 0;
		this.gapped = false;
		this.paused = false;
		this.pulse = null;
		this.pulseError = null;
		if (this.#visible) this.#start();
	}

	/** Stop for good: the layer was left. */
	close() {
		this.#open = false;
		this.#stop();
	}

	/** Pause the listening, or go on from now. */
	pause(on: boolean) {
		if (on === this.paused) return;
		this.paused = on;
		if (on) this.#pausedAt = Date.now();
		if (!this.#open) return;
		if (on) this.gapped = true;
		if (!this.#visible) return;
		if (on) this.#stopStream();
		else this.#startStream();
	}

	/** The page came into sight or went out of it. */
	seen(visible: boolean) {
		if (visible === this.#visible) return;
		this.#visible = visible;
		if (!this.#open) return;
		if (visible) this.#start();
		else {
			this.gapped = true;
			this.#stop();
		}
	}

	#start() {
		this.now = Date.now();
		this.#tick = setInterval(() => (this.now = Date.now()), 1000);
		if (!this.paused) this.#startStream();
		else this.stream = 'paused';
		void this.#askPulse();
	}

	#stop() {
		this.#stopStream();
		clearInterval(this.#tick);
		clearTimeout(this.#nextPulse);
		this.#asking?.abort();
		this.#asking = null;
		this.stream = 'off';
	}

	#startStream() {
		this.now = Date.now();
		this.#since = this.now;
		this.#settled = false;
		this.stream = 'connecting';
		const slice: Slice<Interaction[]> = new Slice<Interaction[]>({
			dids: [...this.#dids],
			collections: LIVE_COLLECTIONS,
			read: readLive,
			from: this.now - BACK_MS,
			until: null,
			onChange: (found) => {
				if (this.#slice === slice) this.#add(found);
			},
			onSettled: () => {
				if (this.#slice !== slice) return;
				this.#settled = true;
				if (this.stream !== 'trouble') this.stream = 'live';
			},
			onTrouble: (trouble) => {
				if (this.#slice !== slice) return;
				this.stream = trouble ? 'trouble' : this.#settled ? 'live' : 'connecting';
			}
		});
		this.#slice = slice;
		slice.start();
	}

	#stopStream() {
		this.#slice?.stop();
		this.#slice = null;
		if (this.#since) this.#banked += Math.max(0, Date.now() - this.#since);
		this.#since = 0;
		this.stream = this.paused ? 'paused' : 'off';
	}

	/** Take in what one record makes. */
	#add(found: readonly Interaction[]) {
		const uri = found[0]?.uri;
		if (!uri || this.#known.has(uri)) return;
		this.#known.add(uri);
		if (this.#known.size > MOST_KNOWN) {
			const [oldest] = this.#known;
			this.#known.delete(oldest);
		}
		const heard = Date.now();
		let kept = false;
		let off: Record<LiveKind, number> | null = null;
		for (const i of found) {
			if (!this.#dids.has(i.subject)) {
				off ??= { ...this.off };
				off[i.kind]++;
				continue;
			}
			this.#heard.push({ ...i, id: ++this.#id, heard });
			kept = true;
		}
		if (off) this.off = off;
		if (!kept) return;
		if (this.#heard.length > MOST_KEPT) this.#heard.splice(0, this.#heard.length - MOST_KEPT);
		this.#version++;
	}

	async #askPulse() {
		clearTimeout(this.#nextPulse);
		this.#asking?.abort();
		const asking = new AbortController();
		this.#asking = asking;
		try {
			this.pulse = await readPulse(PULSE_MINUTES, { signal: asking.signal });
			this.pulseError = null;
			// The menus of who is around show the same count: they needn't ask for it again this minute.
			clusterPulse.offer(this.pulse);
		} catch (e) {
			if (asking.signal.aborted) return;
			this.pulseError =
				e instanceof ReadError ? e.message : 'The count of active members didn’t load.';
		}
		if (this.#asking !== asking) return;
		this.#asking = null;
		if (this.#open && this.#visible)
			this.#nextPulse = setTimeout(() => void this.#askPulse(), PULSE_EVERY_MS);
	}
}
