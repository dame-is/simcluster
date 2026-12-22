import { SvelteMap } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { asksForPrivacy, profiles, wantProfiles } from '#lib/directory/profiles.svelte.ts';
import { Slice } from '#lib/feed/jetstream.ts';
import { loadMembers, type Members } from '#lib/landmarks/directory.ts';
import {
	buckets,
	chart,
	listens,
	newer,
	readPlay,
	readStatus,
	ROCKSKY_SCROBBLE,
	ROCKSKY_STATUS,
	startOfDay,
	TEAL_PLAY,
	TEAL_STATUS,
	WEEK_MS,
	within,
	type NowPlaying,
	type Play,
	type Window
} from './plays.ts';
import { likedTrack, PLYR_LIKE, PLYR_TRACK, readTrack, type PlyrTrack } from './plyr.ts';
import { getRecord, hostOf, listPage, pool, reachesBack, reposWith } from './read.ts';
import { readMusic, STREAM_COLLECTIONS, type MusicChange } from './stream.ts';

/**
 * The listening room's state: who in the cluster listens, what they have
 * played this week, what they are playing now, and the music they have put
 * up on plyr.fm.
 *
 * Opening the room for the first time in a visit:
 *
 *   1. asks the relay which accounts on the network have written plays,
 *      scrobbles, "now playing" records and plyr.fm tracks, and keeps the
 *      Directory's (src/lib/listening/read.ts);
 *   2. opens Jetstream for those accounts' plays and "now playing" records,
 *      a couple of minutes back, so nothing written while the week is read
 *      is missed;
 *   3. reads each "now playing" record through Slingshot;
 *   4. reads the week's plays from each account's own host, newest first.
 *      Every account's first page is read before anyone's second, so today
 *      is in after one round and the rest of the week fills in behind it.
 *
 * It lives for the visit, as the Feed does: going to another room and back
 * keeps what was read, and the socket lets go a minute after the room or
 * the tab is out of sight, picking up where it was when it is back.
 *
 * Someone who asks apps not to show them to people signed out (Bluesky's
 * `!no-unauthenticated` label) is left out for a visitor who isn't signed
 * in, as the Feed does. Until their profile has been read it is not known
 * whether they ask, so their listening waits for it.
 */

export type Reading = 'idle' | 'lists' | 'plays' | 'done' | 'failed';
export type Stream = 'off' | 'connecting' | 'live' | 'trouble';

/** How long the socket stays open with the room shut or the tab hidden. */
const LINGER_MS = 60_000;
/** How many hosts are read from at once. */
const LANES = 6;
/** The most pages read from one account: 4,000 plays a week is more than anyone here listens to. */
const MOST_PAGES = 40;
/** How much further back than the week the reading goes, for clocks that disagree. */
const SLACK_MS = 60 * 60_000;
/** How often the room is worked out again while the week is read. */
const RECOUNT_MS = 250;
/** How far back the stream starts, so nothing written while the week is read falls between. */
const OVERLAP_MS = 2 * 60_000;

type Job = { did: string; collection: string; cursor?: string; pages: number };
type Statuses = { teal: unknown; rocksky: unknown };

const unique = (list: readonly string[]) => [...new Set(list)];

class Listening {
	/** The Directory's accounts, once read. */
	members = $state.raw<Members | null>(null);
	reading = $state<Reading>('idle');
	stream = $state<Stream>('off');
	/** How far reading the week has got, 0 to 1. */
	progress = $state(0);
	/** Every account has been read back to midnight: today is complete. */
	todayIn = $state(false);
	/** The socket is open now. */
	connected = $state(false);
	/** What went wrong, in words, when something did. */
	problem = $state<string | null>(null);
	/** How many accounts' plays could not be read. */
	missed = $state(0);
	/** The accounts that listen: they have written plays, scrobbles or "now playing" records. */
	accounts = $state.raw<string[]>([]);
	/** Which window is shown. */
	window = $state<Window>('today');

	/** The music the cluster has put up on plyr.fm, newest first, once read. */
	tracks = $state.raw<PlyrTrack[] | null>(null);
	/** Who in the cluster likes each plyr.fm track. */
	likes = $state.raw<Map<string, string[]>>(new Map());

	#plays = new Map<string, Play>();
	#version = $state(0);
	#statuses = new SvelteMap<string, Statuses>();
	#live: Slice<MusicChange> | null = null;
	#started = false;
	#open = 0;
	#visible = true;
	#linger: ReturnType<typeof setTimeout> | undefined;
	#bumped = false;

	/** Whether an account's listening may be shown to whoever is looking. */
	visible = (did: string): boolean => {
		if (account.status === 'in') return true;
		if (!profiles.has(did)) return false;
		return !asksForPrivacy(profiles.get(did));
	};

	/** Every listen this visit knows of, duplicates merged, newest first. */
	readonly all = $derived.by(() => {
		void this.#version;
		return listens(this.#plays.values());
	});

	/** The listens that may be shown. */
	readonly shown = $derived(this.all.filter((play) => this.visible(play.did)));

	/** The listens in the window chosen. */
	readonly current = $derived(within(this.shown, this.window, clock.now));

	readonly chart = $derived(chart(this.current));

	readonly buckets = $derived(buckets(this.current, this.window, clock.now));

	/** What people are playing now, the latest started first. */
	readonly now = $derived.by(() => {
		const at = clock.now;
		const out: NowPlaying[] = [];
		for (const [did, s] of this.#statuses) {
			if (!this.visible(did)) continue;
			const playing = newer(
				readStatus(TEAL_STATUS, did, s.teal, at),
				readStatus(ROCKSKY_STATUS, did, s.rocksky, at)
			);
			if (playing) out.push(playing);
		}
		return out.sort((a, b) => b.since - a.since);
	});

	/** The plyr.fm tracks that may be shown. */
	readonly shelf = $derived(this.tracks?.filter((track) => this.visible(track.did)) ?? null);

	/** The room is on the page: start reading, or pick the stream up again. */
	enter() {
		this.#open++;
		clearTimeout(this.#linger);
		if (!this.#started) {
			this.#started = true;
			void this.#start();
		} else if (this.#visible) this.#resume();
	}

	/** The room has left the page. The socket lingers a minute, in case it comes straight back. */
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

	/** Try again after the first reading failed. */
	retry() {
		if (this.reading !== 'failed') return;
		this.#started = true;
		void this.#start();
	}

	async #start() {
		const began = Date.now();
		this.reading = 'lists';
		this.problem = null;
		let members: Members;
		try {
			members = await loadMembers();
		} catch {
			this.#fail('The list of accounts didn’t load. Reload the page to try again.');
			return;
		}
		this.members = members;

		const kinds = [TEAL_PLAY, ROCKSKY_SCROBBLE, TEAL_STATUS, ROCKSKY_STATUS, PLYR_TRACK, PLYR_LIKE];
		const lists = await Promise.allSettled(kinds.map((kind) => reposWith(kind)));
		if (lists[0].status === 'rejected' && lists[1].status === 'rejected') {
			this.#fail('The relay that says who listens couldn’t be reached. Try again in a moment.');
			return;
		}
		const ours = (i: number) => {
			const list = lists[i];
			return list.status === 'fulfilled' ? [...list.value].filter((did) => members.has(did)) : [];
		};
		const plays = { [TEAL_PLAY]: ours(0), [ROCKSKY_SCROBBLE]: ours(1) };
		const statuses = { [TEAL_STATUS]: ours(2), [ROCKSKY_STATUS]: ours(3) };
		const makers = ours(4);
		const likers = ours(5);
		const listening = unique([...ours(0), ...ours(1), ...ours(2), ...ours(3)]);
		this.accounts = listening;
		wantProfiles(unique([...listening, ...makers]));

		this.#openStream(listening, began - OVERLAP_MS);
		void this.#readStatuses(statuses);
		void this.#readShelf(makers, likers);
		this.reading = 'plays';
		await this.#readWeek(plays, began);
		// Count the last of the plays before saying the week is read.
		this.#version++;
		this.reading = 'done';
	}

	#fail(problem: string) {
		this.reading = 'failed';
		this.problem = problem;
		this.#started = false;
	}

	/** The week's plays, every account's first page before anyone's second. */
	async #readWeek(lists: Record<string, string[]>, began: number) {
		const from = began - WEEK_MS - SLACK_MS;
		const midnight = startOfDay(began);
		const queue: Job[] = Object.entries(lists).flatMap(([collection, dids]) =>
			dids.map((did) => ({ did, collection, pages: 0 }))
		);
		const total = queue.length;
		/** The accounts not yet read back to midnight. */
		const today = new Set(queue.map((job) => `${job.did} ${job.collection}`));
		let done = 0;
		let missed = 0;
		const reachedToday = (job: Job) => {
			today.delete(`${job.did} ${job.collection}`);
			if (!today.size) this.todayIn = true;
		};
		if (!total) this.todayIn = true;

		const step = async (job: Job) => {
			try {
				const host = await hostOf(job.did);
				const page = await listPage(host, job.did, job.collection, job.cursor);
				for (const record of page.records) {
					const play = readPlay(job.collection, record.uri, job.did, record.value);
					if (play && play.at >= from) this.#add(play);
				}
				if (!page.cursor || reachesBack(page.records, midnight)) reachedToday(job);
				if (!page.cursor || reachesBack(page.records, from) || job.pages + 1 >= MOST_PAGES) done++;
				else queue.push({ ...job, cursor: page.cursor, pages: job.pages + 1 });
			} catch {
				missed++;
				done++;
				reachedToday(job);
			}
			this.progress = total ? done / total : 1;
		};

		await new Promise<void>((resolve) => {
			let flying = 0;
			const pump = () => {
				while (flying < LANES && queue.length) {
					const job = queue.shift()!;
					flying++;
					void step(job).finally(() => {
						flying--;
						pump();
					});
				}
				if (!queue.length && !flying) resolve();
			};
			pump();
		});
		this.missed = missed;
		this.progress = 1;
		this.todayIn = true;
	}

	async #readStatuses(lists: Record<string, string[]>) {
		const jobs = Object.entries(lists).flatMap(([collection, dids]) =>
			dids.map((did) => ({ did, collection }))
		);
		await pool(jobs, LANES, async ({ did, collection }) => {
			const record = await getRecord(did, collection, 'self');
			this.#setStatus(did, collection, record?.value ?? null);
		});
	}

	#setStatus(did: string, collection: string, value: unknown) {
		const was = this.#statuses.get(did) ?? { teal: null, rocksky: null };
		this.#statuses.set(
			did,
			collection === TEAL_STATUS ? { ...was, teal: value } : { ...was, rocksky: value }
		);
	}

	async #readShelf(makers: string[], likers: string[]) {
		const tracks: PlyrTrack[] = [];
		const likes = new Map<string, Set<string>>();
		const every = async (
			did: string,
			collection: string,
			take: (uri: string, value: unknown, host: string) => void
		) => {
			const host = await hostOf(did);
			let cursor: string | undefined;
			for (let i = 0; i < 10; i++) {
				const page = await listPage(host, did, collection, cursor);
				for (const record of page.records) take(record.uri, record.value, host);
				cursor = page.cursor;
				if (!cursor) break;
			}
		};
		await Promise.all([
			pool(makers, 4, (did) =>
				every(did, PLYR_TRACK, (uri, value, host) => {
					const track = readTrack(uri, value, host);
					if (track) tracks.push(track);
				})
			),
			pool(likers, 4, (did) =>
				every(did, PLYR_LIKE, (_, value) => {
					const uri = likedTrack(value);
					if (!uri) return;
					const who = likes.get(uri) ?? new Set();
					who.add(did);
					likes.set(uri, who);
				})
			)
		]);
		this.likes = new Map([...likes].map(([uri, who]) => [uri, [...who]]));
		this.tracks = tracks.sort((a, b) => b.at - a.at);
	}

	#openStream(dids: string[], from: number) {
		if (!dids.length) return;
		this.stream = 'connecting';
		this.#live = new Slice<MusicChange>({
			dids,
			collections: STREAM_COLLECTIONS,
			read: readMusic,
			from,
			until: null,
			onChange: (change) => this.#apply(change),
			onSettled: () => (this.stream = this.#live?.troubled ? 'trouble' : 'live'),
			onTrouble: (trouble) => {
				this.stream = trouble ? 'trouble' : this.#live?.settled ? 'live' : 'connecting';
			}
		});
		this.connected = true;
		this.#live.start();
		if (!this.#visible || !this.#open) this.#later();
	}

	#apply(change: MusicChange) {
		if (change.kind === 'play') this.#add(change.play);
		else if (change.kind === 'unplay') {
			if (this.#plays.delete(change.uri)) this.#changed();
		} else this.#setStatus(change.did, change.collection, change.value);
	}

	#add(play: Play) {
		this.#plays.set(play.uri, play);
		this.#changed();
	}

	/**
	 * Work the room out again, no more than once a frame. Plays come in by the
	 * hundred while the week is read, a page every few hundredths of a second,
	 * and there it waits longer between.
	 */
	#changed() {
		if (this.#bumped) return;
		this.#bumped = true;
		const bump = () => {
			this.#bumped = false;
			this.#version++;
		};
		if (this.reading === 'plays') setTimeout(bump, RECOUNT_MS);
		else requestAnimationFrame(bump);
	}

	#later() {
		clearTimeout(this.#linger);
		this.#linger = setTimeout(() => {
			this.#live?.pause();
			this.connected = false;
		}, LINGER_MS);
	}

	#resume() {
		this.#live?.resume();
		this.connected = !!this.#live;
	}
}

export const listening = new Listening();
