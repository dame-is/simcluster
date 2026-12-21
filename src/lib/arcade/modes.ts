import type { TypingMode } from '#lib/data/types.ts';

/**
 * The ways to play Typing speed: what each is called, how long it lasts,
 * and what it says about itself on the game's page
 * (src/routes/arcade/typing). typing.ts does the arithmetic, and texts.ts
 * has the sentences and passages.
 *
 * Every mode's score is words a minute at heart, five characters to a word.
 * No mistakes counts the words typed before the first wrong letter, in a
 * minute at most, so its number is never more than the same typing would
 * score in Sentences. That is what lets the Arcade's front page and its
 * standings take a player's best from any of them (board.ts).
 */
export type Mode = {
	name: string;
	/** How long a run lasts, in seconds. Null for one that lasts until all of it is typed. */
	seconds: number | null;
	/** What to do, for before a run. */
	how: string;
	/** How it is scored, for under the pad. */
	rule: string;
	/** A score, in the mode's own words. */
	show: (value: number) => string;
};

const wpm = (value: number) => `${Math.round(value)} wpm`;

/** In the order the page lists them. The first is the one it opens on. */
export const MODES: Record<TypingMode, Mode> = {
	sentences: {
		name: 'Sentences',
		seconds: 60,
		how: 'A minute of sentences from old books, with their capitals and commas.',
		rule: 'A space enters a word, and a word entered wrong counts for nothing: there is no going back to it. Your score is words a minute, counting five characters as a word.',
		show: wpm
	},
	words: {
		name: 'Words',
		seconds: 30,
		how: 'Thirty seconds of common words, all in small letters. The easiest one on a phone.',
		rule: 'A space enters a word, and a word entered wrong counts for nothing: there is no going back to it. Your score is words a minute, counting five characters as a word.',
		show: wpm
	},
	passage: {
		name: 'Passage',
		seconds: null,
		how: 'A few lines from an old book, typed to the end as fast as you can. Put a mistake right before you go on to the next word.',
		rule: 'A space only enters a word that is right. Your score is words a minute over the whole passage, counting five characters as a word, so mistakes cost the time it takes to mend them.',
		show: wpm
	},
	flawless: {
		name: 'No mistakes',
		seconds: 60,
		how: 'Sentences again, for a minute at most, but the first wrong letter ends it.',
		rule: 'Your score is how many words you type before the first mistake or the end of the minute, counting five characters as a word. The word you slip on doesn’t count.',
		show: (value) => `${Math.round(value)} ${Math.round(value) === 1 ? 'word' : 'words'}`
	}
};
