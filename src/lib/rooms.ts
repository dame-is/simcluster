/**
 * The rooms, and where each sits on the floor (the home page's canvas).
 *
 * A room's place is a rectangle on the floor's grid, in cells: every room is
 * the same shape and they differ only in size. There are two arrangements.
 * The wide one gives the rooms sizes of their own. The tall one is for a
 * phone: the chat and the feed across the top, the hall, then the other six
 * two abreast, every room three cells high, so the whole floor fits a
 * phone's screen at a size that can be read and pressed without zooming
 * first. Add a room here and it shows up on the floor and in the bar's list
 * of places; it still needs its page under src/routes/.
 */

export type RoomId =
	'chat' | 'feed' | 'forum' | 'lab' | 'arcade' | 'icebreakers' | 'map' | 'directory';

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
	/** Whether what people do here is kept in the group's rooms space (the Feed, Map and Directory read public data instead). */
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
		wide: { x: 8, y: 1, w: 9, h: 7 },
		tall: { x: 1, y: 1, w: 5, h: 3 }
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
		wide: { x: 1, y: 1, w: 6, h: 15 },
		tall: { x: 7, y: 1, w: 4, h: 3 }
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
		wide: { x: 18, y: 1, w: 6, h: 15 },
		tall: { x: 1, y: 6, w: 5, h: 3 }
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
		wide: { x: 25, y: 1, w: 9, h: 9 },
		tall: { x: 1, y: 10, w: 5, h: 3 }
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
		wide: { x: 25, y: 12, w: 4, h: 4 },
		tall: { x: 7, y: 6, w: 4, h: 3 }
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
		wide: { x: 8, y: 10, w: 4, h: 6 },
		tall: { x: 7, y: 10, w: 4, h: 3 }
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
		wide: { x: 13, y: 10, w: 4, h: 6 },
		tall: { x: 7, y: 14, w: 4, h: 3 }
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
		wide: { x: 30, y: 12, w: 4, h: 4 },
		tall: { x: 1, y: 14, w: 5, h: 3 }
	}
];

/**
 * Rooms anyone may go into, signed in or not: the Feed, the Map and the
 * Directory. What they show is public: the Map and the Directory are built
 * from Bluesky data in static/graph/, and the Feed is the same accounts'
 * posts, read live from the network. None of it comes from the group's rooms
 * space, so there is nothing in them to keep from visitors. Every other room is for members, and the group's host enforces
 * that by letting nobody else read the space their writing is kept in.
 * Listing a room that keeps writing here does nothing.
 */
export const OPEN_ROOMS: ReadonlySet<RoomId> = new Set<RoomId>(['feed', 'map', 'directory']);

/**
 * The floor for each arrangement: its size in cells, a clear cell all round
 * the rooms, and the halls, the two-cell strips left open between rooms
 * where the people who are on the floor itself stand.
 */
export const FLOOR: Record<'wide' | 'tall', { cols: number; rows: number; halls: Cells[] }> = {
	wide: {
		cols: 35,
		rows: 17,
		halls: [
			{ x: 8, y: 8, w: 9, h: 2 },
			{ x: 25, y: 10, w: 9, h: 2 }
		]
	},
	tall: { cols: 12, rows: 18, halls: [{ x: 1, y: 4, w: 10, h: 2 }] }
};

export type Arrangement = keyof typeof FLOOR;

/** A cell's side on the floor, in the floor's own units (a screen pixel at 1× zoom). */
export const CELL = 40;

export const roomById = (id: string): Room | undefined => ROOMS.find((room) => room.id === id);

/** The room a path is in, or null on the floor and anywhere else. */
export function roomForPath(pathname: string): Room | null {
	const first = pathname.split('/').filter(Boolean)[0] ?? '';
	return roomById(first) ?? null;
}
