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
	/** What to do, in a few words, for before a run. The rest is found out by playing. */
	how: string;
	/** A score, in the mode's own words. */
	show: (value: number) => string;
};

const wpm = (value: number) => `${Math.round(value)} wpm`;

/** In the order the page lists them. The first is the one it opens on. */
export const MODES: Record<TypingMode, Mode> = {
	sentences: {
		name: 'Sentences',
		seconds: 60,
		how: 'A minute of sentences from old books.',
		show: wpm
	},
	words: {
		name: 'Words',
		seconds: 30,
		how: 'Thirty seconds of common words.',
		show: wpm
	},
	passage: {
		name: 'Passage',
		seconds: null,
		how: 'A few lines from an old book, start to finish. Fix mistakes as you go.',
		show: wpm
	},
	flawless: {
		name: 'No mistakes',
		seconds: 60,
		how: 'One wrong letter ends it.',
		show: (value) => `${Math.round(value)} ${Math.round(value) === 1 ? 'word' : 'words'}`
	}
};
