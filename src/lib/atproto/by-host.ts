/**
 * One of the group's spaces, read from the group's host alone, for a member
 * whose own server keeps no spaces (./spaceless.svelte.ts).
 *
 * The usual way to read a space begins at the member's own server: it signs
 * the token the group's host swaps for a credential, and with that every
 * member's server is read (./copy.ts). A server that keeps no spaces signs
 * no such token, so there is no credential, and no other member's server
 * will answer. But it does sign service auth, as every atproto server does,
 * and the group's host lists what is in a space to any member who asks with
 * that (./whole.ts). Whether they may read is the host's to say on every
 * call, by the roles the group gave them, as it is for everyone.
 *
 * This has the shape of the space library's reader as ./copy.ts uses it, so
 * the rooms above it are the same either way. It keeps every record the host
 * has listed, and works out for itself which repos have changed.
 *
 * - The host lists newest first, and a record that is changed goes back to
 *   the top. So what is new is on the first page, down to the first record
 *   that was here already: one small request.
 * - A record that is deleted is only missing. So all of it is read again
 *   every WHOLE_EVERY_MS, and until then something deleted still shows.
 *
 * What the host says can't be checked against anything its writer's server
 * vouches for, so none of it is kept in the browser: it is read again each
 * visit.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { isCidForBytes, parseCid } from '@atproto/lex-data';
import { keyOf } from './addresses.ts';
import { GROUP, HOST_BLOB_METHOD, LABEL, WHOLE_METHOD } from './config.ts';
import type { Copied } from './copy.ts';
import { asPerson, blobAsPerson } from './host.ts';
import { tid } from './tid.ts';
import { listedRecord, readWhole, type Answer } from './whole.ts';
import { XrpcError } from './xrpc.ts';

/** How often all of it is read again, to find what has been deleted. */
export const WHOLE_EVERY_MS = 2 * 60_000;
/** How many records are asked for at a time when looking for what is new: usually there are none, or a few. */
const NEW_PAGE = 20;

type Asked = { cursor?: string; signal?: AbortSignal };

/** A repo in the space, or one that has nothing in it any more, as the space library's list of writers has them. */
export type Heard = {
	$type: 'com.atproto.space.defs#repoWrite' | 'com.atproto.space.defs#repoRemoved';
	repo: string;
	repoRev: string;
	spaceRev: string;
};

/**
 * What the host says is in one repo, and when, by `performance.now()`, it was
 * last asked for all of the space, since only that shows what has gone. There
 * is no commit to go with it, so it can't be read on from.
 */
export type Said = { type: 'said'; records: Copied[]; asked: number };

export class HostSpace {
	#session: OAuthSession;
	#space: string;
	#collections: readonly string[];
	/** The kinds of record that are kept: the ones asked for, and the group's labels. */
	#kinds: ReadonlySet<string>;
	/** Everything the host has listed, by whose it is and then by `keyOf`. */
	#repos = new Map<string, Map<string, Copied>>();
	/** When each repo was last found changed, as a revision made here. */
	#revs = new Map<string, string>();
	#wholeAt = 0;
	/** When the last whole reading was asked for, by `performance.now()`. */
	#asked = 0;
	/** The repos found changed since, which the next whole reading lists again, for it has the last word on them. */
	#since = new Set<string>();
	/** What was at the top of the host's list last time, of whatever kind: there is nothing new below it. */
	#top: string | null = null;

	constructor(session: OAuthSession, space: string, collections: readonly string[]) {
		this.#session = session;
		this.#space = space;
		this.#collections = collections;
		this.#kinds = new Set([...collections, LABEL]);
	}

	/**
	 * Ask the host what there is, and list the repos that have changed since
	 * `cursor`, or every one without it. A change is listed by when it was
	 * found and not by this call having found it, so one that nobody was
	 * told of, because the round was stopped, is listed the next time.
	 */
	async *writers({ cursor, signal }: Asked = {}): AsyncGenerator<Heard> {
		const now = Date.now();
		if (cursor === undefined || now - this.#wholeAt >= WHOLE_EVERY_MS) {
			await this.#readAll(signal);
			this.#wholeAt = now;
		} else {
			await this.#readNew(signal);
		}
		const changed = [...this.#revs].filter(([, rev]) => cursor === undefined || rev > cursor);
		for (const [repo, rev] of changed.sort(([, a], [, b]) => (a < b ? -1 : 1))) {
			const kind = this.#repos.has(repo) ? 'repoWrite' : 'repoRemoved';
			yield { $type: `com.atproto.space.defs#${kind}`, repo, repoRev: rev, spaceRev: rev };
		}
	}

	/** One repo, as the host last listed it: nothing more is asked. */
	async pullRepo({ repo }: { repo: string }): Promise<Said> {
		const records = [...(this.#repos.get(repo)?.values() ?? [])];
		return { type: 'said', records, asked: this.#asked };
	}

	/** One record, as the host last listed it. */
	async getRecord(collection: string, rkey: string, { repo }: { repo: string }) {
		const rec = this.#repos.get(repo)?.get(keyOf(repo, collection, rkey));
		if (!rec) throw new XrpcError(WHOLE_METHOD, 400, 'RecordNotFound', 'No such record');
		return { body: { cid: rec.cid, value: rec.value } };
	}

	/** A picture in the space, which the host fetches from its writer's server, checked against its CID. */
	async getBlob({ repo, cid }: { repo: string; cid: string }) {
		const { bytes, type } = await blobAsPerson(this.#session, HOST_BLOB_METHOD, {
			group: GROUP.did,
			space: this.#space,
			repo,
			cid
		});
		if (!(await isCidForBytes(parseCid(cid), bytes))) {
			throw new Error(`Blob ${cid} is not what was asked for`);
		}
		return { body: bytes, encoding: type };
	}

	/** Read all of it, and find what is new, what has changed and what has gone. */
	async #readAll(signal = new AbortController().signal) {
		const asked = performance.now();
		const list = await readWhole(this.#session, this.#space, this.#collections, signal).catch(said);
		if (!list) {
			throw new XrpcError(WHOLE_METHOD, 403, 'ScopeMissing', 'This sign-in may not ask the host');
		}
		const repos = new Map<string, Map<string, Copied>>();
		for (const rec of list) put(repos, rec);
		const before = this.#repos;
		this.#repos = repos;
		this.#asked = asked;
		for (const repo of new Set([...before.keys(), ...repos.keys()])) {
			if (this.#since.has(repo) || !same(before.get(repo), repos.get(repo))) {
				this.#revs.set(repo, tid());
			}
		}
		this.#since.clear();
	}

	/** Read from the top of the host's list down to the first record that was here already. */
	async #readNew(signal?: AbortSignal) {
		const fresh: Copied[] = [];
		const last = this.#top;
		let top: string | null = null;
		let cursor: string | undefined;
		reading: do {
			signal?.throwIfAborted();
			const answer: Answer = await asPerson<Answer>(this.#session, WHOLE_METHOD, {
				query: { group: GROUP.did, space: this.#space, limit: NEW_PAGE, cursor },
				signal
			}).catch(said);
			for (const raw of answer.records ?? []) {
				const at = `${raw?.uri} ${raw?.cid}`;
				if (at === last) break reading;
				top ??= at;
				const rec = listedRecord(raw, this.#space);
				if (!rec || !this.#kinds.has(rec.collection)) continue;
				const key = keyOf(rec.repo, rec.collection, rec.rkey);
				if (this.#repos.get(rec.repo)?.get(key)?.cid === rec.cid) break reading;
				fresh.push(rec);
			}
			// A cursor that does not move would have it ask for ever.
			cursor = answer.cursor === cursor ? undefined : answer.cursor;
		} while (cursor);
		this.#top = top ?? last;
		for (const rec of fresh) put(this.#repos, rec);
		for (const repo of new Set(fresh.map((rec) => rec.repo))) {
			this.#revs.set(repo, tid());
			this.#since.add(repo);
		}
	}
}

function put(repos: Map<string, Map<string, Copied>>, rec: Copied) {
	const held = repos.get(rec.repo) ?? new Map<string, Copied>();
	held.set(keyOf(rec.repo, rec.collection, rec.rkey), rec);
	repos.set(rec.repo, held);
}

/** Whether a repo holds the same records it did, by their CIDs. */
function same(a: Map<string, Copied> | undefined, b: Map<string, Copied> | undefined): boolean {
	if (!a || !b || a.size !== b.size) return a === b;
	return [...a].every(([key, { cid }]) => b.get(key)?.cid === cid);
}

/** The host's own name for a space it does not have, as the space library's name for it, which the rooms know. */
function said(e: unknown): never {
	if (e instanceof XrpcError && e.error === 'NotFound') {
		throw new XrpcError(e.nsid, e.status, 'SpaceNotFound', e.message);
	}
	throw e;
}
