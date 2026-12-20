/**
 * What the composer reads from Bluesky's public services, without the
 * person's sign-in: who a handle belongs to and the post a link quotes (from
 * the public AppView, where the Directory reads profiles), and a card for any
 * other link (from Cardyb, the service the Bluesky app makes its link cards
 * with). So Bluesky sees the handles mentioned and the links put in a post,
 * as it would if the post were written in its own app.
 *
 * Every read here answers null rather than throwing: a card that cannot be
 * made, or a handle that belongs to nobody, is an ordinary outcome.
 */

import type { PostLink } from './embed.ts';

const APPVIEW = 'https://public.api.bsky.app';
const CARDYB = 'https://cardyb.bsky.app';
const TIMEOUT_MS = 8_000;

/** A link card's thumbnail may be 1,000,000 bytes at most; this leaves some room. */
export const THUMB_BYTES = 950_000;

async function getJson(url: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	try {
		const res = await fetch(url, {
			credentials: 'omit',
			// Browsers from before 2024 lack AbortSignal.any: they wait the timeout out.
			signal: signal && 'any' in AbortSignal ? AbortSignal.any([signal, timeout]) : timeout
		});
		if (!res.ok) return null;
		const body: unknown = await res.json();
		return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');

const handles = new Map<string, Promise<string | null>>();

/** The DID a handle belongs to, or null when it belongs to nobody (or could not be asked). */
export function resolveHandle(handle: string): Promise<string | null> {
	const key = handle.toLowerCase();
	let asked = handles.get(key);
	if (!asked) {
		const params = new URLSearchParams({ handle: key });
		asked = getJson(`${APPVIEW}/xrpc/com.atproto.identity.resolveHandle?${params}`).then((body) => {
			const did = str(body?.did);
			// A failure is not remembered, so it is asked again next time.
			if (!did.startsWith('did:')) handles.delete(key);
			return did.startsWith('did:') ? did : null;
		});
		handles.set(key, asked);
	}
	return asked;
}

/** A post to quote: enough to show it, and its address and version for the record. */
export type Quoted = {
	uri: string;
	cid: string;
	author: { did: string; handle: string; displayName?: string; avatar?: string };
	text: string;
	at: string;
};

/** The post a bsky.app link names, or null when it cannot be found. */
export async function fetchQuote(link: PostLink, signal?: AbortSignal): Promise<Quoted | null> {
	const did = link.actor.startsWith('did:') ? link.actor : await resolveHandle(link.actor);
	if (!did) return null;
	const params = new URLSearchParams({ uris: `at://${did}/app.bsky.feed.post/${link.rkey}` });
	const body = await getJson(`${APPVIEW}/xrpc/app.bsky.feed.getPosts?${params}`, signal);
	const post = Array.isArray(body?.posts) ? (body.posts[0] as Record<string, unknown>) : null;
	if (!post || !str(post.uri) || !str(post.cid)) return null;
	const author = (post.author ?? {}) as Record<string, unknown>;
	const record = (post.record ?? {}) as Record<string, unknown>;
	return {
		uri: str(post.uri),
		cid: str(post.cid),
		author: {
			did: str(author.did) || did,
			handle: str(author.handle) || link.actor,
			displayName: str(author.displayName).trim() || undefined,
			avatar: str(author.avatar) || undefined
		},
		text: str(record.text),
		at: str(record.createdAt)
	};
}

/** What a link card shows. `image` is an address to fetch the picture from, if the page has one. */
export type Card = { uri: string; title: string; description: string; image: string | null };

/** A card for a link, from Cardyb, or null when none could be made. */
export async function fetchCard(uri: string, signal?: AbortSignal): Promise<Card | null> {
	const body = await getJson(`${CARDYB}/v1/extract?url=${encodeURIComponent(uri)}`, signal);
	if (!body || body.error) return null;
	const title = str(body.title).trim();
	const description = str(body.description).trim();
	const image = str(body.image) || null;
	if (!title && !description && !image) return null;
	return { uri, title, description, image };
}

/**
 * A card's picture as a file, small enough to upload: fetched through
 * Cardyb (which a browser may read from any page), then made smaller, as a
 * JPEG, if it is too big. Null when it cannot be fetched or made to fit; the
 * card then goes without a picture.
 */
export async function fetchThumb(image: string): Promise<Blob | null> {
	const url = image.startsWith(`${CARDYB}/`)
		? image
		: `${CARDYB}/v1/image?url=${encodeURIComponent(image)}`;
	try {
		const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!res.ok) return null;
		const blob = await res.blob();
		if (!blob.type.startsWith('image/')) return null;
		return await fit(blob);
	} catch {
		return null;
	}
}

const KEEP = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

async function fit(blob: Blob): Promise<Blob | null> {
	if (blob.size <= THUMB_BYTES && KEEP.has(blob.type)) return blob;
	const bitmap = await createImageBitmap(blob);
	try {
		for (const side of [2000, 1400, 1000, 700]) {
			const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(bitmap.width * scale));
			canvas.height = Math.max(1, Math.round(bitmap.height * scale));
			const context = canvas.getContext('2d');
			if (!context) return null;
			context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			for (const quality of [0.85, 0.7, 0.55]) {
				const out = await new Promise<Blob | null>((done) =>
					canvas.toBlob(done, 'image/jpeg', quality)
				);
				if (out && out.size <= THUMB_BYTES) return out;
			}
		}
		return null;
	} finally {
		bitmap.close();
	}
}
