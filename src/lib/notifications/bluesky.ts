/**
 * The person's Bluesky notifications, narrowed to the cluster: likes,
 * reposts, follows, replies, mentions and quotes from accounts in the
 * Directory (the saved list of the cluster's accounts) or in the group.
 * Everything else Bluesky has for them stays in their Bluesky app.
 *
 * Bluesky's AppView answers `app.bsky.notification.listNotifications` for
 * them, through their own server (src/lib/notifications/notifications.svelte.ts).
 * This reads that answer and makes notifications of it, gathering likes,
 * reposts and follows the way Bluesky does: everyone who liked one post on
 * one day is one notification.
 *
 * Pure, so it can be tested without a network.
 */

import { dayKey, snippet, type Note, type Who } from './notes.ts';

/** The reasons the site shows, in Bluesky's words. Starter packs, verification and the rest stay in Bluesky. */
export const REASONS = ['like', 'repost', 'follow', 'mention', 'reply', 'quote'] as const;
export type Reason = (typeof REASONS)[number];

/** One notification as Bluesky gave it, checked. */
export type BlueskyItem = {
	uri: string;
	reason: Reason;
	/** The post it is about, for a like or a repost: one of the person's own. */
	subject?: string;
	author: Who;
	/** The words of a reply, mention or quote. */
	text?: string;
	at: number;
};

const isReason = (v: unknown): v is Reason => (REASONS as readonly unknown[]).includes(v);
const AT_POST =
	/^at:\/\/(did:[a-z]+:[a-zA-Z0-9._:%-]+)\/app\.bsky\.feed\.post\/([a-zA-Z0-9._~:-]{1,512})$/;

/** Notifications from a listNotifications answer that the site knows how to show. */
export function readItems(answer: unknown, now: number): BlueskyItem[] {
	const list = (answer as { notifications?: unknown } | null)?.notifications;
	if (!Array.isArray(list)) return [];
	const out: BlueskyItem[] = [];
	for (const raw of list) {
		if (!raw || typeof raw !== 'object') continue;
		const n = raw as Record<string, unknown>;
		const author = n.author as Record<string, unknown> | undefined;
		if (typeof n.uri !== 'string' || !isReason(n.reason)) continue;
		if (typeof author?.did !== 'string' || !author.did.startsWith('did:')) continue;
		const at = Date.parse(typeof n.indexedAt === 'string' ? n.indexedAt : '');
		if (!Number.isFinite(at)) continue;
		const handle = typeof author.handle === 'string' ? author.handle : undefined;
		const display = typeof author.displayName === 'string' ? author.displayName.trim() : '';
		const avatar =
			typeof author.avatar === 'string' && author.avatar.startsWith('https://')
				? author.avatar
				: undefined;
		const record = n.record as { text?: unknown } | undefined;
		out.push({
			uri: n.uri,
			reason: n.reason,
			subject: typeof n.reasonSubject === 'string' ? n.reasonSubject : undefined,
			author: {
				id: author.did,
				name: display || handle || `${author.did.slice(0, 18)}…`,
				...(handle && handle !== 'handle.invalid' ? { handle } : {}),
				...(avatar ? { avatar } : {})
			},
			text: typeof record?.text === 'string' ? record.text : undefined,
			at: Math.min(at, now)
		});
	}
	return out;
}

/** A post's page in the Feed room, from its at:// address, or null when it is not a post. */
export function feedHref(uri: string | undefined): string | null {
	const match = AT_POST.exec(uri ?? '');
	return match ? `/feed?post=${match[1]}/${match[2]}` : null;
}

export type BlueskyOptions = {
	/** Whether an account is in the cluster: the Directory's list, or the group. */
	inCluster: (did: string) => boolean;
	/** An account's page in the Directory, when it has one. */
	directoryHref?: (did: string) => string | null;
	/** The words of the person's own posts, by address, for saying which post was liked. */
	posts?: ReadonlyMap<string, string>;
	/** The time zone, as getTimezoneOffset gives it, for gathering by day. For tests. */
	offset?: number;
};

const VERBS: Record<Reason, string> = {
	like: 'liked your post',
	repost: 'reposted your post',
	follow: 'followed you',
	reply: 'replied to your post',
	mention: 'mentioned you',
	quote: 'quoted your post'
};

/** Bluesky notifications from the cluster, as notifications here, newest first. */
export function blueskyNotes(items: readonly BlueskyItem[], options: BlueskyOptions): Note[] {
	const groups = new Map<string, BlueskyItem[]>();
	const notes: Note[] = [];
	for (const item of items) {
		if (!options.inCluster(item.author.id)) continue;
		if (item.reason === 'like' || item.reason === 'repost' || item.reason === 'follow') {
			const about = item.reason === 'follow' ? '' : ` ${item.subject ?? ''}`;
			const id = `bluesky ${item.reason}${about} ${dayKey(item.at, options.offset)}`;
			const list = groups.get(id);
			if (list) list.push(item);
			else groups.set(id, [item]);
			continue;
		}
		notes.push({
			id: `bluesky ${item.reason} ${item.uri}`,
			source: 'bluesky',
			kind: item.reason,
			at: item.at,
			who: [item.author],
			count: 1,
			verb: VERBS[item.reason],
			quote: item.text ? snippet(item.text, 200) : undefined,
			href: feedHref(item.uri) ?? undefined,
			room: 'feed',
			personal: true
		});
	}
	for (const [id, list] of groups) {
		list.sort((a, b) => b.at - a.at);
		const latest = list[0];
		const who = new Map<string, Who>();
		for (const item of list) if (!who.has(item.author.id)) who.set(item.author.id, item.author);
		const follow = latest.reason === 'follow';
		const words = latest.subject ? options.posts?.get(latest.subject) : undefined;
		const single = who.size === 1 ? [...who.keys()][0] : null;
		notes.push({
			id,
			source: 'bluesky',
			kind: latest.reason,
			at: latest.at,
			who: [...who.values()],
			count: who.size,
			verb: VERBS[latest.reason],
			subject: words ? snippet(words, 80) : undefined,
			href: follow
				? ((single && options.directoryHref?.(single)) ??
					(single ? `https://bsky.app/profile/${single}` : '/directory'))
				: (feedHref(latest.subject) ?? undefined),
			room: 'feed',
			personal: true
		});
	}
	return notes.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
}

/** The posts the person's likes and reposts are about, to look up their words. */
export const subjectsOf = (items: readonly BlueskyItem[]) => [
	...new Set(
		items.flatMap((item) =>
			(item.reason === 'like' || item.reason === 'repost') &&
			item.subject &&
			AT_POST.test(item.subject)
				? [item.subject]
				: []
		)
	)
];
