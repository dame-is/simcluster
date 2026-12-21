/**
 * How what happened while someone was away is offered (./away.ts): as a
 * card at the top of the window (./AwayNote.svelte), as one of their
 * notifications (src/lib/notifications), or not at all, which also takes it
 * out of the overview. And after how long away: eight hours (a night, say)
 * or a day. Kept with the person's settings (src/lib/settings), so it is
 * here on its own, apart from what it is a choice about.
 *
 * Pure, so it can be tested without a browser.
 */

const H = 3_600_000;

export type AwayWay = 'card' | 'notification' | 'off';

export const AWAY_WAYS: readonly { id: AwayWay; name: string }[] = [
	{ id: 'card', name: 'A card' },
	{ id: 'notification', name: 'A notification' },
	{ id: 'off', name: 'Off' }
];

export const DEFAULT_WAY: AwayWay = 'card';

export const isAwayWay = (v: unknown): v is AwayWay => AWAY_WAYS.some((c) => c.id === v);

export type AwayAfter = '8h' | '24h';

export const AWAY_AFTERS: readonly { id: AwayAfter; name: string; ms: number }[] = [
	{ id: '8h', name: '8 hours', ms: 8 * H },
	{ id: '24h', name: 'A day', ms: 24 * H }
];

export const DEFAULT_AFTER: AwayAfter = '8h';

export const isAwayAfter = (v: unknown): v is AwayAfter => AWAY_AFTERS.some((c) => c.id === v);

/** How long away an after is. */
export const msOf = (after: AwayAfter) => AWAY_AFTERS.find((c) => c.id === after)?.ms ?? 8 * H;
