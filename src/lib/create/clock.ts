/**
 * The music board's clock, in the Create room: which step of the tape sounds when.
 * One step is pinned to one moment of the sound's own time, and every other
 * step follows from the tempo, so the tempo can change while the tape plays
 * without the place in the loop jumping.
 *
 * Steps are counted from where playing started and never go back to nought:
 * the place in the loop is that count taken round the loop's length, and the
 * steps before nought are the count-in before recording.
 *
 * Pure, so it can be tested without a browser. ./studio.svelte.ts keeps the
 * clock and asks it what is due.
 */

import { STEPS } from './tape.ts';

export type Clock = {
	/** A moment of the sound's time, in seconds, and the step that sounds then. */
	anchorTime: number;
	anchorStep: number;
	/** The next step that has not been sent to the sound yet. */
	next: number;
};

/** A clock that starts at `time`, a bar early when a count-in is wanted. */
export function started(time: number, countIn: boolean): Clock {
	const first = countIn ? -STEPS : 0;
	return { anchorTime: time, anchorStep: first, next: first };
}

/** How many steps in the clock is at `time`, with the part of a step it is through. */
export const positionAt = (clock: Clock, time: number, stepSeconds: number) =>
	clock.anchorStep + (time - clock.anchorTime) / stepSeconds;

/** When a step sounds. */
export const timeOf = (clock: Clock, step: number, stepSeconds: number) =>
	clock.anchorTime + (step - clock.anchorStep) * stepSeconds;

/**
 * The steps that sound before `until` and have not been sent yet, and the
 * clock with those counted as sent. At most `most` at a time, so a tab that
 * slept does not wake to a thousand steps at once.
 */
export function due(
	clock: Clock,
	until: number,
	stepSeconds: number,
	most = 32
): { steps: { step: number; time: number }[]; clock: Clock } {
	const steps: { step: number; time: number }[] = [];
	let next = clock.next;
	while (steps.length < most && timeOf(clock, next, stepSeconds) < until) {
		steps.push({ step: next, time: timeOf(clock, next, stepSeconds) });
		next++;
	}
	return { steps, clock: { ...clock, next } };
}

/** The clock after the tempo changed at `time`: it is where it was, and goes on at the new pace. */
export function retimed(clock: Clock, time: number, was: number): Clock {
	return { ...clock, anchorTime: time, anchorStep: positionAt(clock, time, was) };
}

/** Where in the loop a count of steps falls, and which time round that is. */
export function inLoop(step: number, length: number): { at: number; pass: number } {
	const pass = Math.floor(step / length);
	return { at: step - pass * length, pass };
}

/**
 * Where a note played by hand is written: where it fell, brought to the
 * nearest `snap` of a step (a whole step, a half or a quarter). One played
 * just before the loop comes round belongs to the start of the next pass.
 * Nothing is written during the count-in.
 */
export function placed(
	position: number,
	length: number,
	snap: number
): { at: number; pass: number } | null {
	if (position < 0) return null;
	const grid = snap > 0 ? snap : 0.25;
	let { at, pass } = inLoop(position, length);
	at = Math.round(at / grid) * grid;
	if (at >= length) {
		at -= length;
		pass++;
	}
	return { at, pass };
}

/** A step as a bar and a beat, as a tape counter shows it: "2.3". */
export const beatText = (step: number) =>
	`${Math.floor(step / STEPS) + 1}.${Math.floor((step % STEPS) / 4) + 1}`;
