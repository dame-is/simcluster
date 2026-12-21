/**
 * How many new things each room holds for the member, now: what the rooms
 * have read (src/lib/data/store.svelte.ts, and the Rainshare board once it
 * has been opened), counted from when each room was last looked at
 * (./looked.svelte.ts), and for chat lines from how far each channel has
 * been read (src/lib/talk/channels.svelte.ts), by ./news.ts. Home's tiles
 * and pulls, the card for a room, and the map of the rooms all show it.
 *
 * A room the member has muted is left out, so none of those says anything
 * is new in it (./follow.ts).
 */

import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
import { talk } from '#lib/talk/channels.svelte.ts';
import { heard } from './follow.ts';
import { following } from './follow.svelte.ts';
import { looked } from './looked.svelte.ts';
import { newsOf, type News } from './news.ts';

class Counts {
	/** Nothing until the rooms have been read once, so a count does not climb as they open. */
	byRoom = $derived.by((): News => {
		const me = store.me;
		const status = store.shared?.status;
		if (!me || !looked.since || (status !== 'live' && status !== 'error')) return {};
		const board = rainshare.space;
		const asks = board && board.status === 'live' ? board.asks : null;
		const all = newsOf(store.db, me.id, (room) => looked.at(room), {
			now: clock.now,
			asks,
			seen: (channel) => talk.seenAt(channel)
		});
		return heard(all, following.chosen);
	});
}

export const news = new Counts();
