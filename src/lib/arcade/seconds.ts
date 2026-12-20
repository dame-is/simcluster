/**
 * The arithmetic of Ten seconds: a clock nobody can see is started and
 * stopped, and the score is how far from ten seconds the stop was, early or
 * late alike.
 */

/** Ten seconds, in milliseconds. */
export const GOAL = 10_000;

/**
 * A press this soon after starting is taken for the start press bouncing
 * (a double tap, a key held a moment too long), not a guess, and is let go.
 */
export const SETTLE = 600;

/** How far from ten seconds a stop was, in whole milliseconds, and which side of it. */
export function judge(elapsed: number): { off: number; side: 'early' | 'late' | 'exact' } {
	const off = Math.round(Math.abs(elapsed - GOAL));
	return { off, side: off === 0 ? 'exact' : elapsed < GOAL ? 'early' : 'late' };
}

/** A time as seconds to the thousandth: 9.874 s. */
export const asSeconds = (ms: number) => `${(ms / 1000).toFixed(3)} s`;

/** A word on how far off, for under the number. */
export function verdictFor(off: number): string {
	if (off <= 15) return 'Are you a metronome?';
	if (off <= 60) return 'Uncanny.';
	if (off <= 180) return 'Very close.';
	if (off <= 450) return 'Close.';
	if (off <= 1000) return 'Near enough.';
	return 'Time is a construct.';
}
