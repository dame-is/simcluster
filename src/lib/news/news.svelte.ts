/**
 * How many new things each room holds for the member, now: what the rooms
 * have read (src/lib/data/store.svelte.ts, and the Rainshare board and the
 * Photos room's pool once each has been opened), counted from when each room was last looked at
 * (./looked.svelte.ts), and for chat lines from how far each channel has
 * been read (src/lib/talk/channels.svelte.ts), by ./news.ts. Home's tiles
 * and pulls, the card for a room, and the map of the rooms all show it.
 *
 * A room the member has muted is left out, so none of those says anything
 * is new in it (./watch.ts).
 */

import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { photos } from '#lib/photos/photos.svelte.ts';
import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
import { talk } from '#lib/talk/channels.svelte.ts';
import { heard } from './watch.ts';
import { watching } from './watch.svelte.ts';
import { looked } from './looked.svelte.ts';
import { newsOf, type News } from './news.ts';

class Counts {
	/** Nothing until the rooms have been read once this visit, so a count does not climb as they catch up. */
	byRoom = $derived.by((): News => {
		const me = store.me;
		const status = store.shared?.status;
		if (!me || !looked.since || store.loading || (status !== 'live' && status !== 'error')) {
			return {};
		}
		const board = rainshare.space;
		const asks = board && board.status === 'live' ? board.asks : null;
		const pool = photos.space;
		// Albums by someone hidden from the member are not counted, as the Photos room doesn't show them
		// (src/lib/blocks). The Rainshare board shows everyone's asks, so they all count.
		const albums =
			pool && pool.status === 'live' ? pool.albums.filter((a) => !hidden.sight(a.repo)) : null;
		const all = newsOf(store.db, me.id, (room) => looked.at(room), {
			now: clock.now,
			asks,
			albums,
			seen: (channel) => talk.seenAt(channel)
		});
		return heard(all, watching.chosen);
	});
}

export const news = new Counts();
