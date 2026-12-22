/**
 * Getting the attention of someone whose tab is open but not being looked
 * at, when a poke comes for them (./poke.ts): the tab's title says so, and
 * if they have let the site send this device notifications, the system
 * shows one. Both go as soon as the tab is looked at again.
 *
 * The notification wears the tag the consumer gives its push of the same
 * poke (consumer/lib/push/messages.ts), so where both arrive, one takes the
 * other's place and the person sees one. Pressing it brings the tab forward
 * (src/service-worker/index.ts).
 *
 * The parts that decide are pure and tested; the rest calls the browser.
 */

import { SITE_NAME } from '#lib/site.ts';
import { POKE_EMOJI, POKE_PATH } from './poke.ts';

/** The tag a notification of a poke from `did` wears: one person's pokes take each other's place. */
export const pokeTag = (did: string) => `poke:${did}`;

/** The title a tab wears while a poke is waiting in it unseen. */
export const pokedTitle = (line: string) => `${POKE_EMOJI} ${line} · ${SITE_NAME}`;

/** Whether nobody is looking at the page: it is out of sight, or its window is not the one in front. */
export const unseen = (doc: { visibilityState: string; hasFocus(): boolean }) =>
	doc.visibilityState === 'hidden' || !doc.hasFocus();

/** The page's own title, kept while ours stands in for it, and what ours is. */
let own: string | null = null;
let ours = '';
let watching = false;

/** The tab is being looked at again: its own title comes back, and the notifications are put away. */
function seen() {
	if (unseen(document)) return;
	// A page gone to since has set its own title, which is left alone.
	if (own !== null && document.title === ours) document.title = own;
	own = null;
	void putAway();
}

/** Close the notifications of pokes this site is showing: the card is in front of the person now. */
async function putAway() {
	try {
		const registration = await navigator.serviceWorker?.getRegistration();
		const shown = (await registration?.getNotifications()) ?? [];
		for (const one of shown) if (one.tag.startsWith('poke:')) one.close();
	} catch {
		// They stay until the person puts them away.
	}
}

/**
 * Say `line` ("Ada poked you") to someone who isn't looking at the tab: in
 * its title, and as a notification from the system where the site may show
 * one. Does nothing while the tab is being looked at, since the card is
 * there to be seen.
 */
export async function callAttention(line: string, tag: string): Promise<void> {
	if (typeof document === 'undefined' || !unseen(document)) return;
	if (!watching) {
		watching = true;
		window.addEventListener('focus', seen);
		document.addEventListener('visibilitychange', seen);
	}
	if (own === null) own = document.title;
	ours = pokedTitle(line);
	document.title = ours;
	if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
	const options: NotificationOptions = {
		tag,
		icon: '/icons/icon-192.png',
		badge: '/icons/badge-96.png',
		data: { url: POKE_PATH }
	};
	try {
		const registration = await navigator.serviceWorker?.getRegistration();
		if (registration) await registration.showNotification(line, options);
		// Without the service worker (a browser that has none), a plain one, which only a computer shows.
		else new Notification(line, options).onclick = () => window.focus();
	} catch {
		// The title still says it.
	}
}
