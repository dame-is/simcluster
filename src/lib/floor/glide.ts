/**
 * How the floor moves once it is let go. Pure, so it can be tested without
 * a browser.
 *
 * A floor that is dragged and released does not stop where the finger left
 * it. It carries on the way it was going and is drawn in to where it comes
 * to rest, in one movement that starts at the speed it was released at.
 * Pulled past its edge, it gives a little and goes back.
 */

/** How fast something is moving across the screen, in pixels a millisecond. */
export type Speed = { x: number; y: number };

/** Where the floor was at a moment during a drag, and how large. */
export type Sample = { at: number; x: number; y: number; k: number };

export const AT_REST: Speed = { x: 0, y: 0 };

/** How far a floor that is let go carries on, as the time its speed is worth, in milliseconds. */
export const CARRY = 150;

/** How long before the release a drag's speed is taken over, and how fresh its last move has to be. */
const WINDOW = 100;
const FRESH = 60;

/** No flick is counted as faster than this, so a stray reading does not throw the floor across the room. */
const FASTEST = 3;

/** How hard the floor is pulled to where it is going, per millisecond. It is all but there in under half a second. */
const PULL = 0.015;

/**
 * Where something is, `ms` after it was let go at `from` moving at `speed`,
 * while it is pulled to `to`: a spring that does not ring. It leaves at the
 * speed it had, so a release is not a jolt, and it arrives without a bounce
 * unless it was thrown past the place it is going to.
 */
export function pulled(from: number, to: number, speed: number, ms: number, pull = PULL): number {
	const off = from - to;
	return to + (off + (speed + pull * off) * ms) * Math.exp(-pull * ms);
}

/**
 * How fast a drag was going when it was let go, from where the floor was
 * over its last moments. A drag that stopped before the finger lifted, or
 * one that was changing the floor's size (a pinch), leaves it at rest.
 */
export function speedOf(samples: readonly Sample[], now: number): Speed {
	const last = samples[samples.length - 1];
	if (!last || now - last.at > FRESH) return AT_REST;
	const first = samples.find((sample) => last.at - sample.at <= WINDOW);
	if (!first || first === last || last.at - first.at < 8) return AT_REST;
	if (samples.some((sample) => sample.at >= first.at && sample.k !== last.k)) return AT_REST;
	const ms = last.at - first.at;
	const x = (last.x - first.x) / ms;
	const y = (last.y - first.y) / ms;
	const fast = Math.hypot(x, y);
	const held = fast > FASTEST ? FASTEST / fast : 1;
	return { x: x * held, y: y * held };
}

/**
 * How far something gives when it is pulled `over` past its limit, `span`
 * being the room it has: about half as far as it is pulled at first, and
 * less the further it goes, never as far as the span.
 */
export function give(over: number, span: number): number {
	if (!over || span <= 0) return 0;
	const far = Math.abs(over);
	return Math.sign(over) * (1 - 1 / ((far * 0.55) / span + 1)) * span;
}
