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

/**
 * What a device can be sent, by name.
 *
 * - `announcements`: what the site's announcers post, for everyone, signed
 *   in or not. Needs no account.
 * - `bluesky`: replies, mentions and quotes of the person's posts, and new
 *   follows, by accounts in the cluster. Public on Bluesky, but sent only to
 *   a device the person has shown is theirs.
 */
export const KINDS = ['announcements', 'bluesky'] as const;
export type Kind = (typeof KINDS)[number];

/** Kinds about one person, which need the device tied to their account first. */
export const PERSONAL: readonly Kind[] = ['bluesky'];

export const isKind = (v: unknown): v is Kind => KINDS.includes(v as Kind);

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

/** The longest title and body sent, in characters; the whole message has to stay under the 4 KB a push can carry once encrypted. */
export const MOST_TITLE = 120;
export const MOST_BODY = 600;
