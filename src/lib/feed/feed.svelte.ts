import { loadDirectory } from '#lib/directory/load.ts';
import type { Directory, Member, Tier } from '#lib/directory/members.ts';
import { Slice } from './jetstream.ts';
import {
	POST,
	readMessage,
	REPOST,
	Timeline,
	type Change,
	type Item,
	type Replies
} from './timeline.ts';

/**
 * The Feed room's state: the cluster's accounts (the Directory's list), the
 * timeline Jetstream fills, and what the room has chosen to show of it.
 *
 * Opening the room starts a live slice half an hour back. Once every lane
 * has caught up the timeline is shown; after that, new posts wait above it
 * ("3 new posts"), so nothing moves under a reader. At the top of the page
 * a few can come straight in (FeedList.svelte), but not those the replay
 * brought late: a lane can fall quiet for many seconds in the middle of
 * replaying, and so be taken as caught up when it isn't (jetstream.ts).
 * Scrolling to the end asks for the two hours before what is there, until
 * Jetstream's history runs out, about a day and a half back.
 *
 * It lives for the visit: going to another room and back keeps what was
 * read. While the room is closed or the tab hidden the sockets close after
 * a little while, and open again from where they were.
 */

/** The record types the Feed reads. */
const COLLECTIONS = [POST, REPOST];

/**
 * How far back the room starts. Jetstream replays the last few minutes at
 * once and slows the further back it is asked to go: in December 2026 half
 * an hour took 3 to 5 seconds and an hour 10 to 25. The rest comes in below,
 * as the reader scrolls (`loadEarlier`).
 */
const FIRST_MS = 30 * 60_000;
/** How much more each "earlier" asks for. */
const STEP_MS = 2 * 60 * 60_000;
/** How long the sockets stay open with the room shut or the tab hidden. */
const LINGER_MS = 60_000;
/**
 * How long Jetstream may take to bring a post and it still count as news.
 * Anything made longer than this before the list last took in what was
 * waiting, and only turning up now, was held up in the replay.
 */
const SLACK_MS = 30_000;
/** How often the timeline is read again while a stretch of it is replayed. */
const REPLAY_MS = 250;

export type Status = 'off' | 'catching-up' | 'live' | 'trouble';

class Feed {
	/** The cluster's accounts, once the Directory's list is read. */
	directory = $state.raw<Directory | null>(null);
	status = $state<Status>('off');
	/** How far the first catching up has got, 0 to 1. */
	progress = $state(0);
	/** Whether the sockets are open now. */
	connected = $state(false);

	/** The earliest moment the timeline covers. */
	since = $state<number | null>(null);
	/** Whether an earlier stretch is being read, and how far it has got. */
	earlier = $state<{ progress: number } | null>(null);
	/** Jetstream has nothing older than what the room has. */
	exhausted = $state(false);
	/** Why the room's last try to read further back did not work, in words. */
	problem = $state<string | null>(null);

	/** What is chosen: whose posts, and which replies. */
	tier = $state<Tier | 'all'>('all');
	community = $state('');
	replies = $state<Replies>('cluster');

	/** Up to when the timeline is shown; anything newer waits as "new posts". */
	cut = $state(0);
	/** Whether the page is at its top, where new posts can come straight in. */
	atTop = $state(true);

	#timeline = new Timeline();
	/** Bumped when the timeline changes, so what reads it reads it again. */
	#version = $state(0);
	/** Where each shown post sat when it was shown, so a repost doesn't move it from under a reader. */
	#placed = new Map<string, number>();
	#live: Slice<Change> | null = null;
	#back: Slice<Change> | null = null;
	#members = new Map<string, Member>();
	#linger: ReturnType<typeof setTimeout> | undefined;
	#open = 0;
	#visible = $state(true);
	/** Changes have come in that the timeline has still to be read again for. */
	#bumping = false;
	/** When the list last took in what was waiting, by the clock here. */
	#tookAt = 0;

	/** The accounts reading is wanted for, as the filter has it. */
	wants = (did: string): boolean => {
		const member = this.#members.get(did);
		if (!member) return false;
		if (this.tier !== 'all' && member.tier !== this.tier) return false;
		if (this.community && member.community !== this.community) return false;
		return true;
	};

	inCluster = (did: string) => this.#members.has(did);

	member = (did: string) => this.#members.get(did);

	/** The timeline as the filter leaves it, the latest first. */
	readonly all = $derived.by(() => {
		void this.#version;
		return this.#timeline.items({
			wants: this.wants,
			inCluster: this.inCluster,
			replies: this.replies
		});
	});

	/** What is shown: everything up to the cut, each in the place it had when it was shown. */
	readonly shown = $derived.by(() => {
		void this.#version;
		const rows: { item: Item; at: number }[] = [];
		for (const item of this.all) {
			const placed = this.#placed.get(item.uri);
			if (placed !== undefined) rows.push({ item, at: placed });
			else if (item.at <= this.cut) rows.push({ item, at: item.at });
		}
		return rows.sort((a, b) => b.at - a.at).map((row) => row.item);
	});

	/** Posts newer than the cut, waiting to be shown. */
	readonly fresh = $derived(
		this.all.filter((item) => !this.#placed.has(item.uri) && item.at > this.cut)
	);

	/**
	 * Whether anything waiting was made well before the list last took posts
	 * in: the replay brought it late. Then what is waiting stays with the
	 * button, even at the top, rather than pouring in above the reader.
	 */
	readonly late = $derived(this.fresh.some((item) => item.at < this.#tookAt - SLACK_MS));

	/** Whether the tab is in sight. */
	get visible() {
		return this.#visible;
	}

	/** Who has posted most in what the timeline covers, as the filter has it. */
	readonly busiest = $derived.by(() => {
		void this.#version;
		const counts = new Map<string, number>();
		for (const post of this.#timeline.posts.values()) {
			if (!this.wants(post.did) || post.reply) continue;
			counts.set(post.did, (counts.get(post.did) ?? 0) + 1);
		}
		return [...counts.entries()]
			.sort((a, b) => b[1] - a[1])
			.slice(0, 8)
			.map(([did, posts]) => ({ did, posts }));
	});

	/** When the timeline starts, as someone would say it: a time today, or a day and a time. */
	readonly sinceLabel = $derived.by(() => {
		if (this.since === null) return '';
		const at = new Date(this.since);
		const today = at.toDateString() === new Date().toDateString();
		return at.toLocaleString(undefined, {
			weekday: today ? undefined : 'short',
			hour: 'numeric',
			minute: '2-digit'
		});
	});

	/** How many posts and reposts the timeline holds, before any filter. */
	readonly size = $derived.by(() => {
		void this.#version;
		return this.#timeline.size;
	});

	/** The room is on the page: read the list, then start (or pick up) the stream. */
	async enter() {
		this.#open++;
		clearTimeout(this.#linger);
		if (!this.directory) {
			try {
				const directory = await loadDirectory();
				this.directory = directory;
				this.#members = new Map(directory.members.map((member) => [member.did, member]));
			} catch {
				this.status = 'trouble';
				this.problem = 'The list of accounts didn’t load. Reload the page to try again.';
				return;
			}
		}
		this.problem = null;
		if (!this.#live) this.#start();
		else if (this.#visible) this.#resume();
	}

	/** The room has left the page. The sockets linger a minute, in case it comes straight back. */
	leave() {
		this.#open = Math.max(0, this.#open - 1);
		if (this.#open === 0) this.#later();
	}

	/** The tab went out of sight, or came back. */
	seen(visible: boolean) {
		this.#visible = visible;
		if (visible && this.#open) {
			clearTimeout(this.#linger);
			this.#resume();
		} else if (!visible) this.#later();
	}

	/** Show the posts that are waiting, each where it now belongs. */
	showFresh() {
		this.#tookAt = Date.now();
		this.#placed.clear();
		// First, so the cut takes in changes the timeline has not been read again for yet.
		this.#version++;
		this.cut = Math.max(this.cut, this.all[0]?.at ?? 0);
	}

	/** Change what is chosen: everything that fits is shown afresh. */
	choose(change: { tier?: Tier | 'all'; community?: string; replies?: Replies }) {
		if (change.tier !== undefined) this.tier = change.tier;
		if (change.community !== undefined) this.community = change.community;
		if (change.replies !== undefined) this.replies = change.replies;
		this.showFresh();
	}

	/** Read the stretch before what the room has. */
	loadEarlier() {
		if (this.#back || this.exhausted || this.since === null || !this.directory) return;
		const until = this.since;
		const from = until - STEP_MS;
		this.problem = null;
		this.earlier = { progress: 0 };
		const dids = this.directory.members.map((member) => member.did);
		this.#back = new Slice({
			dids,
			collections: COLLECTIONS,
			read: readMessage,
			from,
			until,
			onChange: (change) => this.#apply(change),
			onProgress: (progress) => {
				if (this.earlier) this.earlier = { progress };
			},
			onFloor: () => (this.exhausted = true),
			onSettled: (whole) => {
				this.#back = null;
				this.earlier = null;
				if (whole) this.since = from;
				else {
					// Some of it never came: leave the stretch to be read again.
					this.exhausted = false;
					this.problem = 'Jetstream can’t be reached just now, so nothing older could be read.';
				}
			}
		});
		this.#back.start();
	}

	#start() {
		const dids = this.directory?.members.map((member) => member.did) ?? [];
		const from = Date.now() - FIRST_MS;
		this.status = 'catching-up';
		this.progress = 0;
		this.since = from;
		this.#live = new Slice({
			dids,
			collections: COLLECTIONS,
			read: readMessage,
			from,
			until: null,
			onChange: (change) => this.#apply(change),
			onProgress: (progress) => {
				if (this.status === 'catching-up') this.progress = progress;
			},
			onFloor: () => (this.exhausted = true),
			onSettled: () => {
				this.status = this.#live?.troubled ? 'trouble' : 'live';
				this.showFresh();
			},
			onTrouble: (trouble) => {
				this.status = trouble ? 'trouble' : this.#live?.settled ? 'live' : 'catching-up';
			}
		});
		this.connected = true;
		this.#live.start();
		if (!this.#visible) this.#later();
	}

	/** A post or delete the person made here, taken in now rather than when Jetstream brings it. */
	take(change: Change) {
		this.#apply(change);
	}

	#apply(change: Change) {
		if (!this.#timeline.apply(change)) return;
		// Changes come in bursts, and each time the timeline is read again all of it is sorted: once a
		// frame is enough, and less often while a slice replays, when every frame brings some.
		if (this.#bumping) return;
		this.#bumping = true;
		const bump = () => {
			this.#bumping = false;
			this.#version++;
		};
		if (this.earlier || this.status === 'catching-up') setTimeout(bump, REPLAY_MS);
		else requestAnimationFrame(bump);
	}

	#later() {
		clearTimeout(this.#linger);
		this.#linger = setTimeout(() => {
			this.#live?.pause();
			this.#back?.pause();
			this.connected = false;
		}, LINGER_MS);
	}

	#resume() {
		this.#live?.resume();
		this.#back?.resume();
		this.connected = !!this.#live;
	}

	/**
	 * Remember where every shown post sits now, so that a repost that comes
	 * in later doesn't move it from under a reader. The room calls this each
	 * time what is shown changes.
	 */
	pin() {
		for (const item of this.shown) {
			if (!this.#placed.has(item.uri)) this.#placed.set(item.uri, item.at);
		}
	}
}

export const feed = new Feed();
