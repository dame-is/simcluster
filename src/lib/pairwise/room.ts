/**
 * What Pairwise says of the group's circle there, and the words the room puts
 * it in (docs/pairwise.md). Every method of its room API answers with the same
 * thing: the circle, the person's place in it, and their introductions. It
 * comes from another server, so it is read here field by field, and anything
 * that isn't what it should be is left out.
 *
 * Pairwise never says who someone was introduced to until both have said yes,
 * and gives a pass and an introduction that ran out the same state (`ended`),
 * so the room can't tell them apart either, and doesn't try.
 *
 * Pure, so it can be tested without a browser.
 */

import { cleanText, graphemes, safeUrl } from '#lib/data/text.ts';

export type Mode = 'text' | 'call' | 'in_person';

/** The ways to meet someone can say they are up for, as the form lists them. */
export const MODES: readonly { id: Mode; name: string; said: string }[] = [
	{ id: 'text', name: 'Messages', said: 'messages' },
	{ id: 'call', name: 'A call', said: 'a call' },
	{ id: 'in_person', name: 'Meeting in person', said: 'meeting in person' }
];

/** The longest a note may be, in characters as a reader counts them. Pairwise holds to the same. */
export const NOTE_CHARS = 300;

export type Someone = { did: string; handle: string; name: string; avatar: string | null };

export type IntroState = 'your_turn' | 'waiting' | 'connected' | 'ended';

export type Intro = {
	id: string;
	state: IntroState;
	expiresAt: number;
	createdAt: number;
	/** What each of them is into that brought them together: the two sides can be worded differently. */
	interests: { yours: string; theirs: string }[];
	/** Posts both have liked. */
	posts: { uri: string; text: string }[];
	/** Handles both pay attention to. */
	authors: string[];
	note: string;
	modes: Mode[];
	/** A first line to send, which Pairwise suggests. Empty when it has none. */
	opener: string;
	/** Who it is: null until both have said yes. */
	them: Someone | null;
	/** The same introduction on pairwise.social. */
	url: string | null;
};

export type Me = { note: string; modes: Mode[]; paused: boolean; reading: Reading };

/** How far Pairwise has got with what it reads of theirs on Bluesky. */
export type Reading = 'coming' | 'ready' | 'quiet' | 'error';

export type View = {
	circle: {
		members: number;
		everyDays: number;
		nextRoundAt: number;
		firstRound: boolean;
		/** No introductions are made while Pairwise can't check who is in the group. */
		paused: boolean;
	};
	/** Their place in the circle: null when they haven't joined. */
	me: Me | null;
	/** Whether Pairwise finds them in the group. Null once they have joined. */
	gate: 'member' | 'not_member' | 'unavailable' | null;
	/** Newest first. */
	intros: Intro[];
};

/* ── Reading what Pairwise says ── */

type Raw = Record<string, unknown>;

const isRaw = (x: unknown): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x);
const words = (x: unknown, max: number) => (typeof x === 'string' ? cleanText(x, max) : '');
const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
/** A list, as far as the first so many, with whatever `read` makes nothing of left out. */
const list = <T>(x: unknown, max: number, read: (one: unknown) => T | null): T[] =>
	Array.isArray(x)
		? x
				.slice(0, max)
				.map(read)
				.filter((one) => one !== null)
		: [];

const modesIn = (x: unknown): Mode[] =>
	MODES.map((mode) => mode.id).filter((id) => Array.isArray(x) && x.includes(id));

/** A link on the web, from Pairwise: https only, and never a path on this site. */
function outside(x: unknown): string | null {
	const url = typeof x === 'string' ? safeUrl(x) : null;
	return url?.startsWith('https://') ? url : null;
}

/** An interest as it is shown. Pairwise marks one that came from the person's own note, and leaves out a name it hasn't got. */
const interest = (x: unknown) => {
	const text = words(x, 80).replace(/\s+/g, ' ');
	return text === 'their note' ? '' : text;
};

function readSomeone(x: unknown): Someone | null {
	if (!isRaw(x) || typeof x.did !== 'string' || !x.did.startsWith('did:')) return null;
	const handle = words(x.handle, 253);
	return {
		did: x.did,
		handle,
		name: words(x.displayName, 64).replace(/\s+/g, ' ') || handle || x.did,
		avatar: outside(x.avatar)
	};
}

const STATES: readonly IntroState[] = ['your_turn', 'waiting', 'connected', 'ended'];

function readIntro(x: unknown): Intro | null {
	if (!isRaw(x) || typeof x.id !== 'string' || !x.id) return null;
	const said = STATES.find((state) => state === x.state);
	if (!said) return null;
	const them = said === 'connected' ? readSomeone(x.them) : null;
	return {
		id: x.id,
		state: said,
		expiresAt: number(x.expiresAt),
		createdAt: number(x.createdAt),
		interests: list(x.interests, 6, (one) => {
			if (!isRaw(one)) return null;
			const yours = interest(one.yours);
			const theirs = interest(one.theirs);
			return yours || theirs ? { yours, theirs } : null;
		}),
		posts: list(x.sharedItems, 3, (one) => {
			if (!isRaw(one) || typeof one.uri !== 'string') return null;
			const text = words(one.text, 300);
			return text ? { uri: one.uri, text } : null;
		}),
		authors: list(x.sharedAuthors, 3, (one) => (isRaw(one) ? words(one.handle, 253) : '') || null),
		note: words(x.theirNote, 2000),
		modes: modesIn(x.theirModes),
		opener: words(x.opener, 600),
		them,
		url: outside(x.url)
	};
}

const READINGS = new Map<unknown, Reading>([
	['ready', 'ready'],
	['too_quiet', 'quiet'],
	['error', 'error']
]);

/** What Pairwise answered, or null when it isn't what its room answers with. */
export function readView(x: unknown): View | null {
	if (!isRaw(x) || !isRaw(x.circle)) return null;
	const { circle, me } = x;
	const gate = (['member', 'not_member', 'unavailable'] as const).find((one) => one === x.gate);
	return {
		circle: {
			members: number(circle.memberCount),
			everyDays: number(circle.cadenceDays) || 7,
			nextRoundAt: number(circle.nextRoundAt),
			firstRound: circle.firstRound === true,
			paused: circle.paused === true
		},
		me: isRaw(me)
			? {
					note: words(me.note, 2000),
					modes: modesIn(me.modes),
					paused: me.paused === true,
					reading: READINGS.get(me.ingestState) ?? 'coming'
				}
			: null,
		gate: gate ?? null,
		intros: list(x.intros, 60, readIntro).sort((a, b) => b.createdAt - a.createdAt)
	};
}

/* ── What the room shows ── */

const DAY = 24 * 60 * 60_000;

/**
 * The introduction the room opens on: one that waits for their answer, then
 * one that waits for the other person's, then the newest if they both said
 * yes to it, until the next round is due. Null when there is none, and the room
 * says when the next is.
 */
export function openOn(view: View, now: number): Intro | null {
	const { intros, circle } = view;
	const newest = intros[0];
	return (
		intros.find((intro) => intro.state === 'your_turn') ??
		intros.find((intro) => intro.state === 'waiting') ??
		(newest?.state === 'connected' && now - newest.createdAt < circle.everyDays * DAY
			? newest
			: null)
	);
}

/** "Friday" within the week, and the day and month past that; "today" and "tomorrow" when it is. */
export function dayOf(at: number, now: number, locale?: string): string {
	const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(at) - midnight(now)) / DAY);
	if (days === 0) return 'today';
	if (days === 1) return 'tomorrow';
	if (days > 1 && days < 7) return new Date(at).toLocaleDateString(locale, { weekday: 'long' });
	return dateOf(at, locale);
}

export const dateOf = (at: number, locale?: string) =>
	new Date(at).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

/** "on Friday", "tomorrow", "on 9 January". */
export function onDay(at: number, now: number, locale?: string): string {
	const day = dayOf(at, now, locale);
	return day === 'today' || day === 'tomorrow' ? day : `on ${day}`;
}

/** "every week", "every 2 weeks", "every 10 days". */
export function howOften(days: number): string {
	if (days === 1) return 'every day';
	if (days % 7) return `every ${days} days`;
	return days === 7 ? 'every week' : `every ${days / 7} weeks`;
}

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

/** "a", "a and b", "a, b and c". */
export const listed = (parts: readonly string[], joining = 'and') =>
	parts.length < 2
		? (parts[0] ?? '')
		: `${parts.slice(0, -1).join(', ')} ${joining} ${parts[parts.length - 1]}`;

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** One shared interest in a few words, for the line that ties the two together in the drawing. */
export const tieOf = ({ yours, theirs }: Intro['interests'][number]) => capital(yours || theirs);

/** What "up for" is followed by: "messages or a call". */
export const upFor = (modes: readonly Mode[]) =>
	listed(
		MODES.filter((mode) => modes.includes(mode.id)).map((mode) => mode.said),
		'or'
	);

/** The heading of an introduction still to be answered. */
export function sharing({ interests }: Pick<Intro, 'interests'>): string {
	const n = interests.length;
	return n ? `Someone here shares ${COUNTS[n]} of your things` : 'There’s someone here to meet';
}

/** An interest without its capitals, spaces and hyphens: "bird watching" is "birdwatching". */
const bare = (text: string) => text.toLocaleLowerCase().replace(/[\s\p{Pd}]+/gu, '');

/**
 * What they have in common, in a sentence or two. Where the two sides of an
 * interest are worded differently both are given, so neither is claimed for
 * the other.
 */
export function inCommon({
	interests,
	posts,
	authors
}: Pick<Intro, 'interests' | 'posts' | 'authors'>): string {
	const same = ({ yours, theirs }: Intro['interests'][number]) =>
		!yours || !theirs || bare(yours) === bare(theirs);
	const out: string[] = [];
	const both = interests.filter(same).map(({ yours, theirs }) => yours || theirs);
	if (both.length) out.push(`${capital(listed(both))}.`);
	for (const { yours, theirs } of interests.filter((one) => !same(one))) {
		out.push(`Your ${yours}, and their ${theirs}.`);
	}
	if (authors.length) {
		out.push(`You both keep up with ${listed(authors.map((handle) => `@${handle}`))}.`);
	}
	if (posts.length) out.push(`You’ve liked some of the same posts${out.length ? ', too' : ''}.`);
	return out.join(' ') || 'Pairwise put you together from what you both like and post.';
}

/** The heading and the line under it while there is no introduction to show. */
export function between(view: View & { me: Me }, now: number, locale?: string): [string, string] {
	const { circle, me } = view;
	if (me.paused) {
		return [
			'You’re sitting out',
			'You won’t be introduced to anyone until you come back in. Nobody is told.'
		];
	}
	if (circle.paused) {
		return [
			'Introductions are on hold',
			'Pairwise can’t check who is in the group at the moment. They start again by themselves once it can.'
		];
	}
	if (me.reading === 'quiet') {
		return [
			'Not enough to go on yet',
			'Pairwise picks from what you like and post on Bluesky, and hasn’t found enough there yet. It looks again every day.'
		];
	}
	const reading =
		me.reading === 'coming'
			? ' Pairwise is still reading what you like and post, which takes a few minutes.'
			: me.reading === 'error'
				? ' Pairwise couldn’t read what you like and post the last time it looked, and will try again.'
				: '';
	if (circle.nextRoundAt <= now) {
		return [
			'Introductions are being made now',
			`If there’s a good match for you, it shows up here.${reading}`
		];
	}
	const time = new Date(circle.nextRoundAt).toLocaleTimeString(locale, {
		hour: 'numeric',
		minute: '2-digit'
	});
	return [
		`${circle.firstRound ? 'The first introductions are' : 'The next introductions are'} ${onDay(circle.nextRoundAt, now, locale)}`,
		`${dateOf(circle.nextRoundAt, locale)}, about ${time}. If there’s a good match for you, it shows up here.${reading}`
	];
}

/** What is wrong with a note, in words for whoever is writing it, or null. An empty one is fine. */
export function noteProblem(note: string): string | null {
	const over = graphemes(cleanText(note)) - NOTE_CHARS;
	return over > 0 ? `That is ${over} too long. A note is up to ${NOTE_CHARS} characters.` : null;
}

/** What is wrong with the ways to meet: Pairwise needs at least one to introduce someone by. */
export const modesProblem = (modes: readonly Mode[]): string | null =>
	modes.length ? null : 'Pick at least one thing you’re up for.';

/** The web address of a post both liked, or null for anything else they may have in common. */
export function postLink(uri: string): string | null {
	const [, did, rkey] =
		/^at:\/\/(did:[a-z]+:[\w.:%-]+)\/app\.bsky\.feed\.post\/([\w.~:-]+)$/.exec(uri) ?? [];
	return did ? `https://bsky.app/profile/${did}/post/${rkey}` : null;
}

/* ── When it doesn't go through ── */

/** What a refusal from Pairwise means for the person, by the name it gives it. */
const REFUSED: Record<string, string> = {
	NotInGroup:
		'Pairwise doesn’t find you in the group yet. If you have only just joined it, try again in a few minutes.',
	GroupUnavailable: 'Pairwise can’t check who is in the group just now. Try again in a while.',
	Organizer: 'This account runs the circle, so it can’t join it.',
	NoteRejected: 'Pairwise didn’t take that note. Try putting it another way.',
	Invalid: 'Pairwise couldn’t take that. Look over what you wrote and picked, and try again.',
	AlreadyAnswered: 'You had already answered that one.',
	Expired: 'That introduction has closed.',
	NotFound: 'That introduction isn’t there any more.',
	RateLimitExceeded: 'That was a lot at once. Wait a minute and try again.',
	IdentityUnavailable: 'Pairwise couldn’t look your account up just now. Try again in a moment.'
};

export const refused = (error: string | null | undefined): string =>
	(error && Object.hasOwn(REFUSED, error) ? REFUSED[error] : null) ??
	'Pairwise didn’t answer as it should. Try again in a moment.';
