/**
 * Notices from an open tab: with the site open but none of it in view, the
 * computer shows what the bell counts as it comes in. It is for a computer,
 * where tabs stay open behind other things, and off until someone turns it
 * on for the browser, on the Notifications page in Settings
 * (./TabSettings.svelte). docs/notifications.md, "From an open tab".
 *
 * Nothing more is sent anywhere for these: a tab put away goes on reading
 * the rooms, more slowly (src/lib/atproto/rooms.svelte.ts), and this shows
 * what ./tell.ts picks out of what it read. They go up through the service
 * worker, so pressing one opens its page as pressing a push does.
 *
 * Several tabs can be open. Each one in view holds a lock, so the others can
 * tell that the person is looking at the site, and they take turns at
 * telling, so one thing is told once. What has been told is kept in this
 * browser until someone else signs in.
 */

import { untrack } from 'svelte';
import { whenAccountChanges } from '#lib/atproto/account-changes.svelte.ts';
import { push } from '#lib/push/push.svelte.ts';
import { SITE_NAME } from '#lib/site.ts';
import { notifications } from './notifications.svelte.ts';
import { seen } from './seen.svelte.ts';
import {
	marksOf,
	noticesFor,
	telling,
	toldFrom,
	toTell,
	waiting,
	type Notice,
	type Told
} from './tell.ts';

const KEY = 'simcluster:tab-notices';
const TOLD = 'simcluster:told';
/** Held by each tab in view, and by whichever tab is telling. */
const LOOKING = 'simcluster:looking';
const TELLING = 'simcluster:telling';

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// For this visit only, then.
	}
}

const inView = () => document.visibilityState !== 'hidden';

/** Do something while no other tab is at it. A browser with no locks just does it. */
const inTurn = (work: () => Promise<void>): Promise<void> =>
	navigator.locks ? navigator.locks.request(TELLING, work) : work();

/** Whether a tab of the site is in view. */
async function lookedAt(): Promise<boolean> {
	if (inView()) return true;
	const locks = await navigator.locks?.query();
	return !!locks?.held?.some((lock) => lock.name === LOOKING);
}

class TabNotices {
	/** What this browser lets the site do: null when it can't show notifications at all. */
	permission = $state<NotificationPermission | null>(null);
	#chosen = $state(false);
	/** True once one has been shown to say what they look like, since a computer can silence its browser without the site knowing. */
	shown = $state(false);

	#started = false;
	/** When this tab was last looked at. */
	#since = Date.now();
	/** What pushes have come while it was open (marksOf in ./tell.ts). */
	#pushed = new Map<string, number>();
	/** Lets go of the lock held while in view. */
	#away: (() => void) | null = null;
	/** Kept here too, for a browser that keeps nothing. */
	#told: Told = {};

	get on(): boolean {
		return this.#chosen && this.permission === 'granted';
	}

	/** Once per page load, from the layout. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		this.look();
		this.#told = this.#readTold();
		window.addEventListener('storage', (event) => {
			if (event.key === KEY) this.look();
		});
		document.addEventListener('visibilitychange', () => {
			if (inView()) this.#inView();
			else this.#putAway();
		});
		if (inView()) this.#inView();
		navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
			const message = event.data as { type?: unknown; path?: unknown; tag?: unknown } | null;
			if (message?.type !== 'simcluster:pushed' || typeof message.path !== 'string') return;
			const tag = typeof message.tag === 'string' ? message.tag : undefined;
			for (const mark of marksOf({ path: message.path, tag })) this.#pushed.set(mark, Date.now());
		});
		// What was told names people and polls in the rooms, so it goes with whoever it was told to.
		whenAccountChanges(() => {
			this.#told = {};
			write(TOLD, null);
		});
		$effect.root(() => {
			$effect(() => {
				const notes = notifications.notes;
				if (this.on && notes.length) untrack(() => void this.#tell());
			});
		});
	}

	/** Read again what was chosen, and what the browser allows, which can change in its settings. */
	look() {
		const able = 'Notification' in window && 'serviceWorker' in navigator;
		this.permission = able ? Notification.permission : null;
		this.#chosen = read(KEY) === 'on';
	}

	async turnOn() {
		if (this.permission === null) return;
		if (Notification.permission === 'default') await Notification.requestPermission();
		this.permission = Notification.permission;
		if (this.permission !== 'granted') return;
		this.#chosen = true;
		write(KEY, 'on');
		this.shown = await this.#show({
			title: SITE_NAME,
			body: 'This is what they look like.',
			url: '/settings/notifications',
			tag: 'note:sample',
			at: Date.now()
		});
	}

	turnOff() {
		this.#chosen = false;
		this.shown = false;
		write(KEY, null);
	}

	#inView() {
		this.look();
		if (this.#away || !navigator.locks) return;
		void navigator.locks
			.request(LOOKING, { mode: 'shared' }, () => new Promise<void>((go) => (this.#away = go)))
			.catch(() => {});
	}

	/** The person has looked away: what the bell has now they could have seen. */
	#putAway() {
		this.#away?.();
		this.#away = null;
		this.#since = Date.now();
		this.#pushed.clear();
		if (this.on) {
			this.#keep(waiting(notifications.notes, seen.at, notifications.blueskySeen));
		}
	}

	#readTold(): Told {
		try {
			return toldFrom(JSON.parse(read(TOLD) ?? 'null'));
		} catch {
			return {};
		}
	}

	#keep(notes: Parameters<typeof telling>[1]) {
		if (!notes.length) return;
		this.#told = telling({ ...this.#told, ...this.#readTold() }, notes);
		write(TOLD, JSON.stringify(this.#told));
	}

	#fresh() {
		return toTell(notifications.notes, {
			since: this.#since,
			seen: seen.at,
			blueskySeen: notifications.blueskySeen,
			told: { ...this.#told, ...this.#readTold() },
			pushed: this.#pushed,
			covered: push.unheard
		});
	}

	async #tell() {
		if (inView() || !this.#fresh().length) return;
		await inTurn(async () => {
			// Another tab may have told of these while this one waited its turn.
			const notes = this.#fresh();
			if (!notes.length) return;
			this.#keep(notes);
			// Someone looking at another tab of the site has the bell there.
			if (await lookedAt()) return;
			for (const notice of noticesFor(notes)) await this.#show(notice);
		}).catch((e) => console.warn('Tab notices', e));
	}

	/** Put one up. False when the browser wouldn't. */
	async #show({ title, body, url, tag, at }: Notice): Promise<boolean> {
		try {
			const worker = await navigator.serviceWorker.getRegistration();
			if (!worker) return false;
			// `timestamp` is what a browser that shows a time shows, and TypeScript doesn't list it.
			const options: NotificationOptions & { timestamp?: number; renotify?: boolean } = {
				body,
				icon: '/icons/icon-192.png',
				badge: '/icons/badge-96.png',
				tag,
				renotify: true,
				data: { url },
				timestamp: at
			};
			await worker.showNotification(title, options);
			return true;
		} catch (e) {
			console.warn('Tab notices', e);
			return false;
		}
	}
}

export const tabNotices = new TabNotices();
