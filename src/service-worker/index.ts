/**
 * The site's service worker (docs/push.md). SvelteKit builds it and
 * registers it for every visitor. It does three things:
 *
 * 1. Shows push notifications, and opens the page one points to when it is
 *    pressed: in a window of the site that is already open if there is one,
 *    so the music playing there keeps playing.
 * 2. Keeps the site's built code (the files under /_app/immutable/, whose
 *    names change whenever their contents do) once it has fetched them, so
 *    an installed app starts quickly and a deploy never serves a mix of old
 *    and new.
 * 3. When the network is down, serves the page from the last time it was
 *    loaded, or Home's, which draws whichever page was asked for: every page
 *    is the same shell that draws itself in the browser (src/routes/+layout.ts).
 *
 * Nothing else is kept: not the rooms, not the graph, not any other site's
 * files. Every page is asked for from the network first, so a new version
 * of the site shows as soon as it is out.
 */

import { version } from '$app/env';
import { self as sw } from '$app/service-worker';
import { moveSubscription } from '#lib/push/registry.ts';
import type { PushMessage } from '#lib/push/config.ts';
import { SITE_NAME } from '#lib/site.ts';

const CACHE = `simcluster-${version}`;
const SHELL = '/';

/** Pages never kept: signing in comes back to /oauth with a one-time code in its address. */
const NEVER = /^\/oauth(\/|$)/;

sw.addEventListener('install', (event) => {
	// Home's page, to fall back on when offline. If it can't be fetched now, the worker still installs.
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.add(SHELL))
			.catch(() => {})
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key.startsWith('simcluster-') && key !== CACHE) await caches.delete(key);
			}
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	if (url.pathname.startsWith('/_app/immutable/')) {
		event.respondWith(kept(request));
	} else if (request.mode === 'navigate' && !NEVER.test(url.pathname)) {
		event.respondWith(page(request, url));
	}
});

/** Built code: from what is kept, else the network, keeping what comes. */
async function kept(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(request);
	if (hit) return hit;
	const response = await fetch(request);
	if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
	return response;
}

/** A page: from the network, keeping a copy; offline, the copy, or Home's. */
async function page(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	try {
		const response = await fetch(request);
		// Only plain addresses are kept, so a page with ?anything doesn't pile up copies.
		if (response.ok && response.type === 'basic' && !url.search) {
			await cache.put(request, response.clone());
		}
		return response;
	} catch (e) {
		const copy = (await cache.match(request, { ignoreSearch: true })) ?? (await cache.match(SHELL));
		if (copy) return copy;
		throw e;
	}
}

// ── Push ──

/** What a push says, or a plain note if it says nothing readable: a browser expects every push to show something. */
function read(event: PushEvent): PushMessage {
	try {
		const message = event.data?.json() as Partial<PushMessage> | undefined;
		if (message && typeof message.title === 'string' && message.title) {
			return {
				title: message.title,
				body: typeof message.body === 'string' ? message.body : undefined,
				url: typeof message.url === 'string' ? message.url : undefined,
				tag: typeof message.tag === 'string' ? message.tag : undefined,
				at: typeof message.at === 'number' ? message.at : undefined
			};
		}
	} catch {
		// Not JSON: shown as the plain note.
	}
	return { title: SITE_NAME, body: 'Something new on the site.', url: '/notifications' };
}

/** A path on this site, or Notifications: a push can only open the site. */
function pathOf(url: string | undefined): string {
	if (!url) return '/notifications';
	try {
		const parsed = new URL(url, sw.location.origin);
		return parsed.origin === sw.location.origin
			? parsed.pathname + parsed.search + parsed.hash
			: '/notifications';
	} catch {
		return '/notifications';
	}
}

sw.addEventListener('push', (event) => {
	const message = read(event);
	const options: NotificationOptions & { timestamp?: number } = {
		body: message.body,
		icon: '/icons/icon-192.png',
		badge: '/icons/badge-96.png',
		tag: message.tag,
		data: { url: pathOf(message.url) },
		timestamp: message.at
	};
	event.waitUntil(
		Promise.all([
			sw.registration.showNotification(message.title, options),
			// A mark on the app's icon where the system shows one; the page sets the real count when it opens.
			'setAppBadge' in navigator
				? (navigator as Navigator & { setAppBadge(): Promise<void> }).setAppBadge().catch(() => {})
				: undefined
		])
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const path = pathOf((event.notification.data as { url?: string } | null)?.url);
	event.waitUntil(open(path));
});

/** Open a page of the site: in a window already open, by the site's own router, or in a new one. */
async function open(path: string) {
	const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
	const mine = windows.find((client) => new URL(client.url).origin === sw.location.origin);
	if (mine) {
		await mine.focus().catch(() => {});
		// src/routes/+layout.svelte moves the page there without a reload.
		mine.postMessage({ type: 'simcluster:open', path });
		return;
	}
	await sw.clients.openWindow(path);
}

/**
 * A browser that replaces a subscription on its own (Firefox can) says so
 * here. The new one is put in the old one's place on the server, which
 * knows it was this device's because the old one's secret comes with it.
 */
sw.addEventListener('pushsubscriptionchange', (event) => {
	const change = event as Event & {
		oldSubscription?: PushSubscription | null;
		newSubscription?: PushSubscription | null;
		waitUntil(promise: Promise<unknown>): void;
	};
	change.waitUntil(
		(async () => {
			const old = change.oldSubscription;
			if (!old) return;
			const next =
				change.newSubscription ??
				(await sw.registration.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: old.options.applicationServerKey
				}));
			await moveSubscription(old.toJSON(), next.toJSON());
		})().catch(() => {})
	);
});
