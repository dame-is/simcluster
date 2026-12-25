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
 * A room can hold pages that read as rooms inside it: the three in
 * Landmarks, and the Whiteboard and Music in Create (SUBROOMS below). Someone
 * in one of those is in the room that holds it, and talks in its chat.
 *
 * A room's address is its id, but for three. Tangled was called the Forge,
 * and its id is still `forge`. Grain was called Photos until 24 December
 * 2026, when it took the name of where its albums are kept, and its id is
 * still `photos`. Create was the Whiteboard: until 24 December 2026 the board
 * was the whole room, and now it is one of two things in it. Its id is still
 * `whiteboard`. An id stays because it is in what members have written (a
 * line in a room's chat, who is in it, how far along the tour they are), so
 * everything said in the Whiteboard's chat is in Create's, and in Photos'
 * chat in Grain's.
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
	| 'pairwise';

/** A rectangle on the floor's grid, in cells from the top left. */
export type Cells = { x: number; y: number; w: number; h: number };

export type Room = {
	id: RoomId;
	name: string;
	/** A shorter name, for where there is little room for one: the minimap, and a narrow phone's dock. Most rooms need none. */
	short?: string;
	path:
		`/${Exclude<RoomId, 'forge' | 'whiteboard' | 'photos'>}` | '/tangled' | '/create' | '/grain';
	/** The address it had before, if it has moved: a link to that still finds the room. */
	was?: `/${string}`;
	blurb: string;
	/** What a person does there, for "3 chatting". */
	doing: string;
	/** The room's colour, and the colour of what is written on it: tokens every palette sets (src/palettes.css). */
	color: string;
	on: string;
	/**
	 * Whether what people do here is kept in the group’s rooms space.
	 * Rainshare, redth.at and Grain say false because each keeps what is
	 * written in a space of its own and reports on it itself
	 * (src/lib/rainshare/, src/lib/redthat/, src/lib/photos/), and Pairwise
	 * because what is written there is kept by Pairwise (src/lib/pairwise/).
	 * They are still for members only, because they are not in OPEN_ROOMS.
	 */
	keeps: boolean;
	cells: Cells;
};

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
		cells: { x: 29, y: 6, w: 6, h: 4 }
	},
	{
		// The Whiteboard's room, grown: see the note on ids at the head of this file.
		id: 'whiteboard',
		name: 'Create',
		path: '/create',
		was: '/whiteboard',
		blurb:
			'Things to make with, and a shelf of what was made: the whiteboard, and a board for music.',
		doing: 'making things',
		color: 'var(--room-whiteboard)',
		on: 'var(--on-room-whiteboard)',
		keeps: true,
		cells: { x: 15, y: 16, w: 9, h: 5 }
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
		name: 'Grain',
		path: '/grain',
		was: '/photos',
		blurb:
			'Albums of photos members share with each other, kept for members only. Each one is a gallery on grain.social too.',
		doing: 'looking at photos',
		color: 'var(--room-photos)',
		on: 'var(--on-room-photos)',
		keeps: false,
		cells: { x: 1, y: 12, w: 6, h: 4 }
	},
	{
		id: 'pairwise',
		name: 'Pairwise',
		path: '/pairwise',
		blurb:
			'One introduction a week, to someone here you’d get on with. You both say yes before either sees who it is.',
		doing: 'meeting someone',
		color: 'var(--room-pairwise)',
		on: 'var(--on-room-pairwise)',
		keeps: false,
		cells: { x: 29, y: 11, w: 6, h: 4 }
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

/** The rooms inside Landmarks. */
export type LandmarkId = 'top-chicken' | 'museum' | 'bisk';

/**
 * The rooms inside Create. The Whiteboard's is `board`, as its code is
 * (src/lib/board/): `whiteboard` is the id of Create itself.
 */
export type SubroomId = LandmarkId | 'board' | 'music';

/**
 * A room inside a room: a page of the room holding it. It has its own page
 * and its own colour, one of the inks for drawings, but people in it are in
 * the room that holds it, and talk in that room's chat.
 */
export type Subroom = {
	id: SubroomId;
	/** The room it is in: Landmarks, or Create, whose id is `whiteboard`. */
	parent: 'landmarks' | 'whiteboard';
	name: string;
	path: `/landmarks/${LandmarkId}` | '/create/whiteboard' | '/create/music';
	/** The address it had before, if it has moved: a link to that still finds it. */
	was?: `/${string}`;
	blurb: string;
	/** The ink it wears: --data-1 to --data-3 (src/palettes.css). */
	ink: 1 | 2 | 3;
	/** What it calls its own front page, when something inside it is open. */
	front: string;
	/** The query keys that open something inside it, a level down. */
	inside: readonly string[];
};

/**
 * The landmarks, and the two things in Create. Each landmark is somebody
 * else's project: these rooms read what the project publishes on atproto and
 * show it, and say whose it is (src/lib/landmarks/). Create's are the site's
 * own: the Whiteboard (src/lib/board/), which was the whole room at
 * /whiteboard until 24 December 2026, and Music, a board for making music
 * with a shelf of the group's tapes (src/lib/create/).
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
		id: 'board',
		parent: 'whiteboard',
		name: 'Whiteboard',
		path: '/create/whiteboard',
		was: '/whiteboard',
		blurb: 'One big board for everyone. Draw on it, stick a note up, rub something out.',
		ink: 1,
		front: 'The board',
		inside: []
	},
	{
		id: 'music',
		parent: 'whiteboard',
		name: 'Music',
		path: '/create/music',
		blurb:
			'The group’s shelf of tapes, and a board for making one: drums, a synth, strings and a theremin.',
		ink: 2,
		// Its front is the group's shelf of tapes. The board is a level down, and so is a tape an
		// address brings with it, which is put on the board (src/lib/create/pages.ts).
		front: 'The shelf',
		inside: ['board', 'tape', 'shelf']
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

/** The room inside a room that a path is in. The address one had before counts as its own. */
export function subroomForPath(pathname: string): Subroom | null {
	const [first, second] = pathname.split('/').filter(Boolean);
	return (
		SUBROOMS.find((sub) => sub.path === `/${first}/${second}` || sub.was === `/${first}`) ?? null
	);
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
 * None is listed since Music, in Create, opened on 24 December 2026.
 *
 * A room inside another (SUBROOMS) can be listed by itself, which shuts that
 * page and leaves the room that holds it open: Create was open, for the
 * Whiteboard in it, while its Music was tried.
 *
 * Only members' rooms can be listed, or what is inside one: an open room
 * (OPEN_ROOMS) is let into before anyone is asked who they are
 * (./rooms.test.ts).
 *
 * Like the members-only lock, this is what the site shows, not what keeps
 * anything private: a member could still read the room's space from elsewhere.
 */
export const UNDER_CONSTRUCTION: ReadonlySet<RoomId | SubroomId> = new Set<RoomId | SubroomId>([]);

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

/** A room by its id, one that has closed included. */
export const roomById = (id: string): Room | undefined =>
	ROOMS.find((room) => room.id === id) ?? CLOSED_ROOMS.find((room) => room.id === id);

/**
 * The room a path is in, one that has closed included, or null anywhere else.
 * The address a room had before counts as its own.
 */
export function roomForPath(pathname: string): Room | null {
	const first = `/${pathname.split('/').filter(Boolean)[0] ?? ''}`;
	return (
		[...ROOMS, ...CLOSED_ROOMS].find((room) => room.path === first || room.was === first) ?? null
	);
}
