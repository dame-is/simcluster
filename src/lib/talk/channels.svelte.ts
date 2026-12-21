/**
 * The rooms' channels in this tab (./channels.ts): whether the chat over a
 * room is open, which channel is on the screen, what is half written in
 * each and the line it replies to, and how far each has been read.
 *
 * The chat over a room (./ChannelPanel.svelte) stays open from room to room
 * once it is opened, showing each room's channel in turn, until it is put
 * away. In the chat room it is not needed, as every channel is there, and
 * on Home and the pages that are not rooms there is no room to talk in.
 *
 * What has been read is kept in this browser, as the time of the last line
 * seen in each channel, so the chat room's list and a room's Chat button
 * can say how many lines are new. A channel never opened here counts from
 * the first time this browser kept anything, so a visit does not open on
 * hundreds of lines called new.
 */

import { gate } from '#lib/atproto/access.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { roomById } from '#lib/rooms.ts';
import { channelForPath, MAIN, unseenIn, type ChannelId } from './channels.ts';

const KEY = 'simcluster:channels';

type Kept = { since: number; seen: Partial<Record<ChannelId, number>> };

function read(): Kept | null {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		if (!raw || typeof raw !== 'object' || typeof raw.since !== 'number') return null;
		const seen = raw.seen && typeof raw.seen === 'object' ? raw.seen : {};
		return { since: raw.since, seen };
	} catch {
		return null;
	}
}

class Talk {
	/** Whether the chat over a room is open. */
	open = $state(false);
	/** The channel on the screen: in the chat room, or open over a room. Null when none is. */
	viewing = $state<ChannelId | null>(null);

	#kept = $state<Kept>({ since: Date.now(), seen: {} });
	/** What is half written in each channel, for as long as the tab is open. */
	#drafts = new Map<ChannelId, string>();
	/** The line being replied to in each channel, by id, for as long as the tab is open. */
	#replies = new Map<ChannelId, string>();

	constructor() {
		if (typeof window === 'undefined') return;
		const kept = read();
		if (kept) this.#kept = kept;
		else this.#write();
		window.addEventListener('storage', (event) => {
			if (event.key !== KEY) return;
			const next = read();
			if (next) this.#kept = next;
		});
	}

	/** Whether the rooms are open to this person, so there is anywhere to talk. */
	get canTalk(): boolean {
		return gate(roomById('chat')!).kind === 'open';
	}

	/**
	 * The channel open over the page at `pathname`, if the chat over a room
	 * is open and the page is a room other than the chat room.
	 */
	openOver(pathname: string): ChannelId | null {
		if (!this.open || !this.canTalk) return null;
		const channel = channelForPath(pathname);
		return channel && channel !== MAIN ? channel : null;
	}

	show() {
		this.open = true;
	}

	hide() {
		this.open = false;
	}

	toggle() {
		this.open = !this.open;
	}

	draft(channel: ChannelId): string {
		return this.#drafts.get(channel) ?? '';
	}

	keep(channel: ChannelId, text: string) {
		if (text) this.#drafts.set(channel, text);
		else this.#drafts.delete(channel);
	}

	/** The line a reply being written in a channel answers, if one is. */
	replyingTo(channel: ChannelId): string | null {
		return this.#replies.get(channel) ?? null;
	}

	keepReply(channel: ChannelId, id: string | null) {
		if (id) this.#replies.set(channel, id);
		else this.#replies.delete(channel);
	}

	/** The time of the last line read in a channel. */
	seenAt(channel: ChannelId): number {
		return this.#kept.seen[channel] ?? this.#kept.since;
	}

	/** Mark a channel read as far as the line at `at`. */
	saw(channel: ChannelId, at: number) {
		if (at <= this.seenAt(channel)) return;
		// Another tab may have read further: take whichever is later, channel by channel.
		const other = read();
		const seen = { ...other?.seen, ...this.#kept.seen };
		for (const [id, time] of Object.entries(other?.seen ?? {})) {
			seen[id as ChannelId] = Math.max(time ?? 0, seen[id as ChannelId] ?? 0);
		}
		seen[channel] = Math.max(at, seen[channel] ?? 0);
		this.#kept = { since: other?.since ?? this.#kept.since, seen };
		this.#write();
	}

	/** How many lines in a channel are new to this person: none until the rooms are open. */
	unseen(channel: ChannelId): number {
		const me = store.me?.id ?? null;
		if (!me) return 0;
		return unseenIn(store.db.messages, channel, me, this.seenAt(channel));
	}

	#write() {
		try {
			localStorage.setItem(KEY, JSON.stringify(this.#kept));
		} catch {
			// Kept for this tab only, then.
		}
	}
}

export const talk = new Talk();
