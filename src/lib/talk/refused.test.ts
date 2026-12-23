import { describe, expect, it } from 'vitest';
import { putBack, type RefusedLine } from './refused.ts';

const line = (key: string, text: string): RefusedLine => ({
	id: `did:plc:me/${key}`,
	text,
	channel: 'chat',
	parent: null
});
const one = line('3a', 'one');
const two = line('3b', 'two');

describe('putBack', () => {
	it('puts refused lines in the order they were said, ahead of what has been typed since', () => {
		expect(putBack('', [two, one]).draft).toBe('one\ntwo');
		expect(putBack('three', [one, two]).draft).toBe('one\ntwo\nthree');
		expect(putBack('  ', [one]).draft).toBe('one');
	});

	it('keeps that order when the lines come back one at a time', () => {
		const first = putBack('typed', [one]);
		expect(putBack(first.draft, [two], first.lines).draft).toBe('one\ntwo\ntyped');
		const later = putBack('typed', [two]);
		expect(putBack(later.draft, [one], later.lines).draft).toBe('one\ntwo\ntyped');
	});

	it('leaves what was put back before as it is, once it has been changed or sent', () => {
		const { lines } = putBack('', [one]);
		expect(putBack('one more', [two], lines)).toEqual({ draft: 'two\none more', lines: [two] });
		expect(putBack('', [two], lines)).toEqual({ draft: 'two', lines: [two] });
	});

	it('puts nothing back for a line that was pictures alone, which had no words', () => {
		const pictures = line('3c', '');
		expect(putBack('typed', [pictures])).toEqual({ draft: 'typed', lines: [] });
		expect(putBack('', [two, pictures, one]).draft).toBe('one\ntwo');
	});
});
