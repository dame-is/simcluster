/**
 * The shared rooms: the group's rooms space, read and written as the
 * signed-in member (https://atproto.com/guides/spaces-data). Only members
 * get this far: the group's host does not let anyone else read the space.
 *
 * Each member's lines, threads, votes and scores are records in their own
 * repo in the space, kept by their own server; the group's host keeps the
 * list of who has written (the writer set) and decides who may read. There
 * is no live stream of a space to a browser yet, so this asks the host every
 * few seconds which repos have changed and pulls only those, and only what
 * changed in them (./copy.ts). It stops asking while the tab is hidden.
 *
 * The browser keeps a copy of what was read, for as long as its member is
 * signed in, so a visit after the first opens on the rooms as they were
 * left and catches up from there. A first visit asks the host for all it
 * has of the rooms as well (./whole.ts), newest first, which can come sooner
 * than every member's own server does. They open when there is something
 * whole to show, and not member by member (./opening.svelte.ts): the chat on
 * its newest lines, and each other room once it has all of its own lists.
 *
 * Who is around comes first. Pulling a repo whole, the first time, can take
 * a while, so on opening the rooms first read just the record that says
 * where its member is from each repo written to in the last few minutes
 * (anyone around has written to theirs in the last minute and a half), and
 * pull the repos written to most lately first. Until those records have
 * come, it is not known yet who is around (`looked`), and the page says it
 * is still looking rather than that nobody is there.
 *
 * What a member writes shows at once, and is taken back if their server
 * refuses it. Writes to one record go one after another (`#write`). Until
 * their server has it, it is known to be on its way (`sending`), so a room
 * can show it as not yet saved; a refused line of chat is handed back
 * (`refused`), to go into the box it was typed in, and whatever wrote
 * anything else can ask to be told (`ifRefused`). A write refused because
 * the member's sign-in does not allow it is remembered (`short`), and the
 * line that says so can offer signing in again (`again`), which is what
 * mends it. This file is loaded only
 * for someone signed in, so the space library is not part of what every
 * visitor downloads.
 *
 * A line of chat can carry pictures. Each is uploaded to the member's own
 * server before the line is written (`sayWith`), and read back from its
 * writer's server only when it is shown (`pictures`, ./pictures.svelte.ts),
 * since a picture in the space can't be shown by address.
 */

import { lexEquals, type LexValue } from '@atproto/lex-data';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient } from '@atproto/lex-space';
import { screen, type Sight } from '#lib/blocks/hidden.ts';
import type { TapeBody } from '#lib/create/record.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { sameStatus, type Status } from '#lib/data/status.ts';
import type {
	GameId,
	NoteColor,
	PollMethod,
	PollResults,
	ReactionOn,
	Stroke,
	TypingMode
} from '#lib/data/types.ts';
import * as net from '#lib/lexicons/net.ts';
import type { News } from '#lib/push/config.ts';
import type { Written } from '#lib/push/relay.ts';
import type { RoomId } from '#lib/rooms.ts';
import { channelOf, MAIN, type ChannelId } from '#lib/talk/channels.ts';
import type { RefusedLine } from '#lib/talk/refused.ts';
import { pinsOf } from '#lib/talk/pins.ts';
import { COLLECTIONS, GROUP, LABEL, ROOMS_SPACE } from './config.ts';
import { SpaceCopy, type Copied, type Listed } from './copy.ts';
import { LANES, lanes } from './lanes.ts';
import { nameOf } from './names.svelte.ts';
import { Opening, type OpeningOptions } from './opening.svelte.ts';
import { Pictures } from './pictures.svelte.ts';
import { didResolver } from './resolver.ts';
import { warmServers } from './servers.ts';
import { reached } from './timing.ts';
import { NEEDS, readWhole } from './whole.ts';
import { missingScope, notAllowed, refusalOf as codeOf, uploadBlob } from './xrpc.ts';
import {
	ballotKeys,
	check,
	idOf,
	keyOf,
	labelsOf,
	make,
	nextChange,
	parseUri,
	presenceOf,
	PRESENCE_WINDOW,
	reactionKeys,
	toDb,
	uriOfId,
	type PictureToSend,
	type Rec,
	type Write
} from './records.ts';

/**
 * `missing`: there is no rooms space this person can read, because the group
 * has not made one or does not let them in. `denied`: the space is there but
 * this sign-in may not use it. `error`: the last read failed; it is tried
 * again.
 */
export type RoomsStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

/** How often to ask what changed: in the chat and at the whiteboard, elsewhere. */
const FAST_MS = 2_000;
const SLOW_MS = 20_000;
/** And in a tab that is out of view, so that its title can say what is new, and it can tell of it (src/lib/notifications). */
const BEHIND_MS = 60_000;
/** What the wait after a failure is doubled from, wherever the member is, and the longest it gets. */
const TROUBLE_MS = 5_000;
const BACKOFF_MS = 60_000;
/** How often a member says where they are while the tab is open. */
const BEAT_MS = 90_000;
/** The longest who is around is waited for, on opening, before what has come is taken as all there is. */
const GLANCE_MS = 4_000;
/** A repo last written longer ago than this holds nobody who is around now: the presence window, and some leeway for servers' clocks. */
const LATELY_MS = PRESENCE_WINDOW + 2 * 60_000;
/** The longest a write waits for the one before it to the same record: a request that is never answered holds up nothing more. */
const TURN_MS = 5_000;

type Space = SpaceClient<typeof net.simcluster.rooms.main>;

export type SharedRoomsOptions = OpeningOptions & {
	/**
	 * Asked just before each time this tab says where the member is: whether
	 * it still may. src/lib/settings answers, so hiding on another device holds
	 * here too.
	 */
	mayShow?: () => Promise<boolean>;
	/**
	 * Told of each new thing once the member's server has kept it, so the
	 * people it mentions or answers, and whoever asked for everything in its
	 * room, can be told (src/lib/push/relay.ts). Never told of a write that
	 * was refused, nor of votes, reactions and changes.
	 */
	written?: (written: Written) => void;
	/**
	 * How much of a member this member sees (src/lib/blocks). Anyone not seen
	 * in full isn't shown as around. Asked again whenever what it reads
	 * changes, so a block takes effect without anything being read again.
	 */
	sight?: (did: string) => Sight;
};
type AnyRecord = Parameters<SpaceClient['createRecord']>[0];

/** A picture to go with a line, as the member's browser has it: made ready to upload, with what it shows. */
export type LocalPicture = { blob: Blob; width: number; height: number; alt: string };

/** What comes of saying something with pictures: the new line's id, or why it wasn't said, in words. */
export type Said = { id: string } | { problem: string };

/** A record of this member's, or of the group's, not yet read back: it has no CID until it is. */
const unread = (rec: Rec): Copied => ({ ...rec, cid: '' });

/** What to say was written, for something about nobody. */
const other =
	(news: News) =>
	(id: string): Written => ({ kind: 'other', id, ...news });

/** Whether two records say the same, or neither is there. */
const sameRecord = (a: Copied | null, b: Copied | null) =>
	a && b ? lexEquals(a.value as LexValue, b.value as LexValue) : a === b;

/** The newest write to a record that has not settled yet. */
type OnItsWay = {
	/** The record as it is to be, or null for a deletion. */
	rec: Copied | null;
	/** What the server has there, to go back to if this is refused. */
	saved: Copied | null;
	/** What had last been read there (`SpaceCopy.read`). Once that is something else, it has been read since this was made. */
	read: Copied | null | undefined;
	/** Whether what has been read there since is what this was to leave: the server has it, answer or none. */
	landed: boolean;
	/** Settles when this does: the next write to the record waits for it. */
	done: Promise<unknown>;
	/** Told if this is refused (`ifRefused`). */
	refused?: () => void;
};

/** What is said when the member's server refuses a write for want of permission. */
const UNALLOWED = 'Your sign-in does not allow writing here yet. Sign in again to grant it.';

export class SharedRooms {
	status = $state<RoomsStatus>('opening');
	/** What went wrong last, in words for the person. */
	error = $state<string | null>(null);
	/**
	 * Whether the member's server has refused a write because their sign-in
	 * does not allow it, as it does a kind of record the site began keeping
	 * after they signed in. It stays so while these rooms are open: only
	 * signing in again mends it, and that opens them afresh.
	 */
	short = $state(false);
	/** The signed-in member who reads and writes here. */
	readonly did: string;
	/** The pictures that go with lines of chat, fetched as they are shown and held in memory. */
	readonly pictures: Pictures;

	#session: OAuthSession;
	#space: Space;
	#copy: SpaceCopy;
	/** Every record read, plus the member's own that are on their way. */
	#recs: Map<string, Copied>;
	/** The member's writes not yet confirmed, and the group's, by `keyOf`: the newest to each record. */
	#pending = new Map<string, OnItsWay>();
	/** What this browser saved itself, by `keyOf`, and when: each until its repo has been asked for again. */
	#saved = new Map<string, { rec: Copied | null; at: number }>();
	/** Counts every write that starts or settles, so whatever shows a thing as on its way looks again. */
	#settled = $state(0);
	/** The lines of chat this member's server refused, each until its channel's box takes it back. */
	refused = $state.raw<readonly RefusedLine[]>([]);
	#opening: Opening;
	/** Whether the presence records read first, on opening, have come (or been waited for long enough). */
	#glanced = $state(false);
	/** Whoever could be around and has not been looked for yet, on opening. */
	#around = new Set<string>();
	#glanceTimer: ReturnType<typeof setTimeout> | undefined;

	/** What the rooms open on, for the console (./timing.ts). */
	#from = 'once every member’s own server had been read';

	#closed = false;
	#running = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#beat: ReturnType<typeof setInterval> | undefined;
	#place = 'floor';
	#placeTimer: ReturnType<typeof setTimeout> | undefined;
	#fast = false;
	/** Whether others may see where this member is: null until their settings say. */
	#shown: boolean | null = null;
	#mayShow: () => Promise<boolean>;
	#sight: (did: string) => Sight;
	/** The last list of writers given out, so it is the same list until someone new writes. */
	#writers: string[] = [];
	/** The last of `#content` given out, for the same reason. */
	#lastContent: Copied[] = [];
	/** What this member says they are up to, said with where they are. */
	#status: Status | null = null;
	#written: (written: Written) => void;
	#asking = false;

	constructor(session: OAuthSession, options: SharedRoomsOptions = {}) {
		this.did = session.did;
		this.#session = session;
		this.pictures = new Pictures(
			(repo, cid) =>
				this.#space
					.getBlob({ repo: repo as `did:${string}:${string}`, cid })
					.then((res) => res.body as Uint8Array),
			'Rooms'
		);
		this.#mayShow = options.mayShow ?? (async () => true);
		this.#written = options.written ?? (() => {});
		this.#sight = options.sight ?? (() => null);
		this.#opening = new Opening({
			...options,
			coming: (did) => this.#copy.unread(did),
			opened: () => reached(`Rooms: shown, ${this.#from}`)
		});
		// The session is the agent: requests go to the member's own server, signed with their key.
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(net.simcluster.rooms.main, ROOMS_SPACE, {
			agent,
			didResolver
		});
		this.#copy = new SpaceCopy(this.#space, {
			space: ROOMS_SPACE,
			did: this.did,
			name: 'Rooms',
			changed: () => {
				this.#reapply();
				this.#opening.changed();
			},
			missed: () => this.#opening.changed()
		});
		this.#recs = this.#copy.recs;
		document.addEventListener('visibilitychange', this.#onVisibility);
		void this.#open(session);
		this.#beat = setInterval(() => this.#sayWhere(), BEAT_MS);
	}

	/** Open on what was kept from the last visit, if anything was, and catch up. */
	async #open(session: OAuthSession) {
		// The host is asked who has written at once, and its answer waits for this to be done: it
		// takes the host a few trips to say, and what was kept is a while being read and drawn.
		this.#running = true;
		this.#copy.ask();
		const kept = await this.#copy.restore();
		this.#running = false;
		if (this.#closed) return;
		if (kept) {
			this.#from = 'as this browser kept them from the last visit';
			this.#reapply();
			this.#opening.from(() => this.writers);
		} else {
			void this.#fromHost(session);
		}
		await this.#sync();
	}

	/**
	 * Open on what the group's host has of the rooms (./whole.ts), which says
	 * who is around as well. Its older pages show as they come, and so does
	 * what it has of someone whose own server did not answer in time.
	 */
	async #fromHost(session: OAuthSession) {
		const kinds = Object.values(COLLECTIONS);
		let opened = false;
		await this.#copy.lay(
			(signal, got) => readWhole(session, ROOMS_SPACE, kinds, signal, got),
			(short) => {
				const done = short.size < this.#older.size;
				this.#older = short;
				this.#reapply();
				if (opened || this.status !== 'opening') {
					// A room that waited for all of a list opens now, so the end of it has to show now too.
					if (done) this.#opening.show();
					else this.#opening.changed();
					return;
				}
				opened = true;
				this.#from = short.size
					? 'with the newest of what the group’s host has'
					: 'as the group’s host has them';
				this.#opening.from(() => this.writers, short.size > 0);
				clearTimeout(this.#glanceTimer);
				this.#around.clear();
				this.#glanced = true;
			}
		);
	}

	/**
	 * Whether the rooms can be shown: they have been read, on this visit or
	 * the last, and who is in them is known, or has been waited for long
	 * enough (./opening.svelte.ts). Once so, it stays so.
	 */
	get ready(): boolean {
		return this.#opening.ready;
	}

	/** The kinds of record the group's host has older ones of still to come, on a first visit that opened on the newest. */
	#older = $state.raw<ReadonlySet<string>>(new Set());

	/**
	 * Whether one room can be shown: the rooms are ready, and there is
	 * nothing missing from the lists it has to have all of, or everyone's own
	 * server has been read, or tried, or it has been shut for long enough.
	 */
	readyFor(room: RoomId): boolean {
		if (!this.ready) return false;
		return this.status !== 'opening' || this.#opening.overdue || !this.#lacks(room);
	}

	/** Whether the host has older records still to come of a kind this room has to have all of (NEEDS in ./whole.ts). */
	#lacks(room: RoomId): boolean {
		return !!NEEDS[room]?.some((kind) => this.#older.has(kind));
	}

	/** How far the first read of all has got, until it is done (./opening.svelte.ts). */
	get progress() {
		return this.#opening.progress;
	}

	get catchingUp(): boolean {
		return this.status === 'opening' && this.ready;
	}

	/** With the rooms open, how many members' writing is not showing yet and may still come (./opening.svelte.ts). */
	get awaited(): number {
		return this.ready ? this.#opening.awaited.length : 0;
	}

	/**
	 * The same for one room, once it is open. A room that has to have all of
	 * a list, and has opened without, counts whoever is only partly in it.
	 */
	awaitedIn(room: RoomId): number {
		if (!this.readyFor(room)) return 0;
		if (!this.#lacks(room)) return this.awaited;
		this.#opening.watch();
		const partly = this.writers.filter((did) => this.#copy.partly(did));
		return new Set([...this.#opening.awaited, ...partly]).size;
	}

	/**
	 * Every record but those that say where someone is: the same list until
	 * one of them changes. Everyone around says where they are again every
	 * BEAT_MS, and nothing in `db` comes of it.
	 */
	#content = $derived.by(() => {
		this.#opening.watch();
		const next = [...this.#recs.values()].filter((rec) => rec.collection !== COLLECTIONS.presence);
		const last = this.#lastContent;
		const same = next.length === last.length && next.every((rec, i) => rec === last[i]);
		if (!same) this.#lastContent = next;
		return this.#lastContent;
	});

	/** When what the rooms show next changes though no record does: once it has passed, `#all` is worked out again. */
	#due = $derived(nextChange(this.#content, clock.now));

	#all = $derived.by(() => {
		void this.#due;
		return toDb(this.#content, nameOf);
	});

	/** The rooms' data as this member sees them, without whoever is hidden from them. */
	db = $derived(screen(this.#all, (did) => this.#sight(did)));

	/** Everyone who says they are around, hidden from this member or not. */
	#found = $derived.by(() => {
		this.#opening.watch();
		return presenceOf(this.#recs.values(), clock.now);
	});

	/**
	 * Whether it is known yet who is around: their records have been looked
	 * for, and nobody found is left out only until it is known whether they
	 * are hidden. Before that, the people in `here` are only those found so far.
	 */
	get looked(): boolean {
		if (!this.#glanced && this.status === 'opening') return false;
		const { awaited } = this.#opening;
		return !this.#found.some(({ did }) => awaited.includes(did) && this.#sight(did) === 'wait');
	}

	here = $derived(this.#found.filter((here) => this.#sight(here.did) === null));

	/**
	 * Everyone who has a record in the rooms but this member and the group:
	 * whose blocks and mutes matter here (src/lib/blocks). The same list until
	 * someone new writes, so whatever watches it isn't told of every poll.
	 */
	writers = $derived.by(() => {
		this.#opening.watch();
		const next = this.#others([...this.#recs.values()].map(({ repo }) => repo));
		const same =
			next.length === this.#writers.length && next.every((did, i) => did === this.#writers[i]);
		if (!same) this.#writers = next;
		return this.#writers;
	});

	/**
	 * Whoever the host says has written in the rooms, before what they wrote
	 * has been read: their blocks are read meanwhile (src/lib/blocks), since
	 * the rooms open only once those are known. Whoever wrote last comes
	 * first, since the chat opens on the newest lines.
	 */
	expected = $state.raw<string[]>([]);

	/** These accounts without this member and the group, each once and in order. */
	#others(repos: readonly string[]): string[] {
		return [...new Set(repos)].filter((repo) => repo !== this.did && repo !== GROUP.did).sort();
	}

	labels = $derived.by(() => {
		this.#opening.watch();
		return labelsOf(this.#recs.values(), clock.now);
	});

	pins = $derived(pinsOf(this.labels));

	/**
	 * Whatever the rooms hold at a URI in the space, checked, even if the
	 * group has hidden it, for an admin or moderator.
	 */
	peek(uri: string) {
		this.#opening.watch();
		const at = parseUri(uri);
		const rec = at && this.#recs.get(keyOf(at.repo, at.collection, at.rkey));
		return rec ? check(rec) : null;
	}

	/**
	 * A label record the group is writing (`record`) or deleting (null),
	 * shown at once, as a member's own writes are: `send` makes the request,
	 * as the group (src/lib/atproto/moderation.svelte.ts). If it fails, what
	 * was there before comes back and the failure is passed on.
	 */
	async asGroup(
		rkey: string,
		record: Record<string, unknown> | null,
		send: () => Promise<unknown>
	) {
		const rec = record ? unread({ repo: GROUP.did, collection: LABEL, rkey, value: record }) : null;
		await this.#write(keyOf(GROUP.did, LABEL, rkey), rec, send);
	}

	/** Stop reading and writing: signed out, or no longer a member. */
	close() {
		this.#closed = true;
		this.#copy.close();
		this.pictures.close();
		clearTimeout(this.#timer);
		clearTimeout(this.#placeTimer);
		clearTimeout(this.#glanceTimer);
		this.#opening.close();
		clearInterval(this.#beat);
		document.removeEventListener('visibilitychange', this.#onVisibility);
	}

	/** Stop, and keep nothing of the rooms in this browser: this person may not read them. */
	#shut() {
		this.#copy.drop();
		this.close();
	}

	quicken(fast: boolean) {
		if (fast === this.#fast) return;
		this.#fast = fast;
		if (fast) this.#schedule(500);
	}

	#onVisibility = () => {
		if (document.visibilityState === 'visible') {
			this.#schedule(0);
			this.#sayWhere();
		} else {
			this.#schedule();
			// The tab may not be looked at again before it goes.
			void this.#copy.keep();
		}
	};

	#schedule(ms?: number) {
		clearTimeout(this.#timer);
		if (this.#closed) return;
		const wait =
			document.visibilityState === 'hidden'
				? BEHIND_MS
				: (ms ??
					(this.#failures
						? Math.min(BACKOFF_MS, TROUBLE_MS * 2 ** this.#failures)
						: this.#fast
							? FAST_MS
							: SLOW_MS));
		this.#timer = setTimeout(() => void this.#sync(), wait);
	}

	/** Ask which repos changed since last time, and pull those. */
	async #sync() {
		if (this.#running || this.#closed) return;
		this.#running = true;
		try {
			await this.#copy.round({
				listed: (repos) => {
					const who = repos
						.map(({ repo }) => repo)
						.filter((repo) => repo !== this.did && repo !== GROUP.did);
					if (this.status === 'opening') this.expected = who;
					// Each is read a few at a time, their records here and their blocks elsewhere:
					// where their servers are is asked of the directory for all of them at once.
					void warmServers(repos.map(({ repo }) => repo));
					this.#glance(repos);
					this.#opening.begin(repos.length, who);
				},
				tried: (repo) => {
					this.#lookedFor(repo);
					this.#opening.step();
				}
			});
			if (this.#closed) return;
			this.#opening.together();
			this.#opening.deal(this.writers);
			if (this.status !== 'live') {
				this.status = 'live';
				reached('Rooms: caught up with what has been written since');
				this.#sayWhere();
			}
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.#closed) return;
			console.warn('Rooms', e);
			this.#opening.together();
			const { error, status } = codeOf(e);
			// Where it is not allowed, the space is there, but the person's roles do not let them read it.
			if (error === 'SpaceNotFound' || error === 'SpaceDeleted' || notAllowed(error)) {
				this.status = 'missing';
				this.#shut();
				return;
			}
			if (error === 'AppNotAuthorized' || missingScope(error) || status === 403) {
				this.status = 'denied';
				this.error =
					error === 'AppNotAuthorized'
						? 'The group’s rooms space does not let this site in.'
						: 'Your sign-in does not allow the rooms yet. Sign in again to grant it.';
				this.#shut();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') {
				this.status = 'error';
				// Open, to say so: and they stay open when the rooms are read after all.
				this.#opening.anyway();
			}
			this.error = 'The rooms could not be read just now. Trying again.';
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	/**
	 * Find out who is around, among whoever has written lately: read just
	 * the record that says where they are, a small read where pulling their
	 * repo whole can take a while. A repo pulled in the meantime has the last
	 * word.
	 */
	#glance(listed: Listed[]) {
		const now = Date.now();
		const lately = listed.filter(({ repo, at }) => repo !== this.did && now - at <= LATELY_MS);
		if (!this.#glanced) {
			this.#around = new Set(lately.map(({ repo }) => repo));
			clearTimeout(this.#glanceTimer);
			if (this.#around.size) {
				this.#glanceTimer = setTimeout(() => (this.#glanced = true), GLANCE_MS);
			} else {
				this.#glanced = true;
			}
		}
		void lanes(
			lately.filter(({ known }) => !known),
			async ({ repo }) => {
				const read = this.#copy.revOf(repo);
				try {
					const { body } = await this.#space.getRecord(COLLECTIONS.presence, 'self', {
						repo: repo as `did:${string}:${string}`,
						signal: AbortSignal.timeout(GLANCE_MS)
					});
					if (this.#closed || this.#copy.revOf(repo) !== read) return;
					const rec = {
						repo,
						collection: COLLECTIONS.presence,
						rkey: 'self',
						value: body.value
					};
					this.#recs.set(keyOf(repo, COLLECTIONS.presence, 'self'), unread(rec));
					this.#opening.show();
				} catch {
					// Nothing there (they hide where they are), or their server did not answer: the pull will tell.
				} finally {
					this.#lookedFor(repo);
				}
			},
			LANES
		);
	}

	#lookedFor(repo: string) {
		if (!this.#around.delete(repo) || this.#around.size) return;
		clearTimeout(this.#glanceTimer);
		// Whoever was found is shown along with the news that everyone has been.
		this.#opening.showHeld();
		this.#glanced = true;
	}

	/**
	 * Lay the member's writes back over what was read, so nothing flickers out:
	 * those not confirmed, and those saved since their server was asked for it.
	 * What was asked for after a save has the last word on what is saved.
	 */
	#reapply() {
		for (const [key, { rec, at }] of this.#saved) {
			const [repo] = key.split(' ');
			if (this.#copy.askedAt(repo) > at) this.#saved.delete(key);
			else this.#lay(key, rec);
		}
		for (const [key, write] of this.#pending) {
			const read = this.#copy.read(key);
			const news = read !== write.read && !(read && read.cid === write.read?.cid);
			if (!this.#saved.has(key) && (write.saved?.cid === '' || news)) {
				write.read = read;
				write.saved = read ?? null;
				write.landed = sameRecord(write.saved, write.rec);
			}
			this.#lay(key, write.rec);
		}
	}

	/** Put a record where it shows, or with null, take away what is there. */
	#lay(key: string, rec: Copied | null) {
		if (rec) this.#recs.set(key, rec);
		else this.#recs.delete(key);
	}

	/* ── Writing, as the signed-in member ── */

	/**
	 * Every write goes through here, and shows at once: the record as it is to
	 * be, or null for a deletion. The first write to a record is sent at once
	 * too. The next waits for it to settle, so they cannot land the other way
	 * round, and is not sent at all if a newer one has been made by then. True
	 * once the server has it. When it is refused, what the server has shows
	 * again and it throws, unless a newer one has taken its place, since what
	 * comes of that one is what counts. One whose answer was lost, but which has
	 * been read back, went through.
	 */
	async #write(key: string, rec: Copied | null, send: () => Promise<unknown>): Promise<boolean> {
		const before = this.#pending.get(key);
		const saved = before ? before.saved : (this.#recs.get(key) ?? null);
		let settle = () => {};
		const done = new Promise<void>((resolve) => (settle = resolve));
		const write: OnItsWay = { rec, saved, read: this.#copy.read(key), landed: false, done };
		const newest = () => this.#pending.get(key) === write;
		this.#pending.set(key, write);
		this.#lay(key, rec);
		this.#settled++;
		this.#opening.show();
		try {
			if (before) {
				await Promise.race([before.done, new Promise((late) => setTimeout(late, TURN_MS))]);
				if (this.#closed || !newest()) return false;
			}
			await send();
			// Too late to count, if what came after it has settled by now, or has been read back.
			const next = this.#pending.get(key);
			if (next) this.#saved.set(key, { rec, at: performance.now() });
			if (next && !next.landed) next.saved = rec;
			this.#schedule(300);
			return true;
		} catch (e) {
			if (!newest()) {
				console.warn('Rooms write', e);
				return false;
			}
			this.#lay(key, write.saved);
			this.#opening.show();
			if (write.landed) return true;
			if (!this.#closed) write.refused?.();
			throw e;
		} finally {
			if (newest()) this.#pending.delete(key);
			this.#settled++;
			settle();
		}
	}

	/**
	 * Show a write at once and send it. `replace` writes under a fixed key
	 * (an answer, presence); otherwise a new record is made under its TID.
	 */
	async #send(write: Write | null, replace = false, quiet = false): Promise<boolean> {
		const space = this.#space;
		if (!write) return false;
		const key = keyOf(this.did, write.collection, write.rkey);
		const rec = unread({
			repo: this.did,
			collection: write.collection,
			rkey: write.rkey,
			value: write.record
		});
		const record = write.record as AnyRecord;
		try {
			return await this.#write(key, rec, async () => {
				try {
					if (replace) await space.putRecord(record, write.rkey);
					else await space.createRecord(record, write.rkey);
				} catch (e) {
					if (!(await this.#wentThrough(write, e))) throw e;
				}
			});
		} catch (e) {
			console.warn('Rooms write', e);
			if (!quiet) this.error = this.#sayWhy(e);
			// The words of a line of chat are not lost with it, nor the line it replied to.
			const { text, channel, parent } = write.record as {
				text?: unknown;
				channel?: unknown;
				parent?: unknown;
			};
			if (write.collection === COLLECTIONS.message && typeof text === 'string') {
				const to = typeof parent === 'string' ? parseUri(parent) : null;
				const line = {
					id: idOf(this.did, write.rkey),
					text,
					channel: channelOf(channel) ?? MAIN,
					parent: to ? idOf(to.repo, to.rkey) : null
				};
				this.refused = [...this.refused, line];
			}
			return false;
		}
	}

	/**
	 * Whether a write that failed is on the server all the same: the answer to
	 * one that was kept can be lost on its way back. Only a refusal says it isn't.
	 */
	async #wentThrough(
		write: { collection: string; rkey: string; record: Write['record'] | null },
		e: unknown
	): Promise<boolean> {
		const { status } = codeOf(e);
		if (this.#closed || (status && status < 500)) return false;
		try {
			const { body } = await this.#space.getRecord(
				write.collection as typeof COLLECTIONS.presence,
				write.rkey as 'self',
				{ repo: this.did as `did:${string}:${string}`, signal: AbortSignal.timeout(TURN_MS) }
			);
			return !!write.record && lexEquals(body.value as LexValue, write.record as LexValue);
		} catch (e) {
			return !write.record && codeOf(e).error === 'RecordNotFound';
		}
	}

	/** The write on its way for something this member wrote (`repo/rkey`), if there is one. */
	#onItsWay(id: string): OnItsWay | undefined {
		return [...this.#pending.values()].find(({ rec }) => rec && idOf(rec.repo, rec.rkey) === id);
	}

	/** Whether something this member wrote (`repo/rkey`) is still on its way to their server. */
	sending(id: string): boolean {
		void this.#settled;
		return this.#onItsWay(id) !== undefined;
	}

	/**
	 * What to do if what this member has just written is refused. It is not
	 * called if they change it again before then: that write has its own.
	 */
	ifRefused(id: string, back: () => void) {
		const write = this.#onItsWay(id);
		if (write) write.refused = back;
	}

	/** The lines refused in a channel, for its box to take back. */
	takeRefused(channel: ChannelId): RefusedLine[] {
		const lines = this.refused.filter((line) => line.channel === channel);
		if (lines.length) this.refused = this.refused.filter((line) => line.channel !== channel);
		return lines;
	}

	async #remove(collection: string, rkey: string, quiet = false): Promise<boolean> {
		const space = this.#space;
		const key = keyOf(this.did, collection, rkey);
		try {
			return await this.#write(key, null, async () => {
				try {
					await space.deleteRecord(collection as AnyRecord['$type'], rkey);
				} catch (e) {
					if (!(await this.#wentThrough({ collection, rkey, record: null }, e))) throw e;
				}
			});
		} catch (e) {
			console.warn('Rooms delete', e);
			if (!quiet) this.error = this.#sayWhy(e);
			return false;
		}
	}

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401) {
			this.short = true;
			return UNALLOWED;
		}
		if (notAllowed(error) || status === 403) return 'The group does not let you write here.';
		return 'That did not save. Try again in a moment.';
	}

	/** Whether what `error` says is mended by signing in again, so that whatever shows it can offer to. */
	get again(): boolean {
		return this.error === UNALLOWED;
	}

	/**
	 * Send a write and give the new thing's id (`repo/rkey`) straight away,
	 * or null when there is nothing to send. Whether it saved shows later: it
	 * is taken back, with a message, if the member's server refuses it.
	 */
	#fire(write: Write | null, replace = false, told?: (id: string) => Written): string | null {
		if (!write) return null;
		const id = `${this.did}/${write.rkey}`;
		void this.#send(write, replace).then((saved) => {
			if (!saved || !told) return;
			try {
				this.#written(told(id));
			} catch (e) {
				console.warn('Rooms written', e);
			}
		});
		return id;
	}

	say(text: string, channel: ChannelId = MAIN, parent: string | null = null) {
		return this.#fire(make.message(text, Date.now(), channel, parent), false, (id) => ({
			kind: 'message',
			id,
			text,
			channel,
			parent
		}));
	}

	/**
	 * Say something with pictures. Each picture goes to the member's own
	 * server first, one after another, and then the line is written as any
	 * other is: it shows at once, with the member's own copies of the
	 * pictures, and `refused` is called if their server won't keep it. If a
	 * picture won't upload, nothing is written, and why comes back in words.
	 * `text` may be empty: the pictures are the line.
	 */
	async sayWith(
		text: string,
		channel: ChannelId,
		parent: string | null,
		pictures: readonly LocalPicture[],
		warnings: readonly string[],
		refused?: () => void
	): Promise<Said> {
		const sent: PictureToSend[] = [];
		try {
			for (const { blob, width, height, alt } of pictures) {
				const out = await uploadBlob<{ blob?: JsonValue }>(this.#session, blob);
				if (!out?.blob) throw new Error('No blob in the answer');
				sent.push({ blob: jsonToLex(out.blob), width, height, alt });
			}
		} catch (e) {
			console.warn('Rooms picture', e);
			const { error, status } = codeOf(e);
			if (missingScope(error) || status === 401 || status === 403)
				return {
					problem:
						'Your sign-in does not allow uploading pictures yet. Sign out and in again to grant it.'
				};
			if (error === 'PayloadTooLarge' || status === 413)
				return { problem: 'Your server would not take one of those pictures: it is too large.' };
			if (status === 429)
				return {
					problem: 'Your server says you have sent a lot just now. Wait a little and try again.'
				};
			return { problem: 'A picture didn’t upload. Try again in a moment.' };
		}
		if (this.#closed) return { problem: 'The rooms have closed.' };
		const write = make.message(text, Date.now(), channel, parent, sent, warnings);
		if (!write) return { problem: 'That could not be written as a line of chat.' };
		// The member's own copies, so the line shows whole without fetching them back.
		sent.forEach(({ blob }, i) => {
			const cid = String((blob as { ref?: unknown } | null)?.ref ?? '');
			if (cid) this.pictures.keep(this.did, cid, pictures[i].blob);
		});
		const id = this.#fire(write, false, (id) => ({ kind: 'message', id, text, channel, parent }));
		if (!id) return { problem: 'That could not be written as a line of chat.' };
		if (refused) this.ifRefused(id, refused);
		return { id };
	}

	/**
	 * Take back one of this member's own lines of chat, by its key. Its
	 * pictures stop showing with it, since nothing names them any more; whether
	 * their server then clears the files away is the server's to decide.
	 */
	removeLine(rkey: string) {
		void this.#remove(COLLECTIONS.message, rkey);
	}

	/**
	 * Put a reaction on something, or take it off if this member has it on
	 * already. `emoji` is expected one (toEmoji).
	 */
	react(on: ReactionOn, id: string, emoji: string) {
		const subject = uriOfId(COLLECTIONS[on], id);
		if (!subject) return;
		const held = reactionKeys(this.#recs.values(), this.did, subject, emoji);
		if (held.length) for (const rkey of held) void this.#remove(COLLECTIONS.vote, rkey);
		else this.#fire(make.reaction(on, id, emoji));
	}

	addScore(game: GameId, value: number, mode?: TypingMode) {
		return this.#fire(
			make.score(game, value, Date.now(), mode),
			false,
			other({ room: 'arcade', what: 'score' })
		);
	}

	answer(prompt: string, text: string) {
		return this.#fire(
			make.answer(prompt, text),
			true,
			other({ room: 'icebreakers', what: 'answer' })
		);
	}

	replyToAnswer(answer: string, body: string, parent: string | null = null) {
		return this.#fire(make.answerReply(answer, body, Date.now(), parent), false, (id) => ({
			kind: 'answer-reply',
			id,
			answer,
			body,
			parent
		}));
	}

	addQuestion(text: string) {
		return this.#fire(make.question(text));
	}

	removeQuestion(rkey: string) {
		void this.#remove(COLLECTIONS.question, rkey);
	}

	/* ── Polls ── */

	startPoll(
		question: string,
		options: string[],
		results: PollResults,
		closes: number | null,
		method: PollMethod
	) {
		return this.#fire(
			make.poll(question, options, results, closes, Date.now(), method),
			false,
			other({ room: 'polls', what: 'poll' })
		);
	}

	/**
	 * Delete one of this member's polls, and their own ballots in it. Other
	 * members' ballots and comments stay in their own repos, where nobody
	 * else can delete them, but with the poll gone the rooms leave them out.
	 */
	async removePoll(rkey: string): Promise<boolean> {
		const uri = uriOfId(COLLECTIONS.poll, `${this.did}/${rkey}`);
		if (!uri || !(await this.#remove(COLLECTIONS.poll, rkey))) return false;
		for (const held of ballotKeys(this.#recs.values(), this.did, uri)) {
			void this.#remove(COLLECTIONS.ballot, held);
		}
		return true;
	}

	/**
	 * Vote in a poll, over this member's ballot there if they have one. Always
	 * written whole (put, not create), so a change made before the first vote
	 * has saved cannot fail for finding the record already there.
	 */
	vote(poll: string, picks: readonly number[]) {
		const uri = uriOfId(COLLECTIONS.poll, poll);
		if (!uri) return null;
		const held = ballotKeys(this.#recs.values(), this.did, uri).at(-1);
		return this.#fire(make.ballot(poll, picks, Date.now(), held), true);
	}

	unvote(poll: string) {
		const uri = uriOfId(COLLECTIONS.poll, poll);
		if (!uri) return;
		for (const rkey of ballotKeys(this.#recs.values(), this.did, uri)) {
			void this.#remove(COLLECTIONS.ballot, rkey);
		}
	}

	comment(poll: string, body: string) {
		return this.#fire(make.comment(poll, body), false, (id) => ({
			kind: 'comment',
			id,
			poll,
			body
		}));
	}

	/* ── The whiteboard ── */

	draw(strokes: readonly Stroke[]) {
		return this.#fire(make.drawing(strokes), false, other({ room: 'whiteboard', what: 'drawing' }));
	}

	/**
	 * Take back this member's last stroke: out of the record it is in, or
	 * the record with it when it was the only one there. False when they have
	 * drawn nothing.
	 */
	unstroke(): boolean {
		let last: { rkey: string; value: ReturnType<typeof net.simcluster.drawing.$parse> } | null =
			null;
		for (const rec of this.#recs.values()) {
			if (rec.repo !== this.did || rec.collection !== COLLECTIONS.drawing) continue;
			if (last && rec.rkey < last.rkey) continue;
			const valid = check(rec);
			if (valid?.kind === 'drawing') last = { rkey: rec.rkey, value: valid.value };
		}
		if (!last) return false;
		const { strokes, createdAt } = last.value;
		if (strokes.length > 1) {
			void this.#send(make.redraw(last.rkey, strokes.slice(0, -1), createdAt), true);
		} else {
			void this.#remove(COLLECTIONS.drawing, last.rkey);
		}
		return true;
	}

	addNote(text: string, x: number, y: number, color: NoteColor) {
		return this.#fire(
			make.note(text, x, y, color),
			false,
			other({ room: 'whiteboard', what: 'note' })
		);
	}

	/** Move or change one of this member's notes. False when it is not one of theirs, or not here. */
	editNote(rkey: string, change: { text?: string; x?: number; y?: number; color?: NoteColor }) {
		const rec = this.#recs.get(keyOf(this.did, COLLECTIONS.note, rkey));
		const valid = rec ? check(rec) : null;
		if (valid?.kind !== 'note') return false;
		const { text, x, y, color, createdAt } = valid.value;
		const was = {
			text,
			x,
			y,
			color: (color ?? 'data-1') as NoteColor,
			createdAt
		};
		return this.#fire(make.renote(rkey, { ...was, ...change }), true) !== null;
	}

	removeNote(rkey: string) {
		void this.#remove(COLLECTIONS.note, rkey);
	}

	/* ── The shelf of tapes, in Create ── */

	/**
	 * Put a tape on the group's shelf. Nobody is told of it, as they are of a
	 * drawing: the only word for news in Create that a notification has is
	 * the whiteboard's.
	 */
	putTape(body: TapeBody, from: string | null) {
		return this.#fire(make.tape(body, from));
	}

	/** Change the music of one of this member's tapes on the shelf. False when it is not theirs, or not here. */
	changeTape(rkey: string, body: TapeBody) {
		const rec = this.#recs.get(keyOf(this.did, COLLECTIONS.tape, rkey));
		const valid = rec ? check(rec) : null;
		if (valid?.kind !== 'tape') return false;
		const { from, createdAt } = valid.value;
		return this.#fire(make.retape(rkey, body, { from, createdAt }), true) !== null;
	}

	removeTape(rkey: string) {
		void this.#remove(COLLECTIONS.tape, rkey);
	}

	dismiss() {
		this.error = null;
	}

	/** Say where this tab is, a moment after it gets there (so passing through a room says nothing). */
	go(place: string) {
		if (place === this.#place) return;
		this.#place = place;
		clearTimeout(this.#placeTimer);
		this.#placeTimer = setTimeout(() => this.#sayWhere(), 2_000);
	}

	/**
	 * Whether others may see where this member is, from their settings.
	 * Until this is called the rooms say nothing about it. Hidden takes back
	 * what was said; shown says it at once.
	 */
	show(shown: boolean) {
		if (shown === this.#shown) return;
		this.#shown = shown;
		this.#sayWhere();
	}

	/**
	 * What this member says they are up to (src/lib/data/status.ts). It goes
	 * with where they are, so it is said only if that is.
	 */
	setStatus(status: Status | null) {
		if (sameStatus(status, this.#status)) return;
		this.#status = status;
		this.#sayWhere();
	}

	#sayWhere() {
		if (this.status !== 'live' || this.#shown === null) return;
		if (!this.#shown) return void this.#unsay();
		if (document.visibilityState === 'hidden') return;
		// One already asking will say whatever is current by then.
		if (this.#asking) return;
		this.#asking = true;
		// Not knowing whether it may is the same as may not.
		void this.#mayShow()
			.catch(() => false)
			.then((may) => {
				this.#asking = false;
				// Hidden while that was being asked: say nothing.
				if (!may || !this.#shown || this.#closed) return;
				// Presence is best effort: a failed beat is not worth a message.
				return this.#send(make.presence(this.#place, Date.now(), this.#status), true, true);
			});
	}

	#unsay() {
		if (this.#closed || !this.#recs.has(keyOf(this.did, COLLECTIONS.presence, 'self'))) return;
		void this.#remove(COLLECTIONS.presence, 'self', true);
	}
}
