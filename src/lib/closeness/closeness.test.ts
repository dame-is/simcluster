import { describe, expect, it } from 'vitest';
import { closenessFrom, isOver, rowsOf, standingLine, tierOf, written } from './closeness.ts';

const ME = 'did:plc:me';

/** An answer in the shape the labeler's lexicon gives, for me. */
const answer = (mine: unknown) => ({ snapshot: '2026-12-22', accounts: { [ME]: mine } });
const read = (mine: unknown) => closenessFrom(answer(mine), ME)!;

describe('reading the labeler’s answer', () => {
	it('takes the two labels’ scores and the day, and leaves its other labels alone', () => {
		expect(
			read({ simcluster: -0.35, 'simcluster-friends': 0.12, 'simcluster-proto': 0.4, phd: 1 })
		).toEqual({ snapshot: '2026-12-22', scores: { simcluster: -0.35, simfriends: 0.12 } });
	});

	it('has no scores for an account the answer leaves out', () => {
		const none = { snapshot: '2026-12-22', scores: {} };
		expect(closenessFrom({ snapshot: '2026-12-22', accounts: {} }, ME)).toEqual(none);
		expect(
			closenessFrom({ snapshot: '2026-12-22', accounts: { 'did:plc:x': { simcluster: 1 } } }, ME)
		).toEqual(none);
		// A name every object has is not an account in it.
		expect(closenessFrom({ snapshot: '2026-12-22', accounts: {} }, 'constructor')).toEqual(none);
	});

	it('drops a score that is no number from -1 to 1', () => {
		for (const bad of ['0.5', null, NaN, Infinity, 1.01, -2, {}])
			expect(read({ simcluster: bad }).scores, String(bad)).toEqual({});
	});

	it('is null for an answer in another shape, so that it isn’t taken for having no score', () => {
		for (const bad of [
			null,
			'',
			[],
			{},
			{ snapshot: '2026-12-22' },
			{ accounts: {} },
			{ snapshot: 'today', accounts: {} },
			{ snapshot: '2026-12-22', accounts: [] },
			answer(0.4)
		])
			expect(closenessFrom(bad, ME), JSON.stringify(bad)).toBeNull();
	});
});

describe('what is said of the scores', () => {
	it('counts 0 as over the line, as the labeler does', () => {
		expect(isOver(0)).toBe(true);
		expect(isOver(-0.01)).toBe(false);
	});

	it('shows simcluster first, and alone once it is over', () => {
		const both = { simcluster: -0.35, 'simcluster-friends': 0.12 };
		expect(rowsOf(read(both)).map((row) => row.tier)).toEqual(['simcluster', 'simfriends']);
		expect(rowsOf(read({ ...both, simcluster: 0 }))).toEqual([{ tier: 'simcluster', score: 0 }]);
	});

	it.each([
		[{ simcluster: 0.2, 'simcluster-friends': -0.1 }, 'You’re in the simcluster ring.'],
		[{ simcluster: -0.35, 'simcluster-friends': 0.12 }, 'You’re in the simfriends ring.'],
		[{ 'simcluster-friends': 0.12 }, 'You’re in the simfriends ring.'],
		[{ simcluster: -0.5, 'simcluster-friends': -0.2 }, 'You’re outside both rings for now.'],
		[{ simcluster: -0.2 }, 'You’re outside the simcluster ring for now.'],
		[{}, null]
	])('says where %j stands', (mine, line) => {
		expect(standingLine(read(mine))).toBe(line);
	});

	it('writes a score with its sign, and 0 without one', () => {
		expect([0.12, -0.3, 1, 0, -0].map(written)).toEqual([
			'+0.12',
			'−0.30',
			'+1.00',
			'0.00',
			'0.00'
		]);
	});

	it('knows the label the scores give, the deeper one first', () => {
		const at = (simcluster?: number, simfriends?: number) =>
			tierOf({ snapshot: '2026-12-22', scores: { simcluster, simfriends } });
		expect(at(0, 0.9)).toBe('simcluster');
		expect(at(-0.01, 0)).toBe('simfriends');
		expect(at(undefined, 0.2)).toBe('simfriends');
		expect(at(-0.2, -0.01)).toBeNull();
		expect(at()).toBeNull();
	});
});
