/**
 * Finding things in the overview's list by what is typed (Overview.svelte).
 * Pure, so it can be tested without a browser.
 *
 * What is typed is split into words, and something is found when every one
 * of them is in its name or begins one of the other words it answers to.
 * The start of the name counts for most, then the start of a word in it,
 * then anywhere in it, then the other words. So "ch" brings Chat before Top
 * Chicken, and "dark" finds the look that is called Dark before the one
 * described as having a dark tone. The other words are not shown, so they
 * are only found by how they begin: two letters from the middle of a word
 * nobody can see would bring up things for no reason anyone could tell.
 */

export type Entry = {
	/** What it is called: what is shown, and what is searched first. */
	label: string;
	/** Other words that find it, which are not shown. */
	words?: string;
};

/** Text as it is compared: lower case, with accents taken off. */
export const plain = (text: string): string =>
	text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** The words in what was typed. */
export const wordsOf = (query: string): string[] => plain(query).split(/\s+/).filter(Boolean);

/** How far one typed word is from some text: 0 at its start, 1 at the start of a word in it, 2 anywhere in it, null if it is not there. */
function near(text: string, word: string): number | null {
	const at = text.indexOf(word);
	if (at < 0) return null;
	if (at === 0) return 0;
	// At the start of a word: after anything that is not a letter or a figure.
	for (let i = at; i >= 0; i = text.indexOf(word, i + 1)) {
		if (!/[\p{L}\p{N}]/u.test(text[i - 1])) return 1;
	}
	return 2;
}

/**
 * How well an entry answers the typed words: lower is better, and null
 * means that one of the words is nowhere in it.
 */
export function distance(entry: Entry, words: readonly string[]): number | null {
	const label = plain(entry.label);
	const other = entry.words ? plain(entry.words) : '';
	let total = 0;
	for (const word of words) {
		const inLabel = near(label, word);
		const begins = other ? near(other, word) : null;
		const inOther = begins === null || begins > 1 ? null : begins;
		if (inLabel === null && inOther === null) return null;
		total += Math.min(inLabel ?? Infinity, inOther === null ? Infinity : inOther + 3);
	}
	return total;
}

/**
 * The entries that answer what was typed, the nearest first, and otherwise
 * in the order they were given. Nothing typed finds everything.
 */
export function find<T extends Entry>(entries: readonly T[], query: string): T[] {
	const words = wordsOf(query);
	if (!words.length) return [...entries];
	return entries
		.map((entry, i) => ({ entry, i, far: distance(entry, words) }))
		.filter((one): one is { entry: T; i: number; far: number } => one.far !== null)
		.sort((a, b) => a.far - b.far || a.i - b.i)
		.map((one) => one.entry);
}
