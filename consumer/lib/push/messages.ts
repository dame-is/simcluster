/**
 * What each push says (docs/push.md). Pure, so it can be tested.
 *
 * A push carries words to the lock screen of someone's phone, so it says
 * little: who, what, and for a Bluesky post the start of its words, which
 * are public anyway.
 */

import {
	MOST_BODY,
	CHANNELS,
	MOST_TITLE,
	NEWS_ROOMS,
	RELAY_REASONS,
	RELAY_ROOMS,
	REPORT_ROOMS,
	SITE,
	type NEWS_THINGS,
	type NewsRoom,
	type PushMessage,
	type RelayReason,
	type RelayRoom,
	type ReportRoom
} from './names.ts';
import { didOrNull } from '../parse.ts';

export const ANNOUNCEMENT = 'net.simcluster.announcement';

/** Words fit for a notification: no control characters, spaces closed up, cut to length with an ellipsis. */
export function clip(text: string, most: number): string {
	// eslint-disable-next-line no-control-regex
	const clean = text
		.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	const chars = [...clean];
	return chars.length <= most
		? clean
		: `${chars
				.slice(0, most - 1)
				.join('')
				.trimEnd()}…`;
}

/** Whether a push can open this: a path on the site, with no doubled slash and no backslash before any ? or #. */
export const sitePath = (path: string) => /^\/\S*$/.test(path) && !/^[^?#]*(?:\/\/|\\)/.test(path);

/**
 * A push in the declarative form of the Push API's draft, which iPhones and
 * iPads from 18.4 and Macs from Safari 18.5 show by themselves: the system
 * reads what to show and where it goes, without starting the site's service
 * worker first. A worker that is slow to start, or doesn't, can no longer
 * lose one, and Apple's rule against pushes that show nothing can't be broken
 * by accident. Older ones hand it to the service worker, which reads it too
 * (src/service-worker/index.ts).
 *
 * `navigate` has to be a whole address. There is no `mutable`, which would
 * bring the worker back into it, and no `data` or `app_badge`, either of
 * which has a Mac start the browser first. docs/push.md, "Apple's devices".
 */
export function declared({ title, body, url, tag }: PushMessage) {
	return {
		web_push: 8030,
		notification: { title, body, navigate: `${SITE}${url ?? '/notifications'}`, tag }
	};
}

// ── Announcements ──

export type Announcement = {
	uri: string;
	rkey: string;
	text: string;
	link: string | null;
	at: number;
};

/** How old an announcement can be and still be sent: one posted while the consumer was down still goes out, an old one never does. */
export const ANNOUNCEMENT_FRESH_MS = 6 * 60 * 60 * 1000;

/**
 * An announcer's announcements worth sending, from their server's answer to
 * listRecords: with words, posted in the last few hours (a date ahead of now
 * is read as now, as the site does), and not past their `until`.
 */
export function freshAnnouncements(did: string, answer: unknown, now: number): Announcement[] {
	const records = (answer as { records?: unknown } | null)?.records;
	if (!Array.isArray(records)) return [];
	const out: Announcement[] = [];
	for (const item of records) {
		const uri = (item as { uri?: unknown })?.uri;
		const value = (item as { value?: unknown })?.value as Record<string, unknown> | undefined;
		if (typeof uri !== 'string' || !value || typeof value !== 'object') continue;
		const prefix = `at://${did}/${ANNOUNCEMENT}/`;
		if (!uri.startsWith(prefix)) continue;
		const rkey = uri.slice(prefix.length);
		if (!/^[a-zA-Z0-9._~:-]{1,512}$/.test(rkey)) continue;
		const text = typeof value.text === 'string' ? clip(value.text, MOST_BODY) : '';
		if (!text) continue;
		const made = Date.parse(typeof value.createdAt === 'string' ? value.createdAt : '');
		if (!Number.isFinite(made)) continue;
		const at = Math.min(made, now);
		if (now - at > ANNOUNCEMENT_FRESH_MS) continue;
		const until = Date.parse(typeof value.until === 'string' ? value.until : '');
		if (Number.isFinite(until) && until <= now) continue;
		const link = typeof value.link === 'string' && sitePath(value.link) ? value.link : null;
		out.push({ uri, rkey, text, link, at });
	}
	return out;
}

/** The title is SITE_NAME from src/lib/site.ts, written out for the reason names.ts gives. */
export function announcementMessage(a: Announcement): PushMessage {
	return {
		title: 'simcluster.net',
		body: a.text,
		// A link elsewhere is on the Notifications page, beside the announcement.
		url: a.link ?? '/notifications',
		tag: `announcement:${a.rkey}`,
		at: a.at
	};
}

// ── Bluesky, from the cluster ──

/** One row of simcluster.push_events(): an event, and the person to tell. */
export type EventRow = {
	id: number;
	at: string;
	actor: string;
	handle: string | null;
	kind: string;
	collection: string;
	rkey: string;
	subject: string | null;
	quoted: string | null;
	mentions: string[];
	told: string;
};

export type Reason = 'reply' | 'quote' | 'mention' | 'follow';

/** What the event was to the person told: a reply to them before a quote of them before a mention, as Bluesky has it. */
export function reasonFor(row: EventRow): Reason | null {
	const { kind, subject, quoted, mentions, told } = row;
	if (kind === 'follow') return subject === told ? 'follow' : null;
	if (kind === 'reply' && subject === told) return 'reply';
	if ((kind === 'quote' && subject === told) || quoted === told) return 'quote';
	if (mentions.includes(told)) return 'mention';
	return null;
}

const VERB: Record<Reason, string> = {
	reply: 'replied to you',
	quote: 'quoted you',
	mention: 'mentioned you',
	follow: 'followed you'
};

/** A post's at:// address, for reading its words. */
export const postUri = (row: EventRow) =>
	row.collection === 'app.bsky.feed.post'
		? `at://${row.actor}/${row.collection}/${row.rkey}`
		: null;

export function eventMessage(row: EventRow, words?: string): PushMessage | null {
	const reason = reasonFor(row);
	if (!reason || !didOrNull(row.actor)) return null;
	const who = row.handle ? `@${row.handle}` : 'Someone in the cluster';
	const at = Date.parse(row.at);
	const post = reason !== 'follow' && postUri(row);
	return {
		title: clip(`${who} ${VERB[reason]}`, MOST_TITLE),
		body: words ? clip(words, MOST_BODY) : undefined,
		url: post ? `/feed?post=${row.actor}/${row.rkey}` : '/notifications',
		tag: `bluesky:${row.actor}/${row.rkey}`,
		at: Number.isFinite(at) ? at : undefined
	};
}

// ── The rooms ──

/** One person to tell about a write in the rooms, as push_relay_claim() gives it. */
export type RelayRow = { ref: string; to: string; why: string; room: string; path: string };

const ROOM_WORDS: Record<RelayRoom, string> = {
	chat: 'the chat',
	forum: 'the forum',
	polls: 'a poll',
	icebreakers: 'Icebreakers'
};

const REPORT_WORDS: Record<ReportRoom, string> = {
	chat: 'in the chat',
	polls: 'in the polls',
	icebreakers: 'in Icebreakers',
	whiteboard: 'on the whiteboard',
	arcade: 'in the arcade',
	photos: 'on Grain',
	rainshare: 'on the Rainshare board',
	redthat: 'on redth.at',
	forum: 'in the forum',
	backroom: 'in the group'
};

/** Where reports are read: what a push or a message about one opens. */
export const BACK_ROOM = '/backroom';

/**
 * "Something was reported in the chat", for the group's admins and
 * moderators. What it was, whose, and who reported it are in the back room.
 * Null for a room the site doesn't send.
 */
export function reported(room: unknown, times = 1): string | null {
	if (!(REPORT_ROOMS as readonly unknown[]).includes(room)) return null;
	const what = times > 1 ? `${times} things were` : 'Something was';
	return `${what} reported ${REPORT_WORDS[room as ReportRoom]}`;
}

/**
 * What a push from the rooms says: who and where, never what they wrote,
 * since the rooms are members-only and the words never leave members'
 * browsers. One about a report doesn't say who either. Null for anything the
 * site doesn't send.
 */
export function relayMessage(
	row: RelayRow,
	handle: string | null,
	now = Date.now()
): PushMessage | null {
	if (row.why === 'report') {
		const title = reported(row.room);
		return title ? { title, url: BACK_ROOM, tag: 'reports', at: now } : null;
	}
	if (!(RELAY_ROOMS as readonly string[]).includes(row.room)) return null;
	if (!(RELAY_REASONS as readonly string[]).includes(row.why)) return null;
	if (!sitePath(row.path) || row.path.length > 300) return null;
	const who = handle ? `@${handle}` : 'Someone in the group';
	const room = ROOM_WORDS[row.room as RelayRoom];
	const what: Record<Exclude<RelayReason, 'report'>, string> = {
		call: 'called you to the chat',
		mention: `mentioned you in ${room}`,
		reply: `replied to you in ${room}`,
		'thread-reply': 'replied to your thread',
		'answer-reply': 'replied to your answer',
		comment: 'commented on your poll'
	};
	return {
		title: clip(`${who} ${what[row.why as keyof typeof what]}`, MOST_TITLE),
		url: row.path,
		// Calls and mentions in the chat stand for each other: the newest replaces the last.
		tag: row.room === 'chat' ? 'rooms:chat' : `rooms:${row.ref}`,
		at: now
	};
}

// ── Everything in a room, and digests ──

const NEWS_WORDS: Record<NewsRoom, string> = {
	chat: 'the chat',
	polls: 'the polls',
	icebreakers: 'Icebreakers',
	whiteboard: 'the whiteboard',
	arcade: 'the arcade',
	photos: 'Grain',
	rainshare: 'Rainshare'
};

const AND = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** How each thing is said, one and several, or without a number, and where it is when that doesn't say. */
const THINGS: {
	[R in keyof typeof NEWS_THINGS]: {
		things: Record<(typeof NEWS_THINGS)[R][number], [one: string, more: string] | string>;
		where: string;
	};
} = {
	polls: {
		things: { poll: ['poll', 'polls'], comment: ['comment on a poll', 'comments on polls'] },
		where: ''
	},
	icebreakers: {
		things: { answer: ['answer', 'answers'], reply: ['reply', 'replies'] },
		where: ' in Icebreakers'
	},
	// Every few strokes are a drawing and every go is a score, so a number of either would say more
	// than there is. Home counts these two rooms by person for the same reason (src/lib/news/news.ts).
	whiteboard: {
		things: { note: ['note', 'notes'], drawing: 'drawings' },
		where: ' on the whiteboard'
	},
	arcade: { things: { score: 'scores' }, where: ' in the arcade' },
	photos: { things: { album: ['album', 'albums'] }, where: ' on Grain' },
	rainshare: { things: { ask: ['ask', 'asks'] }, where: ' on Rainshare' }
};

const count = (counts: unknown, key: string): number => {
	const n = counts && typeof counts === 'object' ? (counts as Record<string, unknown>)[key] : 0;
	return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0;
};

/** The room's channel in a sentence, as the site has it (channelName in src/lib/talk/channels.ts). */
export const inChannel = (channel: string | null): string =>
	channel && channel !== 'chat' && Object.hasOwn(CHANNELS, channel)
		? `the ${CHANNELS[channel]} chat`
		: 'the chat';

export type Fresh = { words: string; path: string };

/**
 * A room's page. Its address is its id, but for Grain, which was called Photos and whose id is
 * still `photos` (src/lib/rooms.ts). The old address goes on to the new one, so a message sent
 * before the room was renamed still leads there.
 */
const pathOf = (room: NewsRoom) => (room === 'photos' ? '/grain' : `/${room}`);

/** "6 new messages in the chat and 2 in the Polls chat": its own channel first, then the busiest. */
function newLines(counts: unknown): Fresh | null {
	const by = Object.keys(CHANNELS)
		.map((channel) => ({ channel, n: count(counts, `chat:${channel}`) }))
		.filter(({ n }) => n)
		.sort((a, b) => Number(b.channel === 'chat') - Number(a.channel === 'chat') || b.n - a.n);
	if (!by.length) return null;
	const named = by.length > 3 ? by.slice(0, 2) : by;
	const rest = by.slice(named.length);
	const parts = named.map(
		({ channel, n }, i) =>
			`${n}${i ? '' : n === 1 ? ' new message' : ' new messages'} in ${inChannel(channel)}`
	);
	if (rest.length)
		parts.push(`${rest.reduce((sum, { n }) => sum + n, 0)} in ${rest.length} other channels`);
	const only = by.length === 1 && by[0].channel !== 'chat' ? `?channel=${by[0].channel}` : '';
	return { words: AND.format(parts), path: `/chat${only}` };
}

/** "1 new poll and 3 new comments on polls", or null when what is new there wasn't said. */
function newThings(room: NewsRoom, counts: unknown): Fresh | null {
	if (room === 'chat') return newLines(counts);
	const { things, where } = THINGS[room];
	const parts = Object.entries<[string, string] | string>(things).flatMap(([what, words]) => {
		const n = count(counts, `${room}:${what}`);
		if (!n) return [];
		return [typeof words === 'string' ? `new ${words}` : `${n} new ${words[n === 1 ? 0 : 1]}`];
	});
	if (!parts.length) return null;
	const said = AND.format(parts) + where;
	return { words: said[0].toUpperCase() + said.slice(1), path: pathOf(room) };
}

const roomsNamed = (rooms: readonly NewsRoom[]) =>
	`New in ${AND.format(rooms.map((room) => NEWS_WORDS[room]))}`;

/**
 * What is new in these rooms, and where to go for it: for each its own words
 * and page, then together any where all that is known is that there is
 * something ("New in the chat and the polls", which opens Home), as from a
 * page left open since before the site said what. Nobody's name, and nothing
 * of what they wrote. Empty for no room the site has news from.
 *
 * A number can be less than there is: only what is written by members whose
 * sign-in lets the site say so is counted.
 */
export function newIn(rooms: readonly unknown[], counts?: unknown): Fresh[] {
	const known = NEWS_ROOMS.filter((room) => rooms.includes(room));
	const said = known.map((room) => newThings(room, counts));
	const rest = known.filter((_, i) => !said[i]);
	return [
		...said.filter((it) => it !== null),
		...(rest.length
			? [{ words: roomsNamed(rest), path: rest.length === 1 ? pathOf(rest[0]) : '/' }]
			: [])
	];
}

export function newsPush(
	rooms: readonly unknown[],
	counts?: unknown,
	now = Date.now()
): PushMessage | null {
	const fresh = newIn(rooms, counts);
	if (!fresh.length) return null;
	const about = { tag: 'rooms:news', at: now };
	if (fresh.length === 1) return { title: fresh[0].words, url: fresh[0].path, ...about };
	return {
		title: roomsNamed(NEWS_ROOMS.filter((room) => rooms.includes(room))),
		body: `${fresh.map(({ words }) => words).join('. ')}.`,
		url: '/',
		...about
	};
}

/**
 * What someone has missed, as room_news_take in 010_news_counts.sql gives it.
 * `about` counts what is about them (`replies`) and what is new in the rooms
 * (`polls:comment`).
 */
export type Missed = { every?: unknown; rooms?: unknown; about?: unknown };

const ABOUT_THEM: [kind: string, one: string, more: string][] = [
	['mentions', 'mention of you', 'mentions of you'],
	['replies', 'reply to you', 'replies to you'],
	['comments', 'comment on your polls', 'comments on your polls']
];

/**
 * A digest: its name, and a line for each kind of thing about them that they
 * weren't told of at the time, then what is new in the rooms. Null when
 * there is nothing to say.
 */
export function digest({ every, rooms, about }: Missed): { name: string; lines: string[] } | null {
	const lines = ABOUT_THEM.flatMap(([kind, one, more]) => {
		const n = count(about, kind);
		return n ? [`${n} ${n === 1 ? one : more}`] : [];
	});
	lines.push(...newIn(Array.isArray(rooms) ? rooms : [], about).map(({ words }) => words));
	return lines.length
		? { name: every === 'day' ? 'Your daily digest' : 'Your weekly digest', lines }
		: null;
}

/** A digest opens Home, which says what is new in each room. */
export function digestPush(missed: Missed, now = Date.now()): PushMessage | null {
	const it = digest(missed);
	return (
		it && { title: it.name, body: `${it.lines.join('. ')}.`, url: '/', tag: 'digest', at: now }
	);
}
