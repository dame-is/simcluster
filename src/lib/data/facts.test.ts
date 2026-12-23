import { describe, expect, it } from 'vitest';
import { roomFacts, type Elsewhere } from './facts.ts';
import type { Db, Score } from './types.ts';

/** What Home's card says of the Arcade, whose standings also count the games made elsewhere. */
const NOW = Date.parse('2026-12-23T12:00:00Z');
const HOUR = 60 * 60_000;
const ADA = { id: 'did:plc:ada', name: 'ada' };
const BO = { id: 'did:plc:bo', name: 'bo' };

const scores: Score[] = [{ id: '1', game: 'circle', value: 90, at: NOW - 5 * HOUR, by: ADA }];
const cube = (at: number) => ({
	game: 'cube',
	better: 'lower' as const,
	scores: [{ value: 400_000, at, by: BO }]
});
const facts = (elsewhere: Elsewhere) =>
	roomFacts('arcade', { scores } as unknown as Db, ADA, NOW, elsewhere);

describe('roomFacts for the Arcade', () => {
	it('counts the boards of games made elsewhere in the standings', () => {
		const said = facts({ all: 'read', boards: [cube(NOW - HOUR), cube(NOW - 2 * HOUR)] });
		expect(said).toEqual([
			'7 games',
			'Top of the standings: bo',
			'You: 2nd of 2',
			'Last score 1 h ago'
		]);
	});

	it('names nobody as top until those boards are read', () => {
		const said = facts({ all: 'reading', boards: [] });
		expect(said).toEqual(['7 games', 'Adding up the standings…', 'Last score 5 h ago']);
	});

	it('leaves the standings out when they could not be', () => {
		expect(facts({ all: 'failed', boards: [] })).toEqual(['7 games', 'Last score 5 h ago']);
	});
});
