import { describe, expect, it } from 'vitest';
import { bests } from './board.ts';
import {
	boardsOf,
	ELSEWHERE,
	ELSEWHERE_IDS,
	finishesOf,
	onBoard,
	playersAmong,
	stopwatch
} from './elsewhere.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const ADA = 'did:plc:ada';

/** A record as the game wrote it on 23 December 2026. */
const cube = (change: Record<string, unknown> = {}) => ({
	uri: `at://${ADA}/wtf.cee.cube.score/mobile-true-1462179`,
	value: {
		$type: 'wtf.cee.cube.score',
		ending: 'true',
		timeMs: 1462179,
		createdAt: '2026-12-23T04:26:33.548Z',
		deviceType: 'mobile',
		...change
	}
});
const read = (change?: Record<string, unknown>) => finishesOf('cube', ADA, [cube(change)], NOW);

describe('stopwatch', () => {
	it('gives minutes and seconds to the hundredth', () => {
		expect(stopwatch(368_982)).toBe('6:08.98');
		expect(stopwatch(5_004)).toBe('0:05.00');
	});

	it('cuts the rest off, so a time never reads as longer than it was', () => {
		expect(stopwatch(59_999)).toBe('0:59.99');
	});

	it('says the hours past one', () => {
		expect(stopwatch(3_723_450)).toBe('1:02:03.45');
	});
});

describe('finishesOf the cube', () => {
	it('reads the time, the ending and what it was played on', () => {
		expect(read()).toEqual([
			{
				id: cube().uri,
				did: ADA,
				value: 1462179,
				board: 'mobile',
				note: 'true ending',
				at: Date.parse('2026-12-23T04:26:33.548Z')
			}
		]);
	});

	it('puts a finish on no board when the record does not say what it was played on', () => {
		for (const deviceType of ['unknown', 'toaster', 3, undefined]) {
			const [finish] = read({ deviceType });
			expect(finish.board).toBeNull();
			for (const { id } of ELSEWHERE.cube.boards) expect(onBoard([finish], id)).toEqual([]);
		}
	});

	it('leaves out a time that is not one', () => {
		for (const timeMs of [0, -5, 1.5, '368982', null, undefined, NaN, 25 * 60 * 60_000])
			expect(read({ timeMs })).toEqual([]);
	});

	it('leaves out an ending the game does not have', () => {
		for (const ending of ['secret', 'toString', 1, undefined]) expect(read({ ending })).toEqual([]);
	});

	it('leaves out another kind of record, and one with no date', () => {
		expect(read({ $type: 'net.simcluster.score' })).toEqual([]);
		expect(read({ createdAt: undefined })).toEqual([]);
		expect(finishesOf('cube', ADA, [{ uri: 'at://x', value: null }], NOW)).toEqual([]);
	});

	it('counts a date later than now as now', () => {
		expect(read({ createdAt: '2030-01-01T00:00:00Z' })[0].at).toBe(NOW);
	});

	it('ranks the quickest first, one row a player', () => {
		const by = (id: string) => ({ by: { id, name: id } });
		const rows = bests(
			[
				{ value: 900_000, at: 1, ...by('ada') },
				{ value: 400_000, at: 2, ...by('ada') },
				{ value: 500_000, at: 3, ...by('bo') }
			],
			ELSEWHERE.cube.better
		);
		expect(rows.map((row) => [row.by.id, row.value])).toEqual([
			['ada', 400_000],
			['bo', 500_000]
		]);
	});
});

describe('boardsOf the cube', () => {
	it('keeps desktop and mobile apart', () => {
		const placed = ['desktop', 'mobile', 'mobile', 'unknown'].flatMap((deviceType, i) =>
			read({ deviceType, timeMs: 1000 + i }).map((finish) => ({
				...finish,
				by: { id: ADA, name: 'ada' }
			}))
		);
		expect(
			boardsOf('cube', placed).map(({ game, better, scores }) => [
				game,
				better,
				scores.map(({ value }) => value)
			])
		).toEqual([
			['cube', 'lower', [1000]],
			['cube', 'lower', [1001, 1002]]
		]);
	});
});

describe('playersAmong', () => {
	it('is the member looking, and the other members who hold a score', () => {
		const holders = new Set(['did:plc:bo', 'did:plc:stranger', ADA]);
		const members = new Set([ADA, 'did:plc:bo', 'did:plc:cy']);
		expect(playersAmong(holders, members, ADA)).toEqual([ADA, 'did:plc:bo']);
	});

	it('has the member looking even when the relay has not heard of a score of theirs', () => {
		expect(playersAmong(new Set(), new Set([ADA]), ADA)).toEqual([ADA]);
	});
});

describe('ELSEWHERE', () => {
	it('links out over https, and names who made each game', () => {
		for (const id of ELSEWHERE_IDS) {
			expect(ELSEWHERE[id].url).toMatch(/^https:\/\//);
			expect(ELSEWHERE[id].maker).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
			expect(ELSEWHERE[id].boards.length).toBeGreaterThan(0);
		}
	});
});
