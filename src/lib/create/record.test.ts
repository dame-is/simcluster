import { describe, expect, it } from 'vitest';
import * as net from '#lib/lexicons/net.ts';
import { rolled } from './patterns.ts';
import { bodyOf, shelvable, tapeOf } from './record.ts';
import { blank, MODULES, trackOf, type Tape } from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);

/** A tape with one of every module on it and a part on each. */
function full(bars: 1 | 2 | 4 = 2): Tape {
	let tape: Tape = {
		...blank('tape1', NOW - 5000, 'Night bus'),
		bars,
		bpm: 104,
		swing: 20,
		key: 5
	};
	MODULES.forEach((m, i) => {
		tape = { ...tape, tracks: [...tape.tracks, trackOf(m.id, tape, `t${i}`)] };
	});
	return { ...tape, tracks: tape.tracks.map((t, i) => rolled(t, tape, i + 1)) };
}

/** A tape without what a record does not carry: its ids, its dates, its voice and what is soloed. */
const music = (tape: Tape) => ({
	...tape,
	id: '',
	made: 0,
	changed: 0,
	tracks: tape.tracks.filter((t) => t.kind !== 'voice').map((t) => ({ ...t, id: '', solo: false }))
});

/** The record a tape is written as: its body, named, with a date. */
const record = (tape: Tape) => ({
	$type: 'net.simcluster.tape',
	...bodyOf(tape),
	createdAt: new Date(NOW).toISOString()
});

/** Every number anywhere in a value. */
function numbersIn(value: unknown): number[] {
	if (typeof value === 'number') return [value];
	if (Array.isArray(value)) return value.flatMap(numbersIn);
	if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(numbersIn);
	return [];
}

describe('a tape as a record', () => {
	it('comes out as it went in, but for its voice', () => {
		for (const bars of [1, 2, 4] as const) {
			const tape = full(bars);
			const back = tapeOf(bodyOf(tape), 'shelf1', NOW);
			expect(back).not.toBeNull();
			expect(music(back!)).toEqual(music(tape));
			expect(back!.tracks.some((t) => t.kind === 'voice')).toBe(false);
		}
	});

	it('holds whole numbers only, as a record must', () => {
		const all = numbersIn(bodyOf(full(4)));
		expect(all.length).toBeGreaterThan(100);
		expect(all.every(Number.isInteger)).toBe(true);
	});

	it('fits its lexicon', () => {
		for (const bars of [1, 2, 4] as const) {
			expect(net.simcluster.tape.$safeParse(record(full(bars))).success).toBe(true);
		}
		expect(net.simcluster.tape.$safeParse(record(blank('t', NOW))).success).toBe(true);
		// What the lexicon holds a tape to.
		const fast = { ...record(full()), tempo: 400 };
		expect(net.simcluster.tape.$safeParse(fast).success).toBe(false);
		const long = { ...record(full()), bars: 3 };
		expect(net.simcluster.tape.$safeParse(long).success).toBe(false);
	});

	it('is known by the id and the dates it is given', () => {
		const back = tapeOf(bodyOf(full()), 'shelf1', NOW, NOW - 9000, NOW - 4000)!;
		expect(back.id).toBe('shelf1');
		expect(back.made).toBe(NOW - 9000);
		expect(back.changed).toBe(NOW - 4000);
		expect(new Set(back.tracks.map((t) => t.id)).size).toBe(back.tracks.length);
	});

	it('keeps mutes, levels, a kit, a sound and a theremin’s settings', () => {
		const tape = full();
		const changed: Tape = {
			...tape,
			tracks: tape.tracks.map((t) => {
				if (t.kind === 'theremin') {
					return { ...t, snap: false, range: 2, tone: 'reed', vib: 80, mute: true, pan: -40 };
				}
				if (t.kind === 'drums') return { ...t, kit: 'boom', level: 55, echo: 30 };
				if (t.kind === 'synth' && t.patch) {
					return { ...t, patch: { ...t.patch, wave: 'square', cutoff: 0.31, oct: -1 } };
				}
				return t;
			})
		};
		expect(music(tapeOf(bodyOf(changed), 'shelf1', NOW)!)).toEqual(music(changed));
	});
});

describe('a record written by hand', () => {
	it('is no tape without tracks to read', () => {
		expect(tapeOf(null, 'shelf1', NOW)).toBeNull();
		expect(tapeOf('a tape', 'shelf1', NOW)).toBeNull();
		expect(tapeOf({ name: 'x' }, 'shelf1', NOW)).toBeNull();
		expect(tapeOf({ name: 'x', tracks: 'none' }, 'shelf1', NOW)).toBeNull();
	});

	it('is brought within a tape’s bounds', () => {
		const tape = tapeOf(
			{
				name: '  Loud\none  ',
				tempo: 9000,
				swing: -4,
				key: 40,
				scale: 'purple',
				bars: 7,
				tracks: [
					{
						kind: 'drums',
						name: 'Kit',
						level: 900,
						pan: -900,
						kit: 'gold',
						// A hit in time, one past the end of the loop, one for a sound the kit has not, and a stray number.
						notes: [0, 0, 4, 85, 4000, 0, 4, 85, 4, 99, 4, 85, 8]
					},
					{ kind: 'kazoo', name: 'No such module' },
					'not a track'
				]
			},
			'shelf1',
			NOW
		)!;
		expect(tape.name).toBe('Loud one');
		expect(tape.bpm).toBe(180);
		expect(tape.swing).toBe(0);
		expect(tape.key).toBe(11);
		expect(tape.scale).toBe('soft');
		expect(tape.bars).toBe(2);
		expect(tape.tracks.length).toBe(1);
		const [drums] = tape.tracks;
		expect(drums.level).toBe(100);
		expect(drums.pan).toBe(-100);
		expect(drums.kit).toBe('paper');
		expect(drums.notes).toEqual([[0, 0, 1, 0.85]]);
	});

	it('leaves a voice out, whoever wrote it in', () => {
		const tape = tapeOf(
			{ name: 'x', tracks: [{ kind: 'voice', name: 'Me', take: 'abc' }] },
			'shelf1',
			NOW
		)!;
		expect(tape.tracks).toEqual([]);
	});

	it('reads a date ahead of now as now', () => {
		const tape = tapeOf({ name: 'x', tracks: [] }, 'shelf1', NOW, NOW + 60_000, NOW + 90_000)!;
		expect(tape.made).toBe(NOW);
		expect(tape.changed).toBe(NOW);
	});
});

describe('shelvable', () => {
	it('is a tape with a module that is not a voice', () => {
		const empty = blank('t', NOW);
		expect(shelvable(empty)).toBe(false);
		expect(shelvable({ ...empty, tracks: [trackOf('voice', empty, 'v')] })).toBe(false);
		expect(shelvable({ ...empty, tracks: [trackOf('drums', empty, 'd')] })).toBe(true);
	});
});
