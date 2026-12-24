/**
 * Push notifications, as the site, its service worker and the consumer all
 * need to agree on them (docs/push.md). The consumer keeps its own copy of
 * what it needs (consumer/lib/push/names.ts), and its tests check the two
 * agree.
 */

import type { ChannelId } from '#lib/talk/channels.ts';

/**
 * Who a proof is for. To tie a device's subscription to an account, the
 * person's own server signs a short-lived token (service auth) naming this
 * audience and REGISTER_METHOD, and the consumer accepts only a token naming
 * both. Nothing resolves this DID: it is a name the two ends share.
 */
export const PUSH_AUDIENCE = 'did:web:simcluster.net#simcluster_push';

/** The method a proof is signed for. There is no such endpoint: the name only scopes the token. */
export const REGISTER_METHOD = 'net.simcluster.push.register';

/** How long a proof is asked to last. The consumer checks proofs within seconds; this is room for a slow one. */
export const PROOF_LIFETIME_S = 600;

/** The method a relay's proof is signed for: a member's browser asking for the people its write is about to be told. */
export const RELAY_METHOD = 'net.simcluster.push.relay';

/** What someone can be told of about themselves in the group's rooms, each on its own. */
export const ABOUT_YOU = ['mentions', 'replies', 'comments'] as const;

/** The rooms someone can be told of everything in. */
export const NEWS_ROOMS = [
	'chat',
	'polls',
	'icebreakers',
	'whiteboard',
	'arcade',
	'photos',
	'rainshare'
] as const;
export type NewsRoom = (typeof NEWS_ROOMS)[number];

/**
 * What can be new in each room, so that whoever asked can be told what and
 * how many ("3 new comments on polls"). In the chat it is always a line, and
 * what is said of it is the channel it is in.
 */
export const NEWS_THINGS = {
	polls: ['poll', 'comment'],
	icebreakers: ['answer', 'reply'],
	whiteboard: ['drawing', 'note'],
	arcade: ['score'],
	photos: ['album'],
	rainshare: ['ask']
} as const satisfies Record<Exclude<NewsRoom, 'chat'>, readonly string[]>;

/** Something new in a room: which room, and what it is, and nothing of whose or what it says. */
export type News =
	| { room: 'chat'; what: ChannelId }
	| {
			[R in keyof typeof NEWS_THINGS]: { room: R; what: (typeof NEWS_THINGS)[R][number] };
	  }[keyof typeof NEWS_THINGS];

/**
 * What someone can ask for, on a device or by Bluesky message, by name
 * (docs/push.md, "What a device can ask for"). `rooms` is all of ABOUT_YOU:
 * it is from before each could be chosen, and is still what is kept for
 * someone who has them all. `reports`, that something in the group has been
 * reported, is offered to its admins and moderators only, and is no part of
 * `rooms`.
 */
export const NOTICE_KINDS = [
	'rooms',
	...ABOUT_YOU,
	'reports',
	'announcements',
	...NEWS_ROOMS.map((room) => `room:${room}` as const),
	'digest:daily',
	'digest:weekly'
] as const;

/** What a device can be sent: those, and replies, mentions, quotes and follows on Bluesky. */
export const KINDS = [...NOTICE_KINDS, 'bluesky'] as const;
export type Kind = (typeof KINDS)[number];

/** Whether a kind is for one person, which needs the device tied to their account first. */
export const personal = (kind: Kind) => kind !== 'announcements';

/** Kinds as they are chosen, each of ABOUT_YOU by its own name. */
export const spread = (kinds: readonly Kind[]): Kind[] =>
	kinds.flatMap((kind) => (kind === 'rooms' ? ABOUT_YOU : kind));

/** Kinds as they are kept: `rooms` for all of ABOUT_YOU, in the order they are listed. */
export function gathered(kinds: readonly Kind[]): Kind[] {
	const each = new Set(spread(kinds));
	if (ABOUT_YOU.every((kind) => each.has(kind))) {
		each.add('rooms');
		for (const kind of ABOUT_YOU) each.delete(kind);
	}
	return KINDS.filter((kind) => each.has(kind));
}

/** How often someone can have a digest of what they missed, of which they have one at most. */
export const DIGESTS = ['digest:daily', 'digest:weekly'] as const;
export type Digest = (typeof DIGESTS)[number];

export const digestOf = (kinds: readonly Kind[]): Digest | null =>
	DIGESTS.find((kind) => kinds.includes(kind)) ?? null;

/** The same kinds with this digest, or with none. */
export const withDigest = (kinds: readonly Kind[], digest: Digest | null): Kind[] =>
	gathered([...kinds.filter((kind) => kind !== digestOf([kind])), ...(digest ? [digest] : [])]);

/**
 * Whether any of them waits before it is sent, and isn't sent to someone who
 * has been on the site meanwhile: everything in a room, or a digest.
 */
export const anyWaits = (kinds: readonly Kind[]) =>
	kinds.some((kind) => kind.startsWith('room:') || kind.startsWith('digest:'));

/** What the card that offers notifications has a tick for (./Offer.svelte). */
export type Offered = 'rooms' | 'reports' | 'announcements' | 'digest:weekly';

/**
 * What someone has when they turn notifications on, until they choose
 * otherwise. For a member that is everything about them (`rooms`): a reply or
 * a comment on their poll is as much to them as a mention. Never `reports`: an
 * admin or moderator has those only by ticking them.
 */
export const defaultKinds = (member: boolean): Exclude<Offered, 'reports'>[] =>
	member ? ['rooms', 'announcements', 'digest:weekly'] : ['announcements'];

/**
 * Why someone is told about a write in the rooms, most about them first.
 * One write tells each person once, for the first of these that fits.
 * `thread-reply`, and `forum` below, are from when the site had a forum: it
 * asks for neither, but the consumer still takes them from a tab left open.
 * `report` is for the group's admins and moderators, about none of them.
 */
export const RELAY_REASONS = [
	'call',
	'mention',
	'reply',
	'thread-reply',
	'answer-reply',
	'comment',
	'report'
] as const;
export type RelayReason = (typeof RELAY_REASONS)[number];

export const RELAY_ROOMS = ['chat', 'forum', 'polls', 'icebreakers'] as const;
export type RelayRoom = (typeof RELAY_ROOMS)[number];

/** Where something reported can be, by its room's id. `backroom` stands for anywhere else. */
export const REPORT_ROOMS = [
	'chat',
	'polls',
	'icebreakers',
	'whiteboard',
	'arcade',
	'photos',
	'rainshare',
	'redthat',
	'forum',
	'backroom'
] as const;
export type ReportRoom = (typeof REPORT_ROOMS)[number];

const ABOUT: Record<RelayReason, (typeof ABOUT_YOU)[number] | 'reports'> = {
	call: 'mentions',
	mention: 'mentions',
	reply: 'replies',
	'thread-reply': 'replies',
	'answer-reply': 'replies',
	comment: 'comments',
	report: 'reports'
};

/** Whether what they would be told of is one of the kinds they asked for. `rooms` doesn't take in reports. */
export const wanted = (kinds: readonly Kind[], why: RelayReason): boolean =>
	kinds.includes(ABOUT[why]) || (why !== 'report' && kinds.includes('rooms'));

/**
 * One person to tell, and why: what a member's browser hands the consumer.
 * `ref` is the write's own id (`repo/rkey`), so each write tells each
 * person once. No words of the write.
 */
export type AboutItem = {
	ref: string;
	to: string;
	why: Exclude<RelayReason, 'report'>;
	room: RelayRoom;
	path: string;
};

/**
 * One of the group's admins or moderators to tell that this member has
 * reported something. `ref` is made up for it, not the id of what was
 * reported, and there is nothing else of that but the room.
 */
export type ReportItem = {
	ref: string;
	to: string;
	why: 'report';
	room: ReportRoom;
	path: '/backroom';
};

/**
 * What a relay can hold: those, or that this member has written something in
 * a room, for whoever asked for everything in it, and what sort of thing it
 * was, or that they are on the
 * site, which is said only for someone who asked for that themselves.
 */
export type RelayItem = AboutItem | ReportItem | ({ why: 'news' } & News) | { why: 'here' };

/** The most people one write tells. */
export const MOST_RELAYED = 20;

/** How long a relay is worth sending: the consumer lets an older one go (RELAY_STALE_MS in consumer/lib/push/clock.ts). */
export const RELAY_FRESH_MS = 10 * 60_000;

/**
 * Whether a subscription is at Apple's push service, whose pushes the
 * consumer writes so that the phone or computer shows them by itself, with
 * no word to the service worker (atApple in consumer/lib/push/names.ts).
 */
export function atApple(endpoint: string | null | undefined): boolean {
	return /^https:\/\/([a-z0-9-]+\.)?push\.apple\.com\//.test(endpoint ?? '');
}

/**
 * The push services a subscription may point at: the browsers' own. The
 * consumer sends to nothing else, so a subscription cannot be used to make it
 * call an address of someone's choosing.
 */
export const PUSH_HOSTS: readonly RegExp[] = [
	/^fcm\.googleapis\.com$/,
	/^android\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	/^web\.push\.apple\.com$/,
	/^[a-z0-9-]+\.push\.apple\.com$/,
	/^[a-z0-9-]+\.notify\.windows\.com$/
];

export function isPushEndpoint(endpoint: unknown): endpoint is string {
	if (typeof endpoint !== 'string' || endpoint.length > 1024) return false;
	let url: URL;
	try {
		url = new URL(endpoint);
	} catch {
		return false;
	}
	return (
		url.protocol === 'https:' &&
		!url.port &&
		!url.username &&
		!url.password &&
		PUSH_HOSTS.some((host) => host.test(url.hostname))
	);
}

/** What a notification carries to the service worker, as JSON. */
export type PushMessage = {
	title: string;
	body?: string;
	/** A path on the site to open when it is pressed. */
	url?: string;
	/** Notifications with the same tag replace each other rather than piling up. */
	tag?: string;
	/** When it happened, in milliseconds. */
	at?: number;
};

/**
 * Whether a push can open this: a path on the site. The consumer asks the
 * same of what it sends (consumer/lib/push/messages.ts).
 */
export const sitePath = (path: unknown): path is string =>
	typeof path === 'string' && /^\/\S*$/.test(path) && !/^[^?#]*(?:\/\/|\\)/.test(path);

/** The longest title and body sent, in characters; the whole message has to stay under the 4 KB a push can carry once encrypted. */
export const MOST_TITLE = 120;
export const MOST_BODY = 600;
