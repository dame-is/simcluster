/**
 * Where a phone's keyboard stands, and where it leaves the page once it has
 * gone.
 *
 * A phone's keyboard does not make the window shorter: it comes up over the
 * foot of it, and what is fixed to the foot of the window is left underneath.
 * The browser says only which part of the window can still be seen
 * (`window.visualViewport`), so how much the keys cover is worked out from
 * that (`keyboardLift`), for a sheet whose field is at its foot and has to
 * lift itself over the keys (./Overview.svelte, whose box for searching is at
 * the foot of the sheet on a phone). On an iPhone the part in sight is also
 * slid down the window to bring the field into it, which is why where it
 * starts is counted as well as how tall it is.
 *
 * An iPhone slides a page no taller than its window further up than the page
 * goes, to bring a field at its foot over the keys, and when the keys go it
 * can leave the page there, with nothing under its foot, until a finger moves
 * it. `backToFoot` says where such a page belongs, and ./settle.ts puts it
 * there.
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

/** Where the page stands, as the browser gives it. */
export type Stand = {
	/** How far down the page the part in sight starts (`visualViewport.pageTop`). */
	top: number;
	/** How far down the page says it is scrolled (`window.scrollY`). */
	scrolled: number;
	/** How tall the whole page is (`document.documentElement.scrollHeight`). */
	page: number;
};

/**
 * How far past the foot of the page the part in sight may reach and be left
 * alone: figures that are not whole pixels put it a fraction over.
 */
const OVER = 1;

/**
 * How far down a page left scrolled past its own foot should be scrolled
 * instead, or null where the part in sight ends within the page and nothing
 * needs moving. The page goes no further up than brings its foot to the foot
 * of what is in sight, and no further down than it already says it is, which
 * is as far as an iPhone needs telling to put the two back together.
 *
 * While the keys are up the part in sight is short, and ends within the page
 * however far the page was slid, so this is null then, as it is while the
 * page is pinched in.
 */
export function backToFoot(seen: Seen | null | undefined, stand: Stand): number | null {
	if (!seen || Math.abs(seen.scale - 1) > 0.01) return null;
	const past = stand.top + seen.height - stand.page;
	if (!(past > OVER)) return null;
	const to = Math.max(0, Math.min(stand.scrolled, Math.floor(stand.page - seen.height)));
	// A page shorter than what is in sight has nowhere else to stand.
	if (!(stand.top - to > OVER)) return null;
	return to;
}
