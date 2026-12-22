/**
 * What this browser keeps of the group's spaces between visits, so that a
 * member coming back sees the rooms at once and only what has changed since
 * is fetched (./copy.ts keeps the records here; the blocks, in
 * src/lib/blocks, and the names and faces, in ./known.svelte.ts, are kept
 * beside them).
 *
 * All of it is for members only, so it lasts no longer than the sign-in
 * that read it. It is one person's at a time: whose is written in
 * localStorage (MARK), and nothing is read or written for anyone else.
 * Signing out, a sign-in running out, and the group saying they are no
 * longer a member each clear it. If the tab goes before the clearing is
 * done, MARK still says it is owed, and the next visit does it. Another tab
 * open as they sign out finds the mark gone, and writes nothing more.
 *
 * The credential a member reads a space with is never kept, only what was
 * read. It is kept in IndexedDB; where that can't be used (some private
 * windows), or localStorage can't, nothing is kept and nothing fails.
 */

const DB = 'simcluster-saved';
/** A repo in a space, as last pulled: one row each. */
const REPOS = 'repos';
/** Everything else, by name. */
const THINGS = 'things';
/** Whose copy this is: their DID, or OWED while there is one to clear. */
const MARK = 'simcluster:saved';
const OWED = 'clear';

/** A copy nobody has come back to for this long is started again, not shown. */
export const TOO_OLD_MS = 30 * 24 * 60 * 60_000;

/** One member's repo in a space: how far it was pulled, and its records, as text (./copy.ts). */
export type SavedRepo = { repo: string; rev: string; state: Uint8Array; records: string };

type RepoRow = SavedRepo & { key: string; space: string };
type ThingRow = { key: string; at: number; value: unknown };

function mark(): string | null {
	try {
		return localStorage.getItem(MARK);
	} catch {
		return null;
	}
}

function setMark(to: string | null) {
	try {
		if (to === null) localStorage.removeItem(MARK);
		else localStorage.setItem(MARK, to);
	} catch {
		// Then `mark` reads null, and nothing is kept.
	}
}

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
	opening ??= new Promise((done) => {
		try {
			const request = indexedDB.open(DB, 1);
			request.onupgradeneeded = () => {
				request.result.createObjectStore(REPOS, { keyPath: 'key' }).createIndex('space', 'space');
				request.result.createObjectStore(THINGS, { keyPath: 'key' });
			};
			request.onsuccess = () => {
				// A later version of the site, open in another tab, may want to lay it out afresh.
				request.result.onversionchange = () => request.result.close();
				done(request.result);
			};
			request.onerror = () => done(null);
			request.onblocked = () => done(null);
		} catch {
			done(null);
		}
	});
	return opening;
}

/**
 * Do something to what is kept, all of it or none. `whose` is who it is
 * for: looked at last thing before it is done, since they may have signed
 * out, here or in another tab, since it was asked for. Null for clearing.
 * What comes back is null if it was not done.
 */
async function run<T>(
	mode: IDBTransactionMode,
	whose: string | null,
	work: (repos: IDBObjectStore, things: IDBObjectStore) => IDBRequest<T> | void
): Promise<{ value: T | undefined } | null> {
	const db = await open();
	if (!db || (whose !== null && mark() !== whose)) return null;
	const done = await new Promise<{ value: T | undefined } | null>((done) => {
		try {
			const tx = db.transaction([REPOS, THINGS], mode);
			const request = work(tx.objectStore(REPOS), tx.objectStore(THINGS));
			tx.oncomplete = () => done({ value: request ? request.result : undefined });
			tx.onerror = tx.onabort = () => done(null);
		} catch {
			done(null);
		}
	});
	// They signed out in another tab in that very moment: what was just written goes too.
	if (whose !== null && mode === 'readwrite' && mark() !== whose) {
		const now = mark();
		void clear(now === OWED ? null : now);
	}
	return done;
}

let clearings = 0;

/**
 * Clear everything kept, and then mark it as this person's (`then`), or as
 * nobody's. The mark says it is owed until it has been done, and goes on
 * saying so if it couldn't be.
 */
async function clear(then: string | null) {
	const mine = ++clearings;
	setMark(OWED);
	const done = await run('readwrite', null, (repos, things) => {
		repos.clear();
		things.clear();
	});
	// Someone else may have signed in, or out, meanwhile: then it is for that one to say whose it is.
	if (done && mine === clearings && mark() === OWED) setMark(then);
}

/**
 * Someone is signed in: what is kept is theirs from here on. Anything here
 * already goes first unless it is known to be theirs.
 */
export function keepFor(did: string) {
	if (mark() !== did) void clear(did);
}

/** Clear what is kept, if anything is: they signed out, or are no longer a member. */
export function forgetSaved() {
	if (mark() !== null) void clear(null);
}

/** As the site opens: clear what is kept unless it belongs to whoever this browser has signed in. */
export function tidySaved(did: string | null) {
	const whose = mark();
	if (whose !== null && whose !== did) void clear(null);
}

/** Clear what is kept for a member the group no longer has, but go on keeping for them if they join again. */
export function emptySaved(did: string) {
	if (mark() === did) void clear(did);
}

const thingKey = (space: string) => `space ${space}`;

/**
 * The repos of a space as last kept for this person, and whether that is
 * all there were (`whole`); none if they were kept too long ago to show.
 */
export async function readRepos(
	did: string,
	space: string,
	now = Date.now()
): Promise<{ repos: SavedRepo[]; whole: boolean }> {
	const nothing = { repos: [], whole: false };
	if (mark() !== did) return nothing;
	const row = (
		await run<ThingRow | undefined>('readonly', did, (_, things) => things.get(thingKey(space)))
	)?.value;
	if (!row) return nothing;
	if (!(now - row.at < TOO_OLD_MS)) {
		await dropSpace(did, space);
		return nothing;
	}
	const rows = (
		await run<RepoRow[]>('readonly', did, (repos) => repos.index('space').getAll(space))
	)?.value;
	return { repos: rows ?? [], whole: !!rows && row.value === true };
}

/**
 * Keep these repos of a space, and drop those that are gone from it.
 * `whole` once every one has been read. Whether it could be done.
 */
export async function writeRepos(
	did: string,
	space: string,
	{ put, gone, whole }: { put: SavedRepo[]; gone: string[]; whole: boolean },
	now = Date.now()
): Promise<boolean> {
	const keyOf = (repo: string) => `${space} ${repo}`;
	const done = await run('readwrite', did, (repos, things) => {
		for (const row of put) repos.put({ ...row, space, key: keyOf(row.repo) } satisfies RepoRow);
		for (const repo of gone) repos.delete(keyOf(repo));
		things.put({ key: thingKey(space), at: now, value: whole } satisfies ThingRow);
	});
	return done !== null;
}

/** Drop everything kept of a space: it is gone, or this person may not read it any more. */
export async function dropSpace(did: string, space: string) {
	await run('readwrite', did, (repos, things) => {
		const rows = repos.index('space').openKeyCursor(space);
		rows.onsuccess = () => {
			if (!rows.result) return;
			repos.delete(rows.result.primaryKey);
			rows.result.continue();
		};
		things.delete(thingKey(space));
	});
}

/** Something else kept for this person, by its name, as it was put there; null if it is not, or is too old. */
export async function readThing(
	did: string,
	name: string,
	now = Date.now()
): Promise<unknown | null> {
	if (mark() !== did) return null;
	const row = (await run<ThingRow | undefined>('readonly', did, (_, things) => things.get(name)))
		?.value;
	return row && now - row.at < TOO_OLD_MS ? row.value : null;
}

export async function writeThing(did: string, name: string, value: unknown, now = Date.now()) {
	await run('readwrite', did, (_, things) => {
		things.put({ key: name, at: now, value } satisfies ThingRow);
	});
}
