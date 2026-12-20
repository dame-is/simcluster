/**
 * The rooms, and where each sits on the floor: the canvas the home page is
 * (the page is called Home; in the code its canvas is the floor).
 *
 * A room's place is a rectangle on the floor's grid, in cells: every room is
 * the same shape and they differ only in size. The middle of the floor is
 * not a room. It is the site's mark, in a square of its own (CENTRE below),
 * with the rooms set round it and the halls on either side of it, so the
 * people who are between rooms stand by the mark.
 *
 * There are two arrangements. The wide one sets the rooms round the mark
 * like the sails of a windmill, with the feed down one side. The tall one is
 * for a phone: the rooms two abreast and three cells high, the mark between
 * the third pair and the fourth, and the whiteboard and Landmarks at the
 * foot, taller, so the whole floor fits a phone's screen at a size that can
 * be read and pressed without zooming first. Add a room here and it shows up
 * on the floor and in the lists of places; it still needs its page under
 * src/routes/.
 *
 * One room has rooms inside it: Landmarks, which holds the cluster's own
 * institutions (SUBROOMS below). They are drawn inside its tile on the floor
 * and listed under it wherever the rooms are listed.
 */

export type RoomId =
	| 'chat'
	| 'feed'
	| 'forum'
	| 'lab'
	| 'arcade'
	| 'icebreakers'
	| 'map'
	| 'directory'
	| 'whiteboard'
	| 'landmarks';

/** A rectangle on the floor's grid, in cells from the top left. */
export type Cells = { x: number; y: number; w: number; h: number };

export type Room = {
	id: RoomId;
	name: string;
	path: `/${RoomId}`;
	/** One line on what the room is for. */
	blurb: string;
	/** What a person does there, for "3 chatting". */
	doing: string;
	/** The room's colour, and the colour of what is written on it: tokens every palette sets (src/palettes.css). */
	color: string;
	on: string;
	/** Whether what people do here is kept in the group’s rooms space (the Feed, Map, Directory and Landmarks read public data instead). */
	keeps: boolean;
	wide: Cells;
	tall: Cells;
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
		wide: { x: 1, y: 1, w: 10, h: 5 },
		tall: { x: 8, y: 1, w: 5, h: 3 }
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
		wide: { x: 1, y: 7, w: 6, h: 14 },
		tall: { x: 1, y: 1, w: 6, h: 3 }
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
		wide: { x: 12, y: 1, w: 9, h: 5 },
		tall: { x: 1, y: 5, w: 6, h: 3 }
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
		wide: { x: 22, y: 1, w: 13, h: 8 },
		tall: { x: 8, y: 5, w: 5, h: 3 }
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
		wide: { x: 22, y: 10, w: 6, h: 5 },
		tall: { x: 1, y: 9, w: 6, h: 3 }
	},
	{
		id: 'arcade',
		name: 'Arcade',
		path: '/arcade',
		blurb: 'Small games with a scoreboard. Draw a perfect circle. Test your reactions.',
		doing: 'playing',
		color: 'var(--room-arcade)',
		on: 'var(--on-room-arcade)',
		keeps: true,
		wide: { x: 8, y: 7, w: 6, h: 7 },
		tall: { x: 8, y: 9, w: 5, h: 3 }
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
		wide: { x: 8, y: 15, w: 6, h: 6 },
		tall: { x: 1, y: 18, w: 6, h: 3 }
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
		wide: { x: 29, y: 10, w: 6, h: 5 },
		tall: { x: 8, y: 18, w: 5, h: 3 }
	},
	{
		id: 'whiteboard',
		name: 'Whiteboard',
		path: '/whiteboard',
		blurb: 'One big board for everyone. Draw on it, stick a note up, rub something out.',
		doing: 'drawing',
		color: 'var(--room-whiteboard)',
		on: 'var(--on-room-whiteboard)',
		keeps: true,
		wide: { x: 15, y: 16, w: 9, h: 5 },
		tall: { x: 1, y: 22, w: 6, h: 6 }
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
		wide: { x: 25, y: 16, w: 10, h: 5 },
		tall: { x: 8, y: 22, w: 5, h: 6 }
	}
];

export type SubroomId = 'top-chicken' | 'museum' | 'bisk';

/**
 * A room inside a room. It has its own page and its own colour, one of the
 * inks for drawings, but people in it are in the room that holds it.
 */
export type Subroom = {
	id: SubroomId;
	/** The room it is in. Only Landmarks has rooms inside it so far. */
	parent: 'landmarks';
	name: string;
	path: `/landmarks/${SubroomId}`;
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
 * The landmarks. Each one is somebody else's project: these rooms read what
 * the project publishes on atproto and show it, and say whose it is
 * (src/lib/landmarks/).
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
	}
];

export const subroomsOf = (id: RoomId) => SUBROOMS.filter((sub) => sub.parent === id);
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
 * Rooms anyone may go into, signed in or not: the Feed, the Map, the
 * Directory and Landmarks. What they show is built from public Bluesky data
 * (static/graph/ and static/landmarks/, the posts the Directory's accounts
 * are making, and what Bluesky and the projects publish), not from the
 * group's rooms space, so there is nothing in them to keep from visitors.
 * Every other room is for members, and the group's host enforces that by
 * letting nobody else read the space their writing is kept in. Listing a
 * room that keeps writing here does nothing.
 */
export const OPEN_ROOMS: ReadonlySet<RoomId> = new Set<RoomId>([
	'feed',
	'map',
	'directory',
	'landmarks'
]);

/**
 * The floor for each arrangement: its size in cells, a clear cell all round
 * the rooms, the square in the middle where the site's mark stands, and the
 * halls, the open strips beside the mark where the people who are between
 * rooms stand. On the wide floor the halls are above the mark and below it;
 * on the tall one they are either side of it, two deep.
 */
export const FLOOR: Record<
	'wide' | 'tall',
	{ cols: number; rows: number; centre: Cells; halls: Cells[] }
> = {
	wide: {
		cols: 36,
		rows: 22,
		centre: { x: 15, y: 8, w: 6, h: 6 },
		halls: [
			{ x: 15, y: 6, w: 6, h: 2 },
			{ x: 15, y: 14, w: 6, h: 2 }
		]
	},
	tall: {
		cols: 14,
		rows: 29,
		centre: { x: 5, y: 13, w: 4, h: 4 },
		halls: [
			{ x: 1, y: 13, w: 3.5, h: 2 },
			{ x: 9.5, y: 13, w: 3.5, h: 2 },
			{ x: 1, y: 15, w: 3.5, h: 2 },
			{ x: 9.5, y: 15, w: 3.5, h: 2 }
		]
	}
};

export type Arrangement = keyof typeof FLOOR;

/** A cell's side on the floor, in the floor's own units (a screen pixel at 1× zoom). */
export const CELL = 40;

export const roomById = (id: string): Room | undefined => ROOMS.find((room) => room.id === id);

/** The room a path is in, or null on the home page and anywhere else. */
export function roomForPath(pathname: string): Room | null {
	const first = pathname.split('/').filter(Boolean)[0] ?? '';
	return roomById(first) ?? null;
}
