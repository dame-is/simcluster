/**
 * The arithmetic of Number memory: a number is shown for a moment and typed
 * back from memory, one digit longer each time it comes back right. The
 * score is the length of the longest one typed back right.
 */

/** How many digits the first number has. */
export const START = 3;

/** The longest number the game will ask for. Nobody gets there. */
export const LONGEST = 100;

/** A number `digits` long, never starting with 0, so it reads as the number it is. */
export function makeNumber(digits: number, random: () => number = Math.random): string {
	let out = String(1 + Math.floor(random() * 9));
	for (let i = 1; i < digits; i++) out += String(Math.floor(random() * 10));
	return out;
}

/** How long a number this many digits long is shown for, in milliseconds. */
export function showFor(digits: number): number {
	return 1200 + 400 * digits;
}

/** What someone typed, as digits only: spaces and anything else are let go. */
export const digitsOf = (typed: string) => typed.replace(/\D/g, '');

export type Mark = { digit: string; right: boolean };

/**
 * Whether what was typed is the number, and the number digit by digit, each
 * marked right where the same digit was typed in the same place.
 */
export function check(shown: string, typed: string): { right: boolean; marks: Mark[] } {
	const given = digitsOf(typed);
	return {
		right: given === shown,
		marks: [...shown].map((digit, i) => ({ digit, right: given[i] === digit }))
	};
}

/** A word on the longest number held, for under the number. */
export function verdictFor(digits: number): string {
	if (digits >= 20) return 'Are you writing these down?';
	if (digits >= 12) return 'Remarkable.';
	if (digits >= 9) return 'Sharp.';
	if (digits >= 7) return 'About as many as most people hold.';
	if (digits >= 5) return 'Warming up.';
	return 'An off day.';
}
