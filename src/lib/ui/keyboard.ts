/**
 * Where a phone's keyboard stands, for a sheet whose field is at its foot
 * and has to lift itself over the keys (./Overview.svelte, whose box for
 * searching is at the foot of the sheet on a phone).
 *
 * A phone's keyboard does not make the window shorter: it comes up over the
 * foot of it, and what is fixed to the foot of the window is left underneath.
 * The browser says only which part of the window can still be seen
 * (`window.visualViewport`), so how much the keys cover is worked out from
 * that. On an iPhone the part in sight is also slid down the window to bring
 * the field into it, which is why where it starts is counted as well as how
 * tall it is.
 *
 * Pure, so it can be tested; ./keyboard.test.ts has the cases.
 */

/** The part of the window in sight, as `window.visualViewport` gives it. */
export type Seen = {
	/** How tall it is, in the page's pixels. */
	height: number;
	/** How far down the window it starts. */
	offsetTop: number;
	/** How far the page is pinched in: 1 when it isn't. */
	scale: number;
};

/** What a sheet needs to stand over the keys. */
export type Lift = {
	/** How much of the window's foot the keys cover. */
	keys: number;
	/** How tall the part still in sight is. */
	seen: number;
};

/**
 * The least a keyboard covers. Anything shorter is a browser's own bar
 * coming or going, or the strip of suggestions a tablet shows over a real
 * keyboard, and a sheet over the dock is clear of those where it is.
 */
export const LEAST = 120;

/**
 * How far the keys come up a window this tall, and how much is left in
 * sight, or null where no keyboard is up: nothing is covered, the browser
 * can't say, or the page is pinched in, when the part in sight is short
 * because it is magnified and not because anything is over it.
 */
export function keyboardLift(windowHeight: number, seen: Seen | null | undefined): Lift | null {
	if (!seen || Math.abs(seen.scale - 1) > 0.01) return null;
	const keys = Math.round(windowHeight - seen.offsetTop - seen.height);
	if (!(keys >= LEAST)) return null;
	return { keys, seen: Math.round(seen.height) };
}
