/**
 * Which phone or tablet the site is open on, as far as putting it on the
 * home screen goes: the steps are not the same on an iPhone or iPad as on
 * an Android phone, nor in one browser as in another. What the browser
 * says it is, is all a page has to go on, so this reads that.
 */

import { isApple } from '#lib/push/device.ts';

export type Device = 'ios' | 'android';

/** The browsers whose steps are worded for them. Any other gets steps that fit most. */
export type Browser = 'safari' | 'chrome' | 'samsung' | 'other';

export type Seen = {
	/** An iPhone or iPad, or an Android phone or tablet; null for anything else, a computer say. */
	device: Device | null;
	browser: Browser;
	/**
	 * Whether the page is open in a browser inside another app (Instagram,
	 * say), which has no way to put it on the home screen. Only the apps
	 * that say so can be told: one that opens links in a plain Safari or
	 * Chrome sheet looks like the browser itself.
	 */
	inApp: boolean;
};

/** Apps that open links in a browser of their own, and say so. */
const IN_APP =
	/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|BytedanceWebview|musical_ly|\bLine\//;

/** An app's own browser on Android: the system's web view, which marks itself so. */
const WEB_VIEW = /; wv\)/;

function browserOf(agent: string): Browser {
	if (/SamsungBrowser/.test(agent)) return 'samsung';
	// Edge, Firefox, Opera and the rest name themselves alongside Chrome or Safari: they are none of the three.
	if (/EdgiOS|EdgA\/|FxiOS|Firefox\/|OPR\/|OPT\/|OPiOS|YaBrowser|DuckDuckGo|Ddg\//.test(agent))
		return 'other';
	if (/CriOS|Chrome\//.test(agent)) return 'chrome';
	if (/Version\/[\d.]+.*Safari\//.test(agent)) return 'safari';
	return 'other';
}

/**
 * What the browser says it is (navigator.userAgent), and how many fingers
 * its screen takes at once (navigator.maxTouchPoints), which is how an
 * iPad is told from a Mac: it asks for the sites a Mac is given, and says
 * it is one. Whether it is an iPhone or iPad is the push notifications'
 * own test (src/lib/push/device.ts), since only from the Home Screen can
 * one of those be sent them.
 */
export function seeing(agent: string, touchPoints: number): Seen {
	const browser = browserOf(agent);
	const inApp = IN_APP.test(agent) || WEB_VIEW.test(agent);
	if (/Android/.test(agent)) return { device: 'android', browser, inApp };
	if (isApple({ userAgent: agent, maxTouchPoints: touchPoints })) {
		return { device: 'ios', browser, inApp };
	}
	return { device: null, browser, inApp };
}

/** The ways a site put on the home screen is opened: whichever of these the page is in, it is there already. */
const OPENED_AS_APP = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];

/** Whether the site has been opened from the home screen, or as an app installed some other way. */
export function openedAsApp(): boolean {
	if (typeof window === 'undefined') return false;
	if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
	return OPENED_AS_APP.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches);
}
