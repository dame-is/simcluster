/**
 * The reports waiting in the group's queue, as one line in the bell for a
 * moderator signed in as the group (./waiting.svelte.ts reads the queue).
 * Pure, so it can be tested.
 */

import type { Subject } from '#lib/atproto/moderation.ts';
import type { Note } from '#lib/notifications/notes.ts';

/** Something reported and not dealt with yet, and when the last report of it came in, as near as is known. */
export type Waiting = { subject: string; reports: number; at: number };

/**
 * What is waiting, from the open part of the queue. The host says when
 * something was first in the queue and when anything last happened to it,
 * and a moderator's own note counts as something happening. So a time moves
 * on only when there are more reports of it than `before`, and with a single
 * report it is when the thing came into the queue.
 */
export function waitingFrom(
	subjects: readonly Subject[],
	before: readonly Waiting[] = []
): Waiting[] {
	return subjects
		.filter((one) => one.status === 'open' && one.reports > 0)
		.map(({ subject, reports, created, updated }) => {
			const was = before.find((one) => one.subject === subject);
			if (was && was.reports >= reports) return { ...was, reports };
			return { subject, reports, at: reports === 1 ? created : updated };
		});
}

/**
 * One line for all of them, dated by the last, or none when nothing is
 * waiting. It is listed without counting on the bell, so that a moderator is
 * alerted to reports only by asking to be (docs/push.md, "Reports").
 */
export function waitingNote(waiting: readonly Waiting[]): Note | null {
	if (!waiting.length) return null;
	const n = waiting.length;
	return {
		id: 'reports waiting',
		source: 'group',
		kind: 'report',
		at: Math.max(...waiting.map((one) => one.at)),
		who: [],
		count: 0,
		verb: n === 1 ? 'Something has been reported' : `${n} things have been reported`,
		href: '/backroom',
		personal: false
	};
}
