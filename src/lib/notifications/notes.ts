/**
 * What a notification is, wherever it comes from: an announcement, something
 * in the group's rooms, something on Bluesky, from someone in the cluster
 * or not, or what happened while the member was away, for one who would
 * rather have that here than as a card. Each source turns what it read into
 * these (./group.ts, ./announcements.ts, ./bluesky.ts, src/lib/away), and
 * the panel shows them in one list, newest first.
 *
 * Pure, so it can be tested without a browser.
 */

import type { RoomId } from '#lib/rooms.ts';

export type Source = 'announcement' | 'group' | 'bluesky' | 'away';

/** Someone a notification is about: their DID, and what to call them. */
export type Who = { id: string; name: string; handle?: string; avatar?: string };

export type Note = {
	/** The same every time the same thing is read, so the list can keep its place and knows what it has shown. */
	id: string;
	source: Source;
	/** What happened, for the icon and for tests: 'reply', 'like', 'poll-closed'… */
	kind: string;
	/** When it happened, or the latest of what it gathers, in milliseconds. */
	at: number;
	/** Who did it, latest first. Empty when nobody in particular did (a poll closing). */
	who: Who[];
	/** How many people did it altogether: more than `who` holds when the list was cut short. */
	count: number;
	/** What they did, after their names: "replied to your thread". Or the whole line, when `who` is empty. */
	verb: string;
	/** What it was done to, in a few words: a thread's title, a poll's question, the start of a post. */
	subject?: string;
	/** Their words, when there are some to show: a reply, a comment, an announcement. */
	quote?: string;
	/** Where pressing it goes: a path on this site, or an address elsewhere. */
	href?: string;
	/** The room whose ink it wears. */
	room?: RoomId;
	/**
	 * Whether it is about the person themselves (a reply to them, a vote in
	 * their poll) rather than news from around the group (a new thread).
	 */
	personal: boolean;
	/** For one from Bluesky: whether whoever did it is in the cluster. */
	cluster?: boolean;
	/** For an announcement: whether the person has dismissed it, so that only the list of announcements shows it. */
	dismissed?: boolean;
};

/**
 * Which notifications a list shows: all of them; the simcluster's (the
 * rooms, announcements, and the cluster on Bluesky); all of Bluesky's; or
 * announcements, which has those the person dismissed from the others too.
 */
export type Filter = 'all' | 'simcluster' | 'bluesky' | 'announcements';
export const FILTERS: readonly Filter[] = ['all', 'simcluster', 'bluesky', 'announcements'];

/** Whether a notification is the simcluster's: the rooms', an announcement, or from the cluster on Bluesky. */
export const fromCluster = (note: Note) => note.source !== 'bluesky' || note.cluster === true;

/** Whether a list narrowed to `filter` shows a notification. */
export function shows(filter: Filter, note: Note): boolean {
	if (filter === 'announcements') return note.source === 'announcement';
	if (note.dismissed) return false;
	if (filter === 'simcluster') return fromCluster(note);
	if (filter === 'bluesky') return note.source === 'bluesky';
	return true;
}

/**
 * Whether a notification counts towards the number on the bell: an
 * announcement, something in the rooms about the person, something on
 * Bluesky from the cluster, or what happened while they were away. News
 * from around the group and Bluesky from elsewhere are listed without
 * counting, and an announcement they dismissed doesn't count.
 */
export const counts = (note: Note) =>
	(note.source === 'announcement' && !note.dismissed) ||
	note.source === 'away' ||
	(note.source === 'group' && note.personal) ||
	(note.source === 'bluesky' && note.cluster === true);

/**
 * Whether a notification is new: dated after `seen`, how far the list here
 * was read, and for one from Bluesky also after `blueskySeen`, how far the
 * person has read in their Bluesky app.
 */
export const isNewSince = (note: Note, seen: number, blueskySeen = 0) =>
	note.at > seen && (note.source !== 'bluesky' || note.at > blueskySeen);

/** How many names a notification spells out before "and N others". */
export const NAMES_SHOWN = 2;

/**
 * Who did it, as the start of a line: "Ada", "Ada and Bo", "Ada, Bo and
 * one other", "Ada, Bo and 3 others".
 */
export function whoLine(names: readonly string[], count = names.length): string {
	const shown = names.slice(0, NAMES_SHOWN);
	const rest = Math.max(0, count - shown.length);
	if (!shown.length) return '';
	if (!rest) return new Intl.ListFormat('en', { type: 'conjunction' }).format(shown);
	return `${shown.join(', ')} and ${rest === 1 ? 'one other' : `${rest} others`}`;
}

/** Text cut to a length for a line in the list, at a word where it can be, with an ellipsis. */
export function snippet(text: string, max = 140): string {
	const one = text.replace(/\s+/g, ' ').trim();
	if ([...one].length <= max) return one;
	const cut = [...one].slice(0, max).join('');
	const space = cut.lastIndexOf(' ');
	return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, '')}…`;
}

/** Notifications from every source, newest first, the same one never twice. */
export function together(...lists: readonly (readonly Note[])[]): Note[] {
	const seen = new Set<string>();
	return lists
		.flat()
		.filter((note) => (seen.has(note.id) ? false : (seen.add(note.id), true)))
		.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** How many are new, of those that count towards the bell. */
export const unread = (notes: readonly Note[], seen: number, blueskySeen = 0) =>
	notes.filter((note) => counts(note) && isNewSince(note, seen, blueskySeen)).length;

/**
 * A local calendar day for a time, which events are gathered by: three
 * votes in one poll on one day are one notification, and a vote the next
 * day is another. Given an offset in minutes (as getTimezoneOffset gives
 * it), so tests can fix it.
 */
export function dayKey(at: number, offset = new Date(at).getTimezoneOffset()): number {
	return Math.floor((at - offset * 60_000) / 86_400_000);
}
