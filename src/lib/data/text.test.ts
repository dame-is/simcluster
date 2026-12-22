import { describe, expect, it, vi } from 'vitest';
import {
	bytes,
	cleanText,
	dayAhead,
	graphemes,
	ordinal,
	inkFor,
	inkColor,
	INKS,
	onInk,
	count,
	hostOf,
	initials,
	safeUrl,
	timeAgo,
	timeAhead
} from './text.ts';

describe('cleanText', () => {
	it('normalises line ends and drops runs of blank lines', () => {
		expect(cleanText('a  \r\nb\n\n\n\nc\n')).toBe('a\nb\n\nc');
	});
	it('caps the length', () => {
		expect(cleanText('abcdef', 3)).toBe('abc');
	});
});

describe('safeUrl', () => {
	it('keeps http and https links and paths on this site', () => {
		expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
		expect(safeUrl('http://example.com')).toBe('http://example.com/');
		expect(safeUrl('/arcade/circle')).toBe('/arcade/circle');
	});
	it('adds https to a bare address', () => {
		expect(safeUrl('example.com/thing')).toBe('https://example.com/thing');
	});
	it('keeps a path as it was written, only when it stays on this site', () => {
		expect(safeUrl('/polls?open=1#latest')).toBe('/polls?open=1#latest');
		expect(safeUrl('/\\polls')).toBeNull();
	});
	it('refuses anything that could run or is not a link', () => {
		expect(safeUrl('javascript:alert(1)')).toBeNull();
		expect(safeUrl('data:text/html,hi')).toBeNull();
		expect(safeUrl('//evil.example')).toBeNull();
		expect(safeUrl('notalink')).toBeNull();
		expect(safeUrl('   ')).toBeNull();
	});
});

describe('hostOf', () => {
	it('names where a link goes', () => {
		expect(hostOf('https://www.example.com/a')).toBe('example.com');
		expect(hostOf('/map')).toBe('this site');
	});
});

describe('timeAgo', () => {
	const now = Date.UTC(2026, 11, 20, 12);
	it('reads in minutes, hours and days', () => {
		expect(timeAgo(now - 10_000, now)).toBe('just now');
		expect(timeAgo(now - 5 * 60_000, now)).toBe('5 min ago');
		expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 h ago');
		expect(timeAgo(now - 26 * 3_600_000, now)).toBe('yesterday');
		expect(timeAgo(now - 4 * 86_400_000, now)).toBe('4 days ago');
	});
	it('never reads as the future', () => {
		expect(timeAgo(now + 60_000, now)).toBe('just now');
	});
});

describe('timeAhead', () => {
	const now = new Date(2026, 11, 20, 10, 0).getTime();
	const time = (at: number) =>
		new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

	it('says only the time later today', () => {
		const at = new Date(2026, 11, 20, 23, 30).getTime();
		expect(timeAhead(at, now)).toBe(time(at));
	});

	it('says tomorrow', () => {
		const at = new Date(2026, 11, 21, 9, 5).getTime();
		expect(timeAhead(at, now)).toBe(`tomorrow at ${time(at)}`);
	});

	it('names the day further on', () => {
		const at = new Date(2026, 11, 27, 10, 0).getTime();
		expect(timeAhead(at, now)).toMatch(new RegExp(`^.+ at ${time(at)}$`));
		expect(timeAhead(at, now)).not.toMatch(/^tomorrow/);
	});
});

describe('dayAhead', () => {
	const now = new Date(2026, 11, 20, 10, 0).getTime();

	it('says only the time later today, as timeAhead does', () => {
		const at = new Date(2026, 11, 20, 23, 30).getTime();
		expect(dayAhead(at, now)).toBe(timeAhead(at, now));
	});

	it('says tomorrow and leaves the time out', () => {
		expect(dayAhead(new Date(2026, 11, 21, 9, 5).getTime(), now)).toBe('tomorrow');
		expect(dayAhead(new Date(2026, 11, 21, 23, 59).getTime(), now)).toBe('tomorrow');
	});

	it('gives the date further on and leaves the time out', () => {
		const at = new Date(2026, 11, 27, 10, 0).getTime();
		const said = dayAhead(at, now);
		expect(said).toBe(
			new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
		);
		expect(said).toContain('27');
		expect(said).not.toContain('tomorrow');
		expect(said).not.toContain(timeAhead(at, now).split(' at ')[1]);
		expect(said.length).toBeLessThan(timeAhead(at, now).length);
	});
});

describe('initials', () => {
	it('takes two letters', () => {
		expect(initials('moss')).toBe('MO');
		expect(initials('quill pen')).toBe('QP');
		expect(initials('dame.is')).toBe('DI');
		expect(initials('')).toBe('?');
	});
});

describe('inkFor', () => {
	it('gives the same ink for the same id, from 1 to INKS', () => {
		expect(inkFor('abc')).toBe(inkFor('abc'));
		for (const id of ['', 'a', 'abc', 'did:plc:xyz', 'moss']) {
			expect(inkFor(id)).toBeGreaterThanOrEqual(1);
			expect(inkFor(id)).toBeLessThanOrEqual(INKS);
		}
	});

	it('names the ink and what is written on it as palette tokens', () => {
		expect(inkColor(2)).toBe('var(--data-2)');
		expect(onInk(2)).toBe('var(--on-data-2)');
	});
});

describe('count', () => {
	it('picks the singular or plural', () => {
		expect(count(1, 'thread')).toBe('1 thread');
		expect(count(3, 'thread')).toBe('3 threads');
		expect(count(2, 'reply', 'replies')).toBe('2 replies');
	});
});

describe('graphemes and bytes', () => {
	it('counts what a reader sees as one character as one', () => {
		expect(graphemes('👍🏽')).toBe(1);
		expect(graphemes('🇳🇿')).toBe(1);
		expect(graphemes('e\u0301')).toBe(1);
		expect(graphemes('👨‍👩‍👧‍👦')).toBe(1);
		expect(graphemes('👋🏽 hi')).toBe(4);
		expect(graphemes('')).toBe(0);
		expect(bytes('👨‍👩‍👧‍👦')).toBe(25);
	});

	it('counts code points in a browser without Intl.Segmenter', async () => {
		vi.stubGlobal('Intl', {});
		vi.resetModules();
		try {
			const without = await import('./text.ts');
			expect(without.graphemes('héllo 🎧')).toBe(7);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe('ordinal', () => {
	it('gives each place its ending, the teens included', () => {
		expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
			'1st',
			'2nd',
			'3rd',
			'4th',
			'10th',
			'11th',
			'12th',
			'13th',
			'21st',
			'22nd',
			'23rd',
			'101st',
			'111th'
		]);
	});
});
