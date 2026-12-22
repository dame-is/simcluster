/**
 * The areas Settings is sorted into. Each has a page of its own under
 * /settings (src/routes/settings), and they are listed, each with a few
 * words on how it stands, on the Settings page on a phone and beside every
 * settings page in a wide window (src/routes/settings/+layout.svelte).
 *
 * The list here is also where the rest of the site learns of those pages:
 * where each is and what is above it (src/lib/place.ts), its share card
 * (src/lib/og/cards.ts) and the shortcut that goes to it
 * (src/lib/keys/actions.ts). So a new area is added here, given a page, and
 * a line for its card.
 *
 * Pure, so it can be tested without a browser. areas.svelte.ts reads how
 * things stand and asks the functions below what to say.
 */

import type { Mode } from '#lib/keys/keys.ts';
import type { Reach } from '#lib/push/device.ts';

export const SETTINGS_PATH = '/settings';

export const AREAS = [
	{
		id: 'presence',
		path: '/settings/presence',
		name: 'Presence',
		title: 'Presence settings',
		about: 'Your status, and who sees where you are.',
		members: true
	},
	{
		id: 'blocks',
		path: '/settings/blocks',
		name: 'Blocks and mutes',
		title: 'Blocks and mutes',
		about: 'Who is hidden from you in the rooms, and you from them.',
		members: true
	},
	{
		id: 'warnings',
		path: '/settings/warnings',
		name: 'Content warnings',
		title: 'Content warning settings',
		about: 'How pictures with a content warning are shown to you.',
		members: false
	},
	{
		id: 'notifications',
		path: '/settings/notifications',
		name: 'Notifications',
		title: 'Notification settings',
		about: 'What reaches this device while the site is closed.',
		members: false
	},
	{
		id: 'rooms',
		path: '/settings/rooms',
		name: 'Rooms',
		title: 'Rooms settings',
		about: 'What each room tells you is new, what you missed while away, and the tour.',
		members: true
	},
	{
		id: 'appearance',
		path: '/settings/appearance',
		name: 'Appearance',
		title: 'Appearance settings',
		about: 'Light or dark, the palette, and what sits in the corners.',
		members: false
	},
	{
		id: 'shortcuts',
		path: '/settings/shortcuts',
		name: 'Keyboard shortcuts',
		title: 'Keyboard shortcuts',
		about: 'Keys for getting about, and the way to change them.',
		members: false
	},
	{
		id: 'links',
		path: '/settings/links',
		name: 'Links',
		title: 'Link settings',
		about: 'The app Bluesky links open in.',
		members: false
	}
] as const;

export type Area = (typeof AREAS)[number];
export type AreaId = Area['id'];

export const areaById = (id: AreaId): Area => AREAS.find((area) => area.id === id)!;

/** The area a page's address is in, or undefined on the Settings page itself and anywhere else. */
export function areaFor(pathname: string): Area | undefined {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
	return AREAS.find((area) => area.path === path);
}

/* ── What each area says about itself, in a few words ── */

/** What an area for members says to someone who isn't one. */
export const FOR_MEMBERS = 'For members';

/**
 * Presence: whether members see where they are, then their status. `until`
 * is when the hiding runs out, in words ("4:12 PM"), and `status` is the
 * status as it reads, emoji first. Nobody sees a status while its owner is
 * hidden, so it is left out then.
 */
export function presenceSaid(now: {
	hidden: boolean;
	until?: string | null;
	status?: string | null;
}): string {
	if (now.hidden) return now.until ? `Hidden until ${now.until}` : 'Hidden';
	return now.status ? `Shown to members · ${now.status}` : 'Shown to members';
}

/** Blocks and mutes: what becomes of the people they mute on Bluesky. */
export const blocksSaid = (mutes: 'hide' | 'show'): string =>
	mutes === 'show' ? 'Muted people shown' : 'Muted people hidden';

/**
 * Content warnings: whether pictures under one are all covered, or shown as
 * the person chose on Bluesky (src/lib/labels). `allowed` is whether they let
 * the site read those choices, `read` whether it has them, and `failed`
 * whether the last try to read them went wrong. Null while they are read.
 */
export function warningsSaid(
	signedIn: boolean,
	allowed: 'yes' | 'no' | 'unknown',
	read: boolean,
	failed: boolean
): string | null {
	if (!signedIn || allowed === 'no') return 'Everything covered';
	if (read) return 'As on Bluesky';
	return failed ? 'Everything covered, for now' : null;
}

/** Notifications on this device. Null while the device hasn't been looked at. */
export function notificationsSaid(
	state: 'unknown' | 'unavailable' | 'off' | 'blocked' | 'on',
	reach: Reach
): string | null {
	if (state === 'unknown') return null;
	if (reach === 'unset') return 'Not set up yet';
	if (reach === 'install') return 'From your Home Screen only';
	if (reach === 'unsupported') return 'Not in this browser';
	if (state === 'blocked') return 'Blocked in this browser';
	return state === 'on' ? 'On for this device' : 'Off on this device';
}

/** Rooms: how many only count, how many are muted, and whether Home's pointers are off. */
export function roomsSaid(counted: number, muted: number, pointers: boolean): string {
	const said = [
		muted ? `${muted} muted` : '',
		counted ? `${counted} only counted` : '',
		pointers ? '' : 'pointers off'
	].filter(Boolean);
	if (!said.length) return 'Every room watched';
	const line = said.join(', ');
	return line[0].toUpperCase() + line.slice(1);
}

/** Appearance: the palette, then light or dark, as the site's bar says it. */
export const appearanceSaid = (palette: string, theme: string): string =>
	`${palette} · ${theme.toLowerCase()}`;

/** Keyboard shortcuts: which are on, and how many have keys other than the site's own. `held` is ⌘ or Ctrl. */
export function shortcutsSaid(mode: Mode, changed: number, held: string): string {
	const on = mode === 'off' ? 'Off' : mode === 'held' ? `Only with ${held}` : 'On';
	return changed ? `${on} · ${changed} changed` : on;
}

/** Links: the app Bluesky links open in, or that the site asks. */
export const linksSaid = (app: string | null): string => (app ? `Open in ${app}` : 'Ask each time');

/**
 * Where the settings are kept. `sync` is how the account stands
 * (src/lib/settings/settings.svelte.ts). Null while the account is being read.
 */
export function keptSaid(signedIn: boolean, sync: string): string | null {
	if (!signedIn) return 'This browser';
	if (sync === 'reading') return null;
	if (sync === 'synced' || sync === 'saving') return 'Your account';
	return sync === 'unsupported' ? 'This browser' : 'This browser, for now';
}
