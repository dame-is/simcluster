import { describe, expect, it } from 'vitest';
import {
	answer,
	POKE_REST,
	POKE_WINDOW,
	pokeLine,
	restsUntil,
	waitingPokes,
	type Poke
} from './poke.ts';

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const NOW = Date.parse('2026-12-22T12:00:00Z');
const M = 60_000;

let n = 0;
const poke = (by: string, to: string, at: number): Poke => ({ id: `${by}/k${++n}`, by, to, at });

describe('restsUntil', () => {
	it('lets someone never poked be poked now', () => {
		expect(restsUntil([], ME, ADA)).toBe(-Infinity);
		expect(restsUntil([poke(ME, BO, NOW), poke(ADA, ME, NOW)], ME, ADA)).toBe(-Infinity);
	});

	it('rests from the newest poke of that person', () => {
		const pokes = [poke(ME, ADA, NOW - 8 * M), poke(ME, ADA, NOW - 2 * M), poke(ME, BO, NOW)];
		expect(restsUntil(pokes, ME, ADA)).toBe(NOW - 2 * M + POKE_REST);
		expect(restsUntil(pokes, ME, ADA) > NOW).toBe(true);
		expect(restsUntil(pokes, ME, ADA) > NOW + 4 * M).toBe(false);
	});
});

describe('waitingPokes', () => {
	it('has one knock for each person who poked the member, oldest first', () => {
		const a = poke(ADA, ME, NOW - 2 * M);
		const b = poke(BO, ME, NOW - 3 * M);
		expect(waitingPokes([a, b], ME, NOW)).toEqual([
			{ by: BO, id: b.id, at: b.at },
			{ by: ADA, id: a.id, at: a.at }
		]);
	});

	it('leaves out pokes of other people, the member’s own, and one of themselves', () => {
		const pokes = [poke(ADA, BO, NOW), poke(ME, ADA, NOW), poke(ME, ME, NOW)];
		expect(waitingPokes(pokes, ME, NOW)).toEqual([]);
	});

	it('stops waiting once the hour is up', () => {
		const old = poke(ADA, ME, NOW - POKE_WINDOW - 1);
		const within = poke(BO, ME, NOW - POKE_WINDOW + M);
		expect(waitingPokes([old, within], ME, NOW).map((k) => k.by)).toEqual([BO]);
	});

	it('knocks once for however many pokes one person writes in five minutes', () => {
		const first = poke(ADA, ME, NOW - 4 * M);
		const flood = Array.from({ length: 50 }, (_, i) => poke(ADA, ME, NOW - 4 * M + (i + 1) * 1000));
		expect(waitingPokes([...flood, first], ME, NOW)).toEqual([
			{ by: ADA, id: first.id, at: first.at }
		]);
	});

	it('knocks again for a poke five minutes after the last that did', () => {
		const first = poke(ADA, ME, NOW - 12 * M);
		const soon = poke(ADA, ME, NOW - 9 * M);
		const again = poke(ADA, ME, NOW - 6 * M);
		const later = poke(ADA, ME, NOW - 3 * M);
		// The one at nine minutes was within five of the first, so the next knock is the one at six.
		expect(waitingPokes([first, soon, again, later], ME, NOW)).toEqual([
			{ by: ADA, id: again.id, at: again.at }
		]);
	});

	it('leaves out what was answered, and what came within five minutes of it', () => {
		const first = poke(ADA, ME, NOW - 4 * M);
		const soon = poke(ADA, ME, NOW - M);
		const other = poke(BO, ME, NOW - M);
		const answered = { [ADA]: first.at };
		expect(waitingPokes([first, soon, other], ME, NOW, answered).map((k) => k.by)).toEqual([BO]);
	});

	it('knocks again for a poke five minutes after one that was answered', () => {
		const first = poke(ADA, ME, NOW - 7 * M);
		const again = poke(ADA, ME, NOW - 7 * M + POKE_REST);
		expect(waitingPokes([first, again], ME, NOW, { [ADA]: first.at })).toEqual([
			{ by: ADA, id: again.id, at: again.at }
		]);
	});
});

describe('answer', () => {
	it('keeps the time of the newest poke from whoever was answered', () => {
		const pokes = [poke(ADA, ME, NOW - 3 * M), poke(ADA, ME, NOW - M), poke(BO, ME, NOW)];
		const answered = answer({}, pokes, ME, ADA, NOW);
		expect(answered).toEqual({ [ADA]: NOW - M });
		expect(waitingPokes(pokes, ME, NOW, answered).map((k) => k.by)).toEqual([BO]);
	});

	it('keeps what was answered before, and drops what can no longer matter', () => {
		const before = { [BO]: NOW - 2 * M, 'did:plc:cy': NOW - POKE_WINDOW - POKE_REST - 1 };
		expect(answer(before, [poke(ADA, ME, NOW)], ME, ADA, NOW)).toEqual({
			[BO]: NOW - 2 * M,
			[ADA]: NOW
		});
	});

	it('never goes back to an older poke, and adds nobody who never poked', () => {
		const before = { [ADA]: NOW - M };
		expect(answer(before, [poke(ADA, ME, NOW - 3 * M)], ME, ADA, NOW)).toEqual(before);
		expect(answer({}, [poke(ADA, BO, NOW)], ME, ADA, NOW)).toEqual({});
	});
});

describe('pokeLine', () => {
	it('says who poked, or someone', () => {
		expect(pokeLine('@ada.example')).toBe('@ada.example poked you');
		expect(pokeLine('')).toBe('Someone poked you');
	});
});
