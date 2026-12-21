import type { TypingMode } from '#lib/data/types.ts';

/**
 * The arithmetic of Typing speed: words come up in a row and are typed with
 * a space after each. The score is words a minute, where a word is five
 * characters, the way typing tests count, so a run of short words is worth
 * no more than a run of long ones.
 *
 * Only what was typed right counts. A word entered wrong is worth nothing,
 * and there is no going back to it, so leaning on the keys scores less than
 * typing does. Two of the modes (modes.ts) are stricter. In Passage a word
 * can't be entered until it is right, and the run is over when the last one
 * is. In No mistakes the first wrong letter ends the run.
 *
 * A sentence is its words, each with whatever punctuation touches it. The
 * common words are here, and the sentences and passages in texts.ts.
 */

/** How many characters count as one word. */
export const WORD = 5;

/**
 * What Words gives people to type: common words, in small letters, with
 * nothing in them a phone's keyboard has to hunt for.
 */
export const WORDS: readonly string[] = (
	'the be to of and a in that have it for not on with he as you do at this but his by from ' +
	'they we say her she or an will my one all would there their what so up out if about who ' +
	'get which go me when make can like time no just him know take people into year your good ' +
	'some could them see other than then now look only come its over think also back after use ' +
	'two how our work first well way even new want because any these give day most us great ' +
	'where help through much before line right too mean old same tell follow came show form ' +
	'three small set put end does another large must big such turn here why ask went read need ' +
	'land different home move try kind hand picture again change off play spell air away animal ' +
	'house point page letter answer found study still learn should world high every near add ' +
	'food between own below country plant last school keep tree never start city earth eye ' +
	'light thought head under story saw left few while along might close something seem next ' +
	'hard open example begin life always those both paper together got group often run ' +
	'important until side feet car mile night walk white sea began grow took river four carry ' +
	'state once book hear stop without second later miss idea enough eat face watch far real ' +
	'almost let above sometimes mountain cut young talk soon list song being leave family'
).split(' ');

/**
 * `count` words to type, picked at random, with no word twice running:
 * the same word again reads as a mistake in the list. `after` is the word
 * these follow, when they are added to a run that is already going.
 */
export function makeWords(
	count: number,
	random: () => number = Math.random,
	after?: string
): string[] {
	const out: string[] = [];
	let last = after;
	for (let i = 0; i < count; i++) {
		let pick = Math.min(WORDS.length - 1, Math.floor(random() * WORDS.length));
		if (WORDS[pick] === last) pick = (pick + 1) % WORDS.length;
		last = WORDS[pick];
		out.push(last);
	}
	return out;
}

export type Run = {
	mode: TypingMode;
	/** The words to type, in order. */
	words: readonly string[];
	/** What was entered for each word so far, one for one with `words`. */
	entered: readonly string[];
	/** What is in the field: as much of the word in hand as has been typed. */
	rest: string;
	/** How many letters were typed, and how many of them were the right letter in its place. */
	strokes: number;
	hits: number;
};

export const newRun = (words: readonly string[], mode: TypingMode = 'words'): Run => ({
	mode,
	words,
	entered: [],
	rest: '',
	strokes: 0,
	hits: 0
});

/**
 * What was typed, as an ordinary keyboard would have it: a phone may turn a
 * straight quote into a curly one by itself, and may put in a space that
 * isn't the usual one. Letter for letter, so nothing changes its place.
 */
export const plain = (typed: string) =>
	typed
		.replace(/[\u2018\u2019\u02bc]/g, "'")
		.replace(/[\u201c\u201d]/g, '"')
		.replace(/\s/g, ' ');

/**
 * The run after the field changes to `value`. A space enters the word
 * before it, right or wrong, and the field starts again for the next. A
 * space with nothing before it enters nothing, so a doubled space does not
 * skip a word. In Passage, a space after a word that isn't right is one more
 * wrong key, and stays in the field to be taken back. Letters that were
 * already in the field are not counted twice, and letters taken back are not
 * taken off the count: a key pressed was pressed.
 */
export function take(run: Run, typed: string): Run {
	const value = plain(typed);
	let kept = 0;
	while (kept < run.rest.length && run.rest[kept] === value[kept]) kept++;

	const entered = [...run.entered];
	let { strokes, hits } = run;
	let rest = '';
	for (let i = 0; i < value.length; i++) {
		// Out of words: nothing more can be typed until the run is given some.
		if (entered.length >= run.words.length) break;
		const ch = value[i];
		const word = run.words[entered.length];
		if (ch === ' ' && (!rest || rest === word || run.mode !== 'passage')) {
			if (rest) entered.push(rest);
			rest = '';
			continue;
		}
		if (i >= kept) {
			strokes++;
			if (word[rest.length] === ch) hits++;
		}
		rest += ch;
	}
	return { ...run, entered, rest, strokes, hits };
}

export type Mark = 'right' | 'wrong' | 'todo';

/**
 * A word letter by letter against what has been typed of it: each letter
 * typed is right or wrong, and the rest are still to do.
 */
export function letters(word: string, typed: string): { letter: string; mark: Mark }[] {
	return [...word].map((letter, i) => ({
		letter,
		mark: i >= typed.length ? 'todo' : typed[i] === letter ? 'right' : 'wrong'
	}));
}

/** Whether what has been typed has gone wrong: a letter out of place, or more letters than the word has. */
export const astray = (word: string, typed: string) => !word.startsWith(typed);

/** A word that was typed wrong, and what was typed for it. */
export type Slip = { word: string; typed: string };

/** The words of a run that were entered wrong, in order. */
export const missed = (run: Run): Slip[] =>
	run.entered.flatMap((typed, i) =>
		typed === run.words[i] ? [] : [{ word: run.words[i], typed }]
	);

/** The first mistake in a run: a word entered wrong, or the one in hand gone wrong. Null if there is none. */
export function slip(run: Run): Slip | null {
	const [first] = missed(run);
	if (first) return first;
	const word = run.words[run.entered.length];
	return word !== undefined && astray(word, run.rest) ? { word, typed: run.rest } : null;
}

/**
 * Whether a run is over before any clock says so: a passage typed to its
 * end, which needs no space after the last word, or a mistake in No
 * mistakes.
 */
export function over(run: Run): boolean {
	if (run.mode === 'flawless') return slip(run) !== null;
	if (run.mode !== 'passage') return false;
	const left = run.words.length - run.entered.length;
	return left === 0 || (left === 1 && run.rest === run.words.at(-1));
}

export type Result = {
	/** Words a minute, at five characters a word. */
	wpm: number;
	/** The share of letters typed that were right, in percent. */
	accuracy: number;
	/** How many words were entered right, and how many wrong. */
	right: number;
	wrong: number;
};

/**
 * What a run comes to over `ms` milliseconds. Each word entered right
 * counts its letters and the space after it. So does as much of the word
 * in hand as has been typed, while it is right so far: the clock should
 * not throw away the last half of a word. For No mistakes, `ms` is its
 * whole minute however soon the run ended, so that its words a minute are
 * the words typed.
 */
export function result(run: Run, ms: number): Result {
	let chars = 0;
	let right = 0;
	run.entered.forEach((typed, i) => {
		if (typed !== run.words[i]) return;
		right++;
		chars += typed.length + 1;
	});
	const hand = run.words[run.entered.length];
	if (hand !== undefined && !astray(hand, run.rest)) chars += run.rest.length;
	return {
		wpm: ms > 0 ? chars / WORD / (ms / 60_000) : 0,
		accuracy: run.strokes ? (run.hits / run.strokes) * 100 : 0,
		right,
		wrong: run.entered.length - right
	};
}

/** A word on a speed, for under the number. */
export function verdictFor(wpm: number): string {
	if (wpm >= 140) return 'The keyboard would like a word.';
	if (wpm >= 110) return 'Flying.';
	if (wpm >= 80) return 'Fast.';
	if (wpm >= 60) return 'Quick fingers.';
	if (wpm >= 40) return 'Steady.';
	if (wpm >= 20) return 'Warming up.';
	return 'Hunting and pecking.';
}
