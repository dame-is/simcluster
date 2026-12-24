/**
 * Parts that write themselves: the dice on each module of the music board
 * in the Create room. A roll gives a drum machine a beat, a synth a bass line, a
 * run or a tune, the strings a strum, the theremin a sweep and the pads a
 * few knocks, all in the tape's own key, scale and length.
 *
 * The number rolled is handed in, so the same number always writes the same
 * part and a test can say what it will be.
 *
 * Pure. ./tape.ts has what a tape is, and ./studio.svelte.ts rolls the dice.
 */

import {
	LIMITS,
	loopSteps,
	midiOf,
	PIECES,
	SCALES,
	STEPS,
	type KitId,
	type Note,
	type PieceId,
	type Point,
	type Tape,
	type Track
} from './tape.ts';

/** A stream of numbers from 0 up to 1 that is the same for the same seed (mulberry32). */
export function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const quarter = (value: number) => Math.round(value * 4) / 4;
const hundredth = (value: number) => Math.round(value * 100) / 100;

const sizeOf = (tape: Tape) => SCALES[tape.scale].steps.length;

/** The note each bar leans on: a round of four that comes home at the start. */
const rootAt = (tape: Tape, bar: number) =>
	(sizeOf(tape) === 7 ? [0, 5, 3, 4] : [0, 3, 2, 4])[bar % 4];

/** Beats, a row a sound: `x` is a hit and `o` a quiet one. */
const BEATS: { kit: KitId; rows: Partial<Record<PieceId, string>> }[] = [
	{
		kit: 'paper',
		rows: { kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xo' }
	},
	{
		kit: 'paper',
		rows: {
			kick: 'x...x...x...x...',
			clap: '....x.......x...',
			hat: '..x...x...x...x.',
			tap: '.......o.....o.o'
		}
	},
	{
		kit: 'chip',
		rows: { kick: 'x..x..x...x..x..', snare: '....x.......x..o', hat: 'x.oox.oox.oox.oo' }
	},
	{
		kit: 'boom',
		rows: {
			kick: 'x.......x..x....',
			snare: '....x.......x...',
			hat: '..x...x...x...x.',
			open: '..............x.',
			tap: '.......o........'
		}
	},
	{
		kit: 'desk',
		rows: {
			kick: 'x..x...x..x.....',
			snare: '....x.......x...',
			hat: 'xxoxxxoxxxoxxxox',
			tap: '..o......o......'
		}
	}
];

function drums(tape: Tape, seed: number): Partial<Track> {
	const beat = BEATS[seed % BEATS.length];
	const notes: Note[] = [];
	PIECES.forEach(({ id }, piece) => {
		const row = beat.rows[id];
		if (!row) return;
		for (let bar = 0; bar < tape.bars; bar++) {
			for (let step = 0; step < STEPS; step++) {
				const mark = row[step];
				if (mark !== '.') notes.push([bar * STEPS + step, piece, 1, mark === 'o' ? 0.5 : 0.85]);
			}
		}
	});
	// A turn at the end, where there is more than one bar to turn round.
	const length = loopSteps(tape);
	if (tape.bars > 1) notes.push([length - 3, 1, 1, 0.5], [length - 1, 1, 1, 0.6]);
	return { kit: beat.kit, notes };
}

function bass(tape: Tape, seed: number): Partial<Track> {
	const size = sizeOf(tape);
	const notes: Note[] = [];
	const shape = seed % 3;
	for (let bar = 0; bar < tape.bars; bar++) {
		const root = rootAt(tape, bar);
		const at = bar * STEPS;
		if (shape === 0) {
			notes.push([at, root, 5, 0.9], [at + 8, root, 2, 0.8], [at + 11, root, 2, 0.7]);
			notes.push([at + 14, root + 1, 2, 0.75]);
		}
		if (shape === 1) {
			for (let i = 0; i < 8; i++) {
				notes.push([at + i * 2, i % 2 ? root + size : root, 1.5, i % 2 ? 0.65 : 0.85]);
			}
		}
		if (shape === 2) {
			notes.push([at, root, 3, 0.9], [at + 6, root, 2, 0.75], [at + 10, root + 2, 2, 0.75]);
			notes.push([at + 14, root + size, 2, 0.7]);
		}
	}
	return { notes };
}

/** A chord held through each bar, for a sound that fades in. */
function chords(tape: Tape): Partial<Track> {
	const notes: Note[] = [];
	for (let bar = 0; bar < tape.bars; bar++) {
		for (const up of [0, 2, 4]) notes.push([bar * STEPS, rootAt(tape, bar) + up, 15.5, 0.45]);
	}
	return { notes };
}

function run(tape: Tape, seed: number): Partial<Track> {
	const size = sizeOf(tape);
	const shape =
		seed % 2 ? [0, 4, 2, size, 4, size + 2, size, 2] : [0, 2, 4, size, size + 2, size, 4, 2];
	const notes: Note[] = [];
	for (let bar = 0; bar < tape.bars; bar++) {
		shape.forEach((up, i) =>
			notes.push([bar * STEPS + i * 2, rootAt(tape, bar) + up, 1, i % 4 ? 0.6 : 0.8])
		);
	}
	return { notes };
}

function tune(tape: Tape, seed: number): Partial<Track> {
	const size = sizeOf(tape);
	const next = rng(seed * 7 + 3);
	const notes: Note[] = [];
	let at = 0;
	for (let bar = 0; bar < tape.bars; bar++) {
		for (let i = 0; i < 8; i++) {
			if (i && next() > 0.6) continue;
			at = i
				? clamp(at + Math.round(next() * 4 - 2), 0, size + 2)
				: [0, 2, 4][Math.floor(next() * 3)];
			const long = next() < 0.3;
			notes.push([bar * STEPS + i * 2, rootAt(tape, bar) + at, long ? 3 : 1.5, i % 2 ? 0.6 : 0.8]);
			if (long) i++;
		}
	}
	return { notes };
}

function synth(track: Track, tape: Tape, seed: number): Partial<Track> {
	const patch = track.patch;
	if (patch && patch.oct < 0) return bass(tape, seed);
	// A sound that fades in is for holding, and one that stops short is for a tune.
	if (patch && patch.attack > 0.3) return chords(tape);
	return seed % 2 ? tune(tape, seed >> 1) : run(tape, seed >> 1);
}

function strings(tape: Tape, seed: number): Partial<Track> {
	const size = sizeOf(tape);
	const notes: Note[] = [];
	for (let bar = 0; bar < tape.bars; bar++) {
		const chord = [0, 2, 4, size, size + 2, size + 4].map((up) => rootAt(tape, bar) + up);
		[0, 8, ...(seed % 2 ? [12] : [])].forEach((at, sweep) => {
			// Down the strings, then back up them.
			(sweep % 2 ? [...chord].reverse() : chord).forEach((pitch, i) =>
				notes.push([quarter(bar * STEPS + at + i * 0.25), pitch, 6, hundredth(0.7 - i * 0.05)])
			);
		});
	}
	return { notes };
}

function theremin(tape: Tape, seed: number): Partial<Track> {
	const size = sizeOf(tape);
	const length = loopSteps(tape);
	// Where a step of the scale is across the pad, which is two octaves wide.
	const across = (degree: number) =>
		clamp((midiOf(tape, degree, 0) - midiOf(tape, 0, 0)) / 24, 0, 1);
	const sweeps: Point[][] = [];
	for (let bar = 0; bar < tape.bars && sweeps.length < LIMITS.sweeps; bar += 2) {
		const root = rootAt(tape, bar);
		const stops =
			seed % 2
				? [root + size, root + 2, root + 4, root + size]
				: [root + 2, root + 4, root + size, root + size + 1];
		const points: Point[] = [];
		const last = Math.min(28, length - 3);
		for (let i = 0; i <= last; i++) {
			const through = i / last;
			points.push([
				bar * STEPS + 2 + i,
				hundredth(across(stops[Math.min(3, Math.floor(through * 4))])),
				hundredth(0.2 + 0.65 * Math.sin(Math.PI * through) ** 0.7)
			]);
		}
		sweeps.push(points);
	}
	return { sweeps };
}

function pads(tape: Tape): Partial<Track> {
	const notes: Note[] = [];
	for (let bar = 0; bar < tape.bars; bar++) {
		const at = bar * STEPS;
		notes.push([at + 4, 0, 1, 0.8], [at + 7, 2, 1, 0.6], [at + 12, 0, 1, 0.8]);
		if (bar % 2) notes.push([at + 14, 1, 1, 0.6]);
	}
	notes.push([loopSteps(tape) - 2, 3, 1, 0.7]);
	return { notes };
}

/**
 * The track with a part written on it for its kind, in place of what was
 * there. A voice has nothing to write, and comes back as it was.
 */
export function rolled(track: Track, tape: Tape, seed: number): Track {
	const whole = Math.abs(Math.floor(seed));
	const part =
		track.kind === 'drums'
			? drums(tape, whole)
			: track.kind === 'synth'
				? synth(track, tape, whole)
				: track.kind === 'strings'
					? strings(tape, whole)
					: track.kind === 'theremin'
						? theremin(tape, whole)
						: track.kind === 'pads'
							? pads(tape)
							: {};
	const next = { ...track, ...part };
	if (next.notes) next.notes = [...next.notes].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	return next;
}
