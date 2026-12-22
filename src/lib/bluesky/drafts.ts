/**
 * Drafts, kept in this browser for each account until they are posted or
 * discarded, so that closing the composer, reloading, or going to the
 * person's server to allow posting loses nothing. They are kept in
 * IndexedDB rather than localStorage because they can hold pictures.
 *
 * Each draft has a slot: a new post or thread, a reply to one post, a quote
 * of one post, or an edit of one post. Past MAX_DRAFTS for an account, the
 * one written longest ago is dropped. A draft that may have gone out already
 * keeps the record keys it was sent under (sending.ts).
 *
 * Where IndexedDB can't be used (some private windows), nothing is kept
 * past the page, and nothing fails.
 */

import { editChanges, type Opened } from './edit.ts';

const DB = 'simcluster-drafts';
const STORE = 'drafts';
const MAX_DRAFTS = 20;

export type StoredPicture = {
	/** Null for a picture already posted, in an edit: only its description is kept. */
	blob: Blob | null;
	alt: string;
	width: number;
	height: number;
};

export type StoredPost = {
	text: string;
	pictures: StoredPicture[];
	labels: string[];
	/** Links whose card or embed was taken away. */
	dismissed: string[];
};

export type StoredDraft = {
	posts: StoredPost[];
	lang: string | null;
	/** False when the post being quoted was taken off. */
	quoting: boolean;
	/** The keys it was last sent under, when it may have landed. Left out until then, as in older drafts. */
	rkeys?: string[];
};

type Row = StoredDraft & { key: string; did: string; slot: string; at: number };

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
	opening ??= new Promise((done) => {
		try {
			const request = indexedDB.open(DB, 1);
			request.onupgradeneeded = () => {
				const store = request.result.createObjectStore(STORE, { keyPath: 'key' });
				store.createIndex('did', 'did');
			};
			request.onsuccess = () => done(request.result);
			request.onerror = () => done(null);
			request.onblocked = () => done(null);
		} catch {
			done(null);
		}
	});
	return opening;
}

function run<T>(
	mode: IDBTransactionMode,
	work: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | null> {
	return open().then(
		(db) =>
			new Promise((done) => {
				if (!db) return done(null);
				try {
					const tx = db.transaction(STORE, mode);
					const request = work(tx.objectStore(STORE));
					tx.oncomplete = () => done(request ? request.result : null);
					tx.onerror = tx.onabort = () => done(null);
				} catch {
					done(null);
				}
			})
	);
}

const keyOf = (did: string, slot: string) => `${did} ${slot}`;

/**
 * Whether there is anything in a draft worth keeping: words or pictures, or
 * keys that may have posts under them. An edit needs to say something the
 * post it was opened from, `opened`, doesn't.
 */
export function worthKeeping(draft: StoredDraft, opened: Opened | null = null): boolean {
	if (opened && !(draft.posts[0] && editChanges(opened, draft.posts[0]))) return false;
	return (
		!!draft.rkeys?.length ||
		draft.posts.some((post) => post.text.trim() || post.pictures.some((p) => p.blob))
	);
}

export async function readDraft(did: string, slot: string): Promise<StoredDraft | null> {
	const row = await run<Row | undefined>('readonly', (store) => store.get(keyOf(did, slot)));
	if (!row || !Array.isArray(row.posts)) return null;
	const draft: StoredDraft = {
		posts: row.posts,
		lang: row.lang ?? null,
		quoting: row.quoting !== false
	};
	if (Array.isArray(row.rkeys)) draft.rkeys = row.rkeys;
	return draft;
}

/** Keep a draft in its slot, or empty the slot when there is nothing in it worth keeping. */
export async function keepDraft(
	did: string,
	slot: string,
	draft: StoredDraft,
	opened: Opened | null = null
) {
	if (!worthKeeping(draft, opened)) return dropDraft(did, slot);
	const row: Row = { ...draft, key: keyOf(did, slot), did, slot, at: Date.now() };
	await run('readwrite', (store) => store.put(row));
	await prune(did);
}

export async function dropDraft(did: string, slot: string) {
	await run('readwrite', (store) => store.delete(keyOf(did, slot)));
}

async function prune(did: string) {
	const rows = await run<Row[]>('readonly', (store) => store.index('did').getAll(did));
	if (!rows || rows.length <= MAX_DRAFTS) return;
	const old = rows.sort((a, b) => b.at - a.at).slice(MAX_DRAFTS);
	await run('readwrite', (store) => {
		for (const row of old) store.delete(row.key);
	});
}
