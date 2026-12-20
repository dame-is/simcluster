/**
 * The person's Bluesky notifications: every kind Bluesky has, each marked
 * by whether whoever did it is in the cluster (an account in the Directory,
 * the saved list of the cluster's accounts, or in the group). Those from the
 * cluster count towards the bell and wear the Feed's ink; the rest are
 * listed, quieter, so the list here is the whole of what Bluesky has.
 *
 * Bluesky's AppView answers `app.bsky.notification.listNotifications` for
 * them, through their own server (src/lib/notifications/notifications.svelte.ts).
 * This reads that answer and makes notifications of it, gathering likes,
 * reposts and follows the way Bluesky does: everyone who liked one post on
 * one day is one notification. Those from the cluster and those from
 * elsewhere are gathered apart, so each notification is one or the other.
 *
 * Nothing here, or anywhere on the site, tells Bluesky what has been read.
 * The answer's `seenAt`, how far the person has read in their Bluesky app,
 * is only read (readSeenAt), so what they have seen there is not new here.
 *
 * Pure, so it can be tested without a network.
 */

import { dayKey, snippet, type Note, type Who } from './notes.ts';

/** Every reason Bluesky's lexicon names, in its words. */
export const REASONS = [
	'like',
	'repost',
	'follow',
	'mention',
	'reply',
	'quote',
	'like-via-repost',
	'repost-via-repost',
	'subscribed-post',
	'starterpack-joined',
	'verified',
	'unverified',
	'contact-match'
] as const;
export type Reason = (typeof REASONS)[number];

/** One notification as Bluesky gave it, checked. */
export type BlueskyItem = {
	uri: string;
	reason: Reason;
	/**
	 * The post it is about: for a like or a repost, one of the person's own;
	 * for a like or repost of their repost, the post they reposted.
	 */
	subject?: string;
	author: Who;
	/** The words of a reply, mention, quote or post. */
	text?: string;
	/** The starter pack's name, for someone who joined through it. */
	pack?: string;
	at: number;
};

const isReason = (v: unknown): v is Reason => (REASONS as readonly unknown[]).includes(v);
const AT_POST =
	/^at:\/\/(did:[a-z]+:[a-zA-Z0-9._:%-]+)\/app\.bsky\.feed\.post\/([a-zA-Z0-9._~:-]{1,512})$/;

const VIA_REPOST = new Set<Reason>(['like-via-repost', 'repost-via-repost']);
/** The kinds gathered up: what several people did to one thing on one day is one notification. */
const GATHERED = new Set<Reason>([
	'like',
	'repost',
	'like-via-repost',
	'repost-via-repost',
	'follow'
]);
/** The kinds that are about an account rather than a post, and so go to the account. */
const ABOUT_THEM = new Set<Reason>([
	'follow',
	'starterpack-joined',
	'verified',
	'unverified',
	'contact-match'
]);

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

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
		const at = Date.parse(str(n.indexedAt) ?? '');
		if (!Number.isFinite(at)) continue;
		const handle = str(author.handle);
		const display = str(author.displayName)?.trim() ?? '';
		const avatar = str(author.avatar)?.startsWith('https://') ? str(author.avatar) : undefined;
		const record = (n.record ?? {}) as { text?: unknown; subject?: { uri?: unknown } };
		// A like or repost of their repost names, in its record, the post that was reposted.
		const subject = VIA_REPOST.has(n.reason) ? str(record.subject?.uri) : str(n.reasonSubject);
		const pack = str((n.starterPack as { record?: { name?: unknown } } | undefined)?.record?.name);
		out.push({
			uri: n.uri,
			reason: n.reason,
			subject,
			author: {
				id: author.did,
				name: display || handle || `${author.did.slice(0, 18)}…`,
				...(handle && handle !== 'handle.invalid' ? { handle } : {}),
				...(avatar ? { avatar } : {})
			},
			text: str(record.text),
			...(pack?.trim() ? { pack: pack.trim() } : {}),
			at: Math.min(at, now)
		});
	}
	return out;
}

/** How far the person has read in their Bluesky app, from an answer: 0 when it doesn't say. */
export function readSeenAt(answer: unknown): number {
	const at = Date.parse(str((answer as { seenAt?: unknown } | null)?.seenAt) ?? '');
	return Number.isFinite(at) ? at : 0;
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
	/** The words of posts, by address, for saying which post was liked. */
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
	quote: 'quoted your post',
	'like-via-repost': 'liked your repost',
	'repost-via-repost': 'reposted your repost',
	'subscribed-post': 'posted',
	'starterpack-joined': 'joined Bluesky through your starter pack',
	verified: 'verified your account',
	unverified: 'took back your verification',
	'contact-match': 'matched one of your contacts'
};

/** The person's Bluesky notifications as notifications here, newest first. */
export function blueskyNotes(items: readonly BlueskyItem[], options: BlueskyOptions): Note[] {
	const profile = (did: string) =>
		options.directoryHref?.(did) ?? `https://bsky.app/profile/${did}`;
	const groups = new Map<string, { cluster: boolean; list: BlueskyItem[] }>();
	const notes: Note[] = [];
	for (const item of items) {
		const cluster = options.inCluster(item.author.id);
		if (GATHERED.has(item.reason)) {
			const about = item.reason === 'follow' ? '' : ` ${item.subject ?? item.uri}`;
			const day = dayKey(item.at, options.offset);
			const id = `bluesky ${item.reason}${about} ${day} ${cluster ? 'cluster' : 'elsewhere'}`;
			const group = groups.get(id);
			if (group) group.list.push(item);
			else groups.set(id, { cluster, list: [item] });
			continue;
		}
		const pack = item.pack ? snippet(item.pack, 80) : undefined;
		notes.push({
			id: `bluesky ${item.reason} ${item.uri}`,
			source: 'bluesky',
			kind: item.reason,
			at: item.at,
			who: [item.author],
			count: 1,
			verb: VERBS[item.reason],
			subject: pack,
			quote: item.text ? snippet(item.text, 200) : undefined,
			href: ABOUT_THEM.has(item.reason)
				? profile(item.author.id)
				: (feedHref(item.uri) ?? undefined),
			room: cluster ? 'feed' : undefined,
			cluster,
			personal: true
		});
	}
	for (const [id, { cluster, list }] of groups) {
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
			// Several follows go nowhere in particular: the cluster's to the Directory, others' to no one page.
			href: follow
				? single
					? profile(single)
					: cluster
						? '/directory'
						: undefined
				: (feedHref(latest.subject) ?? undefined),
			room: cluster ? 'feed' : undefined,
			cluster,
			personal: true
		});
	}
	return notes.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
}

/** The posts likes and reposts are about, to look up their words. */
export const subjectsOf = (items: readonly BlueskyItem[]) => [
	...new Set(
		items.flatMap((item) =>
			GATHERED.has(item.reason) && item.subject && AT_POST.test(item.subject) ? [item.subject] : []
		)
	)
];
