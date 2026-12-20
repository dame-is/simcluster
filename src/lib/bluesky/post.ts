/**
 * Writing a post to Bluesky: an `app.bsky.feed.post` record in the person's
 * own repo, written by their own server through their sign-in.
 *
 * The record's key is made here, not by the server, and a failed write asks
 * the server whether the record landed after all before saying it failed.
 * So a write that timed out but went through, then pressed again, finds the
 * post instead of making a second one. The way Anisota publishes.
 */

import { tid } from '#lib/atproto/tid.ts';
import { missingScope, own, uploadBlob, XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';
import { externalEmbed, recordEmbed, type BlobRef, type Embed } from './embed.ts';
import { fetchThumb, resolveHandle, type Card, type Quoted } from './remote.ts';
import { facets, prepare, type Facet } from './richtext.ts';

export const COLLECTION = 'app.bsky.feed.post';

export type PostRecord = {
	$type: typeof COLLECTION;
	text: string;
	facets?: Facet[];
	langs?: string[];
	embed?: Embed;
	createdAt: string;
};

/** The record for a post. `langs` holds what it is written in, as language tags; three at most. */
export function buildRecord(post: {
	text: string;
	facets: Facet[];
	langs: string[];
	embed: Embed | null;
	createdAt: string;
}): PostRecord {
	const record: PostRecord = { $type: COLLECTION, text: post.text, createdAt: post.createdAt };
	if (post.facets.length) record.facets = post.facets;
	if (post.langs.length) record.langs = post.langs.slice(0, 3);
	if (post.embed) record.embed = post.embed;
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

/** The post's page on Bluesky. */
export function postUrl(uri: string): string {
	const [, , did, , rkey] = uri.split('/');
	return `https://bsky.app/profile/${did}/post/${rkey}`;
}

/** The server refused because this sign-in may not post: allowing it, by signing in again, helps. */
export class NeedsPermission extends Error {
	constructor() {
		super('This sign-in does not allow posting to Bluesky.');
		this.name = 'NeedsPermission';
	}
}

/** What the composer hands over: the text as written, and what is to go under it. */
export type Draft = {
	raw: string;
	/** Handles already looked up, in lower case: a DID, or null when none was found (asked again). */
	dids: ReadonlyMap<string, string | null>;
	card: Card | null;
	quote: Quoted | null;
	langs: string[];
	/** The record key to write under: the same one again when a failed post is tried again. */
	rkey: string;
};

export const newKey = () => tid();

async function thumbFor(session: Fetcher, card: Card): Promise<BlobRef | null> {
	if (!card.image) return null;
	const file = await fetchThumb(card.image);
	if (!file) return null;
	try {
		const out = await uploadBlob<{ blob?: BlobRef }>(session, file);
		return out?.blob ?? null;
	} catch (e) {
		// The card goes without its picture, whatever the reason: even a sign-in that may post but not upload.
		console.warn('Thumbnail', e);
		return null;
	}
}

/** Whether a record is already in the repo under this key: a write that went through after all. */
async function landed(session: Fetcher, repo: string, rkey: string) {
	try {
		const got = await own<{ uri?: string; cid?: string }>(session, 'com.atproto.repo.getRecord', {
			query: { repo, collection: COLLECTION, rkey }
		});
		return got?.uri && got.cid ? { uri: got.uri, cid: got.cid } : null;
	} catch {
		return null;
	}
}

/**
 * Post it. Mentions are looked up first (any not looked up yet), the card's
 * picture is uploaded, and the record written. Throws NeedsPermission when
 * the sign-in may not post, and an Error in words for the person otherwise.
 */
export async function publish(session: Fetcher, repo: string, draft: Draft) {
	const post = prepare(draft.raw);
	if (!post.text) throw new Error('There is nothing to post yet.');
	if (post.over) throw new Error('The post is too long for Bluesky.');

	const dids = new Map<string, string>();
	await Promise.all(
		post.spans.map(async (span) => {
			if (span.kind !== 'mention') return;
			const key = span.handle.toLowerCase();
			const did = draft.dids.get(key) ?? (await resolveHandle(key));
			if (did) dids.set(key, did);
		})
	);

	let embed: Embed | null = null;
	if (draft.quote) embed = recordEmbed(draft.quote);
	else if (draft.card)
		embed = externalEmbed({ ...draft.card, thumb: await thumbFor(session, draft.card) });

	const record = buildRecord({
		text: post.text,
		facets: facets(post.text, post.spans, dids),
		langs: draft.langs,
		embed,
		createdAt: new Date().toISOString()
	});

	try {
		const out = await own<{ uri: string; cid: string }>(session, 'com.atproto.repo.createRecord', {
			body: { repo, collection: COLLECTION, rkey: draft.rkey, record }
		});
		return { uri: out.uri, cid: out.cid, url: postUrl(out.uri) };
	} catch (e) {
		if (e instanceof XrpcError && missingScope(e.error)) throw new NeedsPermission();
		const there = await landed(session, repo, draft.rkey);
		if (there) return { ...there, url: postUrl(there.uri) };
		console.warn('Post', e);
		if (e instanceof XrpcError && e.status >= 400 && e.status < 500) {
			throw new Error(`Bluesky did not take the post: ${e.message}`);
		}
		throw new Error('The post did not go through. Your words are still here; try again.');
	}
}
