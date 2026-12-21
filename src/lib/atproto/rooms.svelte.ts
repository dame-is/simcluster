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
 * changed in them. It stops asking while the tab is hidden.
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
 * refuses it. Until their server has it, it is known to be on its way
 * (`sending`), so a room can show it as not yet saved; a refused line of
 * chat is handed back (`refused`), to go into the box it was typed in. This
 * file is loaded only for someone signed in, so the space library is not
 * part of what every visitor downloads.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient } from '@atproto/lex-space';
import type { Cid } from '@atproto/lex-data';
import { screen, type Sight } from '#lib/blocks/hidden.ts';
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
import type { Written } from '#lib/push/relay.ts';
import { channelOf, MAIN, type ChannelId } from '#lib/talk/channels.ts';
import { pinsOf } from '#lib/talk/pins.ts';
import { COLLECTIONS, GROUP, LABEL, ROOMS_SPACE } from './config.ts';
import { nameOf } from './names.svelte.ts';
import { tidTime } from './tid.ts';
import { missingScope, notAllowed, refusalOf as codeOf } from './xrpc.ts';
import {
	ballotKeys,
	check,
	idOf,
	keyOf,
	labelsOf,
	make,
	parseUri,
	presenceOf,
	PRESENCE_WINDOW,
	reactionKeys,
	toDb,
	uriOfId,
	voteKey,
	type Rec,
	type Write
} from './records.ts';

/**
 * `opening`: the first read is under way. `live`: reading (and, for a
 * member, writing). `missing`: there is no rooms space this person can read,
 * either because the group has not made one or because it does not let them
 * in. `denied`: the space is there but this sign-in may not use it.
 * `error`: the last read failed; it is tried again.
 */
export type RoomsStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

/** How often to ask what changed: in the chat and at the whiteboard, elsewhere. */
const FAST_MS = 5_000;
const SLOW_MS = 20_000;
/** The longest wait after failures. */
const BACKOFF_MS = 60_000;
/** How often a member says where they are while the tab is open. */
const BEAT_MS = 90_000;
/** How many repos are pulled at once. */
const LANES = 4;
/** How many presence records are read at once, on opening: each is small. */
const GLANCES = 8;
/** The longest who is around is waited for, on opening, before what has come is taken as all there is. */
const GLANCE_MS = 4_000;
/** A repo last written longer ago than this holds nobody who is around now: the presence window, and some leeway for servers' clocks. */
const LATELY_MS = PRESENCE_WINDOW + 2 * 60_000;

type Space = SpaceClient<typeof net.simcluster.rooms.main>;

export type SharedRoomsOptions = {
	/**
	 * Asked just before each time this tab says where the member is: whether
	 * it still may. src/lib/settings answers, reading the member's settings
	 * again first if it has not lately, so hiding on another device holds
	 * here before this tab says anything more.
	 */
	mayShow?: () => Promise<boolean>;
	/**
	 * Told of each line, thread, reply and comment once the member's server
	 * has kept it, so the people it mentions or answers can be sent a push
	 * (src/lib/push/relay.ts). Never told of a write that was refused.
	 */
	written?: (written: Written) => void;
	/**
	 * How much of a member this member sees (src/lib/blocks): everything, a
	 * stub in place of what they wrote, or nothing yet. Anyone not seen in
	 * full isn't shown as around. Asked again whenever what it reads changes,
	 * so a block takes effect without anything being read again (screen in
	 * src/lib/blocks/hidden.ts).
	 */
	sight?: (did: string) => Sight;
};
type Head = NonNullable<Parameters<SpaceClient['pullRepo']>[0]['head']>;
type AnyRecord = Parameters<SpaceClient['createRecord']>[0];

/** Run `work` on each item, a few at a time. */
async function lanes<T>(items: T[], work: (item: T) => Promise<void>, width = LANES) {
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(width, items.length) }, async () => {
			while (next < items.length) await work(items[next++]);
		})
	);
}

/** When a repo was last written, by the writer set's revisions; now, when they do not say. */
function writtenAt(writer: { repoRev: string; spaceRev: string }): number {
	const times = [tidTime(writer.repoRev), tidTime(writer.spaceRev)].filter((t) => t !== null);
	return times.length ? Math.max(...times) : Date.now();
}

export class SharedRooms {
	status = $state<RoomsStatus>('opening');
	/** What went wrong last, in words for the person. */
	error = $state<string | null>(null);
	/** The signed-in member who reads and writes here. */
	readonly did: string;

	#space: Space;
	/** Every record read, plus the member's own that are on their way. */
	#recs = new Map<string, Rec>();
	#cids = new Map<string, Cid>();
	#heads = new Map<string, Head>();
	/** The member's writes not yet confirmed: the record, or null for a deletion. */
	#pending = new Map<string, Rec | null>();
	/** How many sends each thing (`repo/rkey`) has on their way: more than one when it is changed again before the first has saved. */
	#unsaved = new Map<string, number>();
	/** Counts every send that starts or settles, so whatever shows a thing as on its way looks again. */
	#settled = $state(0);
	/**
	 * A line of chat this member's server refused, with its words, its
	 * channel and the line it replied to, until that channel's box takes it back.
	 */
	refused = $state.raw<{
		id: string;
		text: string;
		channel: ChannelId;
		parent: string | null;
	} | null>(null);
	#cursor: string | undefined;
	/** Repos whose last pull failed (their server was down, say), to try again next time. */
	#retry = new Set<string>();
	#version = $state(0);
	/** Whether the presence records read first, on opening, have come (or been waited for long enough). */
	#glanced = $state(false);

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
	/** What this member says they are up to, said with where they are. */
	#status: Status | null = null;
	#written: (written: Written) => void;
	/** The presence write on its way, if one is. */
	#saying: Promise<unknown> = Promise.resolve();
	/** Whether a presence write is waiting its turn: it says whatever is current when that comes. */
	#waiting = false;

	constructor(session: OAuthSession, options: SharedRoomsOptions = {}) {
		this.did = session.did;
		this.#mayShow = options.mayShow ?? (async () => true);
		this.#written = options.written ?? (() => {});
		this.#sight = options.sight ?? (() => null);
		// The session is the agent: requests go to the member's own server, signed with their key.
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(net.simcluster.rooms.main, ROOMS_SPACE, { agent });
		document.addEventListener('visibilitychange', this.#onVisibility);
		void this.#sync();
		this.#beat = setInterval(() => this.#sayWhere(), BEAT_MS);
	}

	/** Everything in the rooms, rebuilt when a record changes or a name arrives. */
	#all = $derived.by(() => {
		void this.#version;
		return toDb(this.#recs.values(), nameOf);
	});

	/** The rooms' data as this member sees them, without whoever is hidden from them. */
	db = $derived(screen(this.#all, (did) => this.#sight(did)));

	/**
	 * Whether it is known yet who is around: once the first look at who
	 * could be has come back, or the rooms are open, or shut for good.
	 * Before that, the people in `here` are only those found so far.
	 */
	get looked(): boolean {
		return this.#glanced || this.status !== 'opening';
	}

	/** Who is around, by their presence records, but for whoever is hidden from this member. */
	here = $derived.by(() => {
		void this.#version;
		return presenceOf(this.#recs.values(), clock.now).filter(
			(here) => this.#sight(here.did) === null
		);
	});

	/**
	 * Everyone who has a record in the rooms but this member and the group:
	 * whose blocks and mutes matter here (src/lib/blocks). The same list until
	 * someone new writes, so whatever watches it isn't told of every poll.
	 */
	writers = $derived.by(() => {
		void this.#version;
		const found = new Set<string>();
		for (const rec of this.#recs.values()) {
			if (rec.repo !== this.did && rec.repo !== GROUP.did) found.add(rec.repo);
		}
		const next = [...found].sort();
		const same =
			next.length === this.#writers.length && next.every((did, i) => did === this.#writers[i]);
		if (!same) this.#writers = next;
		return this.#writers;
	});

	/** The labels the group has put on things in the rooms, that still stand (src/lib/atproto/moderation.svelte.ts). */
	labels = $derived.by(() => {
		void this.#version;
		return labelsOf(this.#recs.values(), clock.now);
	});

	/** What the group has pinned in the rooms, latest pinned first (src/lib/talk/pins.ts). */
	pins = $derived(pinsOf(this.labels));

	/**
	 * Whatever the rooms hold at a URI in the space, checked, even if the
	 * group has hidden it: for an admin or moderator to see what a label or
	 * a report is about. Null for anything not read, or that does not fit.
	 */
	peek(uri: string) {
		void this.#version;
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
		const key = keyOf(GROUP.did, LABEL, rkey);
		const before = this.#recs.get(key) ?? null;
		const rec: Rec | null = record
			? { repo: GROUP.did, collection: LABEL, rkey, value: record }
			: null;
		this.#pending.set(key, rec);
		if (rec) this.#recs.set(key, rec);
		else this.#recs.delete(key);
		this.#version++;
		try {
			await send();
			this.#schedule(300);
		} catch (e) {
			if (before) this.#recs.set(key, before);
			else this.#recs.delete(key);
			this.#version++;
			throw e;
		} finally {
			if (this.#pending.get(key) === rec) this.#pending.delete(key);
		}
	}

	/** Stop reading and writing: signed out, or no longer a member. */
	close() {
		this.#closed = true;
		clearTimeout(this.#timer);
		clearTimeout(this.#placeTimer);
		clearInterval(this.#beat);
		document.removeEventListener('visibilitychange', this.#onVisibility);
	}

	/** Ask more often while someone is in the chat or at the whiteboard. */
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
			clearTimeout(this.#timer);
		}
	};

	#schedule(ms?: number) {
		clearTimeout(this.#timer);
		if (this.#closed || document.visibilityState === 'hidden') return;
		const wait =
			ms ??
			(this.#failures
				? Math.min(BACKOFF_MS, FAST_MS * 2 ** this.#failures)
				: this.#fast
					? FAST_MS
					: SLOW_MS);
		this.#timer = setTimeout(() => void this.#sync(), wait);
	}

	/** Ask which repos changed since last time, and pull those. */
	async #sync() {
		if (this.#running || this.#closed) return;
		this.#running = true;
		try {
			const dirty = new Set<string>(this.#retry);
			/** When each repo listed was last written. */
			const lately = new Map<string, number>();
			let top = this.#cursor;
			for await (const writer of this.#space.writers(
				this.#cursor ? { cursor: this.#cursor } : {}
			)) {
				if (!top || writer.spaceRev > top) top = writer.spaceRev;
				if (writer.$type === 'com.atproto.space.defs#repoRemoved') {
					this.#replace(writer.repo, []);
					this.#heads.delete(writer.repo);
					this.#retry.delete(writer.repo);
					dirty.delete(writer.repo);
					lately.delete(writer.repo);
				} else {
					lately.set(writer.repo, writtenAt(writer));
					if (this.#heads.get(writer.repo)?.rev !== writer.repoRev) dirty.add(writer.repo);
				}
			}
			// The repos written to last go first: whoever is around now is among them.
			const now = Date.now();
			const order = [...dirty].sort((a, b) => (lately.get(b) ?? now) - (lately.get(a) ?? now));
			// Before any repo is pulled whole for the first time, where its member is, if they could be around.
			const glance = this.#glance(
				order.filter(
					(repo) =>
						repo !== this.did &&
						!this.#heads.has(repo) &&
						now - (lately.get(repo) ?? now) <= LATELY_MS
				)
			);
			// One member's server being down holds up nobody else's lines.
			await lanes(order, (repo) =>
				this.#pull(repo).then(
					() => void this.#retry.delete(repo),
					(e) => {
						console.warn('Rooms pull', repo, e);
						this.#retry.add(repo);
					}
				)
			);
			await glance;
			this.#cursor = top;
			if (this.#closed) return;
			if (this.status !== 'live') {
				this.status = 'live';
				this.#sayWhere();
			}
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.#closed) return;
			console.warn('Rooms', e);
			const { error, status } = codeOf(e);
			if (error === 'SpaceNotFound' || error === 'SpaceDeleted') {
				this.status = 'missing';
				this.close();
				return;
			}
			if (notAllowed(error)) {
				// The space is there, but the person's roles do not let them read it.
				this.status = 'missing';
				this.close();
				return;
			}
			if (error === 'AppNotAuthorized' || missingScope(error) || status === 403) {
				this.status = 'denied';
				this.error =
					error === 'AppNotAuthorized'
						? 'The group’s rooms space does not let this site in.'
						: 'Your sign-in does not allow the rooms yet. Sign in again to grant it.';
				this.close();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') this.status = 'error';
			this.error = 'The rooms could not be read just now. Trying again.';
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	/**
	 * Read just the record that says where each of these repos' members is:
	 * a small read, where pulling a repo whole can take a while. A repo
	 * pulled whole in the meantime has the last word. Once these have come,
	 * or GLANCE_MS has gone by, it is known who is around (`looked`).
	 */
	async #glance(repos: string[]) {
		const enough = this.#glanced ? undefined : setTimeout(() => (this.#glanced = true), GLANCE_MS);
		await lanes(
			repos,
			async (repo) => {
				try {
					const { body } = await this.#space.getRecord(COLLECTIONS.presence, 'self', {
						repo: repo as `did:${string}:${string}`
					});
					if (this.#closed || this.#heads.has(repo)) return;
					const rec: Rec = {
						repo,
						collection: COLLECTIONS.presence,
						rkey: 'self',
						value: body.value
					};
					this.#recs.set(keyOf(repo, COLLECTIONS.presence, 'self'), rec);
					this.#version++;
				} catch {
					// Nothing there (they hide where they are), or their server did not answer: the pull will tell.
				}
			},
			GLANCES
		);
		clearTimeout(enough);
		this.#glanced = true;
	}

	/** Bring one repo up to date: what changed since last time, or all of it. */
	async #pull(repo: string) {
		const lookup = (collection: string, rkey: string) =>
			this.#cids.get(keyOf(repo, collection, rkey)) ?? null;
		const head = this.#heads.get(repo);
		const pulled = await this.#space.pullRepo(
			head
				? { repo: repo as `did:${string}:${string}`, head, lookup }
				: { repo: repo as `did:${string}:${string}`, lookup }
		);
		if (pulled.type === 'changes') {
			for (const { collection, rkey, cid, record } of pulled.changes) {
				const key = keyOf(repo, collection, rkey);
				if (cid && record) {
					this.#recs.set(key, { repo, collection, rkey, value: record });
					this.#cids.set(key, cid);
				} else {
					this.#recs.delete(key);
					this.#cids.delete(key);
				}
			}
			this.#heads.set(repo, pulled.head);
		} else if (pulled.type === 'snapshot') {
			this.#replace(
				repo,
				pulled.records.map(({ collection, rkey, record, cid }) => ({
					rec: { repo, collection, rkey, value: record },
					cid
				}))
			);
			this.#heads.set(repo, pulled.head);
		} else {
			// Its server no longer has the repo.
			this.#replace(repo, []);
			this.#heads.delete(repo);
		}
		this.#reapply();
		this.#version++;
	}

	/** Swap all of one repo's records for these. */
	#replace(repo: string, records: { rec: Rec; cid: Cid }[]) {
		const prefix = `${repo} `;
		for (const key of [...this.#recs.keys()]) {
			if (key.startsWith(prefix)) {
				this.#recs.delete(key);
				this.#cids.delete(key);
			}
		}
		for (const { rec, cid } of records) {
			const key = keyOf(repo, rec.collection, rec.rkey);
			this.#recs.set(key, rec);
			this.#cids.set(key, cid);
		}
		this.#version++;
	}

	/** Lay the member's unconfirmed writes back over what was read, so nothing flickers out. */
	#reapply() {
		for (const [key, rec] of this.#pending) {
			if (rec) this.#recs.set(key, rec);
			else this.#recs.delete(key);
		}
	}

	/* ── Writing, as the signed-in member ── */

	/**
	 * Show a write at once and send it. `replace` writes under a fixed key
	 * (an answer, presence); otherwise a new record is made under its TID.
	 */
	async #send(write: Write | null, replace = false, quiet = false): Promise<boolean> {
		const space = this.#space;
		if (!write) return false;
		const key = keyOf(this.did, write.collection, write.rkey);
		const before = this.#recs.get(key) ?? null;
		const rec: Rec = {
			repo: this.did,
			collection: write.collection,
			rkey: write.rkey,
			value: write.record
		};
		const id = `${this.did}/${write.rkey}`;
		this.#pending.set(key, rec);
		this.#recs.set(key, rec);
		this.#unsaved.set(id, (this.#unsaved.get(id) ?? 0) + 1);
		this.#settled++;
		this.#version++;
		try {
			const record = write.record as AnyRecord;
			if (replace) await space.putRecord(record, write.rkey);
			else await space.createRecord(record, write.rkey);
			this.#schedule(300);
			return true;
		} catch (e) {
			console.warn('Rooms write', e);
			if (before) this.#recs.set(key, before);
			else this.#recs.delete(key);
			this.#version++;
			if (!quiet) this.error = this.#sayWhy(e);
			// The words of a line of chat are not lost with it, nor the line it replied to.
			const { text, channel, parent } = write.record as {
				text?: unknown;
				channel?: unknown;
				parent?: unknown;
			};
			if (write.collection === COLLECTIONS.message && typeof text === 'string') {
				const to = typeof parent === 'string' ? parseUri(parent) : null;
				this.refused = {
					id,
					text,
					channel: channelOf(channel) ?? MAIN,
					parent: to ? idOf(to.repo, to.rkey) : null
				};
			}
			return false;
		} finally {
			if (this.#pending.get(key) === rec) this.#pending.delete(key);
			const left = (this.#unsaved.get(id) ?? 1) - 1;
			if (left > 0) this.#unsaved.set(id, left);
			else this.#unsaved.delete(id);
			this.#settled++;
		}
	}

	/** Whether something this member wrote (`repo/rkey`) is still on its way to their server. */
	sending(id: string): boolean {
		void this.#settled;
		return this.#unsaved.has(id);
	}

	/** Take the refused line of chat, once: its words, or null when there is none. */
	takeRefused(): string | null {
		const text = this.refused?.text ?? null;
		this.refused = null;
		return text;
	}

	async #remove(collection: string, rkey: string, quiet = false): Promise<boolean> {
		const space = this.#space;
		const key = keyOf(this.did, collection, rkey);
		const before = this.#recs.get(key) ?? null;
		this.#pending.set(key, null);
		this.#recs.delete(key);
		this.#version++;
		try {
			await space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.#schedule(300);
			return true;
		} catch (e) {
			console.warn('Rooms delete', e);
			if (before) this.#recs.set(key, before);
			this.#version++;
			if (!quiet) this.error = this.#sayWhy(e);
			return false;
		} finally {
			if (this.#pending.get(key) === null) this.#pending.delete(key);
		}
	}

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401)
			return 'Your sign-in does not allow writing here yet. Sign out and in again to grant it.';
		if (notAllowed(error) || status === 403) return 'The group does not let you write here.';
		return 'That did not save. Try again in a moment.';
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

	/** A line of chat, in a room's channel: a reply to the line with id `parent`, if one is named. */
	say(text: string, channel: ChannelId = MAIN, parent: string | null = null) {
		return this.#fire(make.message(text, Date.now(), channel, parent), false, (id) => ({
			kind: 'message',
			id,
			text,
			channel,
			parent
		}));
	}

	startThread(title: string, body: string) {
		return this.#fire(make.thread(title, body), false, (id) => ({
			kind: 'thread',
			id,
			title,
			body
		}));
	}

	/** A reply in a thread: to the thread, or to the reply in it with id `parent`. */
	reply(thread: string, body: string, parent: string | null = null) {
		return this.#fire(make.reply(thread, body, Date.now(), parent), false, (id) => ({
			kind: 'reply',
			id,
			thread,
			parent,
			body
		}));
	}

	/** Add an experiment, with the member's own upvote on it once it is saved. */
	addExperiment(title: string, about: string, url: string) {
		const write = make.experiment(title, about, url);
		if (!write) return null;
		const id = `${this.did}/${write.rkey}`;
		void this.#send(write).then((ok) => ok && this.#send(make.vote(id)));
		return id;
	}

	toggleVote(experiment: string) {
		const subject = uriOfId(COLLECTIONS.experiment, experiment);
		if (!subject) return;
		const held = voteKey(this.#recs.values(), this.did, subject);
		if (held) void this.#remove(COLLECTIONS.vote, held);
		else this.#fire(make.vote(experiment));
	}

	/**
	 * Put a reaction on a chat line, a thread, a reply or an icebreaker
	 * answer, or take it off if this member has it on already. `emoji` is
	 * expected one (toEmoji).
	 */
	react(on: ReactionOn, id: string, emoji: string) {
		const subject = uriOfId(COLLECTIONS[on], id);
		if (!subject) return;
		const held = reactionKeys(this.#recs.values(), this.did, subject, emoji);
		if (held.length) for (const rkey of held) void this.#remove(COLLECTIONS.vote, rkey);
		else this.#fire(make.reaction(on, id, emoji));
	}

	addScore(game: GameId, value: number, mode?: TypingMode) {
		return this.#fire(make.score(game, value, Date.now(), mode));
	}

	answer(prompt: string, text: string) {
		return this.#fire(make.answer(prompt, text), true);
	}

	/** A reply to an icebreaker answer, or to a reply under it (`parent`). */
	replyToAnswer(answer: string, body: string, parent: string | null = null) {
		return this.#fire(make.answerReply(answer, body, Date.now(), parent));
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
		return this.#fire(make.poll(question, options, results, closes, Date.now(), method));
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
	 * Vote in a poll: over this member's ballot there if they have one, so
	 * changing a vote keeps one record. Always written whole (put, not
	 * create), so a change made before the first vote has saved cannot fail
	 * for finding the record already there.
	 */
	vote(poll: string, picks: readonly number[]) {
		const uri = uriOfId(COLLECTIONS.poll, poll);
		if (!uri) return null;
		const held = ballotKeys(this.#recs.values(), this.did, uri).at(-1);
		return this.#fire(make.ballot(poll, picks, Date.now(), held), true);
	}

	/** Take back this member's vote in a poll: every ballot of theirs in it. */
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

	/** Put strokes on the whiteboard, as one record. */
	draw(strokes: readonly Stroke[]) {
		return this.#fire(make.drawing(strokes));
	}

	/**
	 * Take back this member's last stroke: out of the record it is in, or
	 * the record with it when it was the only one there. Their records are
	 * keyed by when this site made them, so the last key is the last drawn.
	 * False when they have drawn nothing.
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
		return this.#fire(make.note(text, x, y, color));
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

	/** Let go of the last message. */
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
	 * What this member says they are up to (src/lib/data/status.ts), or null
	 * for nothing: it goes with where they are, so a change is said at once,
	 * if where they are is being said at all.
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
		// One already waiting will say whatever is current by then.
		if (this.#waiting) return;
		this.#waiting = true;
		// One after another, so that what was said last is what lands last.
		this.#saying = this.#saying
			.catch(() => undefined)
			.then(async () => {
				// Not knowing whether it may is the same as may not.
				const may = await this.#mayShow().catch(() => false);
				this.#waiting = false;
				// Hidden while that was being asked, or since: say nothing.
				if (!may || !this.#shown || this.#closed) return;
				// Presence is best effort: a failed beat is not worth a message.
				return this.#send(make.presence(this.#place, Date.now(), this.#status), true, true);
			});
	}

	/**
	 * Take back what this member said about where they are, once anything on
	 * its way has landed (so the deletion cannot arrive before it). Nothing
	 * is sent when there is nothing to take back.
	 */
	async #unsay() {
		await this.#saying.catch(() => undefined);
		if (this.#closed || this.#shown !== false) return;
		if (!this.#recs.has(keyOf(this.did, COLLECTIONS.presence, 'self'))) return;
		await this.#remove(COLLECTIONS.presence, 'self', true);
	}
}
