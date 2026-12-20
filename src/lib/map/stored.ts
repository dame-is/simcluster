/**
 * What the map reads from the consumer's database (docs/consumer.md),
 * checked by the client (src/lib/simcluster). The day layer's reads are
 * kept for the visit, and a failed one is forgotten, so trying again reads
 * afresh; the replay's player (replay.svelte.ts) keeps its own.
 *
 * The day layer reads only roll-ups by group, which never name an account.
 * The replay reads the activity line, the outages and, an hour at a time,
 * `flows`, which does name accounts: it is asked only for the kinds the
 * replay shows, never for blocks.
 */

import { readRows, type ReadOptions } from '#lib/simcluster/client.ts';
import { DAY_ROW_KINDS, daysOf, type DayRow, type DaySummary } from './networkDays.ts';
import { REPLAY_ROW_KINDS, WINDOW_MS, type FlowRow, type Outage, type Sample } from './replay.ts';

/** More rows than this for one read means a filter has gone wrong; the reads below expect far fewer. */
const MOST_DAY_ROWS = 20_000;

const kinds = `in.(${DAY_ROW_KINDS.join(',')})`;

let days: Promise<DaySummary[]> | null = null;

/**
 * The days the roll-up has counts for, with the cluster's totals by kind.
 * About 28 rows a day (each kind, inside the cluster and out), so a year of
 * them is ten requests; if that grows tiresome, a narrower `day` filter or a
 * function in the schema would do it in one.
 */
export function loadDays(): Promise<DaySummary[]> {
	if (!days) {
		const pending = readRows(
			'daily_cluster_flows',
			{
				select: ['day', 'kind', 'inside', 'n'],
				where: [['kind', kinds]],
				order: ['day', 'kind', 'inside']
			},
			{ most: MOST_DAY_ROWS }
		).then(daysOf);
		pending.catch(() => {
			if (days === pending) days = null;
		});
		days = pending;
	}
	return days;
}

const dayRows = new Map<string, Promise<DayRow[]>>();

/** One day's counts from community to community, inside the cluster. A few hundred rows at most. */
export function loadDay(day: string): Promise<DayRow[]> {
	let pending = dayRows.get(day);
	if (!pending) {
		const read = readRows(
			'daily_community_flows',
			{
				select: ['kind', 'from_community', 'to_community', 'n'],
				where: [
					['day', `eq.${day}`],
					['kind', kinds],
					['to_community', 'neq.outside']
				],
				order: ['kind', 'from_community', 'to_community']
			},
			{ most: MOST_DAY_ROWS }
		);
		read.catch(() => {
			if (dayRows.get(day) === read) dayRows.delete(day);
		});
		dayRows.set(day, read);
		pending = read;
	}
	return pending;
}

/* ── The replay ── */

type Reading = Pick<ReadOptions, 'fetch' | 'signal'>;

/** A week of samples is 2,016; more than this means the filter went wrong. */
const MOST_SAMPLES = 5000;
/**
 * A busy hour had 1,290 rows on 20 December 2026. Past this an hour is
 * refused rather than read without end, as after a burst of old records
 * sent again (docs/consumer.md).
 */
const MOST_HOUR_ROWS = 20_000;

/** The activity line from `since` on, oldest first: up to three requests for a week. */
export function loadActivity(since: number, options: Reading = {}): Promise<Sample[]> {
	return readRows(
		'activity',
		{
			select: ['at', 'active', 'members'],
			where: [['at', `gte.${new Date(since).toISOString()}`]],
			order: ['at']
		},
		{ ...options, most: MOST_SAMPLES }
	);
}

/** The outages that ended after `since`. */
export function loadOutages(since: number, options: Reading = {}): Promise<Outage[]> {
	return readRows(
		'outages',
		{
			select: ['started', 'ended', 'note'],
			where: [['ended', `gt.${new Date(since).toISOString()}`]],
			order: ['started', 'ended']
		},
		{ ...options, most: 1000 }
	);
}

/** The interactions between tracked accounts in the hour from `start`, of the kinds the replay shows, oldest first. */
export function loadHour(start: number, options: Reading = {}): Promise<FlowRow[]> {
	return readRows(
		'flows',
		{
			select: ['id', 'at', 'actor', 'subject', 'kind'],
			where: [
				['at', `gte.${new Date(start).toISOString()}`],
				['at', `lt.${new Date(start + WINDOW_MS).toISOString()}`],
				['kind', `in.(${REPLAY_ROW_KINDS.join(',')})`]
			],
			order: ['at', 'id', 'kind', 'subject']
		},
		{ ...options, most: MOST_HOUR_ROWS }
	);
}
