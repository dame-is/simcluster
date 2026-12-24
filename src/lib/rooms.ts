/**
 * The rooms, and where each sits on the floor: the canvas the home page is
 * (the page is called Home; in the code its canvas is the floor). A room's
 * place is a rectangle on the floor's grid, in cells. The middle of the floor
 * is not a room but the site's mark, with the rooms set round it (FLOOR
 * below). There is one floor, for every window (src/lib/floor/Floor.svelte).
 *
 * Add a room here and it shows up on the floor and in the lists of places; it
 * still needs its page under src/routes/.
 *
 * A room can stand inside another. The Whiteboard is inside Create: it is
 * still a room, with its own chat and its own count of who is in it, but it
 * has no tile, and Home draws it as a door in Create's (INNER_ROOMS below).
 * Landmarks' rooms and Create's Music are a lighter thing, a page of the room
 * that holds them (SUBROOMS).
 *
 * A room's address is its id, but for Tangled's. That room was called the
 * Forge, and its id is still `forge`, since the id is in what members have
 * written (a line in its chat, who is in it, how far along the tour they are).
 */

export type RoomId =
	| 'chat'
	| 'feed'
	| 'listening'
	| 'forum'
	| 'redthat'
	| 'arcade'
	| 'icebreakers'
	| 'polls'
	| 'map'
	| 'directory'
	| 'whiteboard'
	| 'rainshare'
	| 'forge'
	| 'landmarks'
	| 'photos'
	| 'create';

/** A rectangle on the floor's grid, in cells from the top left. */
export type Cells = { x: number; y: number; w: number; h: number };

export type Room = {
	id: RoomId;
	name: string;
	/** A shorter name, for where there is little room for one: the minimap, and a narrow phone's dock. Most rooms need none. */
	short?: string;
	path: `/${Exclude<RoomId, 'forge' | 'whiteboard'>}` | '/tangled' | '/create/whiteboard';
	/** The address it had before, if it has moved: a link to that still finds the room. */
	was?: `/${string}`;
	/** The room it stands inside, if it does (INNER_ROOMS). */
	parent?: RoomId;
	blurb: string;
	/** What a person does there, for "3 chatting". */
	doing: string;
	/** The room's colour, and the colour of what is written on it: tokens every palette sets (src/palettes.css). */
	color: string;
	on: string;
	/**
	 * Whether what people do here is kept in the group’s rooms space.
	 * Rainshare, redth.at and Photos say false because each keeps what is
	 * written in a space of its own and reports on it itself
	 * (src/lib/rainshare/, src/lib/redthat/, src/lib/photos/). They are still
	 * for members only, because they are not in OPEN_ROOMS.
	 */
	keeps: boolean;
	/** Its tile on the floor. A room inside another has the tile of the room that holds it. */
	cells: Cells;
};

/** Create's tile, which the Whiteboard had before it moved inside. */
const CREATE_CELLS: Cells = { x: 15, y: 16, w: 9, h: 5 };

export const ROOMS: Room[] = [
	{
		id: 'chat',
		name: 'Chat',
		path: '/chat',
		blurb: 'Say hi, think out loud, see who is around. Every room’s chat is here too.',
		doing: 'chatting',
		color: 'var(--room-chat)',
		on: 'var(--on-room-chat)',
		keeps: true,
		cells: { x: 1, y: 1, w: 10, h: 5 }
	},
	{
		id: 'feed',
		name: 'Feed',
		path: '/feed',
		blurb:
			'What the simcluster is posting on Bluesky, as it is posted. Sign in to like, repost and reply from here.',
		doing: 'scrolling',
		color: 'var(--room-feed)',
		on: 'var(--on-room-feed)',
		keeps: false,
		cells: { x: 1, y: 7, w: 6, h: 4 }
	},
	{
		id: 'listening',
		name: 'Listening room',
		short: 'Listening',
		path: '/listening',
		blurb:
			'What the simcluster is listening to, from teal.fm and Rocksky. And music made here, to play.',
		doing: 'listening',
		color: 'var(--room-listening)',
		on: 'var(--on-room-listening)',
		keeps: false,
		cells: { x: 1, y: 17, w: 6, h: 4 }
	},
	{
		id: 'redthat',
		name: 'redth.at',
		path: '/redthat',
		blurb:
			'The group’s community on redth.at: posts and links, voted up or down and talked over. The same posts are on the site itself.',
		doing: 'posting',
		color: 'var(--room-redthat)',
		on: 'var(--on-room-redthat)',
		keeps: false,
		cells: { x: 12, y: 1, w: 9, h: 5 }
	},
	{
		id: 'map',
		name: 'Map',
		path: '/map',
		blurb: 'The simcluster as a social graph: who follows whom, and the communities inside it.',
		doing: 'exploring',
		color: 'var(--room-map)',
		on: 'var(--on-room-map)',
		keeps: false,
		cells: { x: 22, y: 6, w: 6, h: 9 }
	},
	{
		id: 'arcade',
		name: 'Arcade',
		path: '/arcade',
		blurb:
			'Small games with scoreboards. Draw a circle, test your reactions, count to ten, recall a number, hit targets, type fast.',
		doing: 'playing',
		color: 'var(--room-arcade)',
		on: 'var(--on-room-arcade)',
		keeps: true,
		cells: { x: 8, y: 7, w: 6, h: 4 }
	},
	{
		id: 'icebreakers',
		name: 'Icebreakers',
		path: '/icebreakers',
		blurb: 'A question at a time, to get to know the people here.',
		doing: 'answering',
		color: 'var(--room-icebreakers)',
		on: 'var(--on-room-icebreakers)',
		keeps: true,
		cells: { x: 8, y: 17, w: 6, h: 4 }
	},
	{
		id: 'polls',
		name: 'Polls',
		path: '/polls',
		blurb: 'Put a question to the group and see where everyone lands. Vote, then talk it over.',
		doing: 'voting',
		color: 'var(--room-polls)',
		on: 'var(--on-room-polls)',
		keeps: true,
		cells: { x: 8, y: 12, w: 6, h: 4 }
	},
	{
		id: 'directory',
		name: 'Directory',
		path: '/directory',
		blurb: 'Everyone in the simcluster, with a page each. Search for an account or browse.',
		doing: 'browsing',
		color: 'var(--room-directory)',
		on: 'var(--on-room-directory)',
		keeps: false,
		cells: { x: 29, y: 6, w: 6, h: 9 }
	},
	{
		id: 'create',
		name: 'Create',
		path: '/create',
		blurb: 'Things to make with: a board for music, and the whiteboard.',
		doing: 'making things',
		color: 'var(--room-create)',
		on: 'var(--on-room-create)',
		// Its front page and its Music keep nothing in the rooms space; the Whiteboard inside it does, and says so itself.
		keeps: false,
		cells: CREATE_CELLS
	},
	{
		id: 'rainshare',
		name: 'Rainshare',
		path: '/rainshare',
		blurb:
			'Things members want made or need a hand with. Point your agent at one and send a pull request.',
		doing: 'helping',
		color: 'var(--room-rainshare)',
		on: 'var(--on-room-rainshare)',
		keeps: false,
		cells: { x: 22, y: 1, w: 6, h: 4 }
	},
	{
		id: 'forge',
		name: 'Tangled',
		path: '/tangled',
		was: '/forge',
		blurb:
			'The site’s own code, read from Tangled. See what changed, and report a problem or suggest something.',
		doing: 'reading code',
		color: 'var(--room-forge)',
		on: 'var(--on-room-forge)',
		keeps: false,
		cells: { x: 29, y: 1, w: 6, h: 4 }
	},
	{
		id: 'landmarks',
		name: 'Landmarks',
		path: '/landmarks',
		blurb:
			'The cluster’s own institutions, with a room each: Top Chicken, Norvid’s museum and BiskBot.',
		doing: 'visiting',
		color: 'var(--room-landmarks)',
		on: 'var(--on-room-landmarks)',
		keeps: false,
		cells: { x: 25, y: 16, w: 10, h: 5 }
	},
	{
		id: 'photos',
		name: 'Photos',
		path: '/photos',
		blurb:
			'Albums members share with each other, kept for members only. Each one is a gallery on Grain too.',
		doing: 'looking at photos',
		color: 'var(--room-photos)',
		on: 'var(--on-room-photos)',
		keeps: false,
		cells: { x: 1, y: 12, w: 6, h: 4 }
	}
];

/**
 * Rooms that have closed. They are listed nowhere and nothing in them counts as
 * new, but each keeps its page, so that a link to something written there still
 * opens it. Whoever has one open is between rooms, as far as the others can
 * see. Each is drawn in the ink of the room that took over from it, and `cells`
 * is that room's place.
 *
 * The forum's threads can be read, and not added to (src/routes/forum).
 */
export const CLOSED_ROOMS: readonly Room[] = [
	{
		id: 'forum',
		name: 'Forum',
		path: '/forum',
		blurb: 'Threads from before redth.at, kept to read.',
		doing: 'reading',
		color: 'var(--room-redthat)',
		on: 'var(--on-room-redthat)',
		keeps: true,
		cells: { x: 12, y: 1, w: 9, h: 5 }
	}
];

export const isClosed = (room: Room): boolean => CLOSED_ROOMS.some((one) => one.id === room.id);

/**
 * Rooms that stand inside another room. Each is a room in every way but its
 * place: it has its own chat and its own count of who is in it, it can have
 * news, and the tour goes into it. It has no tile on Home, where it is a door
 * in the tile of the room that holds it, and its address is under that
 * room's.
 *
 * The Whiteboard was a room on the floor until 24 December 2026, at
 * /whiteboard. Its id is in what members have written (lines in its chat,
 * their settings for its news, reports), so it is still a room and keeps the
 * id, and a link to where it was goes to where it is.
 */
export const INNER_ROOMS: Room[] = [
	{
		id: 'whiteboard',
		name: 'Whiteboard',
		path: '/create/whiteboard',
		was: '/whiteboard',
		parent: 'create',
		blurb: 'One big board for everyone. Draw on it, stick a note up, rub something out.',
		doing: 'drawing',
		color: 'var(--room-whiteboard)',
		on: 'var(--on-room-whiteboard)',
		keeps: true,
		cells: CREATE_CELLS
	}
];

/** The rooms inside a room that are rooms themselves. */
export const innerRoomsOf = (id: RoomId) => INNER_ROOMS.filter((room) => room.parent === id);

/**
 * A room and the rooms inside it, by id: everywhere that counts as being in
 * its tile on Home, for who is in it and what is new there.
 */
export const placesIn = (id: RoomId): RoomId[] => [id, ...innerRoomsOf(id).map((room) => room.id)];

/**
 * Every room there is to be in, the ones inside others included, each after
 * the room that holds it. ROOMS is the ones with a tile on the floor.
 */
export const ALL_ROOMS: Room[] = ROOMS.flatMap((room) => [room, ...innerRoomsOf(room.id)]);

/** The rooms inside Landmarks. */
export type LandmarkId = 'top-chicken' | 'museum' | 'bisk';

export type SubroomId = LandmarkId | 'music';

/**
 * A room inside a room that is a page of the room holding it. It has its own
 * page and its own colour, one of the inks for drawings, but people in it are
 * in the room that holds it, and talk in that room's chat.
 */
export type Subroom = {
	id: SubroomId;
	/** The room it is in: Landmarks, or Create. */
	parent: 'landmarks' | 'create';
	name: string;
	path: `/landmarks/${LandmarkId}` | '/create/music';
	blurb: string;
	/** The ink it wears: --data-1 to --data-3 (src/palettes.css). */
	ink: 1 | 2 | 3;
	/** What it calls its own front page, when something inside it is open. */
	front: string;
	/** The query keys that open something inside it, a level down. */
	inside: readonly string[];
};

/**
 * The landmarks, and Create's Music. Each landmark is somebody else's
 * project: these rooms read what the project publishes on atproto and show
 * it, and say whose it is (src/lib/landmarks/). Music is the site's own: a
 * board for making music (src/lib/create/).
 */
export const SUBROOMS: Subroom[] = [
	{
		id: 'top-chicken',
		parent: 'landmarks',
		name: 'Top Chicken',
		path: '/landmarks/top-chicken',
		blurb:
			'The day’s most-liked post from anyone under 7,000 followers, crowned every day since May 2026.',
		ink: 2,
		front: 'Top Chicken',
		inside: []
	},
	{
		id: 'museum',
		parent: 'landmarks',
		name: 'Museum',
		path: '/landmarks/museum',
		blurb: 'Norvid’s simcluster art threads, hung as a museum: two wings, a piece a post.',
		ink: 1,
		front: 'The museum',
		inside: ['piece', 'artist', 'gallery']
	},
	{
		id: 'bisk',
		parent: 'landmarks',
		name: 'BiskBot',
		path: '/landmarks/bisk',
		blurb: 'Tag @buildthis.bisks.net with an idea and it builds the site. Everything it has built.',
		ink: 3,
		front: 'All sites',
		inside: ['site']
	},
	{
		id: 'music',
		parent: 'create',
		name: 'Music',
		path: '/create/music',
		blurb:
			'A board for making music: drums, a synth, a theremin, strings and your voice, on a tape that goes round.',
		ink: 2,
		front: 'The board',
		inside: []
	}
];

export const subroomsOf = (id: RoomId) => SUBROOMS.filter((sub) => sub.parent === id);

/** The landmarks: the rooms inside Landmarks, each known by its own id. */
export const LANDMARKS = SUBROOMS.filter(
	(sub): sub is Subroom & { id: LandmarkId; path: `/landmarks/${LandmarkId}` } =>
		sub.parent === 'landmarks'
);
export const subroomById = (id: SubroomId) => SUBROOMS.find((sub) => sub.id === id)!;

export const subColor = (sub: Subroom) => `var(--data-${sub.ink})`;
export const subOn = (sub: Subroom) => `var(--on-data-${sub.ink})`;

/**
 * A way from a room into what stands inside it, whichever kind that is: a
 * page of the room (SUBROOMS) or a room of its own (INNER_ROOMS). It is what
 * Home draws in the room's tile and what the lists of places put under it.
 */
export type Door = {
	id: SubroomId | RoomId;
	name: string;
	path: Subroom['path'] | Room['path'];
	blurb: string;
	color: string;
	on: string;
};

/** The doors in a room, its own pages first. */
export const doorsOf = (id: RoomId): Door[] => [
	...subroomsOf(id).map((sub) => ({
		id: sub.id,
		name: sub.name,
		path: sub.path,
		blurb: sub.blurb,
		color: subColor(sub),
		on: subOn(sub)
	})),
	...innerRoomsOf(id).map(({ id, name, path, blurb, color, on }) => ({
		id,
		name,
		path,
		blurb,
		color,
		on
	}))
];

export function subroomForPath(pathname: string): Subroom | null {
	const [first, second] = pathname.split('/').filter(Boolean);
	return SUBROOMS.find((sub) => sub.path === `/${first}/${second}`) ?? null;
}

/**
 * Rooms anyone may go into, signed in or not. What they show is built from
 * public data, so there is nothing in them to keep from visitors. Every other
 * room is for members, and the group's host enforces that by letting nobody
 * else read the space its writing is kept in. Listing a room that keeps writing
 * here does nothing.
 */
export const OPEN_ROOMS: ReadonlySet<RoomId> = new Set<RoomId>([
	'feed',
	'listening',
	'map',
	'directory',
	'forge',
	'landmarks'
]);

/**
 * Rooms still being built. They stand on the floor and in the lists like the
 * others, but only the group's admins can go in, to try them; a member sees a
 * sign saying the room isn't open yet (src/lib/atproto/access.svelte.ts,
 * src/lib/ui/Locked.svelte). Take a room out of here to open it to members.
 *
 * A room that is a page of another (SUBROOMS) can be listed by itself, which
 * shuts that page and leaves the room that holds it open: Create is open,
 * for the Whiteboard in it, while its Music is tried.
 *
 * Only members' rooms can be listed, or what is inside one: an open room
 * (OPEN_ROOMS) is let into before anyone is asked who they are
 * (./rooms.test.ts).
 *
 * Like the members-only lock, this is what the site shows, not what keeps
 * anything private: a member could still read the room's space from elsewhere.
 */
export const UNDER_CONSTRUCTION: ReadonlySet<RoomId | SubroomId> = new Set<RoomId | SubroomId>([
	'music'
]);

/**
 * The floor: its size in cells, the square in the middle where the site's mark
 * stands, and the halls, the open strips above the mark and below it where the
 * people who are between rooms stand.
 *
 * Its heart is what a window opens on when it is too small to show the whole
 * floor, as a phone's is: the mark, the rooms above and below it whole, and the
 * near edges of the rooms either side, which say there is more that way.
 */
export const FLOOR: {
	cols: number;
	rows: number;
	centre: Cells;
	halls: Cells[];
	heart: Cells;
} = {
	cols: 36,
	rows: 22,
	centre: { x: 15, y: 8, w: 6, h: 6 },
	halls: [
		{ x: 15, y: 6, w: 6, h: 2 },
		{ x: 15, y: 14, w: 6, h: 2 }
	],
	heart: { x: 11.5, y: 0.5, w: 13, h: 21 }
};

/** A cell's side on the floor, in the floor's own units (a screen pixel at 1× zoom). */
export const CELL = 40;

/** A room by its id, one inside another and one that has closed included. */
export const roomById = (id: string): Room | undefined =>
	ALL_ROOMS.find((room) => room.id === id) ?? CLOSED_ROOMS.find((room) => room.id === id);

/**
 * The room a path is in, one that has closed included, or null anywhere else.
 * A path inside a room that stands in another is in that room, not the one
 * holding it. The address a room had before counts as its own.
 */
export function roomForPath(pathname: string): Room | null {
	const [one, two] = pathname.split('/').filter(Boolean);
	const first = `/${one ?? ''}`;
	const second = `${first}/${two ?? ''}`;
	return (
		INNER_ROOMS.find((room) => room.path === second || room.was === first) ??
		[...ROOMS, ...CLOSED_ROOMS].find((room) => room.path === first || room.was === first) ??
		null
	);
}
