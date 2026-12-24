import { describe, expect, it } from 'vitest';
import { rng, rolled } from './patterns.ts';
import { blank, loopSteps, MODULES, tapeFrom, trackOf, type Tape } from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);

function tapeOf(bars: 1 | 2 | 4, scale: Tape['scale'] = 'soft'): Tape {
	let tape: Tape = { ...blank('tape1', NOW), bars, scale, key: 3 };
	MODULES.forEach((m, i) => {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(m.id, tape, `t${i}`)] };
	});
	return tape;
}

describe('the numbers behind a roll', () => {
	it('are the same for the same seed and differ for another', () => {
		const a = rng(7);
		const b = rng(7);
		const c = rng(8);
		const run = [a(), a(), a()];
		expect([b(), b(), b()]).toEqual(run);
		expect([c(), c(), c()]).not.toEqual(run);
		expect(run.every((n) => n >= 0 && n < 1)).toBe(true);
	});
});

describe('a part written by the dice', () => {
	it('is the same part for the same roll', () => {
		const tape = tapeOf(2);
		for (const track of tape.tracks) {
			expect(rolled(track, tape, 5)).toEqual(rolled(track, tape, 5));
		}
	});

	it('gives every module but the voice something to play', () => {
		const tape = tapeOf(2);
		for (const track of tape.tracks) {
			const part = rolled(track, tape, 3);
			const sounds = part.notes.length + (part.sweeps?.length ?? 0);
			if (track.kind === 'voice') expect(part).toEqual(track);
			else expect(sounds, track.name).toBeGreaterThan(0);
		}
	});

	it('stays inside the loop and passes for a tape as it stands, at every length and in every scale', () => {
		for (const bars of [1, 2, 4] as const) {
			for (const scale of ['soft', 'major'] as const) {
				for (let seed = 0; seed < 6; seed++) {
					const tape = tapeOf(bars, scale);
					const next = { ...tape, tracks: tape.tracks.map((t) => rolled(t, tape, seed)) };
					for (const track of next.tracks) {
						for (const note of track.notes) expect(note[0]).toBeLessThan(loopSteps(tape));
					}
					// Nothing is dropped or moved when it is read back as something stored.
					expect(
						tapeFrom(JSON.parse(JSON.stringify(next)), NOW),
						`${bars} ${scale} ${seed}`
					).toEqual(next);
				}
			}
		}
	});

	it('writes a bass low and simple, and a sound that fades in as held chords', () => {
		const tape = tapeOf(1);
		const bass = rolled(
			tape.tracks.find((t) => t.name === 'Bass')!,
			tape,
			0
		);
		expect(bass.notes[0]).toEqual([0, 0, 5, 0.9]);
		const synth = tape.tracks.find((t) => t.name === 'Synth')!;
		const slow = rolled({ ...synth, patch: { ...synth.patch!, attack: 0.5 } }, tape, 0);
		expect(slow.notes.map((n) => n[2])).toEqual([15.5, 15.5, 15.5]);
	});

	it('gives the drum machine the kit its beat was written for', () => {
		const tape = tapeOf(1);
		const drums = tape.tracks[0];
		expect(rolled(drums, tape, 2).kit).toBe('chip');
		expect(rolled(drums, tape, 3).kit).toBe('boom');
	});
});
