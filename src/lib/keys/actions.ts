/**
 * The site's keyboard shortcuts: what each does, what it is called, and the
 * keys the site gives it. Anyone can change the keys on the Keyboard shortcuts
 * page (src/routes/settings/shortcuts). What does each one, and listens for the
 * keys, is src/lib/keys/KeyHost.svelte.
 *
 * They work on every page, unless the page keeps the key for itself
 * (`PAGE_KEYS` below), and never while something is being typed, but for those
 * held with ⌘, Ctrl or Alt.
 *
 * Going somewhere is two keys, G and then a letter, as on GitHub and in Gmail,
 * so that the rooms and a few pages do not use up the alphabet.
 *
 * Pure, so it can be tested without a browser.
 */

import { ROOMS, SUBROOMS, type Room, type Subroom } from '#lib/rooms.ts';
import { ABOUT, HOME_NAME, PAGES, SETTINGS, UNLISTED } from '#lib/place.ts';
import { AREAS, type Area } from '#lib/settings/areas.ts';
import type { Binding, Chord } from './keys.ts';

export type Group = 'general' | 'go';

export type Path =
	| '/'
	| Room['path']
	| Subroom['path']
	| typeof ABOUT.path
	| typeof SETTINGS.path
	| (typeof PAGES)[number]['path']
	| (typeof UNLISTED)[number]['path']
	| Area['path'];

export const GROUPS: readonly { id: Group; name: string; about: string }[] = [
	{ id: 'general', name: 'Anywhere', about: 'Open things, write, and find your way.' },
	{ id: 'go', name: 'Go to', about: 'G, then a letter.' }
];

export type Action = {
	id: string;
	group: Group;
	name: string;
	/** What it does, where the name does not say. */
	about?: string;
	/** The keys the site gives it: none, for some, until someone gives them one. */
	keys: readonly Binding[];
	path?: Path;
	/**
	 * The dialog it may be pressed over, by its class: the one it opened, which
	 * the same keys close again. Over any other, no shortcut does anything.
	 */
	over?: string;
};

/** The letter after G for each place that has one. Those without can be given one. */
const GO_KEYS: Record<string, string> = {
	home: 'H',
	about: 'I',
	chat: 'C',
	feed: 'E',
	listening: 'L',
	redthat: 'T',
	map: 'M',
	arcade: 'A',
	icebreakers: 'Q',
	polls: 'P',
	directory: 'D',
	// Create, whose id is `whiteboard` (src/lib/rooms.ts). Every letter of its name was taken: B, for the two boards in it.
	whiteboard: 'B',
	// The Whiteboard, inside Create, keeps the letter it had as a room.
	board: 'W',
	rainshare: 'R',
	forge: 'O',
	landmarks: 'K',
	photos: 'J',
	// Every letter of its name was taken: Y, for the yes it asks for.
	pairwise: 'Y',
	notifications: 'N',
	settings: 'S'
};

function go(id: string, name: string, path: Path): Action {
	const letter = GO_KEYS[id];
	return { id: `go-${id}`, group: 'go', name, path, keys: letter ? [`G ${letter}`] : [] };
}

const GENERAL: Action[] = [
	{
		id: 'overview',
		group: 'general',
		name: 'Search and overview',
		about: 'The rooms, who is around, and things to do, with a box to search them.',
		keys: ['Mod+K'],
		over: 'overview'
	},
	{
		id: 'find',
		group: 'general',
		name: 'Find on this page',
		about: 'The page’s own search box, where it has one, and the overview where it doesn’t.',
		keys: ['/']
	},
	{
		id: 'shortcuts',
		group: 'general',
		name: 'Keyboard shortcuts',
		about: 'The list of shortcuts, over the page.',
		keys: ['?'],
		over: 'keys-sheet'
	},
	{
		id: 'up',
		group: 'general',
		name: 'Go up a level',
		about: 'Out of a post to redth.at, out of a room to Home.',
		keys: ['U']
	},
	{
		id: 'back',
		group: 'general',
		name: 'Jump back',
		about: 'To the last place this tab was, as it was left. Again, and it comes back.',
		keys: ['Mod+J'],
		over: 'overview'
	},
	{
		id: 'write',
		group: 'general',
		name: 'Write',
		about: 'Puts the caret in the page’s box for writing: a line in the chat, a reply.',
		keys: ['W']
	},
	{ id: 'post', group: 'general', name: 'Post to Bluesky', keys: ['N'] },
	{ id: 'notifications', group: 'general', name: 'Notifications', keys: ['B'] },
	{
		id: 'shade',
		group: 'general',
		name: 'Switch light and dark',
		keys: []
	},
	{ id: 'palette', group: 'general', name: 'Next palette', keys: [] },
	{
		id: 'minimap',
		group: 'general',
		name: 'Open or fold the minimap',
		about: 'The map of who is where, in the corner of a wide window.',
		keys: []
	}
];

const GO: Action[] = [
	go('home', HOME_NAME, '/'),
	go('about', ABOUT.name, ABOUT.path),
	go('settings', SETTINGS.name, SETTINGS.path),
	...ROOMS.flatMap((room) => [
		go(room.id, room.name, room.path),
		...SUBROOMS.filter((sub) => sub.parent === room.id).map((sub) => go(sub.id, sub.name, sub.path))
	]),
	...PAGES.map((p) => go(p.path.slice(1), p.name, p.path)),
	go('group', UNLISTED[0].name, UNLISTED[0].path),
	// Each area of Settings has a page of its own. None has keys until someone gives it some.
	...AREAS.map((area) => go(`${area.id}-page`, `${area.name} settings`, area.path))
];

export const ACTIONS: readonly Action[] = [...GENERAL, ...GO];

const BY_ID = new Map(ACTIONS.map((action) => [action.id, action]));
export const actionById = (id: string): Action | undefined => BY_ID.get(id);
export const isAction = (id: string): boolean => BY_ID.has(id);

/** The shortcut that goes to a path, if there is one: for the hints beside places in the menus. */
export const goingTo = (path: string): Action | undefined =>
	GO.find((action) => action.path === path);

/* ── Keys a page keeps for itself ── */

export type PageKeys = {
	id: string;
	/** Where, as the list of shortcuts names it: "On the whiteboard". */
	where: string;
	/** What each key does there, as they are listed. */
	keys: readonly { keys: readonly Binding[]; does: string }[];
	/**
	 * The keys the site's shortcuts leave alone while the page is open, with
	 * Shift or without, so that one key never does two things.
	 */
	claims: readonly Chord[];
	/**
	 * Whether these keys work only once the thing they move has the focus
	 * (Home's floor, the Map).
	 */
	focused?: boolean;
	/**
	 * Whether the page's letters and signs go off with the site's when single
	 * keys are turned off, as a key that works anywhere on a page should.
	 */
	letters?: boolean;
};

const ZOOM: readonly Chord[] = ['+', '=', '-', '_', '0'];
const ARROWS: readonly Chord[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export const PAGE_KEYS: readonly PageKeys[] = [
	{
		id: 'home',
		where: 'On Home',
		focused: true,
		keys: [
			{ keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], does: 'From room to room' },
			{ keys: ['+', '-'], does: 'Zoom in and out' },
			{ keys: ['0'], does: 'Fit all' },
			{ keys: ['Escape'], does: 'Put down the room that is picked' }
		],
		claims: [...ARROWS, ...ZOOM, 'Escape']
	},
	{
		id: 'whiteboard',
		where: 'On the whiteboard',
		letters: true,
		keys: [
			{ keys: ['V', 'H'], does: 'Move the board' },
			{ keys: ['P', 'M'], does: 'Marker' },
			{ keys: ['E'], does: 'Eraser' },
			{ keys: ['N', 'S'], does: 'Put up a note' },
			{ keys: ['Space'], does: 'Hold to move the board' },
			{ keys: ['+', '-'], does: 'Zoom in and out' },
			{ keys: ['0'], does: 'Show everything' },
			{ keys: ['Mod+Z'], does: 'Undo your last stroke' }
		],
		claims: ['V', 'H', 'P', 'M', 'E', 'N', 'S', 'Space', ...ZOOM, 'Mod+Z']
	},
	{
		id: 'music',
		where: 'On the board in Music',
		letters: true,
		keys: [
			{ keys: ['Space'], does: 'Play the tape, or stop it' },
			{ keys: ['R'], does: 'Record, or stop recording' },
			{ keys: ['1', '0'], does: 'These and the figures between play the open module' },
			{ keys: ['Mod+Z'], does: 'Undo the last change to the tape' },
			{ keys: ['Mod+S'], does: 'Save the tape to the group’s shelf' }
		],
		claims: ['Space', 'R', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Mod+Z', 'Mod+S']
	},
	{
		id: 'map',
		where: 'On the Map',
		focused: true,
		keys: [
			{ keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], does: 'Move the map' },
			{ keys: ['+', '-'], does: 'Zoom in and out' },
			{ keys: ['0'], does: 'Fit the map to the window' },
			{ keys: ['Escape'], does: 'Step back out of what is picked' }
		],
		claims: [...ARROWS, ...ZOOM, 'Escape']
	},
	{
		id: 'about',
		where: 'On the About page’s timeline',
		focused: true,
		keys: [
			{ keys: ['ArrowLeft', 'ArrowRight'], does: 'The moment before or after' },
			{ keys: ['Home', 'End'], does: 'The first or last moment' },
			{ keys: ['+', '-'], does: 'Zoom in and out' },
			{ keys: ['0'], does: 'The whole line, or back to the moment' }
		],
		claims: ['ArrowLeft', 'ArrowRight', 'Home', 'End', ...ZOOM]
	},
	{
		id: 'museum',
		where: 'Looking at a piece in the museum',
		keys: [{ keys: ['ArrowLeft', 'ArrowRight'], does: 'The piece before or after' }],
		claims: ['ArrowLeft', 'ArrowRight']
	}
];

export const pageKeysById = (id: string): PageKeys | undefined =>
	PAGE_KEYS.find((page) => page.id === id);
