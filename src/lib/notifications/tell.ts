/**
 * Which notifications a tab nobody is looking at tells its computer about,
 * and what each says (./tell.svelte.ts shows them, docs/notifications.md,
 * "From an open tab"). They are what the bell counts, so the two never
 * disagree.
 *
 * Pure, so it can be tested without a browser.
 */

import { SITE_NAME } from '#lib/site.ts';
import { sitePath, wanted, type Kind, type RelayReason } from '#lib/push/config.ts';
import { counts, isNewSince, whoLine, type Note } from './notes.ts';

/** What has been told, or seen before the tab was put away: each one's key, and when it happened. */
export type Told = Readonly<Record<string, number>>;

export type Notice = {
	title: string;
	body?: string;
	/** Where pressing it goes: a path on this site. */
	url: string;
	/** One with the same tag takes the place of the last, the consumer's pushes included. */
	tag: string;
	at: number;
};

/** How many are kept track of. The bell holds a few hundred at the very most, and only new ones matter here. */
export const TOLD_KEPT = 300;
/** The most shown one by one at a time: more than that come as one line. */
export const MOST_AT_ONCE = 3;
/** How far a writer's clock can be behind this one, and their line still count as after the tab was put away. */
const LEEWAY_MS = 2 * 60_000;

/**
 * The kinds that bring something new to read each time, so each is told even
 * when the bell gathers it with the one before. Of the rest (votes,
 * reactions, someone beating a score) only the first of a day is.
 */
const EACH = new Set([
	'mention',
	'summon',
	'reply',
	'reply-to-you',
	'also-reply',
	'comment',
	'also-comment',
	'answer',
	'answer-reply',
	'also-answer-reply',
	'quote',
	'report'
]);

export const keyOf = (note: Note) => (EACH.has(note.kind) ? `${note.id} ${note.at}` : note.id);

/** What is read back from where it is kept, with anything that isn't a time left out. */
export function toldFrom(kept: unknown): Told {
	if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return {};
	return Object.fromEntries(
		Object.entries(kept).filter(([, at]) => typeof at === 'number' && Number.isFinite(at))
	);
}

/** What has been told, with these added, and the oldest let go of. */
export function telling(told: Told, notes: readonly Note[]): Told {
	const all = { ...told, ...Object.fromEntries(notes.map((note) => [keyOf(note), note.at])) };
	const entries = Object.entries(all);
	if (entries.length <= TOLD_KEPT) return all;
	return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, TOLD_KEPT));
}

/** What the bell has as new now: what the person could have seen, so none of it is told once they look away. */
export const waiting = (notes: readonly Note[], seen: number, blueskySeen: number) =>
	notes.filter((note) => counts(note) && isNewSince(note, seen, blueskySeen));

export type Since = {
	/** When the tab was last looked at. */
	since: number;
	/** How far the list has been read, here and in the Bluesky app. */
	seen: number;
	blueskySeen: number;
	told: Told;
	/** The pushes this device has had while the tab was open (marksOf), and when each came: what they told of isn't told again. */
	pushed: ReadonlyMap<string, number>;
	/** The kinds a push to this device tells of without the page hearing about it (Apple's, docs/push.md). */
	covered?: readonly Kind[];
};

/** Those to tell of now, oldest first. The time away is left out: it is for when they are back. */
export function toTell(notes: readonly Note[], options: Since): Note[] {
	const { since, seen, blueskySeen, told, pushed, covered } = options;
	return waiting(notes, seen, blueskySeen)
		.filter((note) => {
			if (note.source === 'away' || note.at <= since - LEEWAY_MS || keyOf(note) in told) {
				return false;
			}
			if (covered?.length && pushKind(note, covered)) return false;
			const came = Math.max(pushed.get(note.href ?? '') ?? 0, pushed.get(tagOf(note)) ?? 0);
			return note.at > came;
		})
		.sort((a, b) => a.at - b.at);
}

/** The tag every push and notice from the chat has, so that the newest takes the last one's place. */
const CHAT_TAG = 'rooms:chat';

/**
 * What a push is remembered by, to find the notification it was about: its
 * tag, or where it opens for one from the chat, whose tag they all share.
 * A comment on a poll is found by its poll.
 */
export function marksOf(push: { path: string; tag?: string }): string[] {
	const marks = push.path === '/notifications' ? [] : [push.path];
	return push.tag && push.tag !== CHAT_TAG ? [...marks, push.tag] : marks;
}

/** Why a push is sent about each kind of thing in the group, for those one is sent about. */
const WHY: Readonly<Record<string, RelayReason>> = {
	summon: 'call',
	mention: 'mention',
	'reply-to-you': 'reply',
	'answer-reply': 'answer-reply',
	comment: 'comment',
	report: 'report'
};

/** Whether a push of one of these kinds is sent about this (docs/push.md). */
function pushKind(note: Note, kinds: readonly Kind[]): boolean {
	if (note.source === 'announcement') return kinds.includes('announcements');
	if (note.source === 'group') {
		const why = note.room === 'forum' ? undefined : WHY[note.kind];
		return !!why && wanted(kinds, why);
	}
	const told = ['reply', 'quote', 'mention', 'follow'];
	return note.source === 'bluesky' && kinds.includes('bluesky') && told.includes(note.kind);
}

/** The tag a push about the same thing has (consumer/lib/push/messages.ts), or one of its own. */
function tagOf(note: Note): string {
	if (note.source === 'announcement') return `announcement:${note.id.split('/').at(-1)}`;
	if (note.kind === 'report') return 'reports';
	if (note.source === 'group' && /^\/chat[?#]/.test(note.href ?? '') && note.kind !== 'reaction') {
		return CHAT_TAG;
	}
	const post = /^bluesky \S+ at:\/\/([^/]+)\/[^/]+\/([^/]+)$/.exec(note.id);
	return post ? `bluesky:${post[1]}/${post[2]}` : `note:${note.id}`;
}

export function noticeOf(note: Note): Notice {
	const url = sitePath(note.href) ? note.href : '/notifications';
	const rest = { url, tag: tagOf(note), at: note.at };
	if (note.source === 'announcement') return { title: SITE_NAME, body: note.quote, ...rest };
	const who = whoLine(
		note.who.map((w) => w.name),
		note.count
	);
	const line = `${who ? `${who} ` : ''}${note.verb}${note.subject ? ` “${note.subject}”` : ''}`;
	return { title: line, body: note.quote, ...rest };
}

/** What to show for these: each on its own, or one line for a crowd, as when a laptop wakes. */
export function noticesFor(notes: readonly Note[]): Notice[] {
	if (notes.length <= MOST_AT_ONCE) return notes.map(noticeOf);
	return [
		{
			title: `${notes.length} new notifications`,
			body: noticeOf(notes.at(-1)!).title,
			url: '/notifications',
			tag: 'note:several',
			at: notes.at(-1)!.at
		}
	];
}
