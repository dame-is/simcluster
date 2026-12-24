/**
 * How long a member's visit took to get to each step, said in the console:
 * their sign-in taken as kept and then picked up (./account.svelte.ts), the
 * group's word on them (./group.svelte.ts), the rooms shown and then caught
 * up (./rooms.svelte.ts). Each is counted from when the page began to load,
 * so a visit that felt slow can be read back: which step it waited on is
 * not something that can be told from outside the member's own browser.
 */

/** The line for a step reached `now`, by `performance.now()`. Pure, so it can be tested. */
export function stepLine(what: string, now: number): string {
	return `${what}, ${Math.round(now)} ms after the page began`;
}

/** Say that a step has been reached. */
export function reached(what: string) {
	console.info(stepLine(what, performance.now()));
}
