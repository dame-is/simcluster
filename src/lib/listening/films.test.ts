import { describe, expect, it } from 'vitest';
import {
	CINE_FILM,
	CINE_LOG,
	dayName,
	dayOf,
	readStatus,
	readViewing,
	shelve,
	stars,
	type Status,
	type Viewing
} from './films.ts';

const NOW = Date.parse('2026-12-30T20:00:00Z');
const ADA = 'did:plc:ada';
const BEA = 'did:plc:bea';

const film = (id: unknown) => ({ $type: 'com.cinebluster.defs#tmdbMovie', tmdbId: id });

/** Shaped like the real records, which write out every yes and no. */
const status = (over: Record<string, unknown> = {}, did = ADA, rkey = 'tmdb-93') =>
	readStatus(
		`at://${did}/${CINE_FILM}/${rkey}`,
		did,
		{
			$type: CINE_FILM,
			subject: film(93),
			watched: true,
			watchlist: false,
			liked: false,
			rating: 8,
			createdAt: '2026-12-10T10:00:00.000Z',
			updatedAt: '2026-12-11T10:00:00.000Z',
			...over
		},
		NOW
	);

const viewing = (over: Record<string, unknown> = {}, did = ADA, rkey = '3n53lzbzp672q') =>
	readViewing(
		`at://${did}/${CINE_LOG}/${rkey}`,
		did,
		{
			$type: CINE_LOG,
			subject: film(93),
			watchedDate: '2026-12-10',
			liked: false,
			rewatch: false,
			spoilers: false,
			review: '',
			createdAt: '2026-12-10T22:00:00.000Z',
			...over
		},
		NOW
	);

const shelf = (statuses: (Status | null)[], viewings: (Viewing | null)[]) =>
	shelve(
		statuses.map((one) => one!),
		viewings.map((one) => one!)
	);

describe('reading the records', () => {
	it('reads how someone stands with a film, and a viewing of it', () => {
		expect(status()).toMatchObject({ did: ADA, film: 93, watched: true, rating: 8, liked: false });
		expect(viewing({ rewatch: true, review: 'Good.' })).toMatchObject({
			film: 93,
			day: '2026-12-10',
			rewatch: true,
			reviewed: true,
			rating: null
		});
	});

	it('keeps nothing of what a review says', () => {
		expect(JSON.stringify(viewing({ review: 'The butler did it' }))).not.toContain('butler');
	});

	it.each([0, -1, 1.5, '93', 2 ** 53, null, NaN])('drops a film numbered %s', (id) => {
		expect(status({ subject: film(id) })).toBeNull();
		expect(viewing({ subject: film(id) })).toBeNull();
	});

	it('drops a record of another kind, of a film named some other way, or without a time', () => {
		expect(status({ $type: CINE_LOG })).toBeNull();
		expect(status({ subject: { $type: 'com.example#imdb', tmdbId: 93 } })).toBeNull();
		expect(viewing({ subject: undefined })).toBeNull();
		expect(viewing({ createdAt: 'yesterday' })).toBeNull();
		expect(readStatus('x', ADA, null, NOW)).toBeNull();
	});

	it('drops a record a host says is somebody else’s', () => {
		const value = { $type: CINE_FILM, subject: film(93), createdAt: '2026-12-10T10:00:00Z' };
		expect(readStatus(`at://${BEA}/${CINE_FILM}/tmdb-93`, ADA, value, NOW)).toBeNull();
	});

	it('takes only a whole number of half stars, and only a true yes', () => {
		for (const rating of [0, 11, 7.5, '8', undefined])
			expect(status({ rating })!.rating).toBeNull();
		expect(status({ liked: 'yes', watched: 1 })).toMatchObject({ liked: false, watched: false });
	});

	it('takes a time later than now as now', () => {
		expect(status({ updatedAt: '2030-01-01T00:00:00Z' })!.at).toBe(NOW);
		expect(viewing({ createdAt: '2030-01-01T00:00:00Z' })!.at).toBe(NOW);
	});
});

describe('the day a film was watched', () => {
	it.each(['2026-12-30', '2024-02-29', '1999-03', '1987'])('takes %s', (day) => {
		expect(dayOf(day, NOW)).toBe(day);
	});

	it.each(['2026-02-30', '2025-02-29', '2026-13', '2026-1-1', '30/12/2026', '', 20261230, null])(
		'leaves out %s, which isn’t one',
		(day) => {
			expect(dayOf(day, NOW)).toBeNull();
		}
	);

	it('leaves out a day that hasn’t come anywhere yet, and takes one that has somewhere', () => {
		expect(dayOf('2026-12-31', NOW)).toBe('2026-12-31');
		expect(dayOf('2027-01-01', NOW)).toBeNull();
		expect(dayOf('2027', NOW)).toBeNull();
	});

	it('leaves out a day before there was a film to watch', () => {
		expect(dayOf('0001-01-01', NOW)).toBeNull();
		expect(dayOf('1887', NOW)).toBeNull();
		expect(dayOf('1888', NOW)).toBe('1888');
	});
});

describe('the shelf', () => {
	it('has a film watched but never logged, and none that is only on a watchlist', () => {
		expect(shelf([status()], [])).toEqual([
			{ film: 93, watchers: [expect.objectContaining({ did: ADA, day: null, rating: 8 })] }
		]);
		expect(shelf([status({ watched: false, watchlist: true })], [])).toEqual([]);
	});

	it('has a film logged by someone with no record of the film', () => {
		const [row] = shelf([], [viewing({ rating: 7, liked: true })]);
		expect(row.watchers[0]).toMatchObject({ day: '2026-12-10', rating: 7, liked: true });
	});

	it('doesn’t take a review with no day for a viewing', () => {
		const undated = viewing({ watchedDate: undefined, review: 'Overrated.' });
		expect(shelf([], [undated])).toEqual([]);
		expect(shelf([status()], [undated])[0].watchers[0]).toMatchObject({
			day: null,
			reviewed: true
		});
		expect(shelf([], [viewing({ watchedDate: undefined, rewatch: true })])).toHaveLength(1);
	});

	it('says what they think now, not what they thought then', () => {
		const [row] = shelf(
			[status({ liked: true, rating: undefined })],
			[viewing({ liked: false, rating: 9 })]
		);
		expect(row.watchers[0]).toMatchObject({ liked: true, rating: null });
	});

	it('says nothing of what they think when their film records couldn’t all be read', () => {
		const log = viewing({ liked: true, rating: 9 })!;
		const unsure = new Set([ADA]);
		expect(shelve([], [log], unsure)[0].watchers[0]).toMatchObject({ liked: false, rating: null });
		// One that was read is still what they say.
		expect(shelve([status()!], [log], unsure)[0].watchers[0].rating).toBe(8);
	});

	it('names someone once for a film, by their latest viewing', () => {
		const [row] = shelf(
			[],
			[
				viewing({ watchedDate: '2026-12-20', rewatch: true }, ADA, 'b'),
				viewing({ watchedDate: '2019', review: 'First time.' }, ADA, 'a')
			]
		);
		expect(row.watchers).toHaveLength(1);
		expect(row.watchers[0]).toMatchObject({ day: '2026-12-20', rewatch: true, reviewed: true });
	});

	it('calls it a rewatch only where the log does', () => {
		const [row] = shelf(
			[],
			[viewing({}, ADA, 'a'), viewing({ watchedDate: '2026-12-20' }, ADA, 'b')]
		);
		expect(row.watchers[0].rewatch).toBe(false);
	});

	it('takes the last written of two records of one film', () => {
		const late = status({ rating: 2, updatedAt: '2026-12-12T00:00:00Z' }, ADA, 'a');
		const early = status({ rating: 9 }, ADA, 'z');
		for (const both of [
			[late, early],
			[early, late]
		]) {
			const [row] = shelf(both, []);
			expect(row.watchers).toHaveLength(1);
			expect(row.watchers[0].rating).toBe(2);
		}
	});

	it('puts one film’s people in one row, the latest first', () => {
		const rows = shelf([], [viewing(), viewing({ watchedDate: '2026-12-12' }, BEA)]);
		expect(rows).toHaveLength(1);
		expect(rows[0].watchers.map((one) => one.did)).toEqual([BEA, ADA]);
	});

	it('goes by the day, then by when it was written, with no day last', () => {
		const rows = shelf(
			[status({ subject: film(1) })],
			[
				viewing({ subject: film(2), watchedDate: '2019' }, ADA, 'a'),
				viewing({ subject: film(3), watchedDate: '2019-03' }, BEA, 'b'),
				viewing({ subject: film(4) }, ADA, 'c'),
				viewing({ subject: film(5), createdAt: '2026-12-10T23:00:00Z' }, BEA, 'd')
			]
		);
		expect(rows.map((row) => row.film)).toEqual([5, 4, 3, 2, 1]);
	});

	it('is the same whichever order the records arrive in', () => {
		const logs = [1, 2, 3, 4].map((n) => viewing({ subject: film(n) }, ADA, `r${n}`));
		expect(shelf([], logs)).toEqual(shelf([], [...logs].reverse()));
	});

	it('lets nobody head more than three of the first eight', () => {
		const evening = Array.from({ length: 12 }, (_, n) =>
			viewing({ subject: film(100 + n), watchedDate: '2026-12-30' }, ADA, `a${n}`)
		);
		const others = Array.from({ length: 6 }, (_, n) =>
			viewing({ subject: film(200 + n), watchedDate: '2026-12-01' }, `did:plc:p${n}`)
		);
		const rows = shelf([], [...evening, ...others]);
		expect(rows).toHaveLength(18);
		const heads = rows.slice(0, 8).map((row) => row.watchers[0].did);
		expect(heads.filter((did) => did === ADA)).toHaveLength(3);
	});

	it('fills up with one person’s films where nobody else has any', () => {
		const logs = Array.from({ length: 10 }, (_, n) =>
			viewing({ subject: film(100 + n) }, ADA, `a${n}`)
		);
		expect(shelf([], logs)).toHaveLength(10);
	});
});

describe('how it reads', () => {
	it('writes half stars', () => {
		expect([1, 2, 7, 10].map(stars)).toEqual(['½', '★', '★★★½', '★★★★★']);
	});

	it('gives a day as exactly as it was given', () => {
		expect(dayName('2026-12-10', NOW)).toBe('Dec 10');
		expect(dayName('2019-03-01', NOW)).toBe('Mar 1, 2019');
		expect(dayName('2019-03', NOW)).toBe('Mar 2019');
		expect(dayName('1987', NOW)).toBe('1987');
	});
});
