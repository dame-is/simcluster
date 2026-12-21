/**
 * Whether this device can be sent notifications, and what stands in the way
 * if it can't. Pure: the browser's facts are handed in, so it can be tested.
 *
 * On an iPhone or iPad a website can be sent notifications only once it has
 * been added to the Home Screen and is opened from there (Safari 16.4 and
 * later), so a page open in Safari itself is told how to do that rather
 * than that it can't. Everywhere else it is the browser's say: most can,
 * some can't at all, and a person can have blocked the site.
 */

export type Facts = {
	/** The browser's own description of itself. */
	userAgent: string;
	/** Touch points: an iPad asking for desktop sites says it is a Mac, but has them. */
	maxTouchPoints: number;
	/** Whether the page is open as an installed app rather than in a browser tab. */
	standalone: boolean;
	/** Whether the browser has service workers, PushManager and Notification at all. */
	hasPush: boolean;
	/** The site's VAPID public key, if this build has one. */
	key: string | null;
};

export type Reach =
	/** Notifications can be turned on here. */
	| 'yes'
	/** An iPhone or iPad, in Safari: add the site to the Home Screen first. */
	| 'install'
	/** This browser can't be sent notifications by a website. */
	| 'unsupported'
	/** This build of the site has no VAPID key, so nothing could be sent. */
	| 'unset';

export function isApple(facts: Pick<Facts, 'userAgent' | 'maxTouchPoints'>): boolean {
	return (
		/\b(iPhone|iPad|iPod)\b/.test(facts.userAgent) ||
		(/\bMacintosh\b/.test(facts.userAgent) && facts.maxTouchPoints > 1)
	);
}

export function reach(facts: Facts): Reach {
	if (!facts.key) return 'unset';
	if (isApple(facts) && !facts.standalone) return 'install';
	return facts.hasPush ? 'yes' : 'unsupported';
}

/** The key, as PushManager.subscribe() takes it. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
	const b64 = key.replace(/-/g, '+').replace(/_/g, '/');
	const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
	const raw = atob(padded);
	const out = new Uint8Array(new ArrayBuffer(raw.length));
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

/** Whether a subscription was made against this key: one made against an older key can't be sent to any more. */
export function madeWith(applicationServerKey: ArrayBuffer | null, key: string): boolean {
	if (!applicationServerKey) return false;
	const had = new Uint8Array(applicationServerKey);
	const want = keyBytes(key);
	return had.length === want.length && had.every((b, i) => b === want[i]);
}
