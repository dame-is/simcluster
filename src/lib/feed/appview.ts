/**
 * Reading posts from Bluesky's AppView, which turns records into views: the
 * author's name and picture, pictures at the right sizes, link cards, quoted
 * posts, and the counts.
 *
 * Signed out, the room asks Bluesky's public AppView, as a signed-out visitor
 * to bsky.app would. Signed in, it asks through the person's own server,
 * which passes the question on to the AppView as them
 * (https://atproto.com/specs/xrpc#service-proxying). Then each post says
 * whether they have liked or reposted it, and the AppView leaves out
 * accounts they block or are blocked by. If their server won't pass it on
 * (a sign-in from before the Feed asked for it, say), the room asks the
 * public AppView instead, and doesn't know what they have liked.
 */

import { APPVIEW_AUDIENCE, PUBLIC_APPVIEW } from '#lib/atproto/config.ts';
import { XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';
import type { PostView, ThreadNode } from './types.ts';

/** The most posts one getPosts call takes. */
export const POSTS_PER_CALL = 25;

type Query = Record<string, string | number | string[]>;

function search(query: Query): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		for (const one of Array.isArray(value) ? value : [value]) params.append(key, String(one));
	}
	return params.toString();
}

async function read<T>(nsid: string, res: Response): Promise<T> {
	const text = await res.text();
	let body: unknown = null;
	try {
		body = text ? JSON.parse(text) : null;
	} catch {
		// Not JSON. Reported below.
	}
	if (res.ok) return body as T;
	const named = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
	throw new XrpcError(
		nsid,
		res.status,
		typeof named.error === 'string' ? named.error : null,
		typeof named.message === 'string' ? named.message : `${nsid} failed (${res.status})`
	);
}

/** Whether a question goes through the person's server (and comes back with what they have done), or to the public AppView. */
export type Asker = { session: Fetcher } | null;

/** Ask the AppView something, as the person or as anyone. */
export async function ask<T>(asker: Asker, nsid: string, query: Query, signal?: AbortSignal) {
	const path = `/xrpc/${nsid}?${search(query)}` as const;
	if (asker) {
		const res = await asker.session.fetchHandler(path, {
			method: 'GET',
			headers: { 'atproto-proxy': APPVIEW_AUDIENCE },
			signal
		});
		return read<T>(nsid, res);
	}
	const res = await fetch(`${PUBLIC_APPVIEW}${path}`, { credentials: 'omit', signal });
	return read<T>(nsid, res);
}

/** The AppView's own answer for a thread whose post is not there, as against any other refusal. */
export const notFound = (e: unknown) =>
	e instanceof XrpcError && e.status === 400 && e.error === 'NotFound';

export async function getPosts(asker: Asker, uris: readonly string[]): Promise<PostView[]> {
	const { posts } = await ask<{ posts?: PostView[] }>(asker, 'app.bsky.feed.getPosts', {
		uris: [...uris]
	});
	return posts ?? [];
}

export async function getThread(asker: Asker, uri: string): Promise<ThreadNode> {
	const { thread } = await ask<{ thread: ThreadNode }>(asker, 'app.bsky.feed.getPostThread', {
		uri,
		depth: 6,
		parentHeight: 40
	});
	return thread;
}
