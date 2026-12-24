/**
 * The emoji the pickers offer (./EmojiPicker.svelte): the few always to hand,
 * how the whole list is read, which of it this browser can show, and finding
 * one by its words. Pure, so it can be tested.
 *
 * The list itself is every emoji there is, but for skin tones, and is a file
 * of its own (./emojiList.ts, made by scripts/build-emoji.ts). It is a good
 * deal to download for something many visits never open, so ./emojiLoad.ts
 * fetches it when a picker first does. Any other emoji can still be typed or
 * pasted into a picker's box.
 */

import { toEmoji } from './reactions.ts';

/** The ones always at the top: the reactions people reach for most. */
export const QUICK = ['👍', '❤️', '😂', '🎉', '😮', '😢', '🔥', '👀'] as const;

/** The groups, in the order the picker has them. scripts/build-emoji.ts says what goes in each. */
export const GROUPS = [
	{ id: 'faces', name: 'Faces and hearts' },
	{ id: 'people', name: 'Hands and people' },
	{ id: 'nature', name: 'Animals and plants' },
	{ id: 'food', name: 'Food and drink' },
	{ id: 'travel', name: 'Travel, places and weather' },
	{ id: 'fun', name: 'Occasions, sport and games' },
	{ id: 'things', name: 'Things' },
	{ id: 'signs', name: 'Signs and symbols' },
	{ id: 'flags', name: 'Flags' }
] as const;

export type GroupId = (typeof GROUPS)[number]['id'];

/** Each group as ./emojiList.ts has it: a line for each emoji, `emoji|name;another name|words|version`. */
export type Written = Record<GroupId, string>;

export type Emoji = {
	char: string;
	/** What it is called, each name as its words with a space between: "red heart", "heart". */
	names: string[];
	/** The other words it is found by. */
	words: string[];
	/** The version of Emoji it came in, or 0 for one from before every device had it. */
	since: number;
};

export type Group = { id: GroupId; name: string; emoji: Emoji[] };

/** The words in something, as a search compares them: in small letters, with no accents and no marks. */
export const wordsOf = (text: string): string[] =>
	text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.match(/[\p{L}\p{N}]+/gu) ?? [];

/** The list, read. */
export function readGroups(written: Written): Group[] {
	return GROUPS.map(({ id, name }) => ({
		id,
		name,
		emoji: written[id]
			.trim()
			.split('\n')
			.map((line) => {
				const [char, names, words, since] = line.split('|');
				return {
					char,
					names: names.split(';').map((n) => wordsOf(n).join(' ')),
					words: words ? words.split(' ') : [],
					since: Number(since ?? 0)
				};
			})
	}));
}

/** What joins emoji into one: a heart, this and a fire are a heart on fire. */
export const JOINER = '\u200D';

/**
 * The part of the list this browser can show and would take. It leaves out:
 *
 * - what isn't an emoji to it yet (toEmoji), which would not be put on;
 * - every emoji from a version its font has none of. The first of each
 *   version speaks for the rest, since a font takes a version up whole;
 * - one joined out of others ("heart on fire" is a heart and a fire) that
 *   its font has only the parts of, and would draw side by side.
 *
 * `draws` says whether an emoji comes out as one picture (./emojiLoad.ts).
 */
export function offered(groups: readonly Group[], draws: (emoji: string) => boolean): Group[] {
	const versions = new Map<number, boolean>([[0, true]]);
	const has = ({ since, char }: Emoji): boolean => {
		let known = versions.get(since);
		if (known === undefined) versions.set(since, (known = draws(char)));
		return known;
	};
	return groups.map((group) => ({
		...group,
		emoji: group.emoji.filter(
			(e) => toEmoji(e.char) === e.char && has(e) && (!e.char.includes(JOINER) || draws(e.char))
		)
	}));
}

/**
 * The emoji that fit what was typed in a picker's box, best first: one called
 * just that ("fire" finds 🔥 before 🚒, a fire engine), then one with the word
 * in its name, then one found by the word, then those with a word that starts
 * with it. Where more than one word was typed each has to fit, and the one
 * that fits worst says where the emoji goes. Ties keep the order of the groups.
 *
 * Only when none of those fits, and past two letters, is it looked for inside
 * words: among this many, "cat" is in education and in communication too.
 */
export function findEmoji(groups: readonly Group[], query: string): string[] {
	const typed = wordsOf(query);
	if (!typed.length) return [];
	const phrase = typed.join(' ');
	const INSIDE = 5;
	const rank = (e: Emoji): number => {
		if (e.names.includes(phrase)) return 0;
		const named = e.names.flatMap((name) => name.split(' '));
		const fit = (q: string): number => {
			if (named.includes(q)) return 1;
			if (e.words.includes(q)) return 2;
			if (named.some((word) => word.startsWith(q))) return 3;
			if (e.words.some((word) => word.startsWith(q))) return 4;
			const inside = q.length > 2 && [...named, ...e.words].some((word) => word.includes(q));
			return inside ? INSIDE : Infinity;
		};
		return Math.max(...typed.map(fit));
	};
	const found = groups
		.flatMap((g) => g.emoji)
		.map((e) => ({ char: e.char, rank: rank(e) }))
		.filter((e) => e.rank < Infinity)
		.sort((a, b) => a.rank - b.rank);
	const better = found.filter((e) => e.rank < INSIDE);
	return (better.length ? better : found).map((e) => e.char);
}
