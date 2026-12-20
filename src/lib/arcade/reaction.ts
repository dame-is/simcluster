/** The arithmetic of the reaction game: how long to wait, and what a run of rounds comes to. */

export const ROUNDS = 5;

/** How long the pad waits before it changes, in milliseconds: long enough and uneven enough not to be guessed. */
export function nextDelay(random: () => number = Math.random): number {
	return Math.round(1200 + random() * 2600);
}

/** A run of rounds as one number (the mean), with the fastest of them. Null with no rounds. */
export function summarise(times: readonly number[]): { average: number; best: number } | null {
	if (!times.length) return null;
	return {
		average: times.reduce((sum, t) => sum + t, 0) / times.length,
		best: Math.min(...times)
	};
}

/** A word on an average, for under the number. */
export function verdictFor(ms: number): string {
	if (ms < 200) return 'Lightning.';
	if (ms < 250) return 'Quick.';
	if (ms < 320) return 'Steady.';
	if (ms < 450) return 'Unhurried.';
	return 'Taking it all in.';
}
