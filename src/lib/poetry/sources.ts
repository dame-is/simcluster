/**
 * Where Post Poetry's words come from: posts read from Bluesky's public
 * AppView, signed out, as anyone visiting bsky.app would get them. Nothing
 * here writes, and nothing is kept: a kit is cut from the posts as they are
 * when they are read.
 *
 * - The day's post (./daily.ts): the schedule's post for the date, or the
 *   next one along if it cannot be read, or has been labelled or cut short
 *   since it was gathered. Everyone tries them in the same order, so
 *   everyone lands on the same one.
 * - Someone's posts: their own posts, not replies or reposts, the newest
 *   few hundred. An account that asks apps not to show it to signed-out
 *   visitors (`!no-unauthenticated`) is not cut up, even by its owner here,
 *   since a poem hung from it would show its words to the whole group.
 */

import type { SourcePost } from './words.ts';
import { countWords } from './words.ts';
import { isUnfitLabel, MIN_WORDS, postsFor, type DailyFile, type DailyPost } from './daily.ts';

const APPVIEW = 'https://public.api.bsky.app/xrpc';

/** Where the studio's words come from: today's post, the member's own posts, or another member's. */
export type WordsFrom = { kind: 'day' } | { kind: 'mine' } | { kind: 'member'; handle: string };

/** The posts' author, as the AppView names them. */
export type Author = { did: string; handle: string; displayName?: string; avatar?: string };

/** A post to cut up, with whose it is and when it was written. */
export type Post = SourcePost & { author: Author; createdAt: string };

type Label = { val: string };
type View = {
	uri: string;
	author: Author & { labels?: Label[] };
	record: { text?: unknown; createdAt?: unknown };
	labels?: Label[];
};

/** Why someone's posts could not be cut up. */
export class SourceError extends Error {
	constructor(
		readonly why: 'hidden' | 'empty' | 'unreachable',
		message: string
	) {
		super(message);
	}
}

async function xrpc<T>(method: string, query: string, signal?: AbortSignal): Promise<T> {
	const res = await fetch(`${APPVIEW}/${method}?${query}`, { signal });
	if (!res.ok) throw new SourceError('unreachable', `Bluesky said ${res.status}.`);
	return (await res.json()) as T;
}

const hides = (author: View['author']) =>
	!!author.labels?.some((l) => l.val === '!no-unauthenticated');

function toPost(view: View): Post | null {
	const text = typeof view.record.text === 'string' ? view.record.text : '';
	if (!text.trim()) return null;
	const { did, handle, displayName, avatar } = view.author;
	return {
		uri: view.uri,
		text,
		author: { did, handle, displayName, avatar },
		createdAt: typeof view.record.createdAt === 'string' ? view.record.createdAt : ''
	};
}

/**
 * Whether a post can be a day's post now: there, from an account that lets
 * signed-out visitors see it, with no label that keeps it out, and with
 * words enough.
 */
export function fitForDay(view: View | undefined): Post | null {
	if (!view || hides(view.author)) return null;
	const labels = [...(view.author.labels ?? []), ...(view.labels ?? [])];
	if (labels.some((l) => isUnfitLabel(l.val))) return null;
	const post = toPost(view);
	return post && countWords(post.text) >= MIN_WORDS ? post : null;
}

/** How many of the schedule's posts are asked about at once, looking for the day's. */
const TRY = 5;

/** How far down the schedule to look before giving up on a day. */
const MOST_TRIES = 25;

/**
 * The day's post for a date (days since 1970, by the local clock), with
 * its place in the schedule. Null when none of the next few can be read.
 */
export async function dayPost(
	day: number,
	file: DailyFile,
	signal?: AbortSignal
): Promise<{ post: Post; entry: DailyPost } | null> {
	const order = postsFor(day, file).slice(0, MOST_TRIES);
	for (let i = 0; i < order.length; i += TRY) {
		const batch = order.slice(i, i + TRY);
		const query = batch.map((p) => `uris=${encodeURIComponent(p.uri)}`).join('&');
		const { posts } = await xrpc<{ posts: View[] }>('app.bsky.feed.getPosts', query, signal);
		const views = new Map(posts.map((v) => [v.uri, v]));
		for (const entry of batch) {
			const post = fitForDay(views.get(entry.uri));
			if (post) return { post, entry };
		}
	}
	return null;
}

/** How many of someone's posts a kit is cut from, at most. */
export const AUTHOR_POSTS = 200;

/**
 * Someone's own recent posts, without replies or reposts. Throws a
 * SourceError that says why when there is nothing to cut up.
 */
export async function authorPosts(actor: string, signal?: AbortSignal): Promise<Post[]> {
	const out: Post[] = [];
	let cursor: string | undefined;
	while (out.length < AUTHOR_POSTS) {
		const query = new URLSearchParams({ actor, filter: 'posts_no_replies', limit: '100' });
		if (cursor) query.set('cursor', cursor);
		const page = await xrpc<{ feed: { post: View; reason?: unknown }[]; cursor?: string }>(
			'app.bsky.feed.getAuthorFeed',
			query.toString(),
			signal
		);
		for (const item of page.feed) {
			if (item.reason) continue;
			if (hides(item.post.author)) {
				throw new SourceError(
					'hidden',
					'This account asks apps not to show its posts to people who aren’t signed in, so its words aren’t cut up here.'
				);
			}
			const post = toPost(item.post);
			if (post) out.push(post);
		}
		cursor = page.cursor;
		if (!cursor || !page.feed.length) break;
	}
	if (!out.length) throw new SourceError('empty', 'There are no posts here to cut up yet.');
	return out.slice(0, AUTHOR_POSTS);
}

/** A link to a post on Bluesky, for crediting it. */
export function bskyLink(uri: string, handle?: string): string {
	const m = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/.exec(uri);
	return m ? `https://bsky.app/profile/${handle || m[1]}/post/${m[2]}` : 'https://bsky.app';
}
