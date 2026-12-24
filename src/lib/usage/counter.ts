/**
 * Counting this tab's visits: the layout says where it is and as what, and
 * this sends it on (docs/usage.md). ./usage.ts works out what a visit counts
 * as. It holds what this page has counted since it was loaded, and keeps in
 * the browser where it has been today and this month, which is never sent.
 *
 * Only the live site counts (__USAGE__, vite.config.ts): not a preview, nor
 * the site as it is run while being worked on. Nothing waits for it, and
 * nothing is said when it fails.
 */

import { call, PushServerError } from '#lib/push/registry.ts';
import { readCounted, visit, type Counted, type Place, type Visit, type Who } from './usage.ts';

const KEY = 'simcluster:counted';

export type Kept = {
	read: () => Counted | null;
	/** False when the browser wouldn't keep it. */
	write: (counted: Counted) => boolean;
};

const inBrowser: Kept = {
	read: () => {
		try {
			return readCounted(localStorage.getItem(KEY));
		} catch {
			return null;
		}
	},
	write: (counted) => {
		try {
			localStorage.setItem(KEY, JSON.stringify(counted));
			return true;
		} catch {
			return false;
		}
	}
};

/** Sent even if the tab closes behind it. */
const toDatabase = (visits: Visit[]) =>
	call<void>('site_opened', { p_items: visits }, undefined, true);

export class Counter {
	#on: boolean;
	#kept: Kept;
	#send: (visits: Visit[]) => Promise<unknown>;
	/** Where this tab was counted last. */
	#at: Place | null = null;

	constructor(on: boolean, kept = inBrowser, send = toDatabase) {
		this.#on = on;
		this.#kept = kept;
		this.#send = send;
	}

	/** This tab is somewhere. Moving about inside a room is no other visit, and the first is to the site as well. */
	async open(place: Place, who: Who, now = Date.now()) {
		if (!this.#on || place === this.#at) return;
		const places: Place[] = this.#at === null ? ['site', place] : [place];
		this.#at = place;
		const { visits, counted } = visit(places, who, this.#kept.read(), now);
		// A browser that keeps nothing would be new every time, so its visits are counted and it isn't.
		if (!this.#kept.write(counted)) for (const one of visits) one.day = one.month = false;
		try {
			await this.#send(visits);
		} catch (e) {
			// A database without 013 has nowhere to put it, and won't have the next time either.
			if (e instanceof PushServerError && e.status === 404) this.#on = false;
		}
	}
}

/** A browser that says it is being driven by a program (a test, a crawler) is not a visit. */
export const counter = new Counter(
	typeof __USAGE__ !== 'undefined' &&
		__USAGE__ &&
		typeof navigator !== 'undefined' &&
		!navigator.webdriver
);
