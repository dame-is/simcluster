/**
 * What the Bluesky messages say (docs/messages.md), and what a reply to one
 * means. Pure, so it can be tested.
 *
 * Bluesky can read direct messages. So one says what happened, where and how
 * many times, and never who it was or what they wrote: the rooms are
 * members-only, and so is who is in them. A link to a line in the chat holds its writer's DID, so
 * links stop at the room.
 */

import {
	digestEvery,
	NOTICE_KINDS,
	RELAY_REASONS,
	SITE,
	wanted,
	type NoticeKind,
	type RelayReason
} from '../push/names.ts';
import {
	BACK_ROOM,
	clip,
	digest,
	inChannel,
	newIn,
	reported,
	sitePath,
	type Missed
} from '../push/messages.ts';

/** What someone can be messaged about: the site's `MESSAGE_KINDS` in src/lib/dm/dm.ts. */
export const MESSAGE_KINDS = NOTICE_KINDS;
export type MessageKind = NoticeKind;

/** A message as chat.bsky.convo.sendMessage takes it: words, and which of them are links, by their bytes. */
export type ChatMessage = {
	text: string;
	facets: {
		index: { byteStart: number; byteEnd: number };
		features: { $type: 'app.bsky.richtext.facet#link'; uri: string }[];
	}[];
};

/** News from the queue (dm_take in consumer/sql/011_dm_pace.sql). Nothing in it is trusted: a member's browser wrote the first kind. */
export type News =
	| { kind: 'rooms'; why?: unknown; room?: unknown; path?: unknown }
	| { kind: 'announcements'; text?: unknown; link?: unknown }
	/** Rooms with something new and how much, or with `every` a digest. */
	| ({ kind: 'news' } & Missed);

/** The most a message says before it leaves the rest to the site. Bluesky takes 1,000 characters. */
const MOST = 850;

type Piece = { text: string; uri?: string };

/** Put pieces together, some of them links, with where each link is counted in bytes. */
function put(pieces: Piece[]): ChatMessage {
	let text = '';
	const facets: ChatMessage['facets'] = [];
	for (const piece of pieces) {
		const byteStart = Buffer.byteLength(text);
		text += piece.text;
		if (piece.uri) {
			facets.push({
				index: { byteStart, byteEnd: Buffer.byteLength(text) },
				features: [{ $type: 'app.bsky.richtext.facet#link', uri: piece.uri }]
			});
		}
	}
	return { text, facets };
}

const link = (uri: string): Piece => ({ text: uri.replace(/^https?:\/\//, ''), uri });

const SETTINGS = link(`${SITE}/settings/notifications`);
/** What every message ends with: how to have fewer of them, and then how to have none. */
const FOOT: Piece[] = [
	{ text: '\n\nChange what you get: ' },
	SETTINGS,
	{ text: '\nReply STOP to stop.' }
];

/** The channel of the chat that a line's address names, or null for the chat's own. */
function channelIn(path: unknown): string | null {
	const query = typeof path === 'string' ? path.split('#')[0].split('?')[1] : undefined;
	const channel = new URLSearchParams(query).get('channel');
	return channel && /^[a-z0-9-]{1,32}$/.test(channel) ? channel : null;
}

/** The room something happened in, as a link that says nothing of whose it was. */
export function roomLink(room: unknown, path: unknown): string {
	if (room === 'polls' || room === 'icebreakers') return `${SITE}/${room}`;
	if (room !== 'chat' && room !== 'forum') return `${SITE}/notifications`;
	const channel = channelIn(path);
	return `${SITE}/chat${channel ? `?channel=${channel}` : ''}`;
}

function said(why: RelayReason, room: unknown, path: unknown, times: number): string | null {
	const more = times > 1 ? ` ${times} times` : '';
	const where =
		room === 'polls'
			? 'in a poll'
			: room === 'icebreakers'
				? 'in Icebreakers'
				: room === 'forum'
					? 'in the forum'
					: `in ${inChannel(channelIn(path))}`;
	switch (why) {
		case 'call':
			return `You were called to ${inChannel(channelIn(path))}${more}`;
		case 'mention':
			return `You were mentioned${more} ${where}`;
		case 'reply':
			return times > 1 ? `${times} replies to you ${where}` : `Someone replied to you ${where}`;
		case 'thread-reply':
			return times > 1 ? `${times} replies to your thread` : 'Someone replied to your thread';
		case 'answer-reply':
			return times > 1 ? `${times} replies to your answer` : 'Someone replied to your answer';
		case 'comment':
			return times > 1 ? `${times} comments on your poll` : 'Someone commented on your poll';
		case 'report':
			return reported(room, times);
	}
}

/** One message with everything waiting for someone, or null when there is nothing in it to say. */
export function newsMessage(items: readonly News[]): ChatMessage | null {
	const counted = new Map<
		string,
		{ why: RelayReason; room: unknown; path: unknown; uri: string; n: number }
	>();
	const announced: Piece[][] = [];
	const rooms: unknown[] = [];
	const counts: Record<string, number> = {};
	const digests: Piece[][] = [];
	for (const item of items) {
		if (item.kind === 'announcements') {
			const text = typeof item.text === 'string' ? clip(item.text, 500) : '';
			if (!text) continue;
			announced.push([
				{ text: `Announcement: ${text}\n` },
				// As a push has it: a page of the site, or the one that has an announcement's links.
				link(
					SITE +
						(typeof item.link === 'string' && sitePath(item.link) ? item.link : '/notifications')
				)
			]);
			continue;
		}
		if (item.kind === 'news' && item.every) {
			const it = digest(item);
			if (it) {
				const said = it.lines.map((line) => `• ${line}\n`).join('');
				digests.push([{ text: `${it.name}:\n${said}` }, link(SITE)]);
			}
			continue;
		}
		if (item.kind === 'news') {
			if (Array.isArray(item.rooms)) rooms.push(...item.rooms);
			for (const [what, n] of Object.entries(item.about ?? {}))
				if (typeof n === 'number') counts[what] = (counts[what] ?? 0) + n;
			continue;
		}
		const why = item.why as RelayReason;
		if (!RELAY_REASONS.includes(why) || !said(why, item.room, item.path, 1)) continue;
		// Every report is read in one place, so it is counted by the room it was in.
		const report = why === 'report';
		const uri = report ? SITE + BACK_ROOM : roomLink(item.room, item.path);
		const key = `${why} ${report ? item.room : uri}`;
		const same = counted.get(key);
		if (same) same.n++;
		else counted.set(key, { why, room: item.room, path: item.path, uri, n: 1 });
	}
	const lines = [
		...[...counted.values()]
			.sort((a, b) => RELAY_REASONS.indexOf(a.why) - RELAY_REASONS.indexOf(b.why))
			.map(({ why, room, path, uri, n }): Piece[] => [
				{ text: `${said(why, room, path, n)}: ` },
				link(uri)
			]),
		...announced,
		...newIn(rooms, counts).map(({ words, path }): Piece[] => [
			{ text: `${words}: ` },
			link(SITE + path.replace(/^\/$/, ''))
		]),
		...digests
	];
	if (!lines.length) return null;
	const pieces: Piece[] = [];
	let length = 0;
	for (const line of lines) {
		length += line.reduce((n, p) => n + p.text.length + 1, 0);
		if (length > MOST && pieces.length) {
			pieces.push({ text: '\nMore: ' }, link(`${SITE}/notifications`));
			break;
		}
		pieces.push(...(pieces.length ? [{ text: '\n' }] : []), ...line);
	}
	return put([...pieces, ...FOOT]);
}

/** The first message, which shows them that messages arrive. How many a day is dm_take's to keep to, and it counts only what is about them and the rooms. */
export function welcome(kinds: readonly MessageKind[]): ChatMessage {
	const what = [
		wanted(kinds, 'mention') && 'mentions',
		wanted(kinds, 'reply') && 'replies',
		wanted(kinds, 'comment') && 'comments on your polls',
		wanted(kinds, 'report') && 'reports from members',
		kinds.includes('announcements') && 'announcements',
		kinds.some((kind) => kind.startsWith('room:')) && 'what’s new in the rooms you picked',
		digestEvery(kinds) && `a ${digestEvery(kinds) === 'day' ? 'daily' : 'weekly'} digest`
	].filter((words) => typeof words === 'string');
	const list = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(what);
	const counts = kinds.some(
		(k) => !['announcements', 'reports'].includes(k) && !k.startsWith('digest:')
	);
	const most = counts ? ' Three a day at most, not counting announcements and digests.' : '';
	return put([{ text: `You’ll get messages here from simcluster.net: ${list}.${most}` }, ...FOOT]);
}

/** The answers to STOP and to START. */
export const stopped = (): ChatMessage =>
	put([
		{ text: 'Okay, no more messages. Reply START to get them again, or change what you get: ' },
		SETTINGS
	]);
export const started = (): ChatMessage => put([{ text: 'Okay, you’ll get them again.' }, ...FOOT]);

const STOP = /^\W*(stop|unsubscribe|opt out)\W*$/i;
const START = /^\W*(start|unstop|resume)\W*$/i;

export type Word = { word: 'stop' | 'start'; at: number };

/** The last STOP or START `did` said after `since`, in a page of a conversation's messages, or null. */
export function lastWord(messages: unknown, did: string, since: number): Word | null {
	let last: Word | null = null;
	for (const m of Array.isArray(messages) ? messages : []) {
		if (m?.sender?.did !== did || typeof m.text !== 'string') continue;
		const at = Date.parse(m.sentAt);
		if (!(at > since) || (last && at <= last.at)) continue;
		if (STOP.test(m.text)) last = { word: 'stop', at };
		else if (START.test(m.text)) last = { word: 'start', at };
	}
	return last;
}

/** Why Bluesky wouldn't let a message through, as dm_people keeps it, or null when it is something else. */
export function refusal(e: {
	name?: string;
	message?: string;
}): 'follow' | 'off' | 'blocked' | 'gone' | null {
	switch (e.name) {
		case 'NotFollowedBySender':
			return 'follow';
		case 'MessagesDisabled':
		case 'ConvoLocked':
			return 'off';
		case 'BlockedActor':
		case 'BlockedSubject':
			return 'blocked';
		case 'AccountSuspended':
		case 'RecipientNotFound':
			return 'gone';
		case 'InvalidRequest': {
			// The same, from before these had names of their own.
			const message = e.message ?? '';
			if (/follow/i.test(message)) return 'follow';
			if (/block/i.test(message)) return 'blocked';
			return /disabled|not accept/i.test(message) ? 'off' : null;
		}
		default:
			return null;
	}
}
