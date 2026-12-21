import { describe, expect, it } from 'vitest';
import { roomFacts } from './facts.ts';
import type { Db } from './types.ts';

const db = { v: 1 } as unknown as Db;
const NOW = Date.parse('2026-12-21T09:41:20Z');
const MIN = 60_000;

describe('the meditation room’s facts', () => {
	it('says what the room is for when nobody is sitting', () => {
		expect(roomFacts('meditation', db, null, NOW, [{ sit: null }])).toEqual([
			'Sit together, with a bell at the start and the end',
			'Begin a sit, or join one'
		]);
	});

	it('says when a sit begins, and how many are in it', () => {
		const sit = { start: NOW + MIN, minutes: 10 };
		const [when, who] = roomFacts('meditation', db, null, NOW, [{ sit }, { sit }, { sit: null }]);
		expect(when).toMatch(/^A 10-minute sit begins at /);
		expect(who).toBe('2 sitting');
	});

	it('says how long a sit under way has left', () => {
		const sit = { start: NOW - 4 * MIN, minutes: 10 };
		expect(roomFacts('meditation', db, null, NOW, [{ sit }])).toEqual([
			'A sit is under way, 6 minutes left',
			'1 sitting'
		]);
	});
});
