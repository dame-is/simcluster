import { describe, expect, it } from 'vitest';
import {
	astray,
	letters,
	makeWords,
	newRun,
	result,
	SECONDS,
	take,
	verdictFor,
	WORDS,
	type Run
} from './typing.ts';

/** A run typed a field's worth at a time, as the field would hand it over. */
const typed = (words: string[], ...values: string[]): Run =>
	values.reduce((run, value) => take(run, value), newRun(words));

/** Every key of `text` pressed in turn, the field starting again after each space. */
function keyed(words: string[], text: string): Run {
	let run = newRun(words);
	for (const ch of text) run = take(run, run.rest + ch);
	return run;
}

describe('WORDS', () => {
	it('is small letters only, with no word twice', () => {
		for (const word of WORDS) expect(word).toMatch(/^[a-z]+$/);
		expect(new Set(WORDS).size).toBe(WORDS.length);
		expect(WORDS.length).toBeGreaterThan(200);
	});
});

describe('makeWords', () => {
	it('gives as many words as asked, all from the list', () => {
		const words = makeWords(60);
		expect(words).toHaveLength(60);
		for (const word of words) expect(WORDS).toContain(word);
	});

	it('never gives the same word twice running', () => {
		// A die that always lands the same way would give one word over and over.
		const words = makeWords(6, () => 0.5);
		for (let i = 1; i < words.length; i++) expect(words[i]).not.toBe(words[i - 1]);
		expect(makeWords(1, () => 0, WORDS[0])[0]).not.toBe(WORDS[0]);
	});

	it('stays in the list whatever the die says', () => {
		expect(makeWords(1, () => 1)[0]).toBe(WORDS.at(-1));
		expect(makeWords(1, () => 0)[0]).toBe(WORDS[0]);
	});
});

describe('take', () => {
	const words = ['the', 'quick', 'fox'];

	it('keeps what is typed in the field until a space enters it', () => {
		const run = keyed(words, 'the qu');
		expect(run.entered).toEqual(['the']);
		expect(run.rest).toBe('qu');
	});

	it('enters a wrong word as it was typed', () => {
		expect(keyed(words, 'teh ').entered).toEqual(['teh']);
	});

	it('does not skip a word for a space with nothing before it', () => {
		const run = keyed(words, ' the  quick ');
		expect(run.entered).toEqual(['the', 'quick']);
		expect(run.rest).toBe('');
	});

	it('takes several words at once, as a keyboard that types by the word gives them', () => {
		const run = typed(words, 'the quick f');
		expect(run.entered).toEqual(['the', 'quick']);
		expect(run.rest).toBe('f');
		expect(run.strokes).toBe(9);
		expect(run.hits).toBe(9);
	});

	it('counts each letter typed once, and whether it was the right one in its place', () => {
		const run = keyed(words, 'thx');
		expect(run.strokes).toBe(3);
		expect(run.hits).toBe(2);
	});

	it('counts a letter typed again after one is taken back, and takes nothing off', () => {
		// "thx", the x taken back, then "e".
		const run = typed(words, 't', 'th', 'thx', 'th', 'the');
		expect(run.rest).toBe('the');
		expect(run.strokes).toBe(4);
		expect(run.hits).toBe(3);
	});

	it('counts letters past the end of the word as wrong', () => {
		const run = keyed(words, 'thee');
		expect(run.strokes).toBe(4);
		expect(run.hits).toBe(3);
	});

	it('takes nothing more once the words run out', () => {
		const run = keyed(['a'], 'a b c');
		expect(run.entered).toEqual(['a']);
		expect(run.rest).toBe('');
		expect(run.strokes).toBe(1);
	});

	it('leaves the run it was given as it was', () => {
		const before = newRun(words);
		take(before, 'the ');
		expect(before.entered).toEqual([]);
	});
});

describe('letters', () => {
	it('marks each letter typed, and leaves the rest to do', () => {
		expect(letters('quick', 'qxi').map((l) => l.mark)).toEqual([
			'right',
			'wrong',
			'right',
			'todo',
			'todo'
		]);
		expect(letters('fox', '').every((l) => l.mark === 'todo')).toBe(true);
	});
});

describe('astray', () => {
	it('is so for a wrong letter or a letter too many, and not for a right start', () => {
		expect(astray('quick', '')).toBe(false);
		expect(astray('quick', 'qui')).toBe(false);
		expect(astray('quick', 'quick')).toBe(false);
		expect(astray('quick', 'qux')).toBe(true);
		expect(astray('quick', 'quickk')).toBe(true);
	});
});

describe('result', () => {
	const words = ['the', 'quick', 'fox', 'jumps'];

	it('counts five characters as a word, spaces and all', () => {
		// "the quick " is ten characters: two words in half a minute is four a minute.
		const run = keyed(words, 'the quick ');
		expect(result(run).wpm).toBe(4);
		expect(result(run, 60_000).wpm).toBe(2);
	});

	it('lasts thirty seconds unless told otherwise', () => {
		expect(SECONDS).toBe(30);
		expect(result(keyed(words, 'the '))).toEqual(result(keyed(words, 'the '), 30_000));
	});

	it('counts nothing for a word entered wrong', () => {
		const run = keyed(words, 'the quikc fox ');
		expect(result(run)).toMatchObject({ right: 2, wrong: 1 });
		// "the " and "fox " are eight characters.
		expect(result(run).wpm).toBeCloseTo((8 / 5) * 2);
	});

	it('counts the start of the word in hand while it is right so far', () => {
		expect(result(keyed(words, 'the qui')).wpm).toBeCloseTo((7 / 5) * 2);
		expect(result(keyed(words, 'the qux')).wpm).toBeCloseTo((4 / 5) * 2);
	});

	it('gives nothing for leaning on the keys', () => {
		const run = keyed(words, 'asdf jkl asdf jkl ');
		expect(result(run).wpm).toBe(0);
		expect(result(run).wrong).toBe(4);
	});

	it('works accuracy out from the letters typed', () => {
		expect(result(keyed(words, 'the quick ')).accuracy).toBe(100);
		expect(result(keyed(words, 'thx ')).accuracy).toBeCloseTo(66.67, 1);
		expect(result(newRun(words))).toEqual({ wpm: 0, accuracy: 0, right: 0, wrong: 0 });
	});
});

describe('verdictFor', () => {
	it('has a word for every speed', () => {
		for (const wpm of [0, 20, 40, 60, 80, 110, 140, 300]) expect(verdictFor(wpm)).not.toBe('');
	});
});
