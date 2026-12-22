import { describe, expect, it } from 'vitest';
import { runsOf } from '#lib/simcluster/spark.ts';
import {
	atAsked,
	atParam,
	beforeLine,
	clockText,
	HOUR,
	keyStep,
	linePath,
	midnightsIn,
	MINUTE,
	momentText,
	outageAt,
	outagesIn,
	playedOf,
	playedUntil,
	REPLAY_ROW_KINDS,
	replayKindOf,
	replayMarks,
	sampleAt,
	SPEEDS,
	startOf,
	tickText,
	trailOf,
	weekOf,
	WEEK_MS,
	windowOf,
	windowsFor,
	type FlowRow,
	type Sample
} from './replay.ts';

const T = (iso: string) => Date.parse(iso);
const NOW = T('2026-12-20T19:53:20Z');
const SPAN = weekOf(NOW);

const sample = (iso: string, active = 150): Sample => ({ at: T(iso), active, members: 536 });

const row = (
	iso: string,
	kind: string,
	actor = 'did:plc:a',
	subject = 'did:plc:b',
	id = 1
): FlowRow => ({
	id,
	at: T(iso),
	actor,
	subject,
	kind
});

describe('the kinds', () => {
	it('reads the six kinds of interaction, and never blocks', () => {
		expect(REPLAY_ROW_KINDS).toEqual(['reply', 'quote', 'mention', 'repost', 'like', 'follow']);
		expect(REPLAY_ROW_KINDS).not.toContain('block');
		expect(replayKindOf('like')).toBe('likes');
		expect(replayKindOf('block')).toBeNull();
		expect(replayKindOf('unlike')).toBeNull();
	});

	it('drops rows of other kinds and actions on oneself', () => {
		const played = playedOf(
			[
				row('2026-12-19T14:00:01Z', 'like'),
				row('2026-12-19T14:00:02Z', 'block'),
				row('2026-12-19T14:00:03Z', 'reply', 'did:plc:a', 'did:plc:a'),
				row('2026-12-19T14:00:04Z', 'follow')
			],
			100
		);
		expect(played.map((p) => [p.kind, p.id])).toEqual([
			['likes', 100],
			['follows', 101]
		]);
		expect(played[0].heard).toBe(played[0].at);
	});
});

describe('the week', () => {
	it('ends at the minute and goes back seven days', () => {
		expect(SPAN.to).toBe(T('2026-12-20T19:53:00Z'));
		expect(SPAN.to - SPAN.from).toBe(WEEK_MS);
		expect(startOf(SPAN)).toBe(T('2026-12-20T18:53:00Z'));
	});

	it('puts the playhead in the address to the minute, and reads it back inside the week', () => {
		expect(atParam(T('2026-12-19T14:05:42Z'))).toBe('2026-12-19T14:05Z');
		expect(atAsked('2026-12-19T14:05Z', SPAN)).toBe(T('2026-12-19T14:05:00Z'));
		expect(atAsked('2026-12-01T00:00Z', SPAN)).toBe(SPAN.from);
		expect(atAsked('2027-01-01T00:00Z', SPAN)).toBe(SPAN.to);
		expect(atAsked('', SPAN)).toBeNull();
		expect(atAsked('yesterday', SPAN)).toBeNull();
		expect(atAsked('2026-12-19', SPAN)).toBeNull();
	});

	it('reads the hours the trail crosses, and the next one while playing', () => {
		const at = T('2026-12-19T14:01:00Z');
		expect(windowOf(at)).toBe(T('2026-12-19T14:00:00Z'));
		expect(windowsFor(at, 2 * MINUTE, false, SPAN)).toEqual([
			T('2026-12-19T13:00:00Z'),
			T('2026-12-19T14:00:00Z')
		]);
		expect(windowsFor(T('2026-12-19T14:30:00Z'), 2 * MINUTE, true, SPAN)).toEqual([
			T('2026-12-19T14:00:00Z'),
			T('2026-12-19T15:00:00Z')
		]);
		// Nothing past the end of the week.
		expect(windowsFor(SPAN.to, 2 * MINUTE, true, SPAN)).toEqual([windowOf(SPAN.to)]);
	});

	it('shows more of the past behind the playhead the faster it plays', () => {
		expect(SPEEDS.map(trailOf)).toEqual([2 * MINUTE, 10 * MINUTE, 30 * MINUTE]);
	});

	it('marks each midnight in the week', () => {
		const days = midnightsIn(SPAN);
		expect(days).toHaveLength(7);
		expect(days[0]).toBe(T('2026-12-14T00:00:00Z'));
		expect(days[6]).toBe(T('2026-12-20T00:00:00Z'));
		expect(tickText(days[5])).toBe('Sat 19');
	});
});

describe('the activity line', () => {
	const samples = [
		sample('2026-12-19T06:30:00Z', 120),
		sample('2026-12-19T06:35:00Z', 124),
		sample('2026-12-19T06:40:00Z', 130),
		// Twenty minutes missing.
		sample('2026-12-19T07:00:00Z', 140),
		sample('2026-12-19T07:05:00Z', 145)
	];

	it('breaks where samples are missing', () => {
		expect(runsOf(samples).map((r) => r.length)).toEqual([3, 2]);
		const path = linePath(samples, SPAN, 1000, 100, 200);
		expect(path.match(/M/g)).toHaveLength(2);
		expect(path.match(/L/g)).toHaveLength(3);
	});

	it('says where the week has no line yet', () => {
		expect(beforeLine(samples, SPAN)).toEqual({ from: SPAN.from, to: T('2026-12-19T06:30:00Z') });
		expect(beforeLine([], SPAN)).toEqual(SPAN);
		expect(beforeLine([{ at: SPAN.from + MINUTE, active: 1, members: 1 }], SPAN)).toBeNull();
	});

	it('gives the count at a moment from the last sample, if it is recent', () => {
		expect(sampleAt(samples, T('2026-12-19T06:37:00Z'))?.active).toBe(124);
		expect(sampleAt(samples, T('2026-12-19T06:50:00Z'))?.active).toBe(130);
		expect(sampleAt(samples, T('2026-12-19T06:55:00Z'))).toBeNull();
		expect(sampleAt(samples, T('2026-12-19T06:00:00Z'))).toBeNull();
	});

	it('cuts outages to the week and finds the one a moment is in', () => {
		const outages = [
			{ started: T('2026-12-10T00:00:00Z'), ended: T('2026-12-14T02:00:00Z'), note: null },
			{ started: T('2026-12-18T10:00:00Z'), ended: T('2026-12-18T12:00:00Z'), note: 'away' },
			{ started: T('2026-12-01T00:00:00Z'), ended: T('2026-12-02T00:00:00Z'), note: null }
		];
		const inWeek = outagesIn(outages, SPAN);
		expect(inWeek).toHaveLength(2);
		expect(inWeek[0].started).toBe(SPAN.from);
		expect(outageAt(inWeek, T('2026-12-18T11:00:00Z'))?.note).toBe('away');
		expect(outageAt(inWeek, T('2026-12-18T12:00:00Z'))).toBeNull();
	});

	it('joins outages that touch or overlap, so no two start at the same moment', () => {
		const started = T('2026-12-16T00:00:00Z');
		const lanes = [2, 5, 3].map((h) => ({ started, ended: started + h * HOUR, note: null }));
		const next = { started: started + 5 * HOUR, ended: started + 6 * HOUR, note: 'away' };
		expect(outagesIn([...lanes, next], SPAN)).toEqual([
			{ started, ended: started + 6 * HOUR, note: 'away' }
		]);
		// Two that began before the week both start with it.
		const before = [
			{ started: SPAN.from - 9 * HOUR, ended: SPAN.from + 2 * HOUR, note: 'first' },
			{ started: SPAN.from - 5 * HOUR, ended: SPAN.from + HOUR, note: 'second' }
		];
		expect(outagesIn(before, SPAN)).toEqual([
			{ started: SPAN.from, ended: SPAN.from + 2 * HOUR, note: 'first' }
		]);
	});
});

describe('the marks', () => {
	const played = playedOf(
		[
			row('2026-12-19T14:00:00Z', 'like', 'did:plc:a', 'did:plc:b'),
			row('2026-12-19T14:01:00Z', 'reply', 'did:plc:c', 'did:plc:a'),
			row('2026-12-19T14:01:30Z', 'like', 'did:plc:c', 'did:plc:d'),
			row('2026-12-19T14:02:00Z', 'like', 'did:plc:b', 'did:plc:c'),
			row('2026-12-19T14:05:00Z', 'follow', 'did:plc:a', 'did:plc:d')
		],
		0
	);
	const at = T('2026-12-19T14:02:00Z');

	it('plays up to and including the playhead', () => {
		expect(playedUntil(played, at)).toHaveLength(4);
		expect(playedUntil(played, T('2026-12-19T13:00:00Z'))).toHaveLength(0);
	});

	it('draws the trail behind the playhead, holding for half of it and fading over the rest', () => {
		const marks = replayMarks(played, at, 2 * MINUTE, 'all', null, false);
		expect(marks.map((m) => m.kind)).toEqual(['replies', 'likes', 'likes']);
		// A minute old is half the trail: still whole.
		expect(marks.map((m) => m.strength)).toEqual([1, 1, 1]);
		// Thirty seconds later the reply is three quarters of the trail old, so half faded,
		// and the like from 14:00 has left the trail.
		const later = replayMarks(played, at + 30_000, 2 * MINUTE, 'all', null, false);
		expect(later.map((m) => m.kind)).toEqual(['replies', 'likes', 'likes']);
		expect(later.map((m) => m.strength)).toEqual([0.5, 1, 1]);
	});

	it('holds every mark whole with reduced motion', () => {
		const marks = replayMarks(played, at, 2 * MINUTE, 'all', null, true);
		expect(marks.every((m) => m.strength === 1)).toBe(true);
	});

	it('narrows to a kind and to an account', () => {
		expect(replayMarks(played, at, 2 * MINUTE, 'likes', null, false)).toHaveLength(2);
		expect(
			replayMarks(played, at, 2 * MINUTE, 'all', 'did:plc:a', false).map((m) => m.kind)
		).toEqual(['replies']);
	});

	it('draws only the latest when there are too many', () => {
		const marks = replayMarks(played, at, 2 * MINUTE, 'all', null, false, 2);
		expect(marks.map((m) => m.at)).toEqual([T('2026-12-19T14:01:30Z'), at]);
	});
});

describe('the keys and the words', () => {
	it('steps five minutes with the arrows and an hour with Page Up and Down or Shift', () => {
		expect(keyStep('ArrowRight', false)).toBe(5 * MINUTE);
		expect(keyStep('ArrowLeft', false)).toBe(-5 * MINUTE);
		expect(keyStep('ArrowLeft', true)).toBe(-HOUR);
		expect(keyStep('PageUp', false)).toBe(HOUR);
		expect(keyStep('Home', false)).toBe('start');
		expect(keyStep('End', false)).toBe('end');
		expect(keyStep('a', false)).toBeNull();
	});

	it('says a moment in UTC', () => {
		expect(momentText(T('2026-12-19T14:05:42Z'))).toBe('Sat, Dec 19, 14:05 UTC');
		expect(clockText(T('2026-12-19T04:05:09Z'), true)).toBe('04:05:09');
	});
});
