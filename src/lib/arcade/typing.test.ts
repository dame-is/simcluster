import { describe, expect, it } from 'vitest';
import {
	astray,
	letters,
	makeWords,
	newRun,
	result,
	missed,
	over,
	plain,
	slip,
	take,
	verdictFor,
	WORDS,
	type Run
} from './typing.ts';
import type { TypingMode } from '#lib/data/types.ts';

/** A run typed a field's worth at a time, as the field would hand it over. */
const typed = (words: string[], ...values: string[]): Run =>
	values.reduce((run, value) => take(run, value), newRun(words));

/** Every key of `text` pressed in turn, the field starting again after each space. */
function keyed(words: string[], text: string, mode?: TypingMode): Run {
	let run = newRun(words, mode);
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

describe('take, in Passage', () => {
	const words = ['The', 'quick', 'fox.'];

	it('enters a word that is right', () => {
		const run = keyed(words, 'The quick ', 'passage');
		expect(run.entered).toEqual(['The', 'quick']);
		expect(run.strokes).toBe(8);
		expect(run.hits).toBe(8);
	});

	it('keeps a wrong word in the field, and counts the space after it as a wrong key', () => {
		const run = keyed(words, 'Teh ', 'passage');
		expect(run.entered).toEqual([]);
		expect(run.rest).toBe('Teh ');
		expect(run.strokes).toBe(4);
		expect(run.hits).toBe(1);
	});

	it('goes on once the mistake is put right', () => {
		let run = keyed(words, 'Thr ', 'passage');
		for (const value of ['Thr', 'Th', 'The', 'The ', 'q']) run = take(run, value);
		expect(run.entered).toEqual(['The']);
		expect(run.rest).toBe('q');
	});

	it('does not let half a word through', () => {
		expect(keyed(words, 'The qu ', 'passage').entered).toEqual(['The']);
	});
});

describe('plain', () => {
	it('makes a phone’s curly quotes and odd spaces the ones on a keyboard, in place', () => {
		expect(plain('don\u2019t')).toBe("don't");
		expect(plain('\u201cso\u201d\u00a0')).toBe('"so" ');
		expect(plain('Who, me?')).toBe('Who, me?');
	});

	it('is how a run reads what is typed', () => {
		const run = keyed(["it's", 'on'], 'it\u2019s ');
		expect(run.entered).toEqual(["it's"]);
		expect(run.hits).toBe(4);
	});
});

describe('missed and slip', () => {
	const words = ['the', 'quick', 'fox'];

	it('names the words entered wrong, with what was typed', () => {
		expect(missed(keyed(words, 'teh quick fix '))).toEqual([
			{ word: 'the', typed: 'teh' },
			{ word: 'fox', typed: 'fix' }
		]);
		expect(missed(keyed(words, 'the qux'))).toEqual([]);
	});

	it('finds the first mistake, in a word entered or the one in hand', () => {
		expect(slip(keyed(words, 'the qui'))).toBeNull();
		expect(slip(keyed(words, 'the qux'))).toEqual({ word: 'quick', typed: 'qux' });
		expect(slip(keyed(words, 'the qu f'))).toEqual({ word: 'quick', typed: 'qu' });
		expect(slip(keyed(words, 'the quick fox '))).toBeNull();
	});
});

describe('over', () => {
	const words = ['The', 'quick', 'fox.'];

	it('ends a passage at its last letter, with no space after it', () => {
		expect(over(keyed(words, 'The quick fox', 'passage'))).toBe(false);
		expect(over(keyed(words, 'The quick fox.', 'passage'))).toBe(true);
		expect(over(keyed(words, 'The quick fox,', 'passage'))).toBe(false);
	});

	it('ends No mistakes at the first wrong letter, or a space too soon', () => {
		expect(over(keyed(words, 'The quick', 'flawless'))).toBe(false);
		expect(over(keyed(words, 'the', 'flawless'))).toBe(true);
		expect(over(keyed(words, 'The qu ', 'flawless'))).toBe(true);
	});

	it('leaves the other modes to the clock', () => {
		expect(over(keyed(words, 'nonsense all of it ', 'sentences'))).toBe(false);
		expect(over(keyed(words, 'nonsense ', 'words'))).toBe(false);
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
	/** Half a minute, in milliseconds. */
	const HALF = 30_000;

	it('counts five characters as a word, spaces and all', () => {
		// "the quick " is ten characters: two words in half a minute is four a minute.
		const run = keyed(words, 'the quick ');
		expect(result(run, HALF).wpm).toBe(4);
		expect(result(run, 60_000).wpm).toBe(2);
	});

	it('counts nothing for a word entered wrong', () => {
		const run = keyed(words, 'the quikc fox ');
		expect(result(run, HALF)).toMatchObject({ right: 2, wrong: 1 });
		// "the " and "fox " are eight characters.
		expect(result(run, HALF).wpm).toBeCloseTo((8 / 5) * 2);
	});

	it('counts the start of the word in hand while it is right so far', () => {
		expect(result(keyed(words, 'the qui'), HALF).wpm).toBeCloseTo((7 / 5) * 2);
		expect(result(keyed(words, 'the qux'), HALF).wpm).toBeCloseTo((4 / 5) * 2);
	});

	it('gives nothing for leaning on the keys', () => {
		const run = keyed(words, 'asdf jkl asdf jkl ');
		expect(result(run, HALF).wpm).toBe(0);
		expect(result(run, HALF).wrong).toBe(4);
	});

	it('gives No mistakes the words typed before the slip, over its whole minute', () => {
		// "the quick " is ten characters, two words, and the "fx" after it is nothing.
		const run = keyed(words, 'the quick fx', 'flawless');
		expect(result(run, 60_000).wpm).toBe(2);
	});

	it('works accuracy out from the letters typed', () => {
		expect(result(keyed(words, 'the quick '), HALF).accuracy).toBe(100);
		expect(result(keyed(words, 'thx '), HALF).accuracy).toBeCloseTo(66.67, 1);
		expect(result(newRun(words), HALF)).toEqual({ wpm: 0, accuracy: 0, right: 0, wrong: 0 });
	});
});

describe('verdictFor', () => {
	it('has a word for every speed', () => {
		for (const wpm of [0, 20, 40, 60, 80, 110, 140, 300]) expect(verdictFor(wpm)).not.toBe('');
	});
});
