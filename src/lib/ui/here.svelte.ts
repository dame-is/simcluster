/**
 * Where the page that is open is (src/lib/place.ts), read from its address.
 * The site's tools (Header.svelte) and a room's heading (RoomShell.svelte)
 * both say where you are and offer the way up, and they read it from here
 * so that the two never disagree.
 *
 * Call it inside `$derived`: it reads the address, the clock and the rooms,
 * so it changes as they do.
 */

import { page } from '$app/state';
import { clock } from '#lib/data/clock.svelte.ts';
import { promptOfDay } from '#lib/data/prompts.ts';
import { store } from '#lib/data/store.svelte.ts';
import { placeFor, type Place } from '#lib/place.ts';

export function here(): Place {
	return placeFor(
		page.url.pathname,
		page.url.search,
		clock.now,
		promptOfDay(clock.now, store.db.questions).id
	);
}
