import { describe, expect, it } from 'vitest';
import type { Team } from './board.ts';
import { labPlanks, type Entry } from './lab.ts';

const TEAMS: Record<string, Team> = { a1: 'A', a2: 'A', b1: 'B', c1: 'C' };
const teamOf = (did: string) => TEAMS[did] ?? null;
const window = { startsAt: 1000, endsAt: 2000 };
const entry = (by: string, at: number, votes: string[]): Entry => ({ by: { id: by }, at, votes });

describe('labPlanks', () => {
	it('counts one plank per upvote from another team', () => {
		const out = labPlanks([entry('a1', 1500, ['b1', 'c1', 'a2', 'free'])], teamOf, window);
		expect(out.planks).toEqual({ AB: 1, AC: 1, BC: 0 });
		expect(out.entries).toBe(1);
	});

	it('names the border the same way whoever made the entry', () => {
		const out = labPlanks(
			[entry('b1', 1100, ['a1']), entry('a1', 1200, ['b1']), entry('c1', 1300, ['b1'])],
			teamOf,
			window
		);
		expect(out.planks).toEqual({ AB: 2, AC: 0, BC: 1 });
	});

	it('leaves out entries outside the season and entries by free agents', () => {
		const out = labPlanks(
			[entry('a1', 999, ['b1']), entry('a1', 2000, ['b1']), entry('free', 1500, ['b1'])],
			teamOf,
			window
		);
		expect(out.planks).toEqual({ AB: 0, AC: 0, BC: 0 });
		expect(out.entries).toBe(0);
	});

	it('counts a voter once and never the maker', () => {
		const out = labPlanks([entry('a1', 1500, ['b1', 'b1', 'a1'])], teamOf, window);
		expect(out.planks.AB).toBe(1);
	});

	it('leaves out someone who opted out, as maker and as voter', () => {
		const out = labPlanks(
			[entry('a1', 1500, ['b1', 'c1']), entry('c1', 1500, ['a1'])],
			teamOf,
			window,
			new Set(['c1'])
		);
		expect(out.planks).toEqual({ AB: 1, AC: 0, BC: 0 });
	});
});
