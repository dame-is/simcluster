/**
 * The share card for every page: what a link to it shows when it is posted
 * somewhere, which is a picture, a title and a line.
 *
 * A card is made from what the site already says about the page (the rooms
 * in src/lib/rooms.ts, the games in src/lib/arcade/board.ts, an account's
 * entry in the Directory), so adding a room gives it a card. The pictures
 * are drawn from this by src/lib/og/render.ts, and the tags that point at
 * them are written into each page by src/hooks.server.ts. docs/share-cards.md
 * has the whole of it.
 *
 * Pure, so it can be tested without a browser.
 */

import { GAMES } from '#lib/arcade/board.ts';
import type { GameId } from '#lib/data/types.ts';
import { TIER_NAME, type Member } from '#lib/directory/members.ts';
import {
	CLOSED_ROOMS,
	OPEN_ROOMS,
	ROOMS,
	SUBROOMS,
	type RoomId,
	type SubroomId
} from '#lib/rooms.ts';
import { AREAS, type AreaId } from '#lib/settings/areas.ts';
import { SITE_LINE, SITE_NAME } from '#lib/site.ts';

/** Which drawing a card carries: one for Home, one for each room and each thing inside one, one for an account. */
export type Scene =
	| 'home'
	| RoomId
	| SubroomId
	| GameId
	| 'about'
	| 'group'
	| 'settings'
	| 'notifications'
	| 'account';

export type Card = {
	/** The page's address on the site. */
	path: string;
	/** The picture's name: it is served at /og/<image>.png. */
	image: string;
	/** What the page is called on the card, set large. */
	name: string;
	/** One line on what it is. */
	line: string;
	/** What the card is called where a link is shown: the page's title. */
	title: string;
	/** What is said under that title. */
	description: string;
	/** The picture, in words, for someone who cannot see it. */
	alt: string;
	/** What the page is in, where that is not Home: "Landmarks", "Arcade", "Directory". */
	within: string | null;
	/** The room it is in on the floor, or null for Home and the pages that are not rooms. */
	room: RoomId | null;
	/** Its colour and the colour of what is written on that, as names of tokens in src/palettes.css. */
	ink: string;
	on: string;
	scene: Scene;
	/** Whether anyone may go in. The rooms that keep what people write are for members. */
	open: boolean;
	/** The account the card is for, on an account's card. */
	member?: Member;
};

const titled = (name: string) => `${name} · ${SITE_NAME}`;

/** The card for Home, which is also the one a page without a card of its own would get. */
export const HOME_CARD: Card = {
	path: '/',
	image: 'home',
	name: SITE_NAME,
	line: SITE_LINE,
	title: SITE_NAME,
	description: SITE_LINE,
	alt: `The ${SITE_NAME} site’s floor plan: ${ROOMS.length} rooms set round the site’s mark.`,
	within: null,
	room: null,
	ink: 'text-primary',
	on: 'bg-primary',
	scene: 'home',
	open: true
};

/** The name of the token a colour is, as the pictures look it up: `room-chat` for `var(--room-chat)`. */
const token = (color: string) => color.slice('var(--'.length, -1);

const ROOM_CARDS: Card[] = [...ROOMS, ...CLOSED_ROOMS].map((room) => ({
	path: room.path,
	image: room.id,
	name: room.name,
	line: room.blurb,
	title: titled(room.name),
	description: room.blurb,
	alt: `${room.name}, a room on the ${SITE_NAME} site. ${room.blurb}`,
	within: null,
	room: room.id,
	ink: token(room.color),
	on: token(room.on),
	scene: room.id,
	open: OPEN_ROOMS.has(room.id)
}));

const SUB_CARDS: Card[] = SUBROOMS.map((sub) => {
	const parent = ROOMS.find((room) => room.id === sub.parent)!;
	return {
		path: sub.path,
		image: `${parent.id}-${sub.id}`,
		name: sub.name,
		line: sub.blurb,
		title: titled(sub.name),
		description: sub.blurb,
		alt: `${sub.name}, one of the ${parent.name} on the ${SITE_NAME} site. ${sub.blurb}`,
		within: parent.name,
		room: parent.id,
		ink: `data-${sub.ink}`,
		on: `on-data-${sub.ink}`,
		scene: sub.id,
		open: OPEN_ROOMS.has(parent.id)
	};
});

const GAME_CARDS: Card[] = (Object.keys(GAMES) as GameId[]).map((id) => {
	const game = GAMES[id];
	return {
		path: game.path,
		image: `arcade-${id}`,
		name: game.name,
		line: game.about,
		title: titled(game.name),
		description: game.about,
		alt: `${game.name}, a game in the Arcade on the ${SITE_NAME} site. ${game.about}`,
		within: 'Arcade',
		room: 'arcade',
		ink: 'room-arcade',
		on: 'on-room-arcade',
		scene: id,
		open: OPEN_ROOMS.has('arcade')
	};
});

/** What Settings holds, from its own headings: the page has no description to take a line from. */
const SETTINGS_LINE =
	'Who sees where you are, how the site looks, and which app Bluesky links open in. Kept in your browser, and in your own account once you sign in.';

/** What each area of Settings holds (src/lib/settings/areas.ts), for the card of its page. */
const AREA_LINES: Record<AreaId, string> = {
	presence:
		'A member’s status, an emoji and a few words beside their name, and whether the other members see which room they’re in.',
	blocks:
		'What Bluesky blocks do in the rooms, whether people you mute there are hidden here, and who is hidden from you now.',
	warnings:
		'How pictures with a content warning are shown: covered, or the way you chose on Bluesky once you let the site read those choices.',
	notifications:
		'What is sent to this device while the site is closed: mentions and replies in the rooms, announcements, and Bluesky from the cluster.',
	rooms:
		'Which rooms say when there’s something new in them, which have Home point the way to them, which say nothing at all, what you’re told when you come back, and the tour.',
	appearance:
		'Light or dark, the palette the site wears, the minimap in the corner, and on a phone whether the dock is folded away.',
	shortcuts:
		'Keys for getting about the site without the pointer, and the way to change them, give them more keys, or turn them off.',
	links:
		'The app that links to Bluesky profiles and posts open in, and your Aturi declaration of it.'
};

/** A card for each area of Settings, drawn on the scene Settings has. */
const AREA_CARDS: Card[] = AREAS.map((area) => ({
	path: area.path,
	image: `settings-${area.id}`,
	name: area.name,
	line: AREA_LINES[area.id],
	title: titled(area.title),
	description: AREA_LINES[area.id],
	alt: `${area.title} on the ${SITE_NAME} site. ${AREA_LINES[area.id]}`,
	within: 'Settings',
	room: null,
	ink: 'text-primary',
	on: 'bg-primary',
	scene: 'settings',
	open: true
}));

/** What Notifications holds: the page says it in its own words once it knows who is looking. */
const NOTIFICATIONS_LINE =
	'Announcements for everyone, what happens in the rooms for members, and Bluesky notifications from the cluster for anyone who allows it.';

/** The pages off Home that are not rooms. About and the group say what their own pages' descriptions say. */
const PAGE_CARDS: Card[] = [
	{
		path: '/about',
		image: 'about',
		name: 'What is the simcluster?',
		line: 'What the simcluster is, where the name came from, what the label on Bluesky does and does not say, and how people become part of it.',
		title: titled('About'),
		description:
			'What the simcluster is, where the name came from, what the label on Bluesky does and does not say, and how people become part of it.',
		alt: `About the ${SITE_NAME}: what it is, and where the name came from.`,
		within: 'About',
		room: null,
		ink: 'text-primary',
		on: 'bg-primary',
		scene: 'about',
		open: true
	},
	{
		path: '/group',
		image: 'group',
		name: 'The group',
		line: SITE_LINE,
		title: titled('The group'),
		description: SITE_LINE,
		alt: `The ${SITE_NAME} group: its profile, its rules and its members.`,
		within: 'An Atmosphere Group',
		room: null,
		ink: 'text-primary',
		on: 'bg-primary',
		scene: 'group',
		open: true
	},
	{
		path: '/settings',
		image: 'settings',
		name: 'Settings',
		line: SETTINGS_LINE,
		title: titled('Settings'),
		description: SETTINGS_LINE,
		alt: `Settings on the ${SITE_NAME} site: who sees where you are, and how the site looks.`,
		within: 'Yours',
		room: null,
		ink: 'text-primary',
		on: 'bg-primary',
		scene: 'settings',
		open: true
	},
	...AREA_CARDS,
	{
		path: '/notifications',
		image: 'notifications',
		name: 'Notifications',
		line: NOTIFICATIONS_LINE,
		title: titled('Notifications'),
		description: NOTIFICATIONS_LINE,
		alt: `Notifications on the ${SITE_NAME} site: announcements, and what happens in the group.`,
		within: 'Yours',
		room: null,
		ink: 'text-primary',
		on: 'bg-primary',
		scene: 'notifications',
		open: true
	}
];

/** Crossings, the game on the Map (src/routes/map/crossings), drawn on the map's own scene. */
const CROSSINGS_LINE =
	'A game the three communities on the Map play by talking across their borders. Replies back and forth, and new mutual follows, lay planks on the bridges between them.';

const CROSSINGS_CARD: Card = {
	path: '/map/crossings',
	image: 'map-crossings',
	name: 'Crossings',
	line: CROSSINGS_LINE,
	title: titled('Crossings'),
	description: CROSSINGS_LINE,
	alt: `Crossings, a game in the Map room on the ${SITE_NAME} site. ${CROSSINGS_LINE}`,
	within: 'Map',
	room: 'map',
	ink: 'room-map',
	on: 'on-room-map',
	scene: 'map',
	open: OPEN_ROOMS.has('map')
};

/** Hosts, the Directory's list of servers (src/routes/directory/hosts), drawn on the Directory's own scene. */
const HOSTS_LINE =
	'The servers the Directory’s accounts are on, off Bluesky’s own, and which of them take new accounts, asked of each one as the page opens.';

const HOSTS_CARD: Card = {
	path: '/directory/hosts',
	image: 'directory-hosts',
	name: 'Hosts',
	line: HOSTS_LINE,
	title: titled('Hosts'),
	description: HOSTS_LINE,
	alt: `Hosts, a list in the Directory room on the ${SITE_NAME} site. ${HOSTS_LINE}`,
	within: 'Directory',
	room: 'directory',
	ink: 'room-directory',
	on: 'on-room-directory',
	scene: 'directory',
	open: OPEN_ROOMS.has('directory')
};

/** Guests, the group's guests (src/routes/directory/guests). The card names nobody: who they are is for members. */
const GUESTS_LINE =
	'The people the group has asked in by hand, each with a guest pass. Who they are is for members to see.';

const GUESTS_CARD: Card = {
	path: '/directory/guests',
	image: 'directory-guests',
	name: 'Guests',
	line: GUESTS_LINE,
	title: titled('Guests'),
	description: GUESTS_LINE,
	alt: `Guests, a page in the Directory room on the ${SITE_NAME} site. ${GUESTS_LINE}`,
	within: 'Directory',
	room: 'directory',
	ink: 'room-directory',
	on: 'on-room-directory',
	scene: 'directory',
	open: false
};

/** Every page with a card that does not depend on who it is about, Home first. */
export const CARDS: Card[] = [
	HOME_CARD,
	...ROOM_CARDS,
	...SUB_CARDS,
	...GAME_CARDS,
	CROSSINGS_CARD,
	HOSTS_CARD,
	GUESTS_CARD,
	...PAGE_CARDS
];

/**
 * Pages that are left without a card on purpose: a link to one of them
 * shows nothing of its own. Signing in comes back to the first, and nobody
 * should be sent there. The back room is only for the group's admins and
 * moderators, and has nothing to show anyone else.
 */
export const NO_CARD: readonly string[] = ['/oauth/callback', '/backroom'];

const key = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const BY_PATH = new Map(CARDS.map((card) => [card.path, card]));
const BY_IMAGE = new Map(CARDS.map((card) => [card.image, card]));

/** The card a picture's name stands for, among the pages that are not accounts. */
export const cardForImage = (image: string) => BY_IMAGE.get(image);

/** A number as it is printed on a card in the Directory: "004". */
const numbered = (n: number) => String(n).padStart(3, '0');

/**
 * An account as its card names it: its handle, with no @ before it, or its
 * DID where it has no handle of its own.
 */
export const accountName = (member: Member) =>
	member.slug.startsWith('did:') ? member.slug : member.handle;

/** An account as its page's title names it, which is how the page itself does: "@handle". */
const accountTitle = (member: Member) =>
	member.slug.startsWith('did:') ? 'Directory' : `@${member.handle}`;

/**
 * The card for an account's page in the Directory. It says what the saved
 * list says and nothing else: no name, picture or bio, which the site does
 * not keep (src/lib/directory/profiles.svelte.ts reads them live).
 */
export function accountCard(member: Member): Card {
	const name = accountName(member);
	const tier = TIER_NAME[member.tier];
	const place = member.path.at(-1) ?? member.community;
	const mutuals = `${member.mutuals.toLocaleString('en-US')} ${member.mutuals === 1 ? 'mutual' : 'mutuals'}`;
	const line = `No. ${numbered(member.number)} in the ${SITE_NAME} Directory. Labelled ${tier}, in community ${place}, with ${mutuals} here.`;
	return {
		path: `/directory/${member.slug}`,
		image: `directory/${member.slug}`,
		name,
		line,
		title: titled(accountTitle(member)),
		description: line,
		alt: `${name}’s card in the ${SITE_NAME} Directory, with its place on the map.`,
		within: 'Directory',
		room: 'directory',
		ink: 'room-directory',
		on: 'on-room-directory',
		scene: 'account',
		open: OPEN_ROOMS.has('directory'),
		member
	};
}

/**
 * The card for an address. An account's page is found among `members`,
 * where they are given; anything else unknown gets Home's card, and a page
 * left out on purpose gets none.
 */
export function cardFor(pathname: string, members?: ReadonlyMap<string, Member>): Card | null {
	const path = key(pathname);
	if (NO_CARD.includes(path)) return null;
	const own = BY_PATH.get(path);
	if (own) return own;
	const account = /^\/directory\/([^/]+)$/.exec(path)?.[1];
	if (account && members) {
		const member = members.get(decodeURIComponent(account).toLowerCase());
		if (member) return accountCard(member);
	}
	return HOME_CARD;
}
