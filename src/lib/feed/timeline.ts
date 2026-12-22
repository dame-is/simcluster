/**
 * The Feed room's timeline, worked out from what the network says the
 * cluster's accounts did: posts made and deleted, reposts made and undone.
 * The events come from Jetstream (jetstream.ts) in the order the network saw
 * them, a slice at a time and not always in order across slices, so applying
 * one is the same whenever it arrives and however many times.
 *
 * Pure: no requests, no Svelte, so it can be tested without a browser.
 */

import { openMessage } from './hosts.ts';
import { didOf, parseAtUri } from './types.ts';

export const POST = 'app.bsky.feed.post';
export const REPOST = 'app.bsky.feed.repost';

export type PostMade = {
	kind: 'post';
	uri: string;
	did: string;
	/** When it was posted, as the timeline sorts it: the post's own date, unless that is later than the network saw it. */
	at: number;
	/** The post it answers, and the top of that thread, when it is a reply. */
	reply: { parent: string; root: string } | null;
};

export type Reposted = { kind: 'repost'; uri: string; did: string; subject: string; at: number };

export type Removed = { kind: 'delete'; uri: string; at: number };

export type Change = PostMade | Reposted | Removed;

/** One message from Jetstream, read: the change in it, if any, and where it puts the stream. */
export type Message = {
	change: Change | null;
	/** When the network saw it, in milliseconds. */
	time: number | null;
	/** Where to pick the stream up after this message, if it gives one. */
	seq: number | null;
	/** Something Jetstream says about the stream itself, such as a cursor older than it keeps. */
	info: { name: string; message: string } | null;
};

/**
 * How much older than its arrival a post or repost may be dated and still
 * count as made then. Older ones are left out. They come in bursts: in
 * December 2026 one account's 3,779 posts back to 2023 were sent again in
 * one second, and would otherwise have filled the room's counts.
 */
export const OLD_MS = 24 * 60 * 60 * 1000;

/** Lets a list through, so a post whose `reply` is one is skipped, and not shown as if it answered nobody. */
const isObject = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object';

/**
 * A Jetstream v2 message (`{ $type: 'message', payload }`), read as far as
 * the timeline needs it. A record that isn't the shape its collection says
 * is skipped; the stream carries on.
 */
export function readMessage(raw: unknown): Message {
	const { base, commit } = openMessage(raw);
	if (!commit) return base;

	const { did, collection, rkey, operation, record } = commit;
	if (typeof did !== 'string' || typeof collection !== 'string' || typeof rkey !== 'string')
		return base;
	if (collection !== POST && collection !== REPOST) return base;
	const uri = `at://${did}/${collection}/${rkey}`;
	if (!parseAtUri(uri)) return base;
	const seen = base.time ?? Date.now();

	if (operation === 'delete') return { ...base, change: { kind: 'delete', uri, at: seen } };
	// An edit stands for the post being made. Bluesky's Jetstream, replaying, often sends only the
	// edit of a post edited since; where both come, the timeline keeps the first.
	if ((operation !== 'create' && operation !== 'update') || !isObject(record)) return base;

	const made = typeof record.createdAt === 'string' ? Date.parse(record.createdAt) : NaN;
	// Old records arriving now (an archive imported, an account's posts sent again) aren't news.
	if (Number.isFinite(made) && seen - made > OLD_MS) return base;
	// A post dated in the future sorts as when it arrived; one dated a little earlier keeps its date.
	const at = Number.isFinite(made) ? Math.min(made, seen) : seen;

	if (collection === REPOST) {
		const subject = isObject(record.subject) ? record.subject.uri : undefined;
		if (typeof subject !== 'string' || parseAtUri(subject)?.collection !== POST) return base;
		return { ...base, change: { kind: 'repost', uri, did, subject, at } };
	}

	if (typeof record.text !== 'string') return base;
	let reply: PostMade['reply'] = null;
	if (isObject(record.reply)) {
		const parent = isObject(record.reply.parent) ? record.reply.parent.uri : undefined;
		const root = isObject(record.reply.root) ? record.reply.root.uri : undefined;
		if (typeof parent !== 'string' || parseAtUri(parent)?.collection !== POST) return base;
		if (typeof root !== 'string') return base;
		reply = { parent, root };
	}
	return { ...base, change: { kind: 'post', uri, did, at, reply } };
}

/** Which replies the timeline keeps. */
export type Replies = 'cluster' | 'all' | 'none';

export type Filter = {
	/** Whether an account's posts and reposts are wanted (the label and community chosen). */
	wants: (did: string) => boolean;
	/** Whether an account is in the cluster at all, whatever is chosen. */
	inCluster: (did: string) => boolean;
	/**
	 * `cluster`: a reply shows when it answers someone in the cluster, so
	 * conversations inside it show and answers to strangers don't. `all`:
	 * every reply. `none`: no replies.
	 */
	replies: Replies;
};

/** One line of the timeline: a post, and the cluster's reposts of it. */
export type Item = {
	/** The post. */
	uri: string;
	/** When it was last posted or reposted: what the timeline is sorted by. */
	at: number;
	/** Whether the post itself was made in the time the timeline covers, by an account that is wanted. */
	posted: boolean;
	/** The wanted accounts that reposted it, the latest first. */
	reposters: { did: string; at: number }[];
	/** The post it answers, if it is a reply and was posted here. */
	parent: string | null;
};

export class Timeline {
	readonly posts = new Map<string, PostMade>();
	readonly reposts = new Map<string, Reposted>();
	/** Records seen deleted, so a slice that replays their making later doesn't bring them back. */
	readonly gone = new Set<string>();

	/** Apply a change. True when it changed anything. */
	apply(change: Change): boolean {
		if (change.kind === 'delete') {
			this.gone.add(change.uri);
			return this.posts.delete(change.uri) || this.reposts.delete(change.uri);
		}
		if (this.gone.has(change.uri)) return false;
		const into = change.kind === 'post' ? this.posts : this.reposts;
		if (into.has(change.uri)) return false;
		(into as Map<string, Change>).set(change.uri, change);
		return true;
	}

	/** The timeline as a filter leaves it, the latest first. */
	items(filter: Filter): Item[] {
		const byPost = new Map<string, Item>();
		const itemFor = (uri: string): Item => {
			let item = byPost.get(uri);
			if (!item) {
				item = { uri, at: 0, posted: false, reposters: [], parent: null };
				byPost.set(uri, item);
			}
			return item;
		};

		for (const post of this.posts.values()) {
			if (!filter.wants(post.did) || !keepsReply(post, filter)) continue;
			const item = itemFor(post.uri);
			item.posted = true;
			item.parent = post.reply?.parent ?? null;
			item.at = Math.max(item.at, post.at);
		}

		for (const repost of this.reposts.values()) {
			if (!filter.wants(repost.did) || this.gone.has(repost.subject)) continue;
			const item = itemFor(repost.subject);
			// One account reposting the same post twice shows once.
			if (item.reposters.some((r) => r.did === repost.did)) continue;
			item.reposters.push({ did: repost.did, at: repost.at });
			item.at = Math.max(item.at, repost.at);
		}

		const items = [...byPost.values()];
		for (const item of items) item.reposters.sort((a, b) => b.at - a.at);
		return items.sort((a, b) => b.at - a.at || (a.uri < b.uri ? 1 : -1));
	}

	/** How many posts and reposts the timeline holds, before any filter. */
	get size() {
		return this.posts.size + this.reposts.size;
	}
}

function keepsReply(post: PostMade, filter: Filter): boolean {
	if (!post.reply) return true;
	if (filter.replies === 'none') return false;
	if (filter.replies === 'all') return true;
	return filter.inCluster(didOf(post.reply.parent));
}

/** Whether an item is shown as a repost: its latest moment was a repost, not the post being made. */
export const shownAsRepost = (item: Item) =>
	item.reposters.length > 0 && (!item.posted || item.reposters[0].at >= item.at);

/**
 * The posts already drawn higher up, above a newer reply to them, which are
 * not drawn again as themselves further down. A repost of one still is: it
 * says something the reply doesn't. `drawn` says whether a reply is really
 * there to have its parent above it, not hidden or gone.
 */
export function toldAbove(items: readonly Item[], drawn: (uri: string) => boolean): Set<string> {
	const above = new Set<string>();
	const again = new Set<string>();
	for (const item of items) {
		if (shownAsRepost(item)) continue;
		// One left out here has nothing drawn above it, so what it answers keeps its own place.
		if (above.has(item.uri)) again.add(item.uri);
		else if (item.parent && drawn(item.uri)) above.add(item.parent);
	}
	return again;
}
