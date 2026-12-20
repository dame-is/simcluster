import { clock } from '#lib/data/clock.svelte.ts';
import { WEEK } from './board.ts';

export type Span = 'all' | 'week';

export const SPANS: { id: Span; name: string }[] = [
	{ id: 'all', name: 'All time' },
	{ id: 'week', name: 'Last 7 days' }
];

/**
 * Which stretch of time the Arcade's boards count: all time, or the last
 * seven days. One choice for the whole Arcade, kept while the tab is open,
 * so the boards on the front page and on a game's page agree.
 */
class Period {
	span = $state<Span>('all');

	/** The earliest score that counts, in milliseconds: 0 for all time. */
	get since(): number {
		return this.span === 'week' ? clock.now - WEEK : 0;
	}
}

export const period = new Period();
