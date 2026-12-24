/**
 * What the consumer has to agree with the site on, for push: the names a
 * proof is signed for, the push services it will send to, and what a push
 * carries to the site's service worker. The site's copy is
 * src/lib/push/config.ts; push.test.ts checks the two agree.
 *
 * A copy rather than an import because the droplet restarts the consumer
 * only when consumer/main.ts or consumer/lib changes (droplet/deploy.sh), so
 * a change to a file outside them would not reach the running consumer.
 */

/** Who a proof is for: a name the site and the consumer share. Nothing resolves it. */
export const PUSH_AUDIENCE = 'did:web:simcluster.net#simcluster_push';

/** The method a proof is signed for. There is no such endpoint: the name only scopes the token. */
export const REGISTER_METHOD = 'net.simcluster.push.register';

/** The method a relay's proof is signed for. */
export const RELAY_METHOD = 'net.simcluster.push.relay';

/** Why someone is told about a write in the rooms, and where, as the site sends them. */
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

/** Where something reported can be. `backroom` stands for anywhere else. */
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

/** The rooms someone can ask to be told of everything in. */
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

/** The chat's channels, one for each room of the site, by the room's name. */
export const CHANNELS: Readonly<Record<string, string>> = {
	chat: 'Chat',
	feed: 'Feed',
	listening: 'Listening room',
	redthat: 'redth.at',
	map: 'Map',
	arcade: 'Arcade',
	icebreakers: 'Icebreakers',
	polls: 'Polls',
	directory: 'Directory',
	// The room the Whiteboard was, under the id it had (src/lib/rooms.ts): its chat is Create's.
	whiteboard: 'Create',
	rainshare: 'Rainshare',
	forge: 'Tangled',
	landmarks: 'Landmarks',
	// The room Photos was, under the id it had (src/lib/rooms.ts).
	photos: 'Grain',
	pairwise: 'Pairwise'
};

/**
 * What can be new in each room. The database counts each by `room:what`, a
 * line in the chat by its channel (news_whats() in
 * consumer/sql/014_pairwise_room.sql).
 */
export const NEWS_THINGS = {
	polls: ['poll', 'comment'],
	icebreakers: ['answer', 'reply'],
	whiteboard: ['drawing', 'note'],
	arcade: ['score'],
	photos: ['album'],
	rainshare: ['ask']
} as const satisfies Record<Exclude<NewsRoom, 'chat'>, readonly string[]>;

/**
 * What someone can ask for, on a device or by Bluesky message (the site's
 * copy says what each is). The database's list is notice_kinds() in
 * consumer/sql/008_reports.sql.
 */
export const NOTICE_KINDS = [
	'rooms',
	'mentions',
	'replies',
	'comments',
	'reports',
	'announcements',
	...NEWS_ROOMS.map((room) => `room:${room}` as const),
	'digest:daily',
	'digest:weekly'
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

const ABOUT: Record<RelayReason, NoticeKind> = {
	call: 'mentions',
	mention: 'mentions',
	reply: 'replies',
	'thread-reply': 'replies',
	'answer-reply': 'replies',
	comment: 'comments',
	report: 'reports'
};

/**
 * Whether what they would be told of is one of the kinds they asked for:
 * notice_wanted() in the database. `rooms` is everything about them, which a
 * report isn't.
 */
export const wanted = (kinds: readonly string[], why: string): boolean =>
	kinds.includes(ABOUT[why as RelayReason]) || (why !== 'report' && kinds.includes('rooms'));

/** How often someone with these kinds has a digest: digest_every() in the database. */
export const digestEvery = (kinds: readonly string[]): 'day' | 'week' | null =>
	kinds.includes('digest:daily') ? 'day' : kinds.includes('digest:weekly') ? 'week' : null;

/** The browsers' push services (Google's, Mozilla's, Apple's, Microsoft's). Nothing else is sent to. */
export const PUSH_HOSTS: readonly RegExp[] = [
	/^fcm\.googleapis\.com$/,
	/^android\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	/^web\.push\.apple\.com$/,
	/^[a-z0-9-]+\.push\.apple\.com$/,
	/^[a-z0-9-]+\.notify\.windows\.com$/
];

/** Whether an endpoint is a push service the consumer will send to: https, no port, no user, a host above. */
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

/** The site's address, for a push that has to give a page's in full. */
export const SITE = 'https://simcluster.net';

/**
 * Whether a subscription is at Apple's push service (atApple in the site's
 * copy). Those are sent the declarative form (`declared` in messages.ts).
 */
export const atApple = (endpoint: string): boolean =>
	/^https:\/\/([a-z0-9-]+\.)?push\.apple\.com\//.test(endpoint);

/** What a notification carries to the service worker, as JSON (src/service-worker/index.ts reads it). */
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
