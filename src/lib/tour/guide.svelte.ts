/**
 * The tour as the page shows it: whether it is out, where the person has
 * got to, and what it suggests next from where they are (./steps.ts). The
 * site's tools have its button and card (src/lib/ui/Header.svelte), Home
 * ticks off its rooms and points to the next one (src/lib/floor/), and the
 * Rooms page under Settings brings it back once it has been put away, by the person or
 * by itself when it was all done (./TourNote.svelte).
 *
 * It is for members: everything on its list is in the members' rooms. It
 * waits until the person's account has been read, so a tour put away on
 * another device is not shown here for a moment and then taken away.
 *
 * A room counts as gone into once the tour has seen it open, or once the
 * person has looked in it at all (src/lib/news), which started before there
 * was a tour, so someone who has been coming for weeks finds most rooms
 * ticked off already.
 *
 * What is optional (`extras`) is about this device, and read from it as it
 * stands: whether the site is on its home screen (src/lib/install) and
 * whether it is sent notifications (src/lib/push).
 */

import { page } from '$app/state';
import { access } from '#lib/atproto/access.svelte.ts';
import { homeScreen } from '#lib/install/install.svelte.ts';
import { looked } from '#lib/news/looked.svelte.ts';
import { push } from '#lib/push/push.svelte.ts';
import { roomForPath } from '#lib/rooms.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	extrasOf,
	isOut,
	nextOf,
	nextRoom,
	progressOf,
	type Next,
	type Offered,
	type Progress
} from './steps.ts';
import { tour } from './tour.svelte.ts';

class Guide {
	/** Whether it is known how far the person has got: for a member whose settings have been read. */
	get known(): boolean {
		return access().kind === 'member' && tour.whose !== null && settings.sync !== 'reading';
	}

	/** Whether the tour is on the screen: not put away, or all done and only just going. */
	get on(): boolean {
		return this.known && (isOut(tour.record) || tour.leaving);
	}

	/** Whether the tour has been shown to the person before, on any device. */
	get greeted(): boolean {
		return !!tour.record.greeted;
	}

	/** The rooms gone into. */
	seen = $derived(new Set<string>([...tour.record.rooms, ...Object.keys(looked.rooms)]));

	progress: Progress = $derived(progressOf(this.seen, new Set(tour.record.tasks)));

	/** What is optional on this device, and whether it has it. */
	extras: Offered[] = $derived(
		extrasOf({
			seen: homeScreen.seen,
			installed: homeScreen.installed,
			reach: push.state === 'unknown' ? null : push.reach,
			notified: push.state === 'on'
		})
	);

	/** What to do next, from the room this tab is in. */
	next: Next | null = $derived(nextOf(this.progress, roomForPath(page.url.pathname)?.id ?? null));

	/** The room Home points to as the next. */
	nextRoom = $derived(nextRoom(this.next));
}

export const guide = new Guide();
