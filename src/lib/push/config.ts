/**
 * Push notifications, as the site, its service worker and the consumer all
 * need to agree on them (docs/push.md). The consumer keeps its own copy of
 * what it needs (consumer/lib/push/names.ts), and its tests check the two
 * agree.
 */

/**
 * Who a proof is for. To tie a device's subscription to an account, the
 * person's own server signs a short-lived token (service auth) naming this
 * audience and REGISTER_METHOD, and the consumer, which sends the
 * notifications, accepts only a token naming both. Nothing resolves this
 * DID: it is a name the two ends share, under the group's own domain.
 */
export const PUSH_AUDIENCE = 'did:web:simcluster.net#simcluster_push';

/** The method a proof is signed for. There is no such endpoint: the name only scopes the token. */
export const REGISTER_METHOD = 'net.simcluster.push.register';

/** How long a proof is asked to last. The consumer checks proofs within seconds; this is room for a slow one. */
export const PROOF_LIFETIME_S = 600;

/** The method a relay's proof is signed for: a member's browser asking for the people its write is about to be told. */
export const RELAY_METHOD = 'net.simcluster.push.relay';

/**
 * What a device can be sent, by name.
 *
 * - `rooms`: someone in the group's rooms mentioning the person, calling
 *   them to the chat, replying to them, or commenting on their poll. The
 *   push says who and where, never what they wrote. On by default for a
 *   member.
 * - `announcements`: what the site's announcers post, for everyone, signed
 *   in or not. Needs no account.
 * - `bluesky`: replies, mentions and quotes of the person's posts, and new
 *   follows, by accounts in the cluster. Public on Bluesky, but sent only to
 *   a device the person has shown is theirs.
 */
export const KINDS = ['rooms', 'announcements', 'bluesky'] as const;
export type Kind = (typeof KINDS)[number];

/** Kinds about one person, which need the device tied to their account first. */
export const PERSONAL: readonly Kind[] = ['rooms', 'bluesky'];

/** What a device is sent when it is turned on: for a member, the rooms too. */
export const defaultKinds = (member: boolean): Kind[] =>
	member ? ['rooms', 'announcements'] : ['announcements'];

/**
 * Why someone is told about a write in the rooms, most about them first.
 * One write tells each person once, for the first of these that fits.
 * `thread-reply`, and `forum` below, are from when the site had a forum: it
 * asks for neither, but the consumer still takes them from a tab left open.
 */
export const RELAY_REASONS = ['call', 'mention', 'reply', 'thread-reply', 'comment'] as const;
export type RelayReason = (typeof RELAY_REASONS)[number];

/** Where in the rooms. */
export const RELAY_ROOMS = ['chat', 'forum', 'polls'] as const;
export type RelayRoom = (typeof RELAY_ROOMS)[number];

/**
 * One person to tell, and why: what a member's browser hands the consumer.
 * `ref` is the write's own id (`repo/rkey`), so each write tells each
 * person once. No words of the write.
 */
export type RelayItem = {
	ref: string;
	to: string;
	why: RelayReason;
	room: RelayRoom;
	path: string;
};

/** The most people one write tells. */
export const MOST_RELAYED = 20;

/**
 * The push services a subscription may point at: the browsers' own (Google's
 * for Chrome, Edge and most of Android, Mozilla's, Apple's, Microsoft's).
 * The consumer sends to nothing else, so a subscription cannot be used to
 * make it call an address of someone's choosing.
 */
export const PUSH_HOSTS: readonly RegExp[] = [
	/^fcm\.googleapis\.com$/,
	/^android\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	/^web\.push\.apple\.com$/,
	/^[a-z0-9-]+\.push\.apple\.com$/,
	/^[a-z0-9-]+\.notify\.windows\.com$/
];

/** Whether a subscription's endpoint is a push service the consumer will send to. */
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
 * Whether a push can open this: a path on the site, with no doubled slash
 * and no backslash before any ? or #. The consumer asks the same of what it
 * sends (consumer/lib/push/messages.ts).
 */
export const sitePath = (path: unknown): path is string =>
	typeof path === 'string' && /^\/\S*$/.test(path) && !/^[^?#]*(?:\/\/|\\)/.test(path);

/** The longest title and body sent, in characters; the whole message has to stay under the 4 KB a push can carry once encrypted. */
export const MOST_TITLE = 120;
export const MOST_BODY = 600;
