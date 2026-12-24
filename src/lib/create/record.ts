/**
 * A tape as a record: what goes on the group's shelf, in the rooms space
 * (`net.simcluster.tape`, lexicons/net/simcluster/tape.json). The record has
 * the tape's own names for things, written out, so that it can be read
 * without this site. A record holds no fractions, so every number in it is
 * whole: times are in quarter steps and shares are out of 100, as they are in
 * a tape's link (./link.ts).
 *
 * A voice module is left out, as it is from a link: its take is sound kept in
 * the browser it was recorded in (./takes.ts), and nothing here sends that
 * anywhere. Which modules are soloed is left out too, since that is how
 * someone was listening and not part of the tape.
 *
 * Any member can write a record by hand, so one read from the space is opened
 * out here and then goes through `tapeFrom` (./tape.ts) like a tape from
 * anywhere else, which checks every part of it.
 *
 * Pure, so it can be tested without a browser. src/lib/atproto/records.ts
 * reads and writes the record, and ./GroupShelf.svelte shows the shelf.
 */

import { KNOBS, tapeFrom, type Note, type Point, type Tape, type Track } from './tape.ts';

/** A synth's sound as the record has it: the wave, each knob out of 100, and the octave. */
export type SoundBody = { wave: string; octave: number } & Record<
	(typeof KNOBS)[number]['id'],
	number
>;

export type TrackBody = {
	kind: string;
	name: string;
	ink: number;
	level: number;
	pan: number;
	reverb: number;
	echo: number;
	mute: boolean;
	notes?: number[];
	kit?: string;
	sound?: SoundBody;
	sweeps?: { points: number[] }[];
	snap?: boolean;
	range?: number;
	tone?: string;
	vibrato?: number;
};

/** The music in a tape's record: everything but when it was written and what it was made from. */
export type TapeBody = {
	name: string;
	tempo: number;
	swing: number;
	key: number;
	scale: string;
	bars: number;
	tracks: TrackBody[];
};

const share = (value: number) => Math.round(value * 100);
const quarters = (steps: number) => Math.round(steps * 4);

function trackBody(track: Track): TrackBody {
	const out: TrackBody = {
		kind: track.kind,
		name: track.name,
		ink: track.ink,
		level: track.level,
		pan: track.pan,
		reverb: track.verb,
		echo: track.echo,
		mute: track.mute
	};
	if (track.notes.length) {
		out.notes = track.notes.flatMap(([at, pitch, length, loud]) => [
			quarters(at),
			pitch,
			quarters(length),
			share(loud)
		]);
	}
	if (track.kit) out.kit = track.kit;
	if (track.patch) {
		const patch = track.patch;
		out.sound = {
			wave: patch.wave,
			octave: patch.oct,
			...(Object.fromEntries(KNOBS.map(({ id }) => [id, share(patch[id])])) as Record<
				(typeof KNOBS)[number]['id'],
				number
			>)
		};
	}
	if (track.kind === 'theremin') {
		out.sweeps = (track.sweeps ?? []).map((sweep) => ({
			points: sweep.flatMap(([at, across, up]) => [quarters(at), share(across), share(up)])
		}));
		out.snap = track.snap !== false;
		out.range = track.range ?? 1;
		if (track.tone) out.tone = track.tone;
		out.vibrato = track.vib ?? 35;
	}
	return out;
}

/** A tape as its record has it, without its voice. */
export function bodyOf(tape: Tape): TapeBody {
	return {
		name: tape.name,
		tempo: tape.bpm,
		swing: tape.swing,
		key: tape.key,
		scale: tape.scale,
		bars: tape.bars,
		tracks: tape.tracks.filter((track) => track.kind !== 'voice').map(trackBody)
	};
}

/** Whether two tapes are the same music, as a record would hold them: a voice and what is soloed aside. */
export const sameMusic = (a: Tape, b: Tape) =>
	JSON.stringify(bodyOf(a)) === JSON.stringify(bodyOf(b));

/** Whether there is anything on a tape to put on the shelf: a module that is not a voice. */
export const shelvable = (tape: Tape) => tape.tracks.some((track) => track.kind !== 'voice');

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const numbers = (value: unknown): number[] =>
	Array.isArray(value) ? value.filter((n): n is number => typeof n === 'number') : [];

/** A track from a record, opened out into the fields a tape has. `tapeFrom` checks every one of them after. */
function trackOf(value: unknown): Record<string, unknown> | null {
	// A voice has no take here to play, whoever wrote the record.
	if (!isObject(value) || value.kind === 'voice') return null;
	const flat = numbers(value.notes);
	const notes: Note[] = [];
	for (let i = 0; i + 3 < flat.length; i += 4) {
		notes.push([flat[i] / 4, flat[i + 1], flat[i + 2] / 4, flat[i + 3] / 100]);
	}
	const out: Record<string, unknown> = {
		kind: value.kind,
		name: value.name,
		ink: value.ink,
		level: value.level,
		pan: value.pan,
		verb: value.reverb,
		echo: value.echo,
		mute: value.mute === true,
		notes,
		kit: value.kit,
		snap: value.snap,
		range: value.range,
		tone: value.tone,
		vib: value.vibrato
	};
	if (isObject(value.sound)) {
		const sound = value.sound;
		out.patch = {
			wave: sound.wave,
			oct: sound.octave,
			...Object.fromEntries(
				KNOBS.map(({ id }) => [id, typeof sound[id] === 'number' ? sound[id] / 100 : undefined])
			)
		};
	}
	if (Array.isArray(value.sweeps)) {
		out.sweeps = value.sweeps.map((sweep) => {
			const run = numbers(isObject(sweep) ? sweep.points : null);
			const points: Point[] = [];
			for (let i = 0; i + 2 < run.length; i += 3) {
				points.push([run[i] / 4, run[i + 1] / 100, run[i + 2] / 100]);
			}
			return points;
		});
	}
	return out;
}

/**
 * The tape in a record's value, or null if it is not one. `id` is what the
 * tape is known by here, and `made` and `changed` are when its record says it
 * was written and last changed.
 */
export function tapeOf(
	value: unknown,
	id: string,
	now: number,
	made = now,
	changed = made
): Tape | null {
	if (!isObject(value) || !Array.isArray(value.tracks)) return null;
	return tapeFrom(
		{
			id,
			name: value.name,
			bpm: value.tempo,
			swing: value.swing,
			key: value.key,
			scale: value.scale,
			bars: value.bars,
			tracks: value.tracks.map(trackOf).filter((track) => track !== null),
			made,
			changed
		},
		now
	);
}
