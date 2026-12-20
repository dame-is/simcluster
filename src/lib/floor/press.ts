/**
 * Telling a press from a drag on a canvas that d3-zoom moves: Home's floor,
 * the Map, and the About page's timeline.
 *
 * d3-zoom allows a mouse no movement at all between going down and coming
 * up. One pixel and the press is a drag, and d3 throws the click away, so
 * a tile pressed by a hand that shifted slightly did nothing and had to be
 * pressed again. Each canvas gives the mouse WANDER instead
 * (zoom.clickDistance) and keeps a press() through each gesture. Until the
 * mouse has gone further than that, what it is doing is a press. When it
 * comes up, the canvas puts back how things stood when it went down, so a
 * press never moves the canvas, however little.
 *
 * A finger is left to d3, which allows it more already (tapDistance).
 * Pure, so it can be tested without a browser.
 */

/** How far a mouse may wander between going down and coming up, in pixels, and still be a press. */
export const WANDER = 5;

/** The little of an event this reads: what it was, and where on the screen. */
type Pointing = { type: string; clientX?: number; clientY?: number } | null | undefined;

export type Press<State> = {
	/** A gesture has begun, with this event: if it is the mouse going down, keep how things stand. */
	start(source: Pointing, state: State): void;
	/** The canvas moved, by this event: once the mouse is further than WANDER from where it went down, it is a drag. */
	move(source: Pointing): void;
	/** The gesture is over: how things stood, if it was a press that moved the canvas, and otherwise null. */
	end(): State | null;
};

export function press<State>(): Press<State> {
	let down: { x: number; y: number; state: State; moved: boolean } | null = null;
	return {
		start(source, state) {
			down =
				source?.type === 'mousedown'
					? { x: source.clientX ?? 0, y: source.clientY ?? 0, state, moved: false }
					: null;
		},
		move(source) {
			if (!down || !source) return;
			const far =
				source.type !== 'mousemove' ||
				Math.hypot((source.clientX ?? 0) - down.x, (source.clientY ?? 0) - down.y) > WANDER;
			if (far) down = null;
			else down.moved = true;
		},
		end() {
			const was = down;
			down = null;
			return was?.moved ? was.state : null;
		}
	};
}
