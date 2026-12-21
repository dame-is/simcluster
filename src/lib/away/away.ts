/**
 * What happened in the rooms while a member was away: a few lines for
 * someone coming back after a while, worked out from what the rooms already
 * read (src/lib/data/store.svelte.ts) and the notifications made from them
 * (src/lib/notifications), so nothing more is fetched.
 *
 * When someone was last here, and so whether they are coming back, is
 * ./away.svelte.ts. What is said about the time between is here:
 *
 *   for you    announcements, and what the notifications have about the
 *              member: replies, mentions, votes in their polls and the rest
 *   the rooms  how much others added to each room, with a few things picked
 *              out: the threads with the most going on, polls that closed
 *              and how they came out, new polls and Lab projects, a new top
 *              score on an arcade board, and the day's question
 *   who        everyone who added something, the busiest first
 *   when       each thing added, by whom and when, so the summary can
 *              draw the time away and play it back (./AwaySummary.svelte),
 *              and the stretch of it that was busiest
 *
 * It counts what the tiles on Home count (src/lib/news/news.ts), but from
 * when the member was last on the site rather than from when they last
 * looked in each room, so a room's count here can be smaller than its
 * tile's. Votes, upvotes and reactions are left out, as they are there.
 * How an open poll stands is not said, since the member may not have voted
 * and the poll would not show them (src/lib/data/polls.ts). The chat counts
 * lines in every room's channel (src/lib/talk/channels.ts), as its tile
 * does. Each channel keeps only its last CHAT_LINES lines, so a long time
 * away can hold more than it can count, and then it says "at least". Nobody
 * hidden from the member by a Bluesky block or mute (src/lib/blocks) is
 * counted, named or picked out: what stands as a stub for them in the
 * rooms is left out here, and the rest of what they wrote the rooms leave
 * out already. The Rainshare board is read only from its own room, so it is
 * not here.
 *
 * Pure, so it can be tested without a browser.
 */

import { GAMES, GAME_IDS, leaderboard } from '#lib/arcade/board.ts';
import { isOpen } from '#lib/data/polls.ts';
import { dayOf, promptOfDay } from '#lib/data/prompts.ts';
import { count } from '#lib/data/text.ts';
import { CHAT_LINES, type Author, type Db } from '#lib/data/types.ts';
import { AHEAD, type Looks } from '#lib/news/news.ts';
import { forumHref, outcome, pollHref } from '#lib/notifications/group.ts';
import type { Note } from '#lib/notifications/notes.ts';
import { roomById, ROOMS, type RoomId } from '#lib/rooms.ts';
import { linesIn, type ChannelId } from '#lib/talk/channels.ts';
import { msOf, type AwayAfter } from './choice.ts';

export {
	AWAY_AFTERS,
	AWAY_WAYS,
	DEFAULT_AFTER,
	DEFAULT_WAY,
	isAwayAfter,
	isAwayWay,
	type AwayAfter,
	type AwayWay
} from './choice.ts';

const H = 3_600_000;

/* ── Being away, and coming back ── */

/** The least time that counts as being away, whatever is chosen: the shortest of the choices. */
export const LEAST_AWAY = 8 * H;

/** How long the card stays up unanswered before it puts itself away (./AwayNote.svelte). */
export const OFFER_MS = 10 * 60_000;

/** How long after coming back the summary of that time away can still be opened. */
export const KEEP_MS = 12 * H;

/**
 * Coming back: away since `since`, back at `at`. `answered` once the card
 * has been opened or put away, so it does not come up again for this time
 * away, in this tab or any other.
 */
export type Return = { since: number; at: number; answered: boolean };

/**
 * Whether someone last here at `lastHere` is coming back at `now`: away for
 * LEAST_AWAY at least. Someone never seen here before (0) is not coming
 * back: there is no telling from when.
 */
export function cameBack(lastHere: number, now: number): Return | null {
	if (!(lastHere > 0) || now - lastHere < LEAST_AWAY) return null;
	return { since: lastHere, at: now, answered: false };
}

/**
 * A return looked at again in the light of what the account says: that the
 * person was on the site at `seen`, on some device. Something from before
 * they came back and after they left moves `since` up to it, and if that
 * leaves too short a time to count as away, there was no return (null).
 * Something from after they came back is this visit, and says nothing.
 */
export function heard(ret: Return, seen: number): Return | null {
	if (!(seen > ret.since) || seen >= ret.at) return ret;
	return ret.at - seen >= LEAST_AWAY ? { ...ret, since: seen } : null;
}

/**
 * The latest the account says the person was on the site: their last look
 * in a room, on any device (src/lib/news). How far they have read their
 * notifications does not say: it is the date of the newest one read, not
 * when it was read, which may have been this visit.
 */
export function lastLookIn(looks: Looks | undefined): number {
	let latest = 0;
	for (const { at } of looks?.rooms ?? []) {
		const ms = Date.parse(at);
		if (Number.isFinite(ms)) latest = Math.max(latest, ms);
	}
	return latest;
}

/**
 * Whether a return is one to tell the member about, as they have chosen:
 * away for at least `after`, and not so long ago that the summary has gone
 * from the overview. Whether they have answered the card makes no
 * difference: a notification stays in the list once read.
 */
export function due(after: AwayAfter, ret: Return | null, now: number): boolean {
	return !!ret && ret.at - ret.since >= msOf(after) && !!current(ret, now);
}

/** Whether the card comes up by itself for a return: due, and not answered yet. */
export const offers = (after: AwayAfter, ret: Return | null, now: number): boolean =>
	due(after, ret, now) && !ret?.answered;

/** The return whose summary can still be opened at `now`, if there is one. */
export const current = (ret: Return | null, now: number): Return | null =>
	ret && now - ret.at < KEEP_MS && now >= ret.since ? ret : null;

/** A return as a browser keeps it, checked: null when it is not one. */
export function readReturn(raw: string | null): Return | null {
	if (!raw) return null;
	try {
		const v = JSON.parse(raw) as Partial<Return>;
		const { since, at } = v;
		if (typeof since !== 'number' || typeof at !== 'number') return null;
		if (!Number.isFinite(since) || !Number.isFinite(at) || !(since > 0) || at <= since) return null;
		return { since, at, answered: v.answered === true };
	} catch {
		return null;
	}
}

/* ── What happened ── */

/** Something picked out of a room: what it is, where it is, and a few words on it. */
export type Highlight = { text: string; href: string; note?: string };

/** Something someone added: who, and when. */
export type Moment = { at: number; by: Author };

export type RoomPart = {
	room: RoomId;
	/** How many things others added to the room: as many as there are moments. */
	count: number;
	/** Each of them, the earliest first. */
	moments: Moment[];
	/** Who added them, the busiest first. */
	people: Author[];
	/** What they were, in a sentence or two: "142 lines from 12 people." */
	line: string;
	/** A few of them picked out. */
	picks: Highlight[];
};

export type Summary = {
	since: number;
	/** The rooms with something to say, in the order Home and the minimap have them. */
	rooms: RoomPart[];
	/** How many things others added, in every room. */
	total: number;
	/** Everyone who added something, the busiest first. */
	people: Author[];
	/** Announcements, and notifications about the member, from while they were away, newest first. */
	forYou: Note[];
};

/** How many things a room picks out at most. */
export const PICKS = 3;

/** "Ada", "Ada and Bo", "Ada, Bo and Cy": the way the site writes a list, without a comma before the last. */
const and = (parts: readonly string[]) =>
	parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');

const people = (n: number) => count(n, 'person', 'people');

/** Who added things, the busiest first, and by name when two added as many. */
function busiestFirst(moments: readonly Moment[]): Author[] {
	const busy = new Map<string, { by: Author; n: number }>();
	for (const { by } of moments) {
		const had = busy.get(by.id);
		if (had) had.n++;
		else busy.set(by.id, { by, n: 1 });
	}
	return [...busy.values()]
		.sort((a, b) => b.n - a.n || a.by.name.localeCompare(b.by.name))
		.map(({ by }) => by);
}

const unveiled = <T extends { veil?: unknown }>(list: readonly T[]) => list.filter((x) => !x.veil);

/**
 * The rooms without the stubs that stand for someone hidden from the member
 * (src/lib/blocks): nothing of theirs counts as added, and nothing of theirs
 * is picked out, as on Home's tiles (src/lib/news/news.ts).
 */
const unveil = (db: Db): Db => ({
	...db,
	messages: unveiled(db.messages),
	threads: unveiled(db.threads),
	replies: unveiled(db.replies),
	polls: unveiled(db.polls),
	comments: unveiled(db.comments),
	answerReplies: unveiled(db.answerReplies)
});

/**
 * What happened in the rooms for member `me` between `since` and `now`:
 * what others added, and what `notes` (the notifications, newest first)
 * have for them in that time.
 */
export function summaryOf(
	read: Db,
	me: string,
	since: number,
	now: number,
	notes: readonly Note[] = []
): Summary {
	const db = unveil(read);
	const within = (at: number) => at > since && at <= now + AHEAD;
	const others = <T extends { by: Author; at: number }>(list: readonly T[]) =>
		list.filter((it) => it.by.id !== me && within(it.at));

	const authors = (list: readonly { by: Author }[]) => new Set(list.map((it) => it.by.id)).size;

	const parts: RoomPart[] = [];
	const add = (room: RoomId, added: readonly Moment[], line: string, picks: Highlight[] = []) => {
		if (!added.length && !picks.length) return;
		const moments = added.map(({ at, by }) => ({ at, by })).sort((a, b) => a.at - b.at);
		parts.push({
			room,
			count: moments.length,
			moments,
			people: busiestFirst(moments),
			line,
			picks: picks.slice(0, PICKS)
		});
	};

	// ── The chat ──
	{
		const lines = others(db.messages);
		const channels = new Set<ChannelId>(lines.map((m) => m.channel));
		// A channel that is full, with its oldest line from after they left, may have had more than it
		// keeps. Its stubs count towards full, since the rooms keep them among its lines.
		const full = [...channels].some((channel) => {
			const kept = linesIn(read.messages, channel);
			return kept.length >= CHAT_LINES && kept.every((m) => m.at > since);
		});
		const where = channels.size > 1 ? `, in ${count(channels.size, 'channel')}` : '';
		const said = `${count(lines.length, 'line')} from ${people(authors(lines))}${where}`;
		add(
			'chat',
			lines,
			full ? `At least ${said} (each channel keeps its last ${CHAT_LINES}).` : `${said}.`
		);
	}

	// ── The forum ──
	{
		const threads = others(db.threads);
		const replies = others(db.replies);
		const fresh = new Set(threads.map((t) => t.id));
		const repliesIn = new Map<string, number>();
		for (const reply of replies)
			repliesIn.set(reply.thread, (repliesIn.get(reply.thread) ?? 0) + 1);
		const picks = db.threads
			.filter((t) => fresh.has(t.id) || repliesIn.has(t.id))
			.map((t) => ({ t, n: repliesIn.get(t.id) ?? 0, isNew: fresh.has(t.id) }))
			.sort((a, b) => b.n + +b.isNew - (a.n + +a.isNew) || b.t.at - a.t.at)
			.map(({ t, n, isNew }) => ({
				text: t.title,
				href: forumHref(t.id),
				note: isNew
					? n
						? `New, ${count(n, 'reply', 'replies')}`
						: `New, from ${t.by.name}`
					: count(n, 'new reply', 'new replies')
			}));
		const said = [
			threads.length ? count(threads.length, 'new thread') : '',
			replies.length ? count(replies.length, 'reply', 'replies') : ''
		].filter(Boolean);
		add(
			'forum',
			[...threads, ...replies],
			said.length ? `${and(said)} from ${people(authors([...threads, ...replies]))}.` : '',
			picks
		);
	}

	// ── Polls ──
	{
		const polls = others(db.polls);
		const comments = others(db.comments);
		// Closed while they were away, whoever asked: how a closed poll came out is for everyone to see.
		const closed = db.polls.filter((p) => p.closes !== null && p.closes > since && !isOpen(p, now));
		const shut = new Set(closed.map((p) => p.id));
		const picks: Highlight[] = [
			...closed
				.sort((a, b) => (b.closes ?? 0) - (a.closes ?? 0))
				.map((p) => ({ text: p.question, href: pollHref(p.id), note: `Closed. ${outcome(p)}` })),
			...polls
				.filter((p) => !shut.has(p.id))
				.sort((a, b) => b.at - a.at)
				.map((p) => ({ text: p.question, href: pollHref(p.id), note: `New, from ${p.by.name}` }))
		];
		const said = [
			polls.length ? count(polls.length, 'new poll') : '',
			comments.length ? count(comments.length, 'comment') : ''
		].filter(Boolean);
		const line = [
			said.length ? `${and(said)} from ${people(authors([...polls, ...comments]))}.` : '',
			closed.length ? `${count(closed.length, 'poll')} closed.` : ''
		]
			.filter(Boolean)
			.join(' ');
		add('polls', [...polls, ...comments], line, picks);
	}

	// ── The Lab ──
	{
		const projects = others(db.experiments);
		add(
			'lab',
			projects,
			`${count(projects.length, 'new project')} from ${people(authors(projects))}.`,
			[...projects]
				.sort((a, b) => b.at - a.at)
				.map((e) => ({ text: e.title, href: '/lab', note: `From ${e.by.name}` }))
		);
	}

	// ── The arcade ──
	{
		const scores = others(db.scores);
		const picks: Highlight[] = [];
		for (const game of GAME_IDS) {
			const top = leaderboard(db.scores, game, 1)[0];
			if (!top || top.by.id === me || !within(top.at)) continue;
			picks.push({
				text: `A new top score in ${GAMES[game].name}`,
				href: GAMES[game].path,
				note: `${top.by.name}, ${GAMES[game].show(top.value)}`
			});
		}
		add(
			'arcade',
			scores,
			`${count(scores.length, 'game')} played by ${people(authors(scores))}.`,
			picks
		);
	}

	// ── Icebreakers ──
	{
		const answers = others(db.answers);
		const replies = others(db.answerReplies);
		const days = dayOf(now) - dayOf(since);
		const today = promptOfDay(now, db.questions);
		const answered = db.answers.filter((a) => a.prompt === today.id).length;
		const said = [
			answers.length ? count(answers.length, 'answer') : '',
			replies.length ? count(replies.length, 'reply', 'replies') : ''
		].filter(Boolean);
		const line = [
			said.length ? `${and(said)} from ${people(authors([...answers, ...replies]))}.` : '',
			days > 0 ? `${count(days, 'new question')} came up.` : ''
		]
			.filter(Boolean)
			.join(' ');
		add(
			'icebreakers',
			[...answers, ...replies],
			line,
			days > 0
				? [
						{
							text: today.text,
							href: '/icebreakers',
							note: `Today’s question, ${count(answered, 'answer')} so far`
						}
					]
				: []
		);
	}

	// ── The whiteboard ──
	{
		const drawings = others(db.drawings);
		const put = others(db.notes);
		// Moved or changed while they were away, but put up before.
		const moved = db.notes.filter((n) => n.by.id !== me && !within(n.at) && within(n.moved));
		const said = [
			drawings.length ? count(drawings.length, 'drawing') : '',
			put.length ? count(put.length, 'new note') : '',
			moved.length ? count(moved.length, 'note moved or changed', 'notes moved or changed') : ''
		].filter(Boolean);
		add(
			'whiteboard',
			// A note moved or changed counts from when that was done.
			[...drawings, ...put, ...moved.map((n) => ({ at: n.moved, by: n.by }))],
			said.length ? `${and(said)} from ${people(authors([...drawings, ...put, ...moved]))}.` : ''
		);
	}

	// The site's own order, so each room is where it always is: busiest first would put a run of
	// arcade scores above a thread with a dozen replies, since a count weighs every thing alike.
	const order = (room: RoomId) => ROOMS.findIndex((r) => r.id === room);
	const rooms = parts.sort((a, b) => order(a.room) - order(b.room));

	const forYou = notes.filter(
		(note) =>
			(note.source === 'announcement' || (note.source === 'group' && note.personal)) &&
			within(note.at)
	);

	return {
		since,
		rooms,
		total: rooms.reduce((sum, part) => sum + part.count, 0),
		people: busiestFirst(rooms.flatMap((part) => part.moments)),
		forYou
	};
}

/** Whether there is enough to come up by itself for: something added, or something for the member. */
export const worthTelling = (summary: Summary) => summary.total > 0 || summary.forYou.length > 0;

/**
 * The time away as a notification, for a member who would rather have it
 * with their others than as a card: who added things, the busiest first,
 * and how much, dated when they came back, so it is new to them. Pressing
 * it opens the summary (src/lib/notifications/NoteRow.svelte). Null when
 * nobody added anything: what is for them is in the list already.
 */
export function awayNote(summary: Summary, ret: Return): Note | null {
	if (!summary.total) return null;
	const busy = summary.rooms.filter((part) => part.count > 0).length;
	return {
		id: `away:${ret.since}`,
		source: 'away',
		kind: 'away',
		at: ret.at,
		who: summary.people.slice(0, 3).map(({ id, name }) => ({ id, name })),
		count: summary.people.length,
		verb: `added ${count(summary.total, 'thing')} in ${busy === 1 ? 'one room' : count(busy, 'room')} while you were away`,
		personal: true
	};
}

/* ── When ── */

/** How many of `moments` (the earliest first) had happened by `t`. */
export function upTo(moments: readonly Moment[], t: number): number {
	let lo = 0;
	let hi = moments.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (moments[mid].at <= t) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** A stretch of the time away, and how much was added in it, in all and room by room. */
export type Stretch = { at: number; total: number; rooms: Partial<Record<RoomId, number>> };

export type Rhythm = { from: number; to: number; step: number; stretches: Stretch[] };

/** The lengths the time away is cut into, shortest first: an hour up to a week. */
const STEPS = [1, 2, 3, 6, 12, 24, 48, 168].map((h) => h * H);

/**
 * The time away from `from` to `to`, cut into equal stretches, at most
 * about `most` of them: an hour each if that is few enough, else two, three,
 * six or twelve hours, or days. They start on the hour (on midnight, for
 * days) in the browser's time, so the first can begin a little before
 * `from`. Each says how much was added in it, in all and in each room.
 */
export function rhythmOf(rooms: readonly RoomPart[], from: number, to: number, most = 48): Rhythm {
	const span = Math.max(H, to - from);
	const step = STEPS.find((s) => span / s <= most) ?? STEPS.at(-1)!;
	const start = new Date(from);
	start.setMinutes(0, 0, 0);
	if (step >= 24 * H) start.setHours(0);
	const first = start.getTime();
	const n = Math.max(1, Math.ceil((to - first) / step));
	const stretches: Stretch[] = Array.from({ length: n }, (_, i) => ({
		at: first + i * step,
		total: 0,
		rooms: {}
	}));
	for (const part of rooms) {
		for (const { at } of part.moments) {
			const i = Math.floor((at - first) / step);
			if (i < 0 || i >= n) continue;
			const it = stretches[i];
			it.total++;
			it.rooms[part.room] = (it.rooms[part.room] ?? 0) + 1;
		}
	}
	return { from: first, to: first + n * step, step, stretches };
}

/** A step in words, for "the busiest hour": "hour", "two hours", "day". */
const stepWords = (step: number) =>
	({
		1: 'hour',
		2: 'two hours',
		3: 'three hours',
		6: 'six hours',
		12: 'twelve hours',
		24: 'day',
		48: 'two days',
		168: 'week'
	})[step / H] ?? 'stretch';

/** The room with the most in a stretch, and whether it had more than half. */
function mostIn(it: Stretch): { room: RoomId; most: boolean } | null {
	let best: [RoomId, number] | null = null;
	for (const [room, n] of Object.entries(it.rooms) as [RoomId, number][])
		if (!best || n > best[1]) best = [room, n];
	return best ? { room: best[0], most: best[1] * 2 > it.total } : null;
}

/**
 * The busiest stretch, in a line: "The busiest hour began yesterday at
 * 9:00 PM, mostly in Chat." Null when there was nothing, or when it was
 * all in one stretch, which says nothing the rest does not.
 */
export function busiest(rhythm: Rhythm, now: number): string | null {
	const busy = rhythm.stretches.filter((it) => it.total > 0);
	if (busy.length < 2) return null;
	const top = busy.reduce((a, b) => (b.total > a.total ? b : a));
	const most = mostIn(top);
	const where = most
		? most.most
			? `, mostly in ${roomById(most.room)?.name ?? most.room}`
			: `, across ${count(Object.keys(top.rooms).length, 'room')}`
		: '';
	return `The busiest ${stepWords(rhythm.step)} began ${whenWas(top.at, now)}${where}.`;
}

/* ── In words ── */

/** How long someone was away, in a word or two: "9 hours", "3 days", "2 weeks". */
export function awayFor(since: number, now: number): string {
	const hours = Math.max(1, Math.round((now - since) / H));
	if (hours < 36) return hours === 1 ? 'an hour' : `${hours} hours`;
	const days = Math.round(hours / 24);
	if (days < 14) return `${days} days`;
	const weeks = Math.round(days / 7);
	if (weeks < 9) return `${weeks} weeks`;
	return `${Math.round(days / 30)} months`;
}

/** The whole of it, in a line: "214 new things in 6 rooms, from 18 people." */
export function headline(summary: Summary): string {
	const busy = summary.rooms.filter((part) => part.count > 0).length;
	if (!summary.total) return 'Nobody added anything to the rooms.';
	return `${count(summary.total, 'new thing')} in ${busy === 1 ? 'one room' : count(busy, 'room')}, from ${people(summary.people.length)}.`;
}

/**
 * When someone was last here, in a few words: "earlier today at 9:12 AM",
 * "yesterday at 11:40 PM", "on Thursday at 11:40 PM", "on Dec 12 at
 * 11:40 PM". In the browser's own way of writing times.
 */
export function whenWas(at: number, now: number): string {
	const when = new Date(at);
	const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
	const days = dayOf(now) - dayOf(at);
	if (days <= 0) return `earlier today at ${time}`;
	if (days === 1) return `yesterday at ${time}`;
	if (days < 7) return `on ${when.toLocaleDateString(undefined, { weekday: 'long' })} at ${time}`;
	const sameYear = when.getFullYear() === new Date(now).getFullYear();
	const day = when.toLocaleDateString(undefined, {
		month: 'short',
		day: 'numeric',
		...(sameYear ? {} : { year: 'numeric' })
	});
	return `on ${day} at ${time}`;
}
