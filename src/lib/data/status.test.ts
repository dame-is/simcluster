import { describe, expect, it } from 'vitest';
import {
	fits,
	graphemes,
	liveAt,
	sameStatus,
	STATUS_MAX,
	STATUS_SPANS,
	statusLine,
	statusOf,
	statusRecord,
	statusText,
	untilOf
} from './status.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const span = (id: string) => STATUS_SPANS.find((s) => s.id === id)!;

describe('statusOf', () => {
	it('reads an emoji, words and a time', () => {
		expect(
			statusOf({ emoji: '🎧', text: 'Listening to records', until: '2026-12-20T13:00:00.000Z' })
		).toEqual({ emoji: '🎧', text: 'Listening to records', until: NOW + 60 * 60_000 });
	});

	it('reads one without words, or without a time', () => {
		expect(statusOf({ emoji: '🌴' })).toEqual({ emoji: '🌴', text: '', until: null });
		expect(statusOf({ emoji: '🌴', text: '   ' })).toEqual({ emoji: '🌴', text: '', until: null });
	});

	it('puts the words on one line', () => {
		expect(statusOf({ emoji: '🍵', text: '  tea\n\nbreak\t ' })?.text).toBe('tea break');
	});

	it('makes the emoji fully qualified', () => {
		expect(statusOf({ emoji: '\u2764', text: 'hi' })?.emoji).toBe('❤️');
	});

	it('is not one without exactly one emoji', () => {
		expect(statusOf({ text: 'no emoji' })).toBeNull();
		expect(statusOf({ emoji: 'a', text: 'a letter' })).toBeNull();
		expect(statusOf({ emoji: '🎧🎧', text: 'two' })).toBeNull();
		expect(statusOf(null)).toBeNull();
		expect(statusOf('🎧')).toBeNull();
	});

	it('is not one with words too long, or a time that is not one', () => {
		expect(statusOf({ emoji: '🎧', text: 'x'.repeat(STATUS_MAX) })).not.toBeNull();
		expect(statusOf({ emoji: '🎧', text: 'x'.repeat(STATUS_MAX + 1) })).toBeNull();
		expect(statusOf({ emoji: '🎧', text: 42 })).toBeNull();
		expect(statusOf({ emoji: '🎧', until: 'soon' })).toBeNull();
		expect(statusOf({ emoji: '🎧', until: 1 })).toBeNull();
	});
});

describe('the words', () => {
	it('counts what a reader sees as one character once', () => {
		expect(graphemes('🇫🇷👍🏽é')).toBe(3);
		expect(graphemes('')).toBe(0);
	});

	it('fits sixty characters, emoji counted once each', () => {
		expect(fits('🇫🇷'.repeat(60))).toBe(true);
		expect(fits('🇫🇷'.repeat(61))).toBe(false);
		expect(statusText(' a  b ')).toBe('a b');
	});
});

describe('statusRecord', () => {
	it('leaves out what is not there', () => {
		expect(statusRecord({ emoji: '🎧', text: '', until: null })).toEqual({ emoji: '🎧' });
		expect(statusRecord({ emoji: '🎧', text: 'out', until: NOW })).toEqual({
			emoji: '🎧',
			text: 'out',
			until: '2026-12-20T12:00:00.000Z'
		});
	});

	it('reads back as it was', () => {
		const status = { emoji: '🎧', text: 'out', until: NOW };
		expect(statusOf(statusRecord(status))).toEqual(status);
	});
});

describe('liveAt', () => {
	it('stands until its time is up, or for good without one', () => {
		const until = { emoji: '🎧', text: '', until: NOW };
		expect(liveAt(until, NOW - 1)).toBe(until);
		expect(liveAt(until, NOW)).toBeNull();
		const always = { emoji: '🎧', text: '', until: null };
		expect(liveAt(always, NOW + 1e12)).toBe(always);
		expect(liveAt(null, NOW)).toBeNull();
	});
});

describe('sameStatus and statusLine', () => {
	it('compares what it says', () => {
		expect(sameStatus(null, null)).toBe(true);
		expect(
			sameStatus({ emoji: '🎧', text: 'a', until: 1 }, { emoji: '🎧', text: 'a', until: 1 })
		).toBe(true);
		expect(
			sameStatus({ emoji: '🎧', text: 'a', until: 1 }, { emoji: '🎧', text: 'a', until: 2 })
		).toBe(false);
		expect(sameStatus({ emoji: '🎧', text: 'a', until: 1 }, null)).toBe(false);
	});

	it('says it in words', () => {
		expect(statusLine({ emoji: '🎧', text: 'Out', until: null })).toBe('🎧 Out');
		expect(statusLine({ emoji: '🎧', text: '', until: null })).toBe('🎧');
	});
});

describe('untilOf', () => {
	it('runs out after the time chosen, or never', () => {
		expect(untilOf(span('always'), NOW)).toBeNull();
		expect(untilOf(span('30m'), NOW)).toBe(NOW + 30 * 60_000);
		expect(untilOf(span('1w'), NOW)).toBe(NOW + 7 * 24 * 60 * 60_000);
	});

	it('runs out at the start of tomorrow, where the browser is', () => {
		const end = new Date(untilOf(span('today'), NOW)!);
		expect(end.getTime()).toBeGreaterThan(NOW);
		expect(end.getTime() - NOW).toBeLessThanOrEqual(24 * 60 * 60_000);
		expect([end.getHours(), end.getMinutes(), end.getSeconds()]).toEqual([0, 0, 0]);
	});
});
