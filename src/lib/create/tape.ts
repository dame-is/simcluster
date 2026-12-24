/**
 * A tape: what the music board in the Create room plays. It is a short loop, one to
 * four bars of sixteen steps, with up to eight tracks on it, and each track
 * is one module of the board (a drum machine, a synth, strings, a theremin
 * or pads). A tape from before 24 December 2026 can also have a voice, which
 * the board plays but no longer offers (`OFFERED`).
 *
 * A tape is kept in the browser it was made in (./shelf.ts), travels in a
 * link (./link.ts) and can be put on the group's shelf as a record
 * (./record.ts), so one read from any of them is checked here, part by part,
 * before the board plays it: anyone can write a link or a record by hand.
 * The names of the kinds, the kits, the scales and the fields are stored, so
 * they stay as they are, and what is added later is added as something
 * optional.
 *
 * Notes are written as steps of the scale and not as pitches, so changing the
 * tape's key or scale moves every tuned track with it. Times are in steps and
 * are kept to a quarter of a step.
 *
 * Pure, so it can be tested without a browser. ./sounds.ts makes the sound,
 * ./patterns.ts writes a part for a module, and ./studio.svelte.ts holds the
 * tape that is open.
 */

/** Steps in a bar. */
export const STEPS = 16;

export const LIMITS = {
	tracks: 8,
	notes: 400,
	sweeps: 12,
	points: 64,
	name: 60,
	bpm: [60, 180],
	swing: [0, 60],
	/** How far below and above the scale's first note a tuned note may be, in steps of the scale. */
	pitch: [-14, 35]
} as const;

export const BARS = [1, 2, 4] as const;
export type Bars = (typeof BARS)[number];

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** The scales, each as semitones above its first note. The first four have five notes, so nothing played in them clashes. */
export const SCALES = {
	bright: { name: 'Bright', steps: [0, 2, 4, 7, 9] },
	soft: { name: 'Soft', steps: [0, 3, 5, 7, 10] },
	dreamy: { name: 'Dreamy', steps: [0, 4, 6, 7, 11] },
	odd: { name: 'Odd', steps: [0, 2, 3, 7, 8] },
	major: { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
	minor: { name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] }
} as const;
export type ScaleId = keyof typeof SCALES;
export const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

export const KITS = { paper: 'Paper', boom: 'Boom', chip: 'Chip', desk: 'Desk' } as const;
export type KitId = keyof typeof KITS;
export const KIT_IDS = Object.keys(KITS) as KitId[];

/** The drum machine's six sounds, in the order of its rows. A drum note's pitch is its place here. */
export const PIECES = [
	{ id: 'kick', name: 'Kick' },
	{ id: 'snare', name: 'Snare' },
	{ id: 'hat', name: 'Hat' },
	{ id: 'open', name: 'Open hat' },
	{ id: 'clap', name: 'Clap' },
	{ id: 'tap', name: 'Block' }
] as const;
export type PieceId = (typeof PIECES)[number]['id'];

/** The twelve pads: six of the site's own noises, then the kit. A pad note's pitch is its place here. */
export const PADS = [
	{ id: 'knock', name: 'Knock' },
	{ id: 'cluck', name: 'Cluck' },
	{ id: 'pop', name: 'Pop' },
	{ id: 'ding', name: 'Ding' },
	{ id: 'stamp', name: 'Stamp' },
	{ id: 'mark', name: 'Mark' },
	...PIECES
] as const;

export const WAVES = [
	{ id: 'sine', name: 'Round' },
	{ id: 'triangle', name: 'Soft' },
	{ id: 'sawtooth', name: 'Bright' },
	{ id: 'square', name: 'Hollow' }
] as const;
export type Wave = (typeof WAVES)[number]['id'];

/** A synth's sound. Every number runs from 0 to 1, but `oct`, which is whole octaves up or down. */
export type Patch = {
	wave: Wave;
	thick: number;
	bell: number;
	sub: number;
	cutoff: number;
	bite: number;
	attack: number;
	release: number;
	hold: number;
	wobble: number;
	oct: number;
};

/** The knobs of a patch, in the order the board shows them. */
export const KNOBS = [
	{ id: 'cutoff', name: 'Open' },
	{ id: 'bite', name: 'Bite' },
	{ id: 'thick', name: 'Thick' },
	{ id: 'bell', name: 'Bell' },
	{ id: 'sub', name: 'Low' },
	{ id: 'attack', name: 'Fade in' },
	{ id: 'release', name: 'Ring' },
	{ id: 'hold', name: 'Hold' },
	{ id: 'wobble', name: 'Wobble' }
] as const satisfies readonly { id: Exclude<keyof Patch, 'wave' | 'oct'>; name: string }[];

const patch = (
	name: string,
	wave: Wave,
	[thick, bell, sub, cutoff, bite, attack, release, hold, wobble]: number[],
	oct = 0
): { name: string; patch: Patch } => ({
	name,
	patch: { wave, thick, bell, sub, cutoff, bite, attack, release, hold, wobble, oct }
});

export const PATCHES = {
	pluck: patch('Paper pluck', 'triangle', [0.15, 0, 0, 0.55, 0.45, 0, 0.32, 0, 0]),
	mallet: patch('Mallet', 'sine', [0, 0.5, 0.2, 0.85, 0.1, 0, 0.5, 0, 0]),
	chip: patch('Chip lead', 'square', [0, 0, 0, 1, 0, 0, 0.1, 0.8, 0.3]),
	pad: patch('Warm pad', 'sawtooth', [0.6, 0, 0.3, 0.42, 0.12, 0.5, 0.62, 0.85, 0.1]),
	bass: patch('Sub bass', 'triangle', [0, 0, 0.8, 0.34, 0.3, 0, 0.22, 0.7, 0], -2),
	glass: patch('Glass', 'sine', [0.2, 0.9, 0, 0.95, 0, 0, 0.7, 0, 0], 1),
	reed: patch('Reed', 'sawtooth', [0.1, 0, 0, 0.5, 0.5, 0.16, 0.25, 0.9, 0.45]),
	hush: patch('Hush', 'sine', [0, 0, 0, 0.7, 0, 0.05, 0.3, 0.5, 0]),
	harp: patch('Harp', 'triangle', [0.08, 0.12, 0, 0.62, 0.35, 0, 0.62, 0, 0]),
	zither: patch('Zither', 'sawtooth', [0.2, 0.2, 0, 0.6, 0.55, 0, 0.5, 0, 0])
} as const;
export type PatchId = keyof typeof PATCHES;
export const PATCH_IDS = Object.keys(PATCHES) as PatchId[];

export const KINDS = {
	drums: { name: 'Drum machine', about: 'Six sounds on sixteen steps, in four kits.' },
	synth: { name: 'Synth', about: 'Keys that stay in the scale, and a sound to shape.' },
	strings: { name: 'Strings', about: 'Six strings to sweep across, on a chord.' },
	theremin: { name: 'Theremin', about: 'Slide across for pitch and up for loudness.' },
	pads: { name: 'Pads', about: 'The site’s own noises and a kit, to play by hand.' },
	voice: { name: 'Voice', about: 'One take from the microphone, over the loop.' }
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as Kind[];

/** Every module a tape can have. A bass is a synth that starts two octaves down. */
export const MODULES = [
	{ id: 'drums', kind: 'drums', name: 'Drums', about: KINDS.drums.about },
	{ id: 'synth', kind: 'synth', name: 'Synth', about: KINDS.synth.about },
	{ id: 'bass', kind: 'synth', name: 'Bass', about: 'The synth, set two octaves down.' },
	{ id: 'strings', kind: 'strings', name: 'Strings', about: KINDS.strings.about },
	{ id: 'theremin', kind: 'theremin', name: 'Theremin', about: KINDS.theremin.about },
	{ id: 'pads', kind: 'pads', name: 'Pads', about: KINDS.pads.about },
	{ id: 'voice', kind: 'voice', name: 'Voice', about: KINDS.voice.about }
] as const satisfies readonly { id: string; kind: Kind; name: string; about: string }[];
export type ModuleId = (typeof MODULES)[number]['id'];

/**
 * What the board offers to add. A voice is not among them: its take is sound,
 * which stays in the browser it was recorded in and is left out of a saved
 * tape (./record.ts), so a module that could not be saved came off the row on
 * 24 December 2026. `MODULES` still lists it, because a tape that already has
 * a voice keeps it and the board still plays it.
 */
export const OFFERED = MODULES.filter((module) => module.kind !== 'voice');

export const THEREMIN_TONES = [
	{ id: 'pure', name: 'Pure' },
	{ id: 'soft', name: 'Soft' },
	{ id: 'reed', name: 'Reed' }
] as const;
export type ThereminTone = (typeof THEREMIN_TONES)[number]['id'];

/** Where a note starts, what it is, how long it lasts and how loud it is (0 to 1). */
export type Note = [at: number, pitch: number, length: number, loud: number];

/** One point of a sweep on the theremin: when, how far across and how far up (0 to 1 each). */
export type Point = [at: number, across: number, up: number];

/** Which of a palette's four inks a module wears. */
export type Ink = 1 | 2 | 3 | 4;

export type Track = {
	id: string;
	kind: Kind;
	name: string;
	ink: Ink;
	/** How loud, from 0 to 100, and where between the left ear (-100) and the right (100). */
	level: number;
	pan: number;
	/** How much of it goes to the reverb and to the echo, from 0 to 100. */
	verb: number;
	echo: number;
	mute: boolean;
	solo: boolean;
	notes: Note[];
	/** Drums and pads: which kit. */
	kit?: KitId;
	/** Synth and strings: the sound. */
	patch?: Patch;
	/** Theremin: what was played, how it sounds, and whether it keeps to the scale. */
	sweeps?: Point[][];
	snap?: boolean;
	range?: 0 | 1 | 2;
	tone?: ThereminTone;
	vib?: number;
	/**
	 * Voice: the take's id where its sound is kept (./takes.ts), its outline for
	 * drawing, and how many milliseconds early it starts, to make up for the
	 * time a microphone takes.
	 */
	take?: string | null;
	peaks?: number[];
	nudge?: number;
};

export type Tape = {
	id: string;
	name: string;
	bpm: number;
	/** How late every other step falls, from 0 to 60. */
	swing: number;
	/** The first note of the scale, as semitones above C. */
	key: number;
	scale: ScaleId;
	bars: Bars;
	tracks: Track[];
	made: number;
	changed: number;
	/** The name of the tape this one was copied from, if it was. */
	from?: string;
	/**
	 * Where the tape stands with the group's shelf (./group.ts), each as a
	 * tape's id there: the one this tape was put up as, and the one it was made
	 * from. Either may have been taken down since.
	 */
	shelved?: string;
	source?: string;
};

/* ── Time and pitch ── */

export const loopSteps = (tape: Pick<Tape, 'bars'>) => tape.bars * STEPS;
export const stepSeconds = (bpm: number) => 60 / bpm / 4;
export const loopSeconds = (tape: Pick<Tape, 'bars' | 'bpm'>) =>
	loopSteps(tape) * stepSeconds(tape.bpm);

/** How many seconds late a step sounds: every other one, by the tape's swing. */
export const swingAt = (tape: Pick<Tape, 'bpm' | 'swing'>, step: number) =>
	(Math.floor(step) % 2) * stepSeconds(tape.bpm) * (tape.swing / 100) * 0.66;

type Tuning = Pick<Tape, 'key' | 'scale'>;

/** The MIDI note of a step of the scale, counted from `base` (60 is middle C). */
export function midiOf(tape: Tuning, degree: number, base = 60): number {
	const steps = SCALES[tape.scale].steps;
	const size = steps.length;
	const d = Math.round(degree);
	return base + tape.key + steps[((d % size) + size) % size] + 12 * Math.floor(d / size);
}

export const hzOf = (tape: Tuning, degree: number, base = 60) =>
	440 * 2 ** ((midiOf(tape, degree, base) - 69) / 12);

/** A note's name with its octave, as a piano has them: "E♭4". */
export function nameOf(tape: Tuning, degree: number, base = 60): string {
	const midi = midiOf(tape, degree, base);
	return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

/** Whether a step of the scale is the scale's first note, in any octave. */
export const isRoot = (tape: Tuning, degree: number) => {
	const size = SCALES[tape.scale].steps.length;
	return ((Math.round(degree) % size) + size) % size === 0;
};

/** The note a tuned track's steps are counted from: middle C, moved by its patch's octaves. */
export const baseOf = (track: Pick<Track, 'patch'>) => 60 + 12 * (track.patch?.oct ?? 0);

/** A length of time as minutes and seconds: "0:10". */
export const clockText = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A tape in a line: how long it is, how fast, what it is tuned to and how many tracks it has. */
export function summary(tape: Tape): string {
	const tracks = tape.tracks.length;
	return [
		`${clockText(loopSeconds(tape))} loop`,
		`${tape.bpm} bpm`,
		`${NOTE_NAMES[tape.key]} ${SCALES[tape.scale].name.toLowerCase()}`,
		`${tracks} ${tracks === 1 ? 'track' : 'tracks'}`
	].join(', ');
}

/* ── Making ── */

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const quarter = (value: number) => Math.round(value * 4) / 4;
const hundredth = (value: number) => Math.round(value * 100) / 100;

export function blank(id: string, now: number, name = 'Untitled tape'): Tape {
	return {
		id,
		name,
		bpm: 96,
		swing: 0,
		key: 0,
		scale: 'soft',
		bars: 2,
		tracks: [],
		made: now,
		changed: now
	};
}

/** The ink the fewest modules wear, so that two side by side seldom match. */
function spareInk(tape: Tape): Ink {
	const worn = [1, 2, 3, 4].map((ink) => tape.tracks.filter((t) => t.ink === ink).length);
	return (worn.indexOf(Math.min(...worn)) + 1) as Ink;
}

/** A name nothing else on the tape has: "Synth", then "Synth 2". */
function spareName(tape: Tape, name: string): string {
	const names = new Set(tape.tracks.map((t) => t.name));
	if (!names.has(name)) return name;
	for (let n = 2; ; n++) if (!names.has(`${name} ${n}`)) return `${name} ${n}`;
}

/** A new module for the tape, with nothing played on it yet. */
export function trackOf(module: ModuleId, tape: Tape, id: string): Track {
	const { kind, name } = MODULES.find((m) => m.id === module)!;
	const track: Track = {
		id,
		kind,
		name: spareName(tape, name),
		ink: spareInk(tape),
		level: 80,
		pan: 0,
		verb: 20,
		echo: 0,
		mute: false,
		solo: false,
		notes: []
	};
	if (kind === 'drums' || kind === 'pads') return { ...track, kit: 'paper', verb: 10 };
	if (module === 'bass') return { ...track, patch: { ...PATCHES.bass.patch }, verb: 5 };
	if (kind === 'synth') return { ...track, patch: { ...PATCHES.pluck.patch } };
	if (kind === 'strings') return { ...track, patch: { ...PATCHES.harp.patch }, verb: 30 };
	if (kind === 'theremin')
		return { ...track, sweeps: [], snap: true, range: 1, tone: 'soft', vib: 35, verb: 35 };
	return { ...track, take: null, peaks: [], nudge: 60 };
}

/* ── Changing ── */

/** The tape with one of its tracks changed, or as it was if it has no such track. */
export function withTrack(tape: Tape, id: string, change: (track: Track) => Track): Tape {
	return { ...tape, tracks: tape.tracks.map((t) => (t.id === id ? change(t) : t)) };
}

const startsIn = (note: Note, step: number, pitch: number) =>
	note[1] === pitch && Math.floor(note[0]) === step;

/** Whether a note of this pitch starts on a step, for a square of a grid. */
export const hasNote = (track: Track, step: number, pitch: number) =>
	track.notes.some((note) => startsIn(note, step, pitch));

const inOrder = (notes: Note[]) => [...notes].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** The track with one more note, unless it is full. */
export function withNote(track: Track, note: Note): Track {
	if (track.notes.length >= LIMITS.notes) return track;
	return { ...track, notes: inOrder([...track.notes, note]) };
}

/** A square of a grid pressed: the note there goes, or one is put there. */
export function toggled(track: Track, step: number, pitch: number, length = 1, loud = 0.85): Track {
	if (hasNote(track, step, pitch)) {
		return { ...track, notes: track.notes.filter((note) => !startsIn(note, step, pitch)) };
	}
	return withNote(track, [step, pitch, length, loud]);
}

/** The track with nothing played on it. A voice loses its take. */
export function cleared(track: Track): Track {
	const empty: Track = { ...track, notes: [] };
	if (track.kind === 'theremin') return { ...empty, sweeps: [] };
	if (track.kind === 'voice') return { ...empty, take: null, peaks: [] };
	return empty;
}

/** Whether anything has been played on a track. */
export const played = (track: Track) =>
	track.notes.length > 0 || (track.sweeps?.length ?? 0) > 0 || !!track.take;

/**
 * The tape at another length. Made longer, what is on it is played again in
 * the new bars; made shorter, what started in the bars that go is dropped. A
 * voice's take is left as it is, since it is one pass of sound.
 */
export function resized(tape: Tape, bars: Bars): Tape {
	const was = loopSteps(tape);
	const length = bars * STEPS;
	if (length === was) return tape;
	const times = Math.ceil(length / was);
	const tracks = tape.tracks.map((track) => {
		const notes: Note[] = [];
		const sweeps: Point[][] = [];
		for (let pass = 0; pass < times; pass++) {
			const by = pass * was;
			for (const note of track.notes) {
				if (note[0] + by < length && notes.length < LIMITS.notes) {
					notes.push([note[0] + by, note[1], note[2], note[3]]);
				}
			}
			for (const sweep of track.sweeps ?? []) {
				if (sweep[0][0] + by < length && sweeps.length < LIMITS.sweeps) {
					sweeps.push(sweep.map(([at, across, up]): Point => [at + by, across, up]));
				}
			}
		}
		return { ...track, notes, ...(track.sweeps ? { sweeps } : {}) };
	});
	return { ...tape, bars, tracks };
}

/**
 * A copy to change without changing the one it came from. A copy of a tape
 * that is on the group's shelf is not on it, and was made from that one.
 */
export function copyOf(tape: Tape, id: string, now: number, track: () => string): Tape {
	const { shelved, source: was, ...rest } = tape;
	const source = shelved ?? was;
	return {
		...rest,
		id,
		name: `Remix of ${tape.name}`.slice(0, LIMITS.name),
		from: tape.name,
		made: now,
		changed: now,
		tracks: tape.tracks.map((t) => ({ ...t, id: track() })),
		...(source ? { source } : {})
	};
}

/* ── Reading one that was stored or sent ── */

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const numberIn = (value: unknown, low: number, high: number, otherwise: number) =>
	typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : otherwise;

const wholeIn = (value: unknown, low: number, high: number, otherwise: number) =>
	Math.round(numberIn(value, low, high, otherwise));

/** Words as one line of at most `most` characters, with nothing a line should not hold. */
function line(value: unknown, most: number, otherwise: string): string {
	if (typeof value !== 'string') return otherwise;
	const text = [
		...value
			.replace(/\p{C}+/gu, ' ')
			.replace(/\s+/g, ' ')
			.trim()
	]
		.slice(0, most)
		.join('');
	return text || otherwise;
}

const idFrom = (value: unknown) =>
	typeof value === 'string' && /^[a-z0-9]{1,24}$/.test(value) ? value : null;

/** A tape's id on the group's shelf: the account that put it up, a slash, and its record's key. */
const SHELF_ID = /^did:[a-z]+:[A-Za-z0-9._:%-]{1,200}\/[2-7a-z]{13}$/;
export const isShelfId = (value: unknown): value is string =>
	typeof value === 'string' && SHELF_ID.test(value);

const oneOf = <T extends string>(value: unknown, all: readonly T[], otherwise: T): T =>
	all.includes(value as T) ? (value as T) : otherwise;

function patchFrom(value: unknown, otherwise: Patch): Patch {
	if (!isObject(value)) return { ...otherwise };
	const part = (key: Exclude<keyof Patch, 'wave' | 'oct'>) =>
		hundredth(numberIn(value[key], 0, 1, otherwise[key]));
	return {
		wave: oneOf(
			value.wave,
			WAVES.map((w) => w.id),
			otherwise.wave
		),
		thick: part('thick'),
		bell: part('bell'),
		sub: part('sub'),
		cutoff: part('cutoff'),
		bite: part('bite'),
		attack: part('attack'),
		release: part('release'),
		hold: part('hold'),
		wobble: part('wobble'),
		oct: wholeIn(value.oct, -2, 2, otherwise.oct)
	};
}

/** The pitches a kind's notes may have. */
function pitches(kind: Kind): readonly [number, number] {
	if (kind === 'drums') return [0, PIECES.length - 1];
	if (kind === 'pads') return [0, PADS.length - 1];
	return LIMITS.pitch;
}

function notesFrom(value: unknown, kind: Kind, length: number): Note[] {
	if (!Array.isArray(value) || kind === 'theremin' || kind === 'voice') return [];
	const [low, high] = pitches(kind);
	const notes: Note[] = [];
	for (const item of value) {
		if (notes.length >= LIMITS.notes) break;
		if (!Array.isArray(item) || item.length < 2) continue;
		const [at, pitch, long, loud] = item;
		if (typeof at !== 'number' || !(at >= 0 && at < length)) continue;
		if (typeof pitch !== 'number' || !Number.isInteger(pitch) || pitch < low || pitch > high) {
			continue;
		}
		notes.push([
			quarter(at),
			pitch,
			quarter(numberIn(long, 0.25, length, 1)),
			hundredth(numberIn(loud, 0.05, 1, 0.8))
		]);
	}
	return inOrder(notes.filter((note) => note[0] < length));
}

function sweepsFrom(value: unknown, length: number): Point[][] {
	if (!Array.isArray(value)) return [];
	const sweeps: Point[][] = [];
	for (const item of value) {
		if (sweeps.length >= LIMITS.sweeps) break;
		if (!Array.isArray(item)) continue;
		const points: Point[] = [];
		let last = -1;
		for (const point of item) {
			if (points.length >= LIMITS.points) break;
			if (!Array.isArray(point)) continue;
			const [at, across, up] = point;
			// A sweep runs forward from where it starts, and may run on past the end of the loop.
			if (typeof at !== 'number' || !(at >= Math.max(0, last) && at < length * 2)) continue;
			last = at;
			points.push([
				quarter(at),
				hundredth(numberIn(across, 0, 1, 0.5)),
				hundredth(numberIn(up, 0, 1, 0))
			]);
		}
		if (points.length > 1 && points[0][0] < length) sweeps.push(points);
	}
	return sweeps;
}

function trackFrom(value: unknown, length: number, taken: Set<string>): Track | null {
	if (!isObject(value)) return null;
	const kind = oneOf(value.kind, KIND_IDS, 'synth');
	if (value.kind !== kind) return null;
	let id = idFrom(value.id) ?? `t${taken.size + 1}`;
	while (taken.has(id)) id = `${id}x`.slice(-24);
	taken.add(id);
	const track: Track = {
		id,
		kind,
		name: line(value.name, 32, KINDS[kind].name),
		ink: wholeIn(value.ink, 1, 4, 1) as Ink,
		level: wholeIn(value.level, 0, 100, 80),
		pan: wholeIn(value.pan, -100, 100, 0),
		verb: wholeIn(value.verb, 0, 100, 20),
		echo: wholeIn(value.echo, 0, 100, 0),
		mute: value.mute === true,
		solo: value.solo === true,
		notes: notesFrom(value.notes, kind, length)
	};
	if (kind === 'drums' || kind === 'pads') track.kit = oneOf(value.kit, KIT_IDS, 'paper');
	if (kind === 'synth') track.patch = patchFrom(value.patch, PATCHES.pluck.patch);
	if (kind === 'strings') track.patch = patchFrom(value.patch, PATCHES.harp.patch);
	if (kind === 'theremin') {
		track.sweeps = sweepsFrom(value.sweeps, length);
		track.snap = value.snap !== false;
		track.range = wholeIn(value.range, 0, 2, 1) as 0 | 1 | 2;
		track.tone = oneOf(
			value.tone,
			THEREMIN_TONES.map((t) => t.id),
			'soft'
		);
		track.vib = wholeIn(value.vib, 0, 100, 35);
	}
	if (kind === 'voice') {
		track.take = idFrom(value.take);
		track.peaks =
			track.take && Array.isArray(value.peaks)
				? value.peaks.slice(0, 160).map((peak) => hundredth(numberIn(peak, 0, 1, 0)))
				: [];
		track.nudge = wholeIn(value.nudge, 0, 300, 60);
	}
	return track;
}

/**
 * A tape from something stored or sent, with every part of it checked and
 * brought within its bounds, or null if it is not a tape at all. A date
 * later than now is read as now.
 */
export function tapeFrom(value: unknown, now: number): Tape | null {
	if (!isObject(value) || !Array.isArray(value.tracks)) return null;
	const id = idFrom(value.id);
	if (!id) return null;
	const bars = BARS.includes(value.bars as Bars) ? (value.bars as Bars) : 2;
	const length = bars * STEPS;
	const taken = new Set<string>();
	const tracks: Track[] = [];
	for (const item of value.tracks) {
		if (tracks.length >= LIMITS.tracks) break;
		const track = trackFrom(item, length, taken);
		if (track) tracks.push(track);
	}
	const made = Math.min(now, numberIn(value.made, 0, Number.MAX_SAFE_INTEGER, now));
	const from = line(value.from, LIMITS.name, '');
	return {
		id,
		name: line(value.name, LIMITS.name, 'Untitled tape'),
		bpm: wholeIn(value.bpm, LIMITS.bpm[0], LIMITS.bpm[1], 96),
		swing: wholeIn(value.swing, LIMITS.swing[0], LIMITS.swing[1], 0),
		key: wholeIn(value.key, 0, 11, 0),
		scale: oneOf(value.scale, SCALE_IDS, 'soft'),
		bars,
		tracks,
		made,
		changed: Math.max(
			made,
			Math.min(now, numberIn(value.changed, 0, Number.MAX_SAFE_INTEGER, now))
		),
		...(from ? { from } : {}),
		...(isShelfId(value.shelved) ? { shelved: value.shelved } : {}),
		...(isShelfId(value.source) ? { source: value.source } : {})
	};
}
