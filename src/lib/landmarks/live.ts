import { asset } from '$app/paths';
import { PUBLIC_APPVIEW } from '#lib/atproto/config.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import {
	BISK_COLLECTION,
	mergeBuilds,
	toBuild,
	type BiskFile,
	type BiskRecord,
	type Build
} from './bisk.ts';
import {
	artistBook,
	hangingUri,
	hangPieces,
	threadPost,
	type MuseumFile,
	type ThreadPost
} from './museum.ts';
import type { PeopleFile } from './people.ts';
import {
	mergeCrowns,
	parseCrown,
	type Crown,
	type PostRecord,
	type TopChickenFile
} from './topChicken.ts';

/**
 * The Landmarks' data: each room's file in static/landmarks/, read once a
 * visit, and then the same file topped up with whatever its source has
 * published since it was gathered. A room shows the first as soon as it is
 * read and puts the second in its place. A top-up that fails, or takes too
 * long, leaves the file as it is.
 */

export type Live<T> = T & {
	/** Whether the top-up worked. Null while it is still on its way. */
	live: boolean | null;
};

/** A room's file as it was saved, and the one that takes its place once the top-up is over. */
export type Reading<T> = { saved: Promise<Live<T>>; topped: Promise<Live<T>> };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

async function getJson(url: string | URL): Promise<Json> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`${res.status}`);
	return res.json();
}

/** A promise kept for the visit; a failed one is forgotten, so the next ask tries again. */
function once<T>(make: () => Promise<T>): () => Promise<T> {
	let pending: Promise<T> | undefined;
	return () => {
		if (!pending) {
			pending = make();
			pending.catch(() => (pending = undefined));
		}
		return pending;
	};
}

const file = <T>(name: 'top-chicken' | 'museum' | 'bisk' | 'people') =>
	getJson(asset(`landmarks/${name}.json`)).then(
		(body) => body as T,
		(error) => {
			throw new Error(
				`The room’s data didn’t load (${error instanceof Error ? error.message : error}).`
			);
		}
	);

/** How long a top-up may take, all its requests together, so a room doesn't change long after it opened. */
const TOP_UP_MS = 8_000;

async function topUp<T>(base: T, more: (base: T) => Promise<T>): Promise<Live<T>> {
	try {
		const slow = new Promise<never>((_, no) =>
			setTimeout(() => no(new Error('The top-up took too long')), TOP_UP_MS)
		);
		return { ...(await Promise.race([more(base), slow])), live: true };
	} catch {
		return { ...base, live: false };
	}
}

function room<T>(
	name: 'top-chicken' | 'museum' | 'bisk',
	more: (base: T) => Promise<T>
): () => Reading<T> {
	const saved = once(async (): Promise<Live<T>> => ({ ...(await file<T>(name)), live: null }));
	const topped = once(async () => topUp(await saved(), more));
	return () => ({ saved: saved(), topped: topped() });
}

/** Hands `show` the file as it was saved, and later the topped-up one; `failed` when there is none. */
export function follow<T>(
	{ saved, topped }: Reading<T>,
	show: (file: Live<T>) => void,
	failed: () => void
) {
	saved.then(show, failed);
	topped.then(show, () => {});
}

// ─── Top Chicken ───

/** The crowns since the file, from the bot's own posts on Bluesky (newest first, a few pages at most). */
async function newCrowns(base: TopChickenFile): Promise<TopChickenFile> {
	const last = base.crowns.at(-1)?.at ?? '';
	const found: Crown[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 4; page++) {
		const url = new URL(`${PUBLIC_APPVIEW}/xrpc/app.bsky.feed.getAuthorFeed`);
		url.searchParams.set('actor', base.bot);
		url.searchParams.set('filter', 'posts_no_replies');
		url.searchParams.set('limit', '50');
		if (cursor) url.searchParams.set('cursor', cursor);
		const body = await getJson(url);
		const items = (body.feed ?? []) as Json[];
		for (const item of items) {
			if (item.reason || item.post?.author?.did !== base.bot) continue;
			const crown = parseCrown(item.post.uri, item.post.record as PostRecord);
			if (crown) found.push(crown);
		}
		const oldest = items.at(-1)?.post?.record?.createdAt;
		cursor = body.cursor;
		if (!cursor || !items.length || !oldest || oldest <= last) break;
	}
	return { ...base, crowns: mergeCrowns(base.crowns, found) };
}

export const loadTopChicken = room('top-chicken', newCrowns);

// ─── The museum ───

/**
 * The pieces hung in the open wing since the file: the thread below its last
 * piece, read from the AppView, and Norvid's replies in it followed down.
 */
async function newPieces(base: MuseumFile): Promise<MuseumFile> {
	const wing = base.wings.at(-1);
	const last = wing?.pieces.at(-1);
	if (!wing || !last) return base;
	const artists = base.artists.map((a) => [...a] as typeof a);
	const artistIndex = artistBook(artists);
	const posts: ThreadPost[] = [];
	let from = hangingUri(base, last);
	for (let round = 0; round < 3; round++) {
		const url = new URL(`${PUBLIC_APPVIEW}/xrpc/app.bsky.feed.getPostThread`);
		url.searchParams.set('uri', from);
		url.searchParams.set('depth', '60');
		url.searchParams.set('parentHeight', '0');
		const body = await getJson(url);
		// Walk down the curator's own replies only; others' talk under a piece is not read.
		let deepest: Json | null = null;
		const walk = (node: Json, depth: number) => {
			for (const reply of (node.replies ?? []) as Json[]) {
				if (reply.post?.author?.did !== base.curator) continue;
				posts.push(threadPost(reply.post));
				if (!deepest || depth + 1 > deepest.depth)
					deepest = { uri: reply.post.uri, depth: depth + 1 };
				walk(reply, depth + 1);
			}
		};
		walk(body.thread ?? {}, 0);
		const end = deepest as Json | null;
		if (!end || end.depth < 60) break;
		from = end.uri;
	}
	const pieces = hangPieces(hangingUri(base, last), posts, base.curator, artistIndex);
	if (!pieces.length) return base;
	const known = new Set(wing.pieces.map((p) => p.r));
	const fresh = pieces.filter((p) => !known.has(p.r));
	return {
		...base,
		artists,
		wings: [...base.wings.slice(0, -1), { ...wing, pieces: [...wing.pieces, ...fresh] }]
	};
}

export const loadMuseum = room('museum', newPieces);

// ─── BiskBot ───

/** The bot's records since the file, from its own repository, newest first until one the file has. */
async function newBuilds(base: BiskFile): Promise<BiskFile> {
	const pds = await serverOf(base.bot);
	if (!pds) throw new Error('no PDS');
	const known = new Set(base.builds.map((b) => b.r));
	const people = base.people.map((p) => [...p] as typeof p);
	const index = new Map(
		people.map(([did, handle], i) => [handle.includes('.') ? did : `${did} ${handle}`, i])
	);
	const person = ([did, handle]: [string, string]) => {
		const key = handle.includes('.') ? did : `${did} ${handle}`;
		let i = index.get(key);
		if (i === undefined) {
			i = people.push([did, handle]) - 1;
			index.set(key, i);
		}
		return i;
	};
	const found: Build[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 4; page++) {
		const url = new URL(`${pds}/xrpc/com.atproto.repo.listRecords`);
		url.searchParams.set('repo', base.bot);
		url.searchParams.set('collection', BISK_COLLECTION);
		url.searchParams.set('limit', '25');
		if (cursor) url.searchParams.set('cursor', cursor);
		const body = await getJson(url);
		const records = (body.records ?? []) as BiskRecord[];
		let reached = false;
		for (const record of records) {
			// Only what is shown is kept: the brief and the rest of the record are dropped here.
			if (known.has(record.uri.split('/').pop()!)) reached = true;
			else {
				const build = toBuild(record, person);
				if (build) found.push(build);
			}
		}
		cursor = body.cursor;
		if (reached || !cursor || !records.length) break;
	}
	return { ...base, people, builds: mergeBuilds(base.builds, found) };
}

export const loadBisk = room('bisk', newBuilds);

/** Pieces and builds by account, for the Directory (no top-up: the rooms show what is new). */
export const loadPeople = once(() => file<PeopleFile>('people'));
