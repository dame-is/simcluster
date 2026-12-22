/**
 * Every room has a channel of its own: a chat for the people in it. A line
 * of chat names the room whose channel it is in (`channel` on the record),
 * and a line that names none is in the chat room's own channel, which is
 * where every line written before rooms had channels still is.
 *
 * Talk in a room goes into that room's channel, from the chat that opens
 * over the room (./ChannelPanel.svelte). The chat room holds every channel,
 * with a list to switch between them, so a channel can be read and joined
 * from there as well (src/routes/chat). A room inside a room (Landmarks'
 * rooms) talks in the channel of the room it is in, as the people in it are
 * in that room.
 *
 * Pure, so it can be tested without a browser.
 */

import type { Message } from '#lib/data/types.ts';
import { ROOMS, roomById, roomForPath, type Room, type RoomId } from '#lib/rooms.ts';

/** A channel is named by its room. */
export type ChannelId = RoomId;

/** The chat room's own channel: where a line that names no channel is. */
export const MAIN: ChannelId = 'chat';

/** Every channel, in the order the rooms are listed: the chat room's own first. */
export const CHANNELS: readonly ChannelId[] = ROOMS.map((room) => room.id);

const KNOWN = new Set<string>(CHANNELS);

/**
 * The channel a record's `channel` names: the chat room's own when it names
 * none, and null when it names one this site has no room for (a room a
 * later version of the site has, say, or one that has closed), so that
 * line is left out rather than shown in the wrong place.
 */
export function channelOf(value: unknown): ChannelId | null {
	if (value === undefined || value === null || value === '') return MAIN;
	return typeof value === 'string' && KNOWN.has(value) ? (value as ChannelId) : null;
}

/** The channel of the room a page is in, or null on Home, the pages that are not rooms and a room that has closed. */
export function channelForPath(pathname: string): ChannelId | null {
	const room = roomForPath(pathname);
	return room && KNOWN.has(room.id) ? room.id : null;
}

/** The room a channel belongs to. */
export const roomOf = (channel: ChannelId): Room => roomById(channel)!;

/** Where a channel is read in full: the chat room, on that channel. */
export const channelHref = (channel: ChannelId): '/chat' | `/chat?channel=${ChannelId}` =>
	channel === MAIN ? '/chat' : `/chat?channel=${channel}`;

/** The channel the chat room's address asks for: its own when it asks for none, or for one there is not. */
export const channelInSearch = (search: { get(name: string): string | null }): ChannelId =>
	channelOf(search.get('channel') ?? undefined) ?? MAIN;

/** A channel in a sentence: "the chat", or "the Polls chat". */
export const channelName = (channel: ChannelId): string =>
	channel === MAIN ? 'the chat' : `the ${roomOf(channel).name} chat`;

/** The lines in one channel, in the order they came. */
export const linesIn = (messages: readonly Message[], channel: ChannelId): Message[] =>
	messages.filter((line) => line.channel === channel);

/**
 * A line as the log shows it, by its key and where it stands in the
 * channel's order: by time, and lines from the same millisecond by id, as
 * the rooms sort them (src/lib/atproto/records.ts).
 */
export type Mark = { key: string; at: number; id: string };

const later = (a: Mark, b: Mark) => a.at > b.at || (a.at === b.at && a.id > b.id);

/**
 * How many lines at the foot of a log came after `last`, the line that was
 * at its foot before: the new ones. Lines that go in above it are not new.
 * Those are older lines read late: a repo pulled after the others on
 * opening, or someone's lines held back until it is known whether they
 * block the member (src/lib/blocks). If `last` has gone (taken down, or now
 * part of a stub), whatever comes after where it stood is new. With nothing
 * at the foot before, nothing is.
 */
export function newAtFoot(lines: readonly Mark[], last: Mark | null): number {
	if (!last) return 0;
	const at = lines.findLastIndex((line) => line.key === last.key);
	if (at >= 0) return lines.length - 1 - at;
	let n = 0;
	while (n < lines.length && later(lines[lines.length - 1 - n], last)) n++;
	return n;
}

/**
 * How many lines in a channel someone has not seen: written by someone else
 * after `seen`, the time of the last line they saw there. A stub where
 * someone hidden wrote (src/lib/blocks) isn't counted.
 */
export function unseenIn(
	messages: readonly Message[],
	channel: ChannelId,
	me: string | null,
	seen: number
): number {
	let count = 0;
	for (const line of messages) {
		if (line.channel === channel && line.at > seen && line.by.id !== me && !line.veil) count++;
	}
	return count;
}
