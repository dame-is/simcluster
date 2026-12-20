import { describe, expect, it } from 'vitest';
import {
	ALL_DAY_KINDS,
	arrowMinimum,
	choiceTotal,
	dayArrows,
	dayAsked,
	dayBeside,
	dayChoiceOf,
	dayCount,
	dayFigures,
	daysOf,
	dayStrength,
	kindsText,
	shareText,
	type DayRow
} from './networkDays.ts';

const row = (kind: string, from: string, to: string, n: number): DayRow => ({
	kind,
	from_community: from,
	to_community: to,
	n
});

const ABC = ['A', 'B', 'C'];

describe('dayChoiceOf', () => {
	it('takes a kind it knows, and anything else as all of them', () => {
		expect(dayChoiceOf('likes')).toBe('likes');
		expect(dayChoiceOf('blocks')).toBe('blocks');
		expect(dayChoiceOf('')).toBe('all');
		expect(dayChoiceOf('like')).toBe('all');
		expect(dayChoiceOf('unfollows')).toBe('all');
	});

	it('leaves blocks out of all', () => {
		expect(ALL_DAY_KINDS).not.toContain('blocks');
		expect(ALL_DAY_KINDS).toContain('likes');
	});
});

describe('daysOf', () => {
	it('keeps the days with something inside the cluster, oldest first, summed by kind', () => {
		const days = daysOf([
			{ day: '2026-12-15', kind: 'like', inside: true, n: 100 },
			{ day: '2026-12-15', kind: 'like', inside: false, n: 300 },
			{ day: '2026-12-14', kind: 'reply', inside: true, n: 4 },
			{ day: '2026-12-14', kind: 'block', inside: true, n: 2 },
			// Only kinds the layer doesn't offer, or only outside: nothing to draw.
			{ day: '2026-12-16', kind: 'unlike', inside: true, n: 9 },
			{ day: '2026-12-17', kind: 'like', inside: false, n: 50 },
			{ day: '2026-12-18', kind: 'like', inside: true, n: 0 }
		]);
		expect(days.map((d) => d.day)).toEqual(['2026-12-14', '2026-12-15']);
		expect(days[1].inside.likes).toBe(100);
		expect(days[1].outside.likes).toBe(300);
		expect(days[0].inside.replies).toBe(4);
		expect(days[0].inside.blocks).toBe(2);
	});

	it('totals a choice, with all leaving blocks out', () => {
		const [d] = daysOf([
			{ day: '2026-12-14', kind: 'reply', inside: true, n: 4 },
			{ day: '2026-12-14', kind: 'like', inside: true, n: 10 },
			{ day: '2026-12-14', kind: 'block', inside: true, n: 2 }
		]);
		expect(choiceTotal(d.inside, 'all')).toBe(14);
		expect(choiceTotal(d.inside, 'blocks')).toBe(2);
	});
});

describe('dayAsked', () => {
	const days = daysOf([
		{ day: '2026-12-14', kind: 'like', inside: true, n: 1 },
		{ day: '2026-12-15', kind: 'like', inside: true, n: 1 }
	]);

	it('finds the day named, or falls back to the latest', () => {
		expect(dayAsked(days, '2026-12-14')?.day).toBe('2026-12-14');
		expect(dayAsked(days, '')?.day).toBe('2026-12-15');
		expect(dayAsked(days, '2026-11-01')?.day).toBe('2026-12-15');
		expect(dayAsked([], '2026-12-14')).toBeNull();
	});
});

describe('dayBeside', () => {
	const days = daysOf(
		['2026-12-14', '2026-12-15', '2026-12-17'].map((day) => ({
			day,
			kind: 'like',
			inside: true,
			n: 1
		}))
	);

	it('gives the days with counts either side, skipping days without', () => {
		expect(dayBeside(days, '2026-12-15')).toEqual({ before: '2026-12-14', after: '2026-12-17' });
		expect(dayBeside(days, '2026-12-17')).toEqual({ before: '2026-12-15', after: null });
		expect(dayBeside(days, '2026-12-14')).toEqual({ before: null, after: '2026-12-15' });
	});

	it('gives neither for a day without counts', () => {
		expect(dayBeside(days, '2026-12-16')).toEqual({ before: null, after: null });
		expect(dayBeside([], '2026-12-16')).toEqual({ before: null, after: null });
	});
});

describe('dayFigures', () => {
	const rows = [
		row('like', 'A', 'A', 600),
		row('like', 'A', 'B', 200),
		row('like', 'B', 'A', 100),
		row('like', 'C', 'B', 50),
		row('like', '?', 'A', 50),
		row('reply', 'A', 'A', 8),
		row('reply', 'B', 'C', 2),
		row('block', 'A', 'C', 6),
		row('block', 'C', 'A', 1),
		// Not between two of the cluster's accounts, or not a kind offered: left out.
		row('like', 'A', 'outside', 5000),
		row('unlike', 'A', 'B', 7),
		row('listitem', 'A', 'B', 7)
	];

	it('counts one kind between the communities, and what the map cannot place', () => {
		const f = dayFigures(rows, ABC, 'likes');
		expect(f.total).toBe(1000);
		expect(f.inside).toBe(600);
		expect(f.between).toBe(350);
		expect(f.unplaced).toBe(50);
		expect(f.unplacedGroups).toEqual(['?']);
		const ab = f.flows.find((x) => x.from === 0 && x.to === 1)!;
		expect(ab.n).toBe(200);
		expect(ab.share).toBeCloseTo(0.2);
		expect(f.given).toEqual([200, 100, 50]);
		expect(f.got).toEqual([100, 250, 0]);
		// Every kind's count for the day, whatever is chosen.
		expect(f.byKind.likes).toBe(1000);
		expect(f.byKind.replies).toBe(10);
		expect(f.byKind.blocks).toBe(7);
	});

	it('puts the largest share first', () => {
		const f = dayFigures(rows, ABC, 'likes');
		expect(f.flows.map((x) => `${ABC[x.from]}${ABC[x.to]}`)).toEqual(['AA', 'AB', 'BA', 'CB']);
	});

	it('weighs every kind the same with all of them, and leaves blocks out', () => {
		const f = dayFigures(rows, ABC, 'all');
		expect(f.total).toBe(1010);
		const bc = f.flows.find((x) => x.from === 1 && x.to === 2)!;
		// 2 of the day's 10 replies is a fifth of the replies, averaged over the two kinds there were.
		expect(bc.n).toBe(2);
		expect(bc.share).toBeCloseTo((0 + 0.2) / 2);
		const ab = f.flows.find((x) => x.from === 0 && x.to === 1)!;
		expect(ab.share).toBeCloseTo((0.2 + 0) / 2);
		expect(f.flows.some((x) => x.from === 0 && x.to === 2)).toBe(false);
		// A pair's kinds are the kinds counted: blocks are never among them.
		expect(f.flows.every((x) => !('blocks' in x.kinds))).toBe(true);
		expect(f.flows.find((x) => x.from === 0 && x.to === 0)!.kinds).toEqual({
			likes: 600,
			replies: 8
		});
		// The shares of every pair, and of what can't be placed, come to the whole.
		const placed = f.flows.reduce((sum, x) => sum + x.share, 0);
		expect(placed + 50 / 1000 / 2).toBeCloseTo(1);
	});

	it('counts blocks on their own', () => {
		const f = dayFigures(rows, ABC, 'blocks');
		expect(f.total).toBe(7);
		expect(f.flows.map((x) => [x.from, x.to, x.n])).toEqual([
			[0, 2, 6],
			[2, 0, 1]
		]);
	});

	it('treats a community the map does not draw as one it cannot place', () => {
		const f = dayFigures([row('like', 'A', 'D', 3), row('like', 'A', 'B', 1)], ABC, 'likes');
		expect(f.unplaced).toBe(3);
		expect(f.unplacedGroups).toEqual(['D']);
		expect(f.flows).toHaveLength(1);
	});

	it('gives nothing a share on a day without the kind', () => {
		const f = dayFigures([row('like', 'A', 'B', 3)], ABC, 'quotes');
		expect(f.total).toBe(0);
		expect(f.flows).toEqual([]);
	});
});

describe('dayArrows', () => {
	it('draws pairs of different communities, and blocks only from a few', () => {
		const rows = [
			row('like', 'A', 'A', 10),
			row('like', 'A', 'B', 1),
			row('block', 'A', 'B', 5),
			row('block', 'B', 'C', 4)
		];
		expect(dayArrows(dayFigures(rows, ABC, 'likes')).map((f) => [f.from, f.to])).toEqual([[0, 1]]);
		expect(arrowMinimum('blocks')).toBe(5);
		expect(dayArrows(dayFigures(rows, ABC, 'blocks')).map((f) => [f.from, f.to])).toEqual([[0, 1]]);
	});
});

describe('words', () => {
	it('counts', () => {
		expect(dayCount('likes', 1204)).toBe('1,204 likes');
		expect(dayCount('replies', 1)).toBe('1 reply');
		expect(dayCount('all', 2)).toBe('2 interactions');
		expect(kindsText({ likes: 840, replies: 120, quotes: 0, follows: 3 })).toBe(
			'840 likes, 120 replies, 3 follows'
		);
	});

	it('shares', () => {
		expect(shareText(0.2)).toBe('20%');
		expect(shareText(0.062)).toBe('6.2%');
		expect(shareText(0.0004)).toBe('under 0.1%');
		expect(shareText(0)).toBe('0.0%');
	});

	it('widths', () => {
		expect(dayStrength(0)).toBe(0);
		expect(dayStrength(0.3)).toBe(1);
		expect(dayStrength(0.9)).toBe(1);
		expect(dayStrength(0.075)).toBeCloseTo(0.5);
	});
});
