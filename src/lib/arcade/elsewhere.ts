/**
 * The games in the Arcade that are made and played somewhere else. The
 * Arcade links out to each, and shows members' scores at it on a board
 * (ElsewhereCard.svelte).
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
import type { Art } from './board.ts';

export type ElsewhereId = 'cube';

/** What one record says: the score, and how it came about in a few words, if it says. */
export type Read = { value: number; note: string };

/** A score from one record, by the DID of whoever played. */
export type Finish = Read & { id: string; did: string; at: number };

/** The same with a name to it, as a board shows it. */
export type Placed = Finish & { by: Author };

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
const DEVICES: Record<string, string> = { desktop: 'desktop', mobile: 'mobile' };

/** A `wtf.cee.cube.score`: how long a finish took, which ending it was, and what it was played on. */
function readCube({ timeMs, ending, deviceType }: Record<string, unknown>): Read | null {
	if (!Number.isSafeInteger(timeMs) || (timeMs as number) < 1 || (timeMs as number) > LONGEST_MS)
		return null;
	if (typeof ending !== 'string' || !Object.hasOwn(ENDINGS, ending)) return null;
	const device =
		typeof deviceType === 'string' && Object.hasOwn(DEVICES, deviceType)
			? DEVICES[deviceType]
			: null;
	return {
		value: timeMs as number,
		note: [ENDINGS[ending], device].filter(Boolean).join(', ')
	};
}

export const ELSEWHERE: Record<ElsewhereId, Elsewhere> = {
	cube: {
		name: 'I Love My Mysterious Fleshy Cube',
		maker: 'cee.wtf',
		url: 'https://flesh.cee.wtf',
		about:
			'Kick a fleshy cube, which loves it, with upgrades on the way to one of three endings. It takes ten to thirty minutes, and the quickest finish leads.',
		saving: 'Finish it, then submit your time there with your own account.',
		collection: 'wtf.cee.cube.score',
		read: readCube,
		better: 'lower',
		show: stopwatch,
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

/** Whose records to read: the members among those who have any, and always the member looking. */
export function playersAmong(
	holders: ReadonlySet<string>,
	members: ReadonlySet<string>,
	me: string
): string[] {
	return [me, ...[...holders].filter((did) => did !== me && members.has(did))];
}
