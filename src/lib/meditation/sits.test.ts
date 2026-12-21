import { describe, expect, it } from 'vitest';
import {
	AFTER,
	BREATH,
	BREATH_MS,
	LEAD,
	MAX_LEAD,
	breathAt,
	clockText,
	holds,
	leftText,
	lengthText,
	phaseOf,
	sameSit,
	sitEnd,
	sitOf,
	sitsOf,
	startFor,
	type Sit
} from './sits.ts';

const T = Date.parse('2026-12-21T09:41:20Z');
const MIN = 60_000;

describe('startFor', () => {
	it('begins on the first whole minute at least LEAD away', () => {
		const start = startFor(T);
		expect(start % MIN).toBe(0);
		expect(start - T).toBeGreaterThanOrEqual(LEAD);
		expect(start - T).toBeLessThan(LEAD + MIN);
		expect(new Date(start).toISOString()).toBe('2026-12-21T09:43:00.000Z');
	});

	it('takes a whole minute that is exactly far enough', () => {
		const at = Date.parse('2026-12-21T09:41:15Z');
		expect(startFor(at)).toBe(Date.parse('2026-12-21T09:42:00Z'));
	});
});

describe('sitOf', () => {
	it('reads a sit from a presence record', () => {
		const sit = sitOf({ startsAt: '2026-12-21T09:43:00Z', minutes: 10 }, T);
		expect(sit).toEqual({ start: Date.parse('2026-12-21T09:43:00Z'), minutes: 10 });
	});

	it('leaves out one that does not fit', () => {
		expect(sitOf(undefined, T)).toBeNull();
		expect(sitOf({ startsAt: 'soon', minutes: 10 }, T)).toBeNull();
		expect(sitOf({ startsAt: '2026-12-21T09:43:00Z', minutes: 0 }, T)).toBeNull();
		expect(sitOf({ startsAt: '2026-12-21T09:43:00Z', minutes: 2.5 }, T)).toBeNull();
		expect(sitOf({ startsAt: '2026-12-21T09:43:00Z', minutes: 121 }, T)).toBeNull();
	});

	it('does not believe a start further ahead of the writing than MAX_LEAD', () => {
		const far = new Date(T + MAX_LEAD + 1000).toISOString();
		expect(sitOf({ startsAt: far, minutes: 10 }, T)).toBeNull();
		const near = new Date(T + MAX_LEAD).toISOString();
		expect(sitOf({ startsAt: near, minutes: 10 }, T)).not.toBeNull();
	});

	it('takes a sit that began before the record was written: joined late, or a later beat', () => {
		const began = new Date(T - 5 * MIN).toISOString();
		expect(sitOf({ startsAt: began, minutes: 10 }, T)).not.toBeNull();
	});
});

describe('phaseOf and holds', () => {
	const sit: Sit = { start: T, minutes: 10 };

	it('gathers, then sits, then is over', () => {
		expect(phaseOf(sit, T - 1)).toBe('gathering');
		expect(phaseOf(sit, T)).toBe('sitting');
		expect(phaseOf(sit, sitEnd(sit) - 1)).toBe('sitting');
		expect(phaseOf(sit, sitEnd(sit))).toBe('over');
	});

	it('holds someone in it until a little after it is over', () => {
		expect(holds(sit, sitEnd(sit))).toBe(true);
		expect(holds(sit, sitEnd(sit) + AFTER - 1)).toBe(true);
		expect(holds(sit, sitEnd(sit) + AFTER)).toBe(false);
	});
});

describe('sitsOf', () => {
	const a: Sit = { start: T, minutes: 10 };
	const b: Sit = { start: T + 2 * MIN, minutes: 20 };
	const people = [
		{ name: 'Ana', sit: a },
		{ name: 'Bo', sit: { ...a } },
		{ name: 'Cy', sit: b },
		{ name: 'Di', sit: null },
		{ name: 'Ed', sit: { start: T, minutes: 15 } }
	];

	it('puts the people who say the same start and length in one sit', () => {
		const sits = sitsOf(people, T - MIN);
		expect(sits.map((s) => s.people.map((p) => p.name))).toEqual([['Ana', 'Bo'], ['Ed'], ['Cy']]);
		expect(sits[0].phase).toBe('gathering');
	});

	it('leads with the one that begins first, and of two at once the fuller', () => {
		const sits = sitsOf(people, T + MIN);
		expect(sits[0].sit).toEqual(a);
		expect(sits[0].phase).toBe('sitting');
		expect(sits[2].phase).toBe('gathering');
	});

	it('leaves out a sit that is over', () => {
		const sits = sitsOf(people, sitEnd(a) + 1);
		expect(sits.map((s) => s.sit)).toEqual([{ start: T, minutes: 15 }, b]);
	});

	it('tells sits apart by length as well as start', () => {
		expect(sameSit(a, { start: T, minutes: 10 })).toBe(true);
		expect(sameSit(a, { start: T, minutes: 15 })).toBe(false);
		expect(sameSit(a, null)).toBe(false);
		expect(sameSit(null, null)).toBe(true);
	});
});

describe('breathAt', () => {
	it('breathes in, then out, by the clock', () => {
		expect(breathAt(0)).toEqual({ way: 'in', through: 0, turns: BREATH.in });
		expect(breathAt(BREATH.in / 2).way).toBe('in');
		expect(breathAt(BREATH.in)).toEqual({ way: 'out', through: 0, turns: BREATH.out });
		expect(breathAt(BREATH_MS - 1).way).toBe('out');
		expect(breathAt(BREATH_MS)).toEqual(breathAt(0));
	});

	it('is the same for everyone at the same moment', () => {
		expect(breathAt(T)).toEqual(breathAt(T + 100 * BREATH_MS));
	});
});

describe('words', () => {
	it('writes time on a clock face', () => {
		expect(clockText(0)).toBe('0:00');
		expect(clockText(-500)).toBe('0:00');
		expect(clockText(9_000)).toBe('0:09');
		expect(clockText(8_200)).toBe('0:09');
		expect(clockText(245_000)).toBe('4:05');
		expect(clockText(45 * MIN)).toBe('45:00');
	});

	it('says how long, and how long is left', () => {
		expect(lengthText(1)).toBe('1 minute');
		expect(lengthText(10)).toBe('10 minutes');
		expect(leftText(30_000)).toBe('less than a minute left');
		expect(leftText(MIN)).toBe('1 minute left');
		expect(leftText(5 * MIN + 1)).toBe('6 minutes left');
	});
});
