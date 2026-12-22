/**
 * The web app manifest (https://w3c.github.io/manifest/): what a browser
 * needs to offer the site as an app, and what the app looks like once it is
 * on a home screen or a dock. On an iPhone or iPad it is also what lets the
 * site send notifications at all: iOS lets a site do that only once it has
 * been added to the Home Screen (docs/push.md).
 *
 * Pure, so it can be tested; src/routes/manifest.webmanifest serves it.
 */

import { SITE_LINE, SITE_NAME } from '#lib/site.ts';
import { ICONS, PAPER } from './icons.ts';

/** A few rooms to open straight from the app's icon (a long press on Android, the dock menu on a computer). */
const SHORTCUTS = [
	{ name: 'Chat', url: '/chat' },
	{ name: 'redth.at', url: '/redthat' },
	{ name: 'Feed', url: '/feed' },
	{ name: 'Notifications', url: '/notifications' }
];

export function manifest() {
	return {
		// The same app wherever it was installed from, even if start_url changes one day.
		id: '/',
		name: SITE_NAME,
		// The label under the icon. At fourteen letters the name is two over the twelve that
		// browsers suggest for it, so a home screen with narrow columns may cut it short.
		short_name: SITE_NAME,
		description: SITE_LINE,
		lang: 'en',
		dir: 'ltr',
		start_url: '/',
		scope: '/',
		display: 'standalone',
		// The paper the splash and the title bar wear before the page's own palette is on.
		background_color: PAPER,
		theme_color: PAPER,
		categories: ['social'],
		icons: ICONS.filter((icon) => icon.kind === 'any' || icon.kind === 'maskable').map((icon) => ({
			src: `/icons/${icon.file}`,
			sizes: `${icon.size}x${icon.size}`,
			type: 'image/png',
			purpose: icon.kind
		})),
		shortcuts: SHORTCUTS
	};
}
