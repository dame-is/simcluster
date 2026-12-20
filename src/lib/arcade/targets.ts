/**
 * The arithmetic of Target practice: where each target goes, whether a
 * press hit it, and what a run comes to.
 *
 * The field is square and a target's size is a share of it, so a run asks
 * the same of a phone as of a large screen: how long it takes to hit
 * something goes by how far away it is for its size, not by pixels.
 * Positions are shares of the field too, 0 to 1 across and down.
 */

export type Spot = { x: number; y: number };

/** How many targets in a run. */
export const TARGETS = 20;

/** A target's radius, as a share of the field's side. */
export const RADIUS = 0.055;

/** How near the edge a target's centre may come, so it is never cut off. */
const EDGE = RADIUS + 0.03;

/** How far each target is from the one before, as shares of the side: never next to it, never across the whole field. */
export const NEAREST = 0.25;
export const FARTHEST = 0.7;

/** Where the first target sits: the middle, where a run starts. */
export const MIDDLE: Spot = { x: 0.5, y: 0.5 };

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Where the next target goes: anywhere on the field a fair distance from
 * the last one, so every run has about the same reaches in it.
 */
export function nextSpot(from: Spot, random: () => number = Math.random): Spot {
	const span = 1 - 2 * EDGE;
	let spot = from;
	for (let tries = 0; tries < 60; tries++) {
		spot = { x: EDGE + random() * span, y: EDGE + random() * span };
		const d = distance(spot, from);
		if (d >= NEAREST && d <= FARTHEST) return spot;
	}
	// Not found by chance: go a middling distance from `from`, towards the middle of the field.
	const angle = Math.atan2(0.5 - from.y, 0.5 - from.x);
	const reach = (NEAREST + FARTHEST) / 2;
	return {
		x: Math.min(1 - EDGE, Math.max(EDGE, from.x + Math.cos(angle) * reach)),
		y: Math.min(1 - EDGE, Math.max(EDGE, from.y + Math.sin(angle) * reach))
	};
}

/** Whether a press at `at` is on the target at `spot`. */
export const hits = (spot: Spot, at: Spot) => distance(spot, at) <= RADIUS;

/** A word on an average, for under the number. */
export function verdictFor(ms: number): string {
	if (ms < 380) return 'Sharpshooter.';
	if (ms < 480) return 'Quick hands.';
	if (ms < 600) return 'Steady aim.';
	if (ms < 800) return 'Getting there.';
	return 'Taking the scenic route.';
}
