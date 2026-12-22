/**
 * Writing posts to Bluesky: `app.bsky.feed.post` records in the person's own
 * repo, written by their own server through their sign-in. Posting, a reply
 * or a thread, editing, and deleting.
 *
 * Posts go out in one batch (com.atproto.repo.applyWrites), so a thread is
 * written whole or not at all. Each post after the first names the one
 * before it by URI and CID, so the record keys are made here and the CIDs
 * worked out here (cid.ts) before anything is sent.
 *
 * The keys are kept from one try to the next (sending.ts), and a failed write
 * asks the server whether the posts landed after all before saying it failed.
 * So a write that timed out but went through, then pressed again, finds the
 * posts instead of making a second copy. The way Anisota publishes.
 */

import { tid } from '#lib/atproto/tid.ts';
import { missingScope, own, uploadBlob, XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';
import { selfLabels, type SelfLabels } from '#lib/labels/labels.ts';
import { cidFor } from './cid.ts';
import {
	combine,
	externalEmbed,
	type BlobRef,
	type Embed,
	type ImageItem,
	type StrongRef
} from './embed.ts';
import { fetchThumb, resolveHandle, type Card } from './remote.ts';
import { facets, prepare, type Facet } from './richtext.ts';

export const COLLECTION = 'app.bsky.feed.post';

/** Posts in one thread written from here. Our own limit, well under a batch's 200 writes. */
export const MAX_THREAD = 25;

export type ReplyRef = { root: StrongRef; parent: StrongRef };

export type PostRecord = {
	$type: typeof COLLECTION;
	text: string;
	facets?: Facet[];
	reply?: ReplyRef;
	embed?: Embed;
	langs?: string[];
	labels?: SelfLabels;
	createdAt: string;
};

/** The record for a post. `langs` holds what it is written in, as language tags; three at most. */
export function buildRecord(post: {
	text: string;
	facets: Facet[];
	langs: string[];
	embed: Embed | null;
	createdAt: string;
	reply?: ReplyRef | null;
	labels?: readonly string[];
}): PostRecord {
	const record: PostRecord = { $type: COLLECTION, text: post.text, createdAt: post.createdAt };
	if (post.facets.length) record.facets = post.facets;
	if (post.reply) record.reply = post.reply;
	if (post.embed) record.embed = post.embed;
	if (post.langs.length) record.langs = post.langs.slice(0, 3);
	if (post.labels?.length) record.labels = selfLabels(post.labels);
	return record;
}

/** The languages this browser says its person reads, most preferred first, as two- or three-letter codes. */
export function browserLanguages(
	list: readonly string[] = globalThis.navigator?.languages ?? []
): string[] {
	const out: string[] = [];
	for (const tag of list) {
		const code = tag.split('-')[0]?.toLowerCase();
		if (code && /^[a-z]{2,3}$/.test(code) && !out.includes(code)) out.push(code);
	}
	return out.length ? out : ['en'];
}

export function postUrl(uri: string): string {
	const [, , did, , rkey] = uri.split('/');
	return `https://bsky.app/profile/${did}/post/${rkey}`;
}

/** The account and record key in a post's AT URI, or null when it is not a post's. */
export function parsePostUri(uri: string): { did: string; rkey: string } | null {
	const [scheme, empty, did, collection, rkey, ...rest] = uri.split('/');
	if (scheme !== 'at:' || empty !== '' || collection !== COLLECTION) return null;
	if (!did?.startsWith('did:') || !rkey || rest.length) return null;
	return { did, rkey };
}

/** The server refused because this sign-in may not do this: allowing it, by signing in again, helps. */
export class NeedsPermission extends Error {
	constructor() {
		super('This sign-in does not allow this on Bluesky.');
		this.name = 'NeedsPermission';
	}
}

/** A write whose answer was lost, or can't be asked after: the posts may be on the account, or get there yet. */
export class Unsettled extends Error {}

/** The post is no longer the version it was opened from, so an edit has to begin again from the new one. */
export class ChangedElsewhere extends Error {
	constructor() {
		super(
			'The post changed somewhere else since it was opened here. Close this and open it again.'
		);
	}
}

export type ImageDraft = { blob: Blob; alt: string; width: number; height: number };

/** One post as the composer hands it over. */
export type PostDraft = {
	/** The text as written. */
	raw: string;
	images: readonly ImageDraft[];
	/** A link card, when the post gets one: left out when it has pictures. */
	card: Card | null;
	/** A record to embed: a quoted post, a feed, a list or a starter pack. */
	record: StrongRef | null;
	/** Content warnings, as self-label values. */
	labels: readonly string[];
	/** Its card or its embed was wanted, and didn't load on this try. */
	unloaded?: boolean;
};

export type ThreadDraft = {
	posts: readonly PostDraft[];
	/** What the first post replies to, if it is a reply. */
	reply: ReplyRef | null;
	/** Handles already looked up, in lower case: a DID, or null when none was found (asked again). */
	dids: ReadonlyMap<string, string | null>;
	langs: readonly string[];
	/** The draft's record keys, a post each: the same on every try. More than there are posts now, if some were taken out. */
	rkeys: readonly string[];
	createdAt: string;
};

/** A post that went out: where it is, its version, its bsky.app address, and the record as written. */
export type Posted = { uri: string; cid: string; url: string; record: PostRecord };

export const newKey = () => tid();

/** What is wrong with a post as it stands, in words, or null when it can go. */
export function postProblem(post: PostDraft, index: number, count: number): string | null {
	const { text, over } = prepare(post.raw);
	const which = count > 1 ? `Post ${index + 1}` : 'The post';
	if (over) return `${which} is too long for Bluesky.`;
	if (!text && !post.images.length && !post.record && !post.card) {
		return `${which} has nothing in it yet.`;
	}
	return null;
}

async function upload(session: Fetcher, blob: Blob): Promise<BlobRef> {
	try {
		const out = await uploadBlob<{ blob?: BlobRef }>(session, blob);
		if (!out?.blob) throw new Error('No blob in the answer');
		return out.blob;
	} catch (e) {
		if (e instanceof XrpcError && missingScope(e.error)) throw new NeedsPermission();
		throw e;
	}
}

async function thumbFor(session: Fetcher, card: Card): Promise<BlobRef | null> {
	if (!card.image) return null;
	const file = await fetchThumb(card.image);
	if (!file) return null;
	try {
		return await upload(session, file);
	} catch (e) {
		// The card goes without its picture, whatever the reason.
		console.warn('Thumbnail', e);
		return null;
	}
}

/** The post under this key in the repo, or null when there is none. Throws when the server can't say. */
async function postAt(session: Fetcher, repo: string, rkey: string): Promise<Posted | null> {
	try {
		const got = await own<{ uri?: string; cid?: string; value?: PostRecord }>(
			session,
			'com.atproto.repo.getRecord',
			{ query: { repo, collection: COLLECTION, rkey } }
		);
		if (!got?.uri || !got.cid || !got.value) throw new Error('No record in the answer');
		return { uri: got.uri, cid: got.cid, url: postUrl(got.uri), record: got.value };
	} catch (e) {
		// Not every server names it RecordNotFound, but nothing else is wrong with the question.
		if (e instanceof XrpcError && (e.status === 400 || e.status === 404)) return null;
		throw e;
	}
}

/**
 * The posts in the repo under a draft's keys: none when it never went out.
 * They are written all or none, so the first says whether to look for the
 * rest. Throws when the server can't say.
 */
export async function findPosts(
	session: Fetcher,
	repo: string,
	rkeys: readonly string[]
): Promise<Posted[]> {
	const [first, ...others] = rkeys;
	const post = first ? await postAt(session, repo, first) : null;
	if (!post) return [];
	const rest = await Promise.all(others.map((rkey) => postAt(session, repo, rkey)));
	return [post, ...rest.filter((one) => one !== null)];
}

/**
 * Post a post, or a thread of them, as one write. Mentions are looked up
 * first (any not looked up yet), pictures and card pictures are uploaded,
 * and the records written. Throws NeedsPermission when the sign-in may not
 * post or upload, and an Error in words for the person otherwise: Unsettled
 * when the posts may have gone out all the same.
 */
export async function publishThread(
	session: Fetcher,
	repo: string,
	thread: ThreadDraft
): Promise<Posted[]> {
	const count = thread.posts.length;
	if (!count) throw new Error('There is nothing to post yet.');
	if (count > MAX_THREAD)
		throw new Error(`A thread from here can have ${MAX_THREAD} posts at most.`);
	if (thread.rkeys.length < count) throw new Error('Each post needs a record key.');
	thread.posts.forEach((post, i) => {
		const problem = postProblem(post, i, count);
		if (problem) throw new Error(problem);
	});

	const prepared = thread.posts.map((post) => prepare(post.raw));
	const dids = new Map<string, string>();
	await Promise.all(
		prepared
			.flatMap((post) => post.spans)
			.map(async (span) => {
				if (span.kind !== 'mention') return;
				const key = span.handle.toLowerCase();
				const known = thread.dids.get(key);
				const did = known ?? (await resolveHandle(key));
				if (did) dids.set(key, did);
				else if (did === undefined && known === undefined) {
					throw new Error(
						'A mention could not be looked up just now. Your post is still here; try again.'
					);
				}
			})
	);

	const embeds: (Embed | null)[] = [];
	for (const post of thread.posts) {
		let images: ImageItem[];
		try {
			images = await Promise.all(
				post.images.map(async (image) => ({
					image: await upload(session, image.blob),
					alt: image.alt,
					aspectRatio: { width: image.width, height: image.height }
				}))
			);
		} catch (e) {
			if (e instanceof NeedsPermission) throw e;
			console.warn('Picture', e);
			throw new Error('A picture couldn’t be uploaded. Your post is still here; try again.');
		}
		const card =
			!images.length && post.card
				? externalEmbed({ ...post.card, thumb: await thumbFor(session, post.card) })
				: null;
		embeds.push(combine({ images, card, record: post.record }));
	}

	const base = Date.parse(thread.createdAt) || Date.now();
	const writes: unknown[] = [];
	const made: Posted[] = [];
	let reply = thread.reply;
	for (let i = 0; i < count; i++) {
		const rkey = thread.rkeys[i];
		const record = buildRecord({
			text: prepared[i].text,
			facets: facets(prepared[i].text, prepared[i].spans, dids),
			langs: [...thread.langs],
			embed: embeds[i],
			reply,
			labels: thread.posts[i].labels,
			// A millisecond apart, so the thread reads in order wherever posts are sorted by time.
			createdAt: new Date(base + i).toISOString()
		});
		const uri = `at://${repo}/${COLLECTION}/${rkey}`;
		const cid = await cidFor(record);
		writes.push({
			$type: 'com.atproto.repo.applyWrites#create',
			collection: COLLECTION,
			rkey,
			value: record
		});
		made.push({ uri, cid, url: postUrl(uri), record });
		reply = { root: reply?.root ?? { uri, cid }, parent: { uri, cid } };
	}

	try {
		const out = await own<{ results?: { uri?: string; cid?: string }[] }>(
			session,
			'com.atproto.repo.applyWrites',
			{ body: { repo, writes } }
		);
		out?.results?.forEach((result, i) => {
			if (result.cid && made[i] && result.cid !== made[i].cid) {
				// Not expected (cid.test.ts): the next post's reply names the CID worked out here.
				console.warn('CID differs', made[i].uri, made[i].cid, result.cid);
				made[i].cid = result.cid;
			}
		});
		return made;
	} catch (e) {
		if (e instanceof XrpcError && missingScope(e.error)) throw new NeedsPermission();
		console.warn('Post', e);
		const there = await findPosts(session, repo, thread.rkeys).catch(() => null);
		if (there?.length) return there;
		if (e instanceof XrpcError && e.status >= 400 && e.status < 500) {
			const refusal = `Bluesky did not take the post: ${e.message}`;
			throw there ? new Error(refusal) : new Unsettled(refusal);
		}
		throw new Unsettled(
			there
				? 'The post did not go through. Your words are still here; try again.'
				: 'Your server didn’t say whether the post went through. Your words are still here; try again, and it won’t go out twice.'
		);
	}
}

/** One of the person's own posts, read from their repo: its current version and record. */
export async function readOwnPost(session: Fetcher, repo: string, uri: string) {
	const at = parsePostUri(uri);
	if (!at || at.did !== repo) throw new Error('Only your own posts can be changed here.');
	let got: { cid?: string; value?: PostRecord } | null = null;
	try {
		got = await own(session, 'com.atproto.repo.getRecord', {
			query: { repo, collection: COLLECTION, rkey: at.rkey }
		});
	} catch (e) {
		console.warn('Read post', e);
	}
	if (!got?.cid || got.value?.$type !== COLLECTION) throw new Error('That post could not be read.');
	return { uri, cid: got.cid, record: got.value };
}

/**
 * Write a new version of one of the person's posts, only if it is still the
 * version `cid` (so an edit made elsewhere meanwhile is not overwritten).
 * `record` should come from edit.ts's editedRecord, which keeps to the
 * AppView's rules for edits.
 */
export async function editPost(
	session: Fetcher,
	repo: string,
	post: StrongRef,
	record: PostRecord
): Promise<StrongRef> {
	const at = parsePostUri(post.uri);
	if (!at || at.did !== repo) throw new Error('Only your own posts can be edited here.');
	try {
		const out = await own<StrongRef>(session, 'com.atproto.repo.putRecord', {
			body: { repo, collection: COLLECTION, rkey: at.rkey, record, swapRecord: post.cid }
		});
		return { uri: out.uri, cid: out.cid };
	} catch (e) {
		if (e instanceof XrpcError && missingScope(e.error)) throw new NeedsPermission();
		// The edit went through after all, on this try or the one before it.
		const there = await postAt(session, repo, at.rkey).catch(() => null);
		if (there && there.cid === (await cidFor(record))) return { uri: there.uri, cid: there.cid };
		if (e instanceof XrpcError && e.error === 'InvalidSwap') throw new ChangedElsewhere();
		console.warn('Edit', e);
		throw new Error('The edit did not go through. Try again.');
	}
}

/**
 * Delete some of the person's own posts. Last first, so a thread that stops
 * halfway keeps its beginning. A post that is already gone is not an error:
 * Bluesky's PDS answers a delete of a missing record as done.
 */
export async function deletePosts(session: Fetcher, repo: string, uris: readonly string[]) {
	const keys = uris.map((uri) => {
		const at = parsePostUri(uri);
		if (!at || at.did !== repo) throw new Error('Only your own posts can be deleted here.');
		return at.rkey;
	});
	for (const rkey of [...keys].reverse()) {
		try {
			await own(session, 'com.atproto.repo.deleteRecord', {
				body: { repo, collection: COLLECTION, rkey }
			});
		} catch (e) {
			if (e instanceof XrpcError && missingScope(e.error)) throw new NeedsPermission();
			console.warn('Delete', e);
			throw new Error('The post could not be deleted. Try again.');
		}
	}
}
