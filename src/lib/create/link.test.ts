import { describe, expect, it } from 'vitest';
import { MOST_PACKED, packed, tapeHref, tapeIn, unpacked } from './link.ts';
import { rolled } from './patterns.ts';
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

const ids = () => {
	let n = 0;
	return () => `n${n++}`;
};

/** A tape without what a link does not carry: its ids, its dates and its voice. */
const music = (tape: Tape) => ({
	...tape,
	id: '',
	made: 0,
	changed: 0,
	tracks: tape.tracks.filter((t) => t.kind !== 'voice').map((t) => ({ ...t, id: '' }))
});

describe('a tape in a link', () => {
	it('comes out as it went in, but for its voice', async () => {
		const tape = { ...full(), from: 'First light' };
		const text = await packed(tape);
		const back = await unpacked(text, NOW, ids());
		expect(back).not.toBeNull();
		expect(music(back!)).toEqual(music(tape));
		expect(back!.tracks.some((t) => t.kind === 'voice')).toBe(false);
	});

	it('is a tape of the browser that opened it: new ids and today’s date', async () => {
		const back = (await unpacked(await packed(full()), NOW, ids()))!;
		expect(back.id).toBe('n0');
		expect(back.tracks.map((t) => t.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6']);
		expect(back.made).toBe(NOW);
	});

	it('is made only of letters an address can hold, and is short enough to send', async () => {
		const text = await packed(full(4));
		expect(text).toMatch(/^[zj][\w-]+$/);
		expect(text.length).toBeLessThan(2500);
		expect(tapeIn(new URL(tapeHref(text), 'https://simcluster.net').search)).toBe(text);
	});

	it('keeps mutes, levels and a theremin’s settings', async () => {
		const tape = full();
		const changed = {
			...tape,
			tracks: tape.tracks.map((t) =>
				t.kind === 'theremin'
					? {
							...t,
							snap: false,
							range: 2 as const,
							tone: 'reed' as const,
							vib: 80,
							mute: true,
							pan: -40
						}
					: t
			)
		};
		const back = (await unpacked(await packed(changed), NOW, ids()))!;
		expect(back.tracks.find((t) => t.kind === 'theremin')).toMatchObject({
			snap: false,
			range: 2,
			tone: 'reed',
			vib: 80,
			mute: true,
			pan: -40
		});
	});

	it('carries an empty tape too', async () => {
		const back = (await unpacked(await packed(blank('a', NOW, 'Nothing yet')), NOW, ids()))!;
		expect(back.name).toBe('Nothing yet');
		expect(back.tracks).toEqual([]);
	});
});

describe('a link that is not a tape', () => {
	it('is nothing', async () => {
		for (const text of [
			'',
			'z',
			'x1234',
			'z!!!!',
			'jAAAA',
			'zAAAA',
			`z${'A'.repeat(MOST_PACKED)}`
		]) {
			expect(await unpacked(text, NOW, ids()), text.slice(0, 12)).toBeNull();
		}
	});

	it('is nothing when it holds something else that can be read', async () => {
		const letters = (value: unknown) => `j${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;
		expect(await unpacked(letters([1, 2, 3]), NOW, ids())).toBeNull();
		expect(await unpacked(letters({ n: 'No tracks' }), NOW, ids())).toBeNull();
		expect(await unpacked(letters('tape'), NOW, ids())).toBeNull();
	});

	it('is read with care where it is nearly one', async () => {
		const letters = (value: unknown) => `j${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;
		const back = await unpacked(
			letters({
				n: 'Odd one',
				s: [9999, 'fast', 2],
				t: [{ k: 0, n: 'Drums', i: 9, m: [500], o: [0, 0, 4, 80, 4, 99, 4, 80, 1] }, { k: 44 }, 7]
			}),
			NOW,
			ids()
		);
		expect(back).toMatchObject({ name: 'Odd one', bpm: 180, swing: 2, scale: 'soft', bars: 2 });
		expect(back!.tracks.length).toBe(1);
		expect(back!.tracks[0]).toMatchObject({
			kind: 'drums',
			ink: 4,
			level: 100,
			notes: [[0, 0, 1, 0.8]]
		});
	});

	it('is not found in an address without one, or with one that is not packed text', () => {
		expect(tapeIn('')).toBeNull();
		expect(tapeIn('?thread=abc')).toBeNull();
		expect(tapeIn('?tape=<script>')).toBeNull();
		expect(tapeIn(`?tape=z${'A'.repeat(MOST_PACKED)}`)).toBeNull();
		expect(tapeIn('?tape=zAbC-_9')).toBe('zAbC-_9');
	});
});
