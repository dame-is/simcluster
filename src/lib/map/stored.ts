/**
 * What the map reads from the consumer's database (docs/consumer.md), each
 * read once per visit and checked by the client (src/lib/simcluster). A
 * failed read is forgotten, so trying again reads afresh.
 *
 * Only roll-ups by group are read here: they never name an account.
 */

import { readRows } from '#lib/simcluster/client.ts';
import { DAY_ROW_KINDS, daysOf, type DayRow, type DaySummary } from './networkDays.ts';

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
