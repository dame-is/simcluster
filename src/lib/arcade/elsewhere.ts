/**
 * The games in the Arcade that are made and played somewhere else. The
 * Arcade links out to each, and shows members' scores at it on a board, or
 * on one for each way of playing it (ElsewhereCabinet.svelte). Every one of
 * these boards counts in the standings (standings in ./board.ts).
 *
 * Such a game saves its scores itself, as public records in the player's own
 * account, so nothing is written here and nobody is asked for a permission.
 * elsewhere.svelte.ts reads the records, and this says what they mean.
 * Anyone can write one by hand, so each is checked, as the rooms' own scores
 * are (src/lib/atproto/records.ts), and one that doesn't fit is left out.
 *
 * Pure, so it can be tested.
 */

import { when } from '#lib/atproto/labels.ts';
import { obj } from '#lib/data/json.ts';
import type { Author } from '#lib/data/types.ts';
import type { Art, OtherBoard } from './board.ts';

export type ElsewhereId = 'cube';

/**
 * What one record says: the score, which board it goes on (the id of one of
 * the game's `boards`, or null when the record doesn't say, and then it is
 * on none), and how it came about in a few words.
 */
export type Read = { value: number; board: string | null; note: string };

/** A score from one record, by the DID of whoever played. */
export type Finish = Read & { id: string; did: string; at: number };

/** The same with a name to it, as a board shows it. */
export type Placed = Finish & { by: Author };

/** One board at a game: its name, and how someone on it played, as in "6:08.98 on desktop". */
export type Way = { id: string; name: string; how: string };

export type Elsewhere = {
	name: string;
	/** Who made it: their handle. */
	maker: string;
	url: string;
	about: string;
	/** What to do there to have a score saved, for someone who has none. */
	saving: string;
	/** The kind of record it saves a score as. */
	collection: string;
	/** What a record says, or null when it isn't a score. */
	read: (value: Record<string, unknown>) => Read | null;
	better: 'higher' | 'lower';
	show: (value: number) => string;
	/** Its boards, in the order they show. */
	boards: readonly Way[];
	/** What to tell someone whose only scores are on none of them. */
	unplaced: string;
	art: Art;
};

/** A time as a stopwatch has it, to the hundredth, cut and not rounded: 6:08.98, or 1:02:03.45 past an hour. */
export function stopwatch(ms: number): string {
	const two = (n: number) => String(n).padStart(2, '0');
	const hundredths = Math.floor(ms / 10);
	const seconds = Math.floor(hundredths / 100);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const rest = `${two(seconds % 60)}.${two(hundredths % 100)}`;
	return hours ? `${hours}:${two(minutes % 60)}:${rest}` : `${minutes}:${rest}`;
}

/** The longest run at the cube that counts: past a day, it is a tab left open. */
const LONGEST_MS = 24 * 60 * 60_000;

const ENDINGS: Record<string, string> = {
	good: 'good ending',
	bad: 'bad ending',
	true: 'true ending'
};
/** The game ranks these apart. */
const DEVICES: readonly Way[] = [
	{ id: 'desktop', name: 'Desktop', how: 'on desktop' },
	{ id: 'mobile', name: 'Mobile', how: 'on mobile' }
];

/**
 * A `wtf.cee.cube.score`: how long a finish took, which ending it was, and
 * what it was played on. The game didn't note that last one at first, and
 * saves a finish from then as `unknown`.
 */
function readCube({ timeMs, ending, deviceType }: Record<string, unknown>): Read | null {
	if (!Number.isSafeInteger(timeMs) || (timeMs as number) < 1 || (timeMs as number) > LONGEST_MS)
		return null;
	if (typeof ending !== 'string' || !Object.hasOwn(ENDINGS, ending)) return null;
	return {
		value: timeMs as number,
		board: DEVICES.find(({ id }) => id === deviceType)?.id ?? null,
		note: ENDINGS[ending]
	};
}

export const ELSEWHERE: Record<ElsewhereId, Elsewhere> = {
	cube: {
		name: 'I Love My Mysterious Fleshy Cube',
		maker: 'cee.wtf',
		url: 'https://flesh.cee.wtf',
		about:
			'Kick a fleshy cube, which loves it, with upgrades on the way to one of three endings. It takes ten to thirty minutes, and the quickest finish leads. Desktop and mobile are ranked apart.',
		saving: 'Finish it, then submit your time there with your own account.',
		collection: 'wtf.cee.cube.score',
		read: readCube,
		better: 'lower',
		show: stopwatch,
		boards: DEVICES,
		unplaced: 'The game didn’t note what you played on, so your time is on neither board.',
		art: {
			lines: ['M60 14 100 36v46L60 106 20 82V36Z', 'M20 36l40 23 40-23', 'M60 59v47'],
			dots: [
				[33, 66, 4],
				[46, 73.5, 4]
			]
		}
	}
};

/** In the order the Arcade lists them. */
export const ELSEWHERE_IDS = Object.keys(ELSEWHERE) as ElsewhereId[];

/** One account's scores at a game, from the records it holds. A date later than now counts as now. */
export function finishesOf(
	game: ElsewhereId,
	did: string,
	records: readonly { uri: string; value: unknown }[],
	now: number
): Finish[] {
	const { collection, read } = ELSEWHERE[game];
	return records.flatMap(({ uri, value }) => {
		const record = obj(value);
		if (record?.$type !== collection || typeof record.createdAt !== 'string') return [];
		const score = read(record);
		return score ? [{ ...score, id: uri, did, at: when(record.createdAt, now) }] : [];
	});
}

/** The scores on one of a game's boards. */
export const onBoard = <T extends { board: string | null }>(scores: readonly T[], board: string) =>
	scores.filter((score) => score.board === board);

/** A game's boards as the standings count them, from all the scores at it. */
export const boardsOf = (game: ElsewhereId, scores: readonly Placed[]): OtherBoard[] =>
	ELSEWHERE[game].boards.map(({ id }) => ({
		game,
		better: ELSEWHERE[game].better,
		scores: onBoard(scores, id)
	}));

/** Whose records to read: the members among those who have any, and always the member looking. */
export function playersAmong(
	holders: ReadonlySet<string>,
	members: ReadonlySet<string>,
	me: string
): string[] {
	return [me, ...[...holders].filter((did) => did !== me && members.has(did))];
}
