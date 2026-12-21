/**
 * The tour: a way round the site for someone new to it. It asks them into
 * every room, one after another, and suggests a few things to try on the
 * way: say something in the chat, answer the day's icebreaker, suggest
 * something for the site. Each room is ticked off as they go into it and
 * each thing as they do it, and a bar of the rooms, one piece each in the
 * room's own ink, fills up as they go (./TourCard.svelte, ./TourBar.svelte).
 *
 * Nothing has to be pressed to tick a thing off. A room is ticked off once
 * its page has been open to them, and a thing once the rooms hold what it
 * leaves behind: a line of theirs in the chat, a vote of theirs on a poll.
 * So someone who said hello in the chat before there was a tour finds it
 * ticked off already. What has been ticked off stays ticked off, even once
 * the line has gone from the chat: it is kept for the person, in this
 * browser and in their account (./tour.svelte.ts, `tour` in
 * net.simcluster.preferences).
 *
 * Pure, so it can be tested without a browser.
 */

import type { Db } from '#lib/data/types.ts';
import {
	roomById,
	ROOMS,
	type Room,
	type RoomId,
	type Subroom,
	type SubroomId
} from '#lib/rooms.ts';

/**
 * The rooms in the order the tour goes through them: the ones for talking
 * to the others first, then the ones for doing things together, and the
 * ones anybody can look at last, since they have probably seen those.
 * Every room is here once (./steps.test.ts).
 */
export const TOUR_ROOMS: readonly RoomId[] = [
	'chat',
	'icebreakers',
	'forum',
	'polls',
	'arcade',
	'create',
	'lab',
	'rainshare',
	'forge',
	'directory',
	'map',
	'feed',
	'listening',
	'landmarks'
];

export type TaskId =
	'chat' | 'icebreaker' | 'vote' | 'score' | 'whiteboard' | 'poem' | 'status' | 'suggest';

/** Where a thing is done: a room, a room inside one, or Settings. */
export type TaskPath = Room['path'] | Subroom['path'] | '/settings';

/** Something to try on the way round. */
export type Task = {
	id: TaskId;
	/** What to do, as a line in the list. */
	name: string;
	/** What was done, for the moment it is ticked off. */
	did: string;
	/** A line on how, under the name where the tour suggests it. */
	how: string;
	/** The room it is done in, or null for one done anywhere (a status). */
	room: RoomId | null;
	/** The room inside that room it is done in, if it is done in one. */
	sub?: SubroomId;
	/** Where to go to do it. */
	path: TaskPath;
	/** What to put after the address, to open what it is done with: `?suggest` opens the form for a suggestion. */
	search?: `?${string}`;
};

export const TASKS: readonly Task[] = [
	{
		id: 'chat',
		name: 'Say something in the chat',
		did: 'Said something in the chat',
		how: 'Hello is plenty. The box to write in is at the foot of the room.',
		room: 'chat',
		path: '/chat'
	},
	{
		id: 'icebreaker',
		name: 'Answer the day’s icebreaker',
		did: 'Answered an icebreaker',
		how: 'There is one question a day. A line or two will do.',
		room: 'icebreakers',
		path: '/icebreakers'
	},
	{
		id: 'vote',
		name: 'Vote in a poll',
		did: 'Voted in a poll',
		how: 'Pick an answer on any poll that is still open.',
		room: 'polls',
		path: '/polls'
	},
	{
		id: 'score',
		name: 'Finish a game in the arcade',
		did: 'Finished a game in the arcade',
		how: 'Any of the six. Your best goes on that game’s scoreboard.',
		room: 'arcade',
		path: '/arcade'
	},
	{
		id: 'whiteboard',
		name: 'Leave a mark on the whiteboard',
		did: 'Left a mark on the whiteboard',
		how: 'Draw a line, or put a sticky note up. The whiteboard is in Create.',
		room: 'create',
		sub: 'whiteboard',
		path: '/create/whiteboard'
	},
	{
		id: 'poem',
		name: 'Make a poem out of a post',
		did: 'Hung a poem on the wall',
		how: 'In Post Poetry, in Create. The day’s post is cut into word tiles: move them into a few lines and hang it.',
		room: 'create',
		sub: 'poetry',
		path: '/create/poetry'
	},
	{
		id: 'status',
		name: 'Set a status',
		did: 'Set a status',
		how: 'An emoji and a few words that show beside your name. It’s on the Settings page, and in the menu under your picture.',
		room: null,
		path: '/settings'
	},
	{
		id: 'suggest',
		name: 'Suggest something for the site',
		did: 'Suggested something for the site',
		how: 'Something you’d like added, or something that doesn’t work. It goes on the Rainshare board, where another member can pick it up.',
		room: 'rainshare',
		path: '/rainshare',
		search: '?suggest'
	}
];

export const taskById = (id: string): Task | undefined => TASKS.find((task) => task.id === id);

/**
 * What the rooms show `me` has done: the things on the list that leave
 * something behind in the group's rooms space. A status is kept in the
 * person's settings and a suggestion on the Rainshare board, so those two
 * are ticked off where they are seen (src/routes/+layout.svelte, the
 * Rainshare room).
 */
export function doneIn(db: Db, me: string): TaskId[] {
	const out: TaskId[] = [];
	if (db.messages.some((m) => m.by.id === me)) out.push('chat');
	if (db.answers.some((a) => a.by.id === me)) out.push('icebreaker');
	if (db.polls.some((p) => p.votes.some((v) => v.by === me))) out.push('vote');
	if (db.scores.some((s) => s.by.id === me)) out.push('score');
	if (db.drawings.some((d) => d.by.id === me) || db.notes.some((n) => n.by.id === me)) {
		out.push('whiteboard');
	}
	if (db.poems.some((p) => p.by.id === me)) out.push('poem');
	return out;
}

/** Where someone has got to: each room and each thing, in the tour's order, and whether it is ticked off. */
export type Progress = {
	rooms: { room: Room; seen: boolean }[];
	tasks: { task: Task; done: boolean }[];
	/** How many rooms have been gone into. */
	seen: number;
	/** How many things have been done. */
	done: number;
	/** Every room gone into, and every thing done. */
	finished: boolean;
};

/**
 * Where someone has got to, from the rooms they have gone into and the
 * things they have done, by id. A room counts as gone into under any id it
 * has been kept under (`formerly`, src/lib/rooms.ts).
 */
export function progressOf(seen: ReadonlySet<string>, done: ReadonlySet<string>): Progress {
	const rooms = TOUR_ROOMS.map((id) => {
		const room = roomById(id)!;
		return { room, seen: seen.has(id) || !!room.formerly?.some((old) => seen.has(old)) };
	});
	const tasks = TASKS.map((task) => ({ task, done: done.has(task.id) }));
	const seenCount = rooms.filter((r) => r.seen).length;
	const doneCount = tasks.filter((t) => t.done).length;
	return {
		rooms,
		tasks,
		seen: seenCount,
		done: doneCount,
		finished: seenCount === rooms.length && doneCount === tasks.length
	};
}

/**
 * What the tour suggests next. In a room with something on the list still
 * to do there, that (`here`): in a room inside a room, only what is done in
 * that one. Otherwise the next room not yet gone into, in
 * the tour's order (`room`), and once every room has been, the first thing
 * still to do (`task`). Null once it is all done.
 */
export type Next =
	{ kind: 'here'; task: Task } | { kind: 'room'; room: Room } | { kind: 'task'; task: Task };

export function nextOf(
	progress: Progress,
	here: RoomId | null,
	inside: SubroomId | null = null
): Next | null {
	if (here) {
		const there = progress.tasks.find(
			(t) => !t.done && t.task.room === here && (!inside || !t.task.sub || t.task.sub === inside)
		);
		if (there) return { kind: 'here', task: there.task };
	}
	const room = progress.rooms.find((r) => !r.seen);
	if (room) return { kind: 'room', room: room.room };
	const task = progress.tasks.find((t) => !t.done);
	return task ? { kind: 'task', task: task.task } : null;
}

/** The room Home points to as next: the next room to go into, or where the next thing is done. */
export function nextRoom(next: Next | null): RoomId | null {
	if (!next) return null;
	return next.kind === 'room' ? next.room.id : next.task.room;
}

/* ── What is kept (./tour.svelte.ts, and `tour` in net.simcluster.preferences) ── */

/**
 * How far someone has got, as it is kept: the rooms they have gone into and
 * the things they have done, by id, and when the tour was first shown to
 * them, last put away and last brought back, as ISO dates. Ids this copy of
 * the site does not know (a room or a thing a newer copy added) are kept as
 * they are, so writing from here never takes them away. Everything in it
 * only moves forward, so two of them put together, from two devices, lose
 * nothing either had.
 */
export type TourRecord = {
	rooms: string[];
	tasks: string[];
	greeted?: string;
	putAway?: string;
	broughtBack?: string;
};

export const NO_TOUR: TourRecord = Object.freeze({ rooms: [], tasks: [] }) as TourRecord;

/** How many ids a list may hold, which is more than there will ever be. */
const MOST = 64;

/**
 * How far ahead of now a date may be and still be taken: a clock a minute
 * fast is let off. One further ahead is left out, so that a tour put away
 * "next year" by a broken clock can still be brought back.
 */
export const DATE_AHEAD = 60_000;

const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v);

function idsOf(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return [...new Set(value.slice(0, MOST * 2).filter(isId))].sort().slice(0, MOST);
}

function dateOf(value: unknown, now: number): string | undefined {
	if (typeof value !== 'string' || value.length > 64) return undefined;
	const at = Date.parse(value);
	return Number.isFinite(at) && at <= now + DATE_AHEAD ? value : undefined;
}

/**
 * What a record holds, checked: undefined when it is not one. It is the
 * person's own, but another app with access to their settings could have
 * written it.
 */
export function tourOf(value: unknown, now = Date.now()): TourRecord | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const v = value as Record<string, unknown>;
	const out: TourRecord = { rooms: idsOf(v.rooms), tasks: idsOf(v.tasks) };
	const greeted = dateOf(v.greeted, now);
	const putAway = dateOf(v.putAway, now);
	const broughtBack = dateOf(v.broughtBack, now);
	if (greeted) out.greeted = greeted;
	if (putAway) out.putAway = putAway;
	if (broughtBack) out.broughtBack = broughtBack;
	return out;
}

/** What a browser holds for an account, checked. */
export function readTour(raw: string | null, now = Date.now()): TourRecord {
	if (!raw) return NO_TOUR;
	try {
		return tourOf(JSON.parse(raw), now) ?? NO_TOUR;
	} catch {
		return NO_TOUR;
	}
}

const earlier = (a?: string, b?: string) =>
	a === undefined ? b : b === undefined ? a : Date.parse(b) < Date.parse(a) ? b : a;
const later = (a?: string, b?: string) =>
	a === undefined ? b : b === undefined ? a : Date.parse(b) > Date.parse(a) ? b : a;

/**
 * Two records put together, from wherever each came: every room and thing
 * either has, the first time the tour was shown, and the last time it was
 * put away and brought back.
 */
export function joinTours(
	a: TourRecord | undefined,
	b: TourRecord | undefined
): TourRecord | undefined {
	if (!a) return b;
	if (!b) return a;
	const out: TourRecord = {
		rooms: idsOf([...a.rooms, ...b.rooms]),
		tasks: idsOf([...a.tasks, ...b.tasks])
	};
	const greeted = earlier(a.greeted, b.greeted);
	const putAway = later(a.putAway, b.putAway);
	const broughtBack = later(a.broughtBack, b.broughtBack);
	if (greeted) out.greeted = greeted;
	if (putAway) out.putAway = putAway;
	if (broughtBack) out.broughtBack = broughtBack;
	return out;
}

/** Whether `mine` has anything `theirs` does not: then whoever holds `theirs` has to catch up. */
export function tourAhead(mine: TourRecord, theirs: TourRecord | undefined): boolean {
	const both = joinTours(theirs ?? NO_TOUR, mine)!;
	const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
	const base = theirs ?? NO_TOUR;
	return (
		!same(both.rooms, idsOf(base.rooms)) ||
		!same(both.tasks, idsOf(base.tasks)) ||
		both.greeted !== base.greeted ||
		both.putAway !== base.putAway ||
		both.broughtBack !== base.broughtBack
	);
}

/** Whether the tour is out: never put away, or brought back since it last was. */
export function isOut(record: TourRecord): boolean {
	if (!record.putAway) return true;
	return !!record.broughtBack && Date.parse(record.broughtBack) > Date.parse(record.putAway);
}
