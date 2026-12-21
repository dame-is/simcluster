/**
 * The rooms, and where each sits on the floor: the canvas the home page is
 * (the page is called Home; in the code its canvas is the floor).
 *
 * A room's place is a rectangle on the floor's grid, in cells: every room is
 * the same shape and they differ only in size. The middle of the floor is
 * not a room. It is the site's mark, in a square of its own (FLOOR below),
 * with the rooms set round it and the halls above and below it, so the
 * people who are between rooms stand by the mark.
 *
 * There is one floor, for every window. The rooms are set round the mark
 * like the sails of a windmill, with the feed and the listening room down
 * one side, and Rainshare, the Forge and the Directory down the other. A window wide enough shows the whole of it. A phone shows the
 * part round the mark, at a size that can be read and pressed, and the rest
 * is a drag away (src/lib/floor/Floor.svelte). Add a room here and it shows
 * up on the floor and in the lists of places; it still needs its page under
 * src/routes/.
 *
 * Two rooms have rooms inside them (SUBROOMS below): Landmarks, which holds
 * the cluster's own institutions, and Create, which holds the Whiteboard and
 * Post Poetry. They are drawn inside their room's tile on the floor and
 * listed under it wherever the rooms are listed.
 */

export type RoomId =
	| 'chat'
	| 'feed'
	| 'listening'
	| 'forum'
	| 'lab'
	| 'arcade'
	| 'icebreakers'
	| 'polls'
	| 'map'
	| 'directory'
	| 'create'
	| 'rainshare'
	| 'forge'
	| 'landmarks';

/** A rectangle on the floor's grid, in cells from the top left. */
export type Cells = { x: number; y: number; w: number; h: number };

export type Room = {
	id: RoomId;
	name: string;
	/** A shorter name, for where there is little room for one: the minimap. Most rooms need none. */
	short?: string;
	path: `/${RoomId}`;
	/** One line on what the room is for. */
	blurb: string;
	/** What a person does there, for "3 chatting". */
	doing: string;
	/** The room's colour, and the colour of what is written on it: tokens every palette sets (src/palettes.css). */
	color: string;
	on: string;
	/**
	 * Whether what people do here is kept in the group’s rooms space (the
	 * Feed, Map, Directory and Landmarks read public data instead). Rainshare
	 * keeps its asks in a space of its own, the group’s Rainshare board
	 * (src/lib/rainshare/), so it says false here and reports on that space
	 * itself; it is still for members only, because it is not in OPEN_ROOMS.
	 */
	keeps: boolean;
	/** Where it is on the floor. */
	cells: Cells;
	/**
	 * Ids it was kept under before, which records and settings written then
	 * still say: where someone was, when they last looked in it, which rooms
	 * the tour had been to. They are read as this room. Create was the
	 * Whiteboard's tile until the Whiteboard went inside it.
	 */
	formerly?: readonly string[];
};

export const ROOMS: Room[] = [
	{
		id: 'chat',
		name: 'Chat',
		path: '/chat',
		blurb: 'One live room. Say hi, think out loud, see who is around.',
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
		cells: { x: 1, y: 7, w: 6, h: 9 }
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
		id: 'forum',
		name: 'Forum',
		path: '/forum',
		blurb: 'Threads that keep. For the things worth coming back to.',
		doing: 'reading',
		color: 'var(--room-forum)',
		on: 'var(--on-room-forum)',
		keeps: true,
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
		cells: { x: 22, y: 1, w: 6, h: 9 }
	},
	{
		id: 'lab',
		name: 'Lab',
		path: '/lab',
		blurb:
			'Prototypes, experiments and odd little things members have made. Upvote the ones you like.',
		doing: 'tinkering',
		color: 'var(--room-lab)',
		on: 'var(--on-room-lab)',
		keeps: true,
		cells: { x: 22, y: 11, w: 6, h: 4 }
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
		cells: { x: 29, y: 11, w: 6, h: 4 }
	},
	{
		id: 'create',
		name: 'Create',
		path: '/create',
		blurb:
			'Make things together: a whiteboard to draw on, and Post Poetry, where the day’s post is cut into words to remix.',
		doing: 'making',
		color: 'var(--room-create)',
		on: 'var(--on-room-create)',
		keeps: true,
		cells: { x: 15, y: 16, w: 9, h: 5 },
		formerly: ['whiteboard']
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
		cells: { x: 29, y: 1, w: 6, h: 4 }
	},
	{
		id: 'forge',
		name: 'Forge',
		path: '/forge',
		blurb:
			'The site’s own code, read from Tangled. See what changed, and report a problem or suggest something.',
		doing: 'reading code',
		color: 'var(--room-forge)',
		on: 'var(--on-room-forge)',
		keeps: false,
		cells: { x: 29, y: 6, w: 6, h: 4 }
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
	}
];

/** The rooms that have rooms inside them, and the rooms inside each. */
type Inside = {
	landmarks: 'top-chicken' | 'museum' | 'bisk';
	create: 'whiteboard' | 'poetry';
};

export type ParentId = keyof Inside;
export type SubroomId = Inside[ParentId];

/**
 * A room inside a room. It has its own page and its own colour, one of the
 * inks for drawings, but people in it are in the room that holds it.
 */
export type Subroom = {
	[P in ParentId]: {
		id: Inside[P];
		/** The room it is in. */
		parent: P;
		name: string;
		path: `/${P}/${Inside[P]}`;
	} & SubroomAbout;
}[ParentId];

/** The rooms inside one room. */
export type SubroomIn<P extends ParentId> = Extract<Subroom, { parent: P }>;

type SubroomAbout = {
	/** One line on what it is. */
	blurb: string;
	/** The ink it wears: --data-1 to --data-3 (src/palettes.css). */
	ink: 1 | 2 | 3;
	/** What it calls its own front page, when something inside it is open. */
	front: string;
	/** The query keys that open something inside it, a level down. */
	inside: readonly string[];
};

/**
 * The rooms inside rooms. The landmarks are each somebody else's project:
 * these rooms read what the project publishes on atproto and show it, and
 * say whose it is (src/lib/landmarks/). The rooms in Create keep what
 * members make there in the group's rooms space, as the room they are in
 * does (src/lib/board/, src/lib/poetry/).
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
		id: 'whiteboard',
		parent: 'create',
		name: 'Whiteboard',
		path: '/create/whiteboard',
		blurb: 'One big board for everyone. Draw on it, stick a note up, rub something out.',
		ink: 1,
		front: 'Whiteboard',
		inside: []
	},
	{
		id: 'poetry',
		parent: 'create',
		name: 'Post Poetry',
		path: '/create/poetry',
		blurb:
			'A post a day, cut into word tiles for everyone to remix into a poem. Or your own posts, or a member’s.',
		ink: 2,
		front: 'Post Poetry',
		inside: ['poem', 'words']
	}
];

export function subroomsOf<P extends ParentId>(id: P): SubroomIn<P>[];
export function subroomsOf(id: RoomId): Subroom[];
export function subroomsOf(id: RoomId): Subroom[] {
	return SUBROOMS.filter((sub) => sub.parent === id);
}
export const subroomById = (id: SubroomId) => SUBROOMS.find((sub) => sub.id === id)!;

/** A subroom's colour, and the colour of what is written on it. */
export const subColor = (sub: Subroom) => `var(--data-${sub.ink})`;
export const subOn = (sub: Subroom) => `var(--on-data-${sub.ink})`;

/** The subroom a path is in, or null. */
export function subroomForPath(pathname: string): Subroom | null {
	const [first, second] = pathname.split('/').filter(Boolean);
	return SUBROOMS.find((sub) => sub.path === `/${first}/${second}`) ?? null;
}

/**
 * Where an address from before a room moved goes now: `/whiteboard` (and
 * anything under it) is `/create/whiteboard`. A room inside a room that
 * was a room of its own kept its id as the room inside, so the old first
 * part of the path names it. Null for an address that has not moved.
 */
export function movedPath(pathname: string): string | null {
	const parts = pathname.split('/').filter(Boolean);
	if (!parts.length || roomById(parts[0])) return null;
	const room = ROOMS.find((r) => r.formerly?.includes(parts[0]));
	const sub = room && SUBROOMS.find((s) => s.parent === room.id && s.id === parts[0]);
	return sub ? [sub.path, ...parts.slice(1)].join('/') : null;
}

/** The room an id stands for, as stored: the room with that id, or one that was kept under it. */
export function roomByStoredId(id: string): Room | undefined {
	return roomById(id) ?? ROOMS.find((room) => room.formerly?.includes(id));
}

/**
 * Rooms anyone may go into, signed in or not: the Feed, the listening room,
 * the Map, the Directory, the Forge and Landmarks. What they show is built
 * from public data (static/graph/ and static/landmarks/, the posts and plays
 * the Directory's accounts are making, what Bluesky and the projects
 * publish, and the site's own code on Tangled), not from the
 * group's rooms space, so there is nothing in them to keep from visitors.
 * Every other room is for members, and the group's host enforces that by
 * letting nobody else read the space their writing is kept in (for
 * Rainshare, the group's Rainshare board). Listing a room that keeps writing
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
 * The floor: its size in cells, a clear cell all round the rooms, the square
 * in the middle where the site's mark stands, and the halls, the open strips
 * above the mark and below it where the people who are between rooms stand.
 *
 * Its heart is what a window opens on when it is too small to show the
 * whole floor at a size that can be read, as a phone's is: the mark, the
 * rooms above and below it whole, and the near edges of the rooms either
 * side, which say there is more that way.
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

export const roomById = (id: string): Room | undefined => ROOMS.find((room) => room.id === id);

/** The room a path is in, or null on the home page and anywhere else. */
export function roomForPath(pathname: string): Room | null {
	const first = pathname.split('/').filter(Boolean)[0] ?? '';
	return roomById(first) ?? null;
}
