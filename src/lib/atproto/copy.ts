/**
 * A copy of one of the group's spaces, kept up to date in the page and kept
 * by the browser between visits. The rooms (./rooms.svelte.ts), the redth.at
 * community, the Photos room's pool and the Rainshare board each have one.
 *
 * A space is not in one place. The group's host keeps the list of who has
 * written in it, and each member's records are in a repo of their own, on
 * their own server. So a round (`round`) asks the host who has written
 * since the last one, then pulls the repos that have moved on, those
 * written to last first: the whole repo the first time, checked against its
 * latest commit, and after that only what changed.
 *
 * Reading every member's repo whole is slow, so it is done once for each
 * device and not once for each visit: what was pulled is kept in the
 * browser (./saved.ts), and `restore` brings it back. The first round of a
 * visit always asks for the whole list of writers. That is one request, it
 * says which of the kept repos have moved on, and a repo that is not on it
 * any more goes. It can be made ahead of the round (`ask`), while what was
 * kept is still being brought back, since the host takes a few trips to
 * answer it. A kept repo that no longer adds up is pulled whole again, which
 * the library does by itself.
 *
 * No one server holds up the rest. One that fails is tried again at a later
 * round, less and less often while it goes on failing. One that has not
 * answered after PATIENCE_MS is no longer waited for: the round goes on
 * without it, what it sends shows if it comes, and after PULL_MS it counts
 * as having failed. A round that most of the servers have yet to answer does
 * not make the copy whole, though: it is not kept to open the next visit on,
 * and what the host has of the space is still wanted.
 *
 * On a first visit there is nothing kept to open on, and the slowest
 * members' servers have the page waiting. So the group's host is asked at
 * the same time for what it has of the whole space (./whole.ts), and `lay`
 * lays that where nothing has been read yet, the newest first. Each repo,
 * once its own server has sent it, takes the place of what the host said of
 * it, and only what servers sent is kept. Someone whose server does not
 * answer is there as the host last read them, so it goes on being asked
 * until everyone has been read or it has said all it has.
 *
 * This knows nothing of what the records mean, and trusts none of them,
 * kept or fresh: whoever uses it checks each before it is shown.
 */

import type { SpaceClient } from '@atproto/lex-space';
import { parseCid, type LexValue } from '@atproto/lex-data';
import { lexParse, lexStringify } from '@atproto/lex-json';
import { keyOf } from './addresses.ts';
import { lanes } from './lanes.ts';
import { dropSpace, readRepos, writeRepos, type SavedRepo } from './saved.ts';
import { tidTime } from './tid.ts';

/** How long the group's host has to say who has written. */
const HOST_MS = 20_000;
/** How long a round waits for one member's server before going on without it. */
const PATIENCE_MS = 5_000;
/** How long a member's server has before it counts as having failed. */
const PULL_MS = 45_000;
/** The first wait before trying a server that has failed twice running, doubled each time, and the longest. */
const TROUBLE_MS = 30_000;
const TROUBLE_MOST_MS = 10 * 60_000;
/** How long changes are gathered before they are kept. */
const KEEP_MS = 10_000;
/** The most writers a page of the list may hold, by its lexicon: most groups fit in one. */
const WRITERS_PAGE = 1000;

/** A record in the space, as it was read: whose it is, where, and its CID. */
export type Copied = {
	repo: string;
	collection: string;
	rkey: string;
	value: unknown;
	cid: string;
};

/**
 * Takes some of what the group's host has of a space, as it comes: the
 * records, and the kinds of record it has older ones of still to come.
 */
export type Got = (records: readonly Copied[], short: ReadonlySet<string>) => void;

type Did = `did:${string}:${string}`;
type Head = NonNullable<Parameters<SpaceClient['pullRepo']>[0]['head']>;
type Space = Pick<SpaceClient, 'writers' | 'pullRepo'>;
type Writer = ReturnType<Space['writers']> extends AsyncIterable<infer T> ? T : never;

/** What is held of one repo: how far it was read, its records as its server has them, and when it was asked for them. */
type Held = { rev: string; head: Head | null; records: Map<string, Copied>; asked?: number };

/** A repo to be pulled: when it was last written, and whether some of it is here already. */
export type Listed = { repo: string; at: number; known: boolean };

export type CopyOptions = {
	/** The space's address. */
	space: string;
	did: string;
	/** What to call the space in the console. */
	name: string;
	/** Told when a repo's records in `recs` have changed. */
	changed: (repo: string) => void;
	/** Told when more of a repo (`partly`) is not to be waited for: its server failed, or it was put out of the space. */
	missed?: (repo: string) => void;
};

/** When a repo was last written, by the writer set's revisions; now, when they do not say. */
function writtenAt(writer: { repoRev: string; spaceRev: string }): number {
	const times = [tidTime(writer.repoRev), tidTime(writer.spaceRev)].filter((t) => t !== null);
	return times.length ? Math.max(...times) : Date.now();
}

export class SpaceCopy {
	/**
	 * Every record to show, by `keyOf`. Whoever uses the copy may lay what
	 * the member has just written over what was read: the copy's own account
	 * of what the servers hold is apart from this, so nothing laid here is
	 * kept, or upsets the next pull.
	 */
	readonly recs = new Map<string, Copied>();

	#space: Space;
	#options: CopyOptions;
	#held = new Map<string, Held>();
	/** Repos whose records in `recs` are the host's word for them: none has been read from its own server yet. */
	#laid = new Set<string>();
	/** Whether what the host has said of the space so far is not all it has. */
	#part = false;
	/** A repo whose server sent what the host had said, by its CIDs, which nobody has been told of yet. */
	#quiet: string | undefined;
	/** Stops asking the host for the whole space: everyone has been read from their own server. */
	#laying: AbortController | undefined;
	/** The revision the host last gave for each repo, and when it was written. */
	#heard = new Map<string, { rev: string; at: number }>();
	/** Repos being pulled now, and how to stop each. */
	#pulling = new Map<string, { stop: () => void }>();
	/** Repos whose server has been failing: how many times running, and when to try again. */
	#trouble = new Map<string, { times: number; until: number }>();
	#cursor: string | undefined;
	/** The whole list of writers, asked for ahead of the visit's first round, which takes it up. */
	#ahead: { done: Promise<Writer[]>; stop: () => void } | undefined;
	#closed = false;
	#since = performance.now();

	/** Whether a round has been gone through to its end with most of it read, this visit or before. */
	#whole = false;
	/** Whether what the browser keeps says as much. */
	#wholeKept = false;
	/** Whether the browser is keeping it: not tried again on this visit once it couldn't. */
	#keeps = true;
	/** Repos pulled or gone since the copy was last kept. */
	#unkept = new Set<string>();
	#keepTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(space: Space, options: CopyOptions) {
		this.#space = space;
		this.#options = options;
	}

	/** How far a repo has been read, or null if it has not been. */
	revOf(repo: string): string | null {
		return this.#held.get(repo)?.rev ?? null;
	}

	/**
	 * Whether a repo has been written to and nothing is here of it yet,
	 * though it may still come: its server has neither answered nor failed.
	 */
	unread(repo: string): boolean {
		return this.#late(repo) && !this.#laid.has(repo);
	}

	/**
	 * Whether there may be more of a repo to come than is here: it is
	 * `unread`, or all there is of it is some of what the host has, which has
	 * older records of the space still to send, or could not send them.
	 */
	partly(repo: string): boolean {
		return this.#late(repo) && (this.#part || !this.#laid.has(repo));
	}

	/** Whether a repo's own server has neither answered nor failed. */
	#late(repo: string): boolean {
		return this.#heard.has(repo) && !this.#held.has(repo) && !this.#trouble.has(repo);
	}

	/**
	 * A record, by its `keyOf`, as its own server last sent it, whatever has
	 * been laid over it in `recs`: null when it isn't there, undefined until
	 * its repo has been read.
	 */
	read(key: string): Copied | null | undefined {
		const held = this.#held.get(key.slice(0, key.indexOf(' ')));
		return held && (held.records.get(key) ?? null);
	}

	/** When a repo's server was asked for what it last sent, by `performance.now()`: 0 until it has been on this visit. */
	askedAt(repo: string): number {
		return this.#held.get(repo)?.asked ?? 0;
	}

	/**
	 * Bring back what this browser kept from the last visit. Whether that
	 * is the space as it was then, to be shown: a first visit that ended
	 * partway left something to go on from, but not something to look at.
	 */
	async restore(): Promise<boolean> {
		const { did, space, name } = this.#options;
		const kept = await readRepos(did, space);
		for (const saved of kept.repos) {
			if (this.#closed) return false;
			if (this.#held.has(saved.repo)) continue;
			try {
				const { repo, rev, state } = saved;
				const records = new Map<string, Copied>();
				const list = lexParse(saved.records) as unknown as Omit<Copied, 'repo'>[];
				for (const { collection, rkey, value, cid } of list) {
					records.set(keyOf(repo, collection, rkey), { repo, collection, rkey, value, cid });
				}
				this.#held.set(repo, { rev, head: { rev, state }, records });
				for (const [key, rec] of records) this.recs.set(key, rec);
			} catch (e) {
				// It is pulled whole, then, as if it had not been kept.
				console.warn(`${name}: kept copy`, saved.repo, e);
			}
		}
		this.#whole = this.#wholeKept = kept.whole;
		return kept.whole && this.#held.size > 0;
	}

	/**
	 * Ask the host who has written before the visit's first round does, which
	 * takes up the answer: the host can be asked while `restore` is still at
	 * work, and while the page draws what it brought back. Whether it fails is
	 * for that round to find out.
	 */
	ask() {
		if (this.#closed || this.#ahead || this.#cursor !== undefined) return;
		this.#ahead = this.#writersSince(undefined);
		this.#ahead.done.catch(() => {});
	}

	/**
	 * Lay what the host says is in the space where nothing has been read
	 * yet. `read` asks for it and hands it over as it comes, the newest
	 * first; `laid` hears each time there is more to show, and which kinds
	 * still have older records to come.
	 */
	async lay(
		read: (signal: AbortSignal, got: Got) => Promise<void>,
		laid: (short: ReadonlySet<string>) => void
	): Promise<void> {
		if (this.#closed || this.#whole) return;
		const laying = (this.#laying = new AbortController());
		let said = 0;
		let any = false;
		try {
			await read(laying.signal, (list, short) => {
				if (laying.signal.aborted) return;
				this.#part = short.size > 0;
				for (const rec of list) {
					// Read already, or put out of the space since: the list of writers has been read by the time any repo has.
					if (this.#held.has(rec.repo) || (this.#cursor && !this.#heard.has(rec.repo))) continue;
					this.recs.set(keyOf(rec.repo, rec.collection, rec.rkey), rec);
					this.#laid.add(rec.repo);
					any = true;
				}
				if (!said && list.length) this.#time(`newest ${list.length} records from the group’s host`);
				said += list.length;
				if (any) laid(short);
			});
			if (said && !laying.signal.aborted) this.#time(`all ${said} records from the group’s host`);
		} catch (e) {
			if (laying.signal.aborted) return;
			console.warn(`${this.#options.name}: from the host`, e);
			// What has come stays, but nothing more is worth asking for.
			laying.abort();
		}
	}

	/** Say in the console how long a first visit took to get here, so the two ways of reading can be compared. */
	#time(what: string) {
		const ms = Math.round(performance.now() - this.#since);
		console.info(`${this.#options.name}: ${what}, after ${ms} ms`);
	}

	/**
	 * Ask who has written since last time, and pull what has moved on.
	 * `listed` hears which repos those are before any is pulled, in the
	 * order they will be, and `tried` hears of each once it has been pulled,
	 * has failed, or is no longer waited for. Throws if the host does not
	 * say who has written, or if people have and none of it could be read,
	 * so a space nobody's server answered for is not taken for an empty one.
	 */
	async round(
		hooks: { listed?: (repos: Listed[]) => void; tried?: (repo: string) => void } = {}
	): Promise<void> {
		await this.#list();
		if (this.#closed) return;
		const now = Date.now();
		const listed = [...this.#heard]
			.filter(([repo, { rev }]) => {
				const held = this.#held.get(repo);
				if (held && held.rev >= rev) return false;
				return !this.#pulling.has(repo) && (this.#trouble.get(repo)?.until ?? 0) <= now;
			})
			.map(([repo, { at }]) => ({
				repo,
				at,
				known: this.#held.has(repo) || this.#laid.has(repo)
			}))
			.sort((a, b) => b.at - a.at);
		hooks.listed?.(listed);
		await lanes(listed, async ({ repo }) => {
			if (this.#closed) return;
			await this.#patiently(this.#pull(repo));
			hooks.tried?.(repo);
			this.#keepSoon();
		});
		if (this.#closed) return;
		if (this.#heard.size && !this.#held.size) throw new Error('No member’s server could be read');
		if (this.#quiet) this.#options.changed(this.#quiet);
		this.#quiet = undefined;
		const all = [...this.#heard.keys()];
		if (!this.#whole && all.filter((repo) => this.#late(repo)).length * 2 > all.length) return;
		const read = all.filter((repo) => this.#held.has(repo)).length;
		if (this.#laying && !this.#whole) {
			this.#time(`read from ${read} of ${all.length} members’ own servers`);
		}
		this.#whole = true;
		if (read === all.length) this.#laying?.abort();
		// The first time, at once: the visit may be a short one, and the next should not have to begin again.
		if (this.#wholeKept) this.#keepSoon();
		else void this.keep();
	}

	/** Keep what has been read since it was last kept, now rather than in a while: the tab may be going. */
	async keep(): Promise<void> {
		clearTimeout(this.#keepTimer);
		this.#keepTimer = undefined;
		if (!this.#toKeep) return;
		const put: SavedRepo[] = [];
		const gone: string[] = [];
		for (const repo of this.#unkept) {
			const held = this.#held.get(repo);
			if (!held?.head) {
				gone.push(repo);
				continue;
			}
			const records = [...held.records.values()].map(({ collection, rkey, value, cid }) => ({
				collection,
				rkey,
				value,
				cid
			}));
			const { rev, state } = held.head;
			put.push({ repo, rev, state, records: lexStringify(records as unknown as LexValue) });
		}
		this.#unkept.clear();
		this.#wholeKept = this.#whole;
		const { did, space } = this.#options;
		// If it can't be kept (no room, or nowhere to), what was kept before stands, and is caught up from.
		this.#keeps = await writeRepos(did, space, { put, gone, whole: this.#whole });
	}

	/** Stop reading. What was kept stays kept. */
	close() {
		this.#closed = true;
		this.#laying?.abort();
		this.#ahead?.stop();
		clearTimeout(this.#keepTimer);
		for (const { stop } of this.#pulling.values()) stop();
	}

	/** Stop reading, and keep nothing: the space is gone, or is not this member's to read any more. */
	drop() {
		this.close();
		void dropSpace(this.#options.did, this.#options.space);
	}

	/** Ask the host who has written: everyone the first time, and after that whoever has since. */
	async #list() {
		const cursor = this.#cursor;
		const ahead = this.#ahead;
		this.#ahead = undefined;
		const writers = await (ahead ?? this.#writersSince(cursor)).done;
		if (this.#closed) return;
		const found = new Set<string>();
		let top = cursor;
		for (const writer of writers) {
			if (!top || writer.spaceRev > top) top = writer.spaceRev;
			if (writer.$type === 'com.atproto.space.defs#repoRemoved') {
				found.delete(writer.repo);
				this.#gone(writer.repo);
				continue;
			}
			found.add(writer.repo);
			// Written to again: its server is worth asking again, however it did before.
			if (this.#heard.get(writer.repo)?.rev !== writer.repoRev) this.#trouble.delete(writer.repo);
			this.#heard.set(writer.repo, { rev: writer.repoRev, at: writtenAt(writer) });
		}
		if (cursor === undefined) {
			for (const repo of [...this.#held.keys(), ...this.#laid]) {
				if (!found.has(repo)) this.#gone(repo);
			}
		}
		this.#cursor = top;
	}

	/** Everyone the host says has written since `cursor`, or everyone there is. */
	#writersSince(cursor: string | undefined) {
		return within(HOST_MS, async (signal) => {
			const all: Writer[] = [];
			const asked = { limit: WRITERS_PAGE, signal, ...(cursor ? { cursor } : {}) };
			for await (const writer of this.#space.writers(asked)) all.push(writer);
			return all;
		});
	}

	/** A repo is no longer in the space: neither are its records. */
	#gone(repo: string) {
		const unread = this.unread(repo);
		this.#heard.delete(repo);
		this.#trouble.delete(repo);
		this.#pulling.get(repo)?.stop();
		const read = this.#held.delete(repo);
		if (read) this.#unkept.add(repo);
		if (this.#laid.delete(repo) || read) this.#show(repo, []);
		else if (unread) this.#options.missed?.(repo);
	}

	/** Bring one repo up to date. It never fails: a server that does is left for a later round. */
	#pull(repo: string): Promise<void> {
		const { done, stop } = within(PULL_MS, (signal) => this.#read(repo, signal));
		this.#pulling.set(repo, { stop });
		return done
			.then(
				() => void this.#trouble.delete(repo),
				(e) => {
					if (this.#closed || !this.#heard.has(repo)) return;
					console.warn(`${this.#options.name}: pull`, repo, e);
					const partly = this.partly(repo);
					const times = (this.#trouble.get(repo)?.times ?? 0) + 1;
					const wait = times < 2 ? 0 : Math.min(TROUBLE_MOST_MS, TROUBLE_MS * 2 ** (times - 2));
					this.#trouble.set(repo, { times, until: Date.now() + wait });
					if (partly) this.#options.missed?.(repo);
				}
			)
			.finally(() => {
				if (this.#pulling.get(repo)?.stop === stop) this.#pulling.delete(repo);
			});
	}

	#patiently(pull: Promise<void>): Promise<void> {
		return new Promise((done) => {
			const timer = setTimeout(done, PATIENCE_MS);
			void pull.then(() => {
				clearTimeout(timer);
				done();
			});
		});
	}

	async #read(repo: string, signal: AbortSignal) {
		const held = this.#held.get(repo);
		const at = performance.now();
		// Whatever comes back answers for what the host had said by now, and not for anything it says meanwhile.
		const asked = this.#heard.get(repo)?.rev ?? '';
		const reached = (rev: string) => (rev > asked ? rev : asked);
		const lookup = (collection: string, rkey: string) => {
			const cid = held?.records.get(keyOf(repo, collection, rkey))?.cid;
			return cid ? parseCid(cid) : null;
		};
		const pulled = await this.#space.pullRepo({
			repo: repo as Did,
			lookup,
			signal,
			...(held?.head ? { head: held.head } : {})
		});
		// Stopped, or put out of the space, while it was on its way.
		if (this.#closed || signal.aborted || !this.#heard.has(repo)) return;
		if (pulled.type === 'changes') {
			const records = new Map(held?.records);
			for (const { collection, rkey, cid, record } of pulled.changes) {
				const key = keyOf(repo, collection, rkey);
				if (cid && record) {
					const rec = { repo, collection, rkey, value: record, cid: String(cid) };
					records.set(key, rec);
					this.recs.set(key, rec);
				} else {
					records.delete(key);
					this.recs.delete(key);
				}
			}
			this.#held.set(repo, {
				rev: reached(pulled.head.rev),
				head: pulled.head,
				records,
				asked: at
			});
			this.#unkept.add(repo);
			this.#options.changed(repo);
			return;
		}
		const list =
			pulled.type === 'snapshot'
				? pulled.records.map(({ collection, rkey, record, cid }) => ({
						repo,
						collection,
						rkey,
						value: record,
						cid: String(cid)
					}))
				: [];
		this.#held.set(repo, {
			// With no such repo on its server any more, that is all there is to it until it is written to again.
			rev: pulled.type === 'snapshot' ? reached(pulled.head.rev) : asked,
			head: pulled.type === 'snapshot' ? pulled.head : null,
			records: new Map(list.map((rec) => [keyOf(repo, rec.collection, rec.rkey), rec])),
			asked: at
		});
		this.#unkept.add(repo);
		this.#show(repo, list);
	}

	/**
	 * Swap all of one repo's records for these, and say so. Where they are
	 * what the host had said already, that is said once for all of them, at
	 * the end of the round: the host's word for a CID is not checked, so what
	 * the servers sent has to be shown in its place all the same.
	 */
	#show(repo: string, list: Copied[]) {
		const prefix = `${repo} `;
		const before: string[] = [];
		for (const key of this.recs.keys()) if (key.startsWith(prefix)) before.push(key);
		const after = list.map((rec) => [keyOf(repo, rec.collection, rec.rkey), rec] as const);
		const same =
			this.#laid.delete(repo) &&
			before.length === after.length &&
			after.every(([key, { cid }]) => this.recs.get(key)?.cid === cid);
		for (const key of before) this.recs.delete(key);
		for (const [key, rec] of after) this.recs.set(key, rec);
		// While only some of what the host has is here, whoever is all here is waited for no longer, and that shows.
		if (same && !this.#part) this.#quiet = repo;
		else this.#options.changed(repo);
	}

	get #toKeep(): boolean {
		if (this.#closed || !this.#keeps) return false;
		return this.#unkept.size > 0 || this.#whole !== this.#wholeKept;
	}

	#keepSoon() {
		if (!this.#toKeep) return;
		this.#keepTimer ??= setTimeout(() => void this.keep(), KEEP_MS);
	}
}

/**
 * Do something, but not for longer than this: past it, or when `stop` is
 * called, it fails even if the work ignores its signal.
 */
function within<T>(ms: number, work: (signal: AbortSignal) => Promise<T>) {
	const controller = new AbortController();
	const { signal } = controller;
	const stop = () => controller.abort(new DOMException('Took too long', 'TimeoutError'));
	const timer = setTimeout(stop, ms);
	const stopped = new Promise<never>((_, fail) =>
		signal.addEventListener('abort', () => fail(signal.reason), { once: true })
	);
	const done = Promise.race([work(signal), stopped]).finally(() => clearTimeout(timer));
	return { done, stop };
}
