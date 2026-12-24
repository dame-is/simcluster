import { describe, expect, it } from 'vitest';
import {
	baseOf,
	blank,
	cleared,
	copyOf,
	hasNote,
	hzOf,
	isRoot,
	LIMITS,
	loopSeconds,
	loopSteps,
	midiOf,
	MODULES,
	nameOf,
	OFFERED,
	played,
	resized,
	stepSeconds,
	summary,
	swingAt,
	tapeFrom,
	toggled,
	trackOf,
	withNote,
	withTrack,
	type Note,
	type Tape
} from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);

/** A tape with one of every module on it. */
function full(): Tape {
	let tape = blank('tape1', NOW, 'Night bus');
	MODULES.forEach((m, i) => {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(m.id, tape, `t${i}`)] };
	});
	return tape;
}

describe('what the board offers', () => {
	it('offers every module but a voice, whose take is not saved with the tape', () => {
		expect(OFFERED.map((module) => module.id)).toEqual([
			'drums',
			'synth',
			'bass',
			'strings',
			'theremin',
			'pads'
		]);
	});

	it('still knows a voice, so a tape that has one keeps it', () => {
		expect(MODULES.some((module) => module.kind === 'voice')).toBe(true);
		const tape = { ...blank('tape1', NOW), tracks: [trackOf('voice', blank('tape1', NOW), 't0')] };
		expect(tapeFrom(tape, NOW)?.tracks.map((track) => track.kind)).toEqual(['voice']);
	});
});

describe('time', () => {
	it('counts sixteen steps to a bar and four to a beat', () => {
		expect(loopSteps({ bars: 2 })).toBe(32);
		expect(stepSeconds(120)).toBe(0.125);
		expect(loopSeconds({ bars: 4, bpm: 120 })).toBe(8);
	});

	it('makes every other step late by the swing, and the rest on time', () => {
		const tape = { bpm: 120, swing: 50 };
		expect(swingAt(tape, 0)).toBe(0);
		expect(swingAt(tape, 1)).toBeCloseTo(0.125 * 0.5 * 0.66);
		expect(swingAt({ bpm: 120, swing: 0 }, 1)).toBe(0);
	});
});

describe('pitch', () => {
	const soft = { key: 0, scale: 'soft' } as const;

	it('counts steps of the scale up and down from its first note', () => {
		expect(midiOf(soft, 0)).toBe(60);
		expect(midiOf(soft, 1)).toBe(63);
		expect(midiOf(soft, 5)).toBe(72);
		expect(midiOf(soft, -1)).toBe(58);
		expect(midiOf({ key: 2, scale: 'major' }, 7)).toBe(74);
	});

	it('names a note as a piano does, and gives its pitch', () => {
		expect(nameOf(soft, 0)).toBe('C4');
		expect(nameOf(soft, 1)).toBe('E♭4');
		expect(nameOf({ key: 9, scale: 'major' }, 0)).toBe('A4');
		expect(hzOf({ key: 9, scale: 'major' }, 0)).toBeCloseTo(440);
	});

	it('knows the scale’s first note in any octave', () => {
		expect(isRoot(soft, 0)).toBe(true);
		expect(isRoot(soft, 5)).toBe(true);
		expect(isRoot(soft, -5)).toBe(true);
		expect(isRoot(soft, 3)).toBe(false);
	});

	it('counts a bass from two octaves down', () => {
		const tape = full();
		const bass = tape.tracks.find((t) => t.name === 'Bass')!;
		expect(baseOf(bass)).toBe(36);
		expect(baseOf(tape.tracks.find((t) => t.name === 'Synth')!)).toBe(60);
	});
});

describe('a new module', () => {
	it('is named apart from the others and wears the ink the fewest wear', () => {
		let tape = blank('a', NOW);
		const first = trackOf('synth', tape, 'x1');
		tape = { ...tape, tracks: [first] };
		const second = trackOf('synth', tape, 'x2');
		expect(first.name).toBe('Synth');
		expect(second.name).toBe('Synth 2');
		expect(first.ink).toBe(1);
		expect(second.ink).toBe(2);
	});

	it('has what its kind needs and nothing played on it', () => {
		const tape = full();
		const by = (name: string) => tape.tracks.find((t) => t.name === name)!;
		expect(by('Drums').kit).toBe('paper');
		expect(by('Synth').patch?.wave).toBe('triangle');
		expect(by('Bass').patch?.oct).toBe(-2);
		expect(by('Theremin').sweeps).toEqual([]);
		expect(by('Voice').take).toBeNull();
		expect(tape.tracks.every((t) => !played(t))).toBe(true);
	});
});

describe('changing a track', () => {
	const tape = full();
	const drums = tape.tracks[0];

	it('puts a note on a square, and takes it off when the square is pressed again', () => {
		const on = toggled(drums, 4, 1);
		expect(hasNote(on, 4, 1)).toBe(true);
		expect(hasNote(on, 4, 0)).toBe(false);
		expect(toggled(on, 4, 1).notes).toEqual([]);
	});

	it('finds a note that was played a little after its step', () => {
		const late = withNote(drums, [4.25, 1, 1, 0.8]);
		expect(hasNote(late, 4, 1)).toBe(true);
		expect(toggled(late, 4, 1).notes).toEqual([]);
	});

	it('keeps notes in the order they sound', () => {
		const notes = [8, 0, 4].reduce((track, at) => withNote(track, [at, 0, 1, 0.8]), drums).notes;
		expect(notes.map((n) => n[0])).toEqual([0, 4, 8]);
	});

	it('takes no more notes than a track may hold', () => {
		const notes: Note[] = Array.from({ length: LIMITS.notes }, (_, i) => [i % 32, 0, 1, 0.8]);
		const stuffed = { ...drums, notes };
		expect(withNote(stuffed, [0, 1, 1, 0.8])).toBe(stuffed);
	});

	it('changes one track of a tape and leaves the others', () => {
		const next = withTrack(tape, drums.id, (t) => ({ ...t, mute: true }));
		expect(next.tracks[0].mute).toBe(true);
		expect(next.tracks[1]).toBe(tape.tracks[1]);
	});

	it('clears what was played, a theremin’s sweeps and a voice’s take with it', () => {
		const theremin = {
			...tape.tracks.find((t) => t.kind === 'theremin')!,
			sweeps: [
				[
					[0, 0.2, 0.5],
					[1, 0.4, 0.5]
				] as [number, number, number][]
			]
		};
		const voice = { ...tape.tracks.find((t) => t.kind === 'voice')!, take: 'abc', peaks: [0.4] };
		expect(played(theremin)).toBe(true);
		expect(played(voice)).toBe(true);
		expect(played(cleared(theremin))).toBe(false);
		expect(cleared(voice).take).toBeNull();
		expect(cleared(voice).peaks).toEqual([]);
	});
});

describe('making a tape longer or shorter', () => {
	const tape = { ...full(), bars: 1 as const };
	const one = withTrack(tape, 't0', (t) => withNote(withNote(t, [0, 0, 1, 0.8]), [12, 1, 1, 0.8]));

	it('plays what was there again in the new bars', () => {
		const two = resized(one, 2);
		expect(two.bars).toBe(2);
		expect(two.tracks[0].notes.map((n) => n[0])).toEqual([0, 12, 16, 28]);
	});

	it('drops what started in the bars that go', () => {
		const back = resized(resized(one, 4), 1);
		expect(back.tracks[0].notes.map((n) => n[0])).toEqual([0, 12]);
	});

	it('leaves a tape of that length as it is', () => {
		expect(resized(one, 1)).toBe(one);
	});
});

describe('a copy', () => {
	it('is a tape of its own that says what it came from', () => {
		const tape = full();
		let n = 0;
		const copy = copyOf(tape, 'tape2', NOW + 5, () => `c${n++}`);
		expect(copy.id).toBe('tape2');
		expect(copy.name).toBe('Remix of Night bus');
		expect(copy.from).toBe('Night bus');
		expect(copy.tracks.map((t) => t.id)).toEqual(tape.tracks.map((_, i) => `c${i}`));
		expect(copy.changed).toBe(NOW + 5);
	});
});

describe('a tape in a line', () => {
	it('says how long, how fast, what it is tuned to and how many tracks', () => {
		expect(summary(full())).toBe('0:05 loop, 96 bpm, C soft, 7 tracks');
		expect(summary(blank('a', NOW))).toBe('0:05 loop, 96 bpm, C soft, 0 tracks');
		expect(
			summary({ ...blank('a', NOW), tracks: [trackOf('drums', blank('a', NOW), 'd')] })
		).toMatch(/1 track$/);
	});
});

describe('a tape that was stored or sent', () => {
	it('comes back as it was', () => {
		const tape = withTrack(full(), 't0', (t) => toggled(t, 4, 1));
		expect(tapeFrom(JSON.parse(JSON.stringify(tape)), NOW)).toEqual(tape);
	});

	it('is nothing if it is not a tape', () => {
		expect(tapeFrom(null, NOW)).toBeNull();
		expect(tapeFrom('tape', NOW)).toBeNull();
		expect(tapeFrom({ id: 'a' }, NOW)).toBeNull();
		expect(tapeFrom({ id: 'Not An Id!', tracks: [] }, NOW)).toBeNull();
	});

	it('brings every setting within its bounds', () => {
		const tape = tapeFrom(
			{ id: 'a', bpm: 9000, swing: -4, key: 40, scale: 'loud', bars: 3, tracks: [], name: 7 },
			NOW
		)!;
		expect(tape).toMatchObject({
			bpm: 180,
			swing: 0,
			key: 11,
			scale: 'soft',
			bars: 2,
			name: 'Untitled tape'
		});
	});

	it('keeps a name to one short line', () => {
		const tape = tapeFrom(
			{ id: 'a', tracks: [], name: `  Two\nlines\u0000 ${'x'.repeat(200)}` },
			NOW
		)!;
		expect(tape.name.startsWith('Two lines x')).toBe(true);
		expect([...tape.name].length).toBe(LIMITS.name);
	});

	it('reads a date later than now as now', () => {
		const tape = tapeFrom({ id: 'a', tracks: [], made: NOW + 9e9, changed: NOW + 9e9 }, NOW)!;
		expect(tape.made).toBe(NOW);
		expect(tape.changed).toBe(NOW);
	});

	it('drops tracks of no known kind and holds the rest to eight', () => {
		const synth = { kind: 'synth', id: 's' };
		const tape = tapeFrom(
			{ id: 'a', tracks: [{ kind: 'kazoo' }, 4, ...Array.from({ length: 12 }, () => synth)] },
			NOW
		)!;
		expect(tape.tracks.length).toBe(LIMITS.tracks);
		expect(new Set(tape.tracks.map((t) => t.id)).size).toBe(LIMITS.tracks);
		expect(tape.tracks.every((t) => t.kind === 'synth' && t.patch)).toBe(true);
	});

	it('drops notes outside the loop or the kind’s sounds, and rounds the rest', () => {
		const tape = tapeFrom(
			{
				id: 'a',
				bars: 1,
				tracks: [
					{
						kind: 'drums',
						id: 'd',
						notes: [
							[0, 0, 1, 0.8],
							[16, 0, 1, 0.8],
							[-1, 0, 1, 0.8],
							[4, 9, 1, 0.8],
							[4, 1.5, 1, 0.8],
							[5.13, 2, 999, 7],
							['a', 0],
							'nonsense'
						]
					}
				]
			},
			NOW
		)!;
		expect(tape.tracks[0].notes).toEqual([
			[0, 0, 1, 0.8],
			[5.25, 2, 16, 1]
		]);
	});

	it('holds a track to its most notes', () => {
		const notes = Array.from({ length: 2000 }, (_, i) => [i % 16, 0, 1, 0.8]);
		const tape = tapeFrom({ id: 'a', bars: 1, tracks: [{ kind: 'pads', id: 'p', notes }] }, NOW)!;
		expect(tape.tracks[0].notes.length).toBe(LIMITS.notes);
	});

	it('brings a patch within its bounds, a knob at a time', () => {
		const tape = tapeFrom(
			{
				id: 'a',
				tracks: [
					{ kind: 'synth', id: 's', patch: { wave: 'noise', cutoff: 4, bite: 'lots', oct: -9 } }
				]
			},
			NOW
		)!;
		expect(tape.tracks[0].patch).toMatchObject({
			wave: 'triangle',
			cutoff: 1,
			bite: 0.45,
			oct: -2
		});
	});

	it('keeps a sweep that runs forward and drops one that does not', () => {
		const tape = tapeFrom(
			{
				id: 'a',
				bars: 1,
				tracks: [
					{
						kind: 'theremin',
						id: 't',
						notes: [[0, 0, 1, 1]],
						sweeps: [
							[
								[2, 0.2, 0.5],
								[1, 0.9, 0.9],
								[3, 5, -1]
							],
							[[4, 0.5, 0.5]],
							[
								[40, 0.5, 0.5],
								[41, 0.5, 0.5]
							],
							'nonsense'
						]
					}
				]
			},
			NOW
		)!;
		expect(tape.tracks[0].notes).toEqual([]);
		expect(tape.tracks[0].sweeps).toEqual([
			[
				[2, 0.2, 0.5],
				[3, 1, 0]
			]
		]);
	});

	it('keeps a voice’s outline only with its take', () => {
		const tape = tapeFrom(
			{
				id: 'a',
				tracks: [
					{ kind: 'voice', id: 'v', take: '../../etc', peaks: [0.5] },
					{ kind: 'voice', id: 'w', take: 'abc123', peaks: [0.5, 7] }
				]
			},
			NOW
		)!;
		expect(tape.tracks[0]).toMatchObject({ take: null, peaks: [] });
		expect(tape.tracks[1]).toMatchObject({ take: 'abc123', peaks: [0.5, 1] });
	});
});
