/**
 * When the card saying what happened while someone was away comes up by
 * itself (./away.ts, ./AwayNote.svelte): after eight hours away (a night,
 * say), after a day, or never. Never still leaves the summary a press away,
 * in the overview. Kept with the person's settings (src/lib/settings), so
 * it is here on its own, apart from what it is a choice about.
 *
 * Pure, so it can be tested without a browser.
 */

const H = 3_600_000;

export type AwayChoice = '8h' | '24h' | 'off';

export const AWAY_CHOICES: readonly { id: AwayChoice; name: string; ms: number | null }[] = [
	{ id: '8h', name: 'After 8 hours', ms: 8 * H },
	{ id: '24h', name: 'After a day', ms: 24 * H },
	{ id: 'off', name: 'Never', ms: null }
];

export const DEFAULT_AWAY: AwayChoice = '8h';

export const isAwayChoice = (v: unknown): v is AwayChoice => AWAY_CHOICES.some((c) => c.id === v);
