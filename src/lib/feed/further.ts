/**
 * What the Feed's list does when its end comes near (FeedList.svelte): draw
 * more of what it has, read a stretch further back (feed.svelte.ts), or wait.
 */

import type { Status } from './feed.svelte.ts';

/** Stretches in a row with nothing to show before the list stops reading further back unasked. */
export const MOST_EMPTY = 3;

export type Further = 'draw' | 'read' | 'wait';

export function further(at: {
	/** Whether the list has more than it has drawn. */
	more: boolean;
	status: Status;
	exhausted: boolean;
	/** How many stretches in a row brought nothing. */
	empty: number;
}): Further {
	if (at.more) return 'draw';
	return at.status === 'live' && !at.exhausted && at.empty < MOST_EMPTY ? 'read' : 'wait';
}
