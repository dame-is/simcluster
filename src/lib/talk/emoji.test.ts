import { describe, expect, it } from 'vitest';
import { findEmoji, GROUPS, offered, QUICK, readGroups, wordsOf, type Group } from './emoji.ts';
import { LIST } from './emojiList.ts';
import { toEmoji } from './reactions.ts';

const all = readGroups(LIST);
const every = all.flatMap((g) => g.emoji);

/** The newest Unicode this Node knows. What came later isn't an emoji to it yet. */
const KNOWN = parseFloat(process.versions.unicode ?? '0');

describe('the list', () => {
	it('has every group, with something in each', () => {
		expect(all.map((g) => g.id)).toEqual(GROUPS.map((g) => g.id));
		for (const g of all) expect(g.emoji.length, g.name).toBeGreaterThan(50);
	});

	it('is each one emoji, written as kept, with a name, and none comes twice', () => {
		for (const e of every) {
			if (e.since <= KNOWN) expect(toEmoji(e.char), e.char).toBe(e.char);
			expect(e.since, e.char).not.toBeNaN();
			for (const name of e.names) expect(name, e.char).not.toBe('');
			for (const word of e.words) expect(wordsOf(word), e.char).toEqual([word]);
		}
		expect(new Set(every.map((e) => e.char)).size).toBe(every.length);
	});

	it('has the ones always at the top, and some of every kind', () => {
		const chars = every.map((e) => e.char);
		for (const char of [...QUICK, '🧑‍🚀', '🫠', '🪿', '1️⃣', '🇳🇿', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🏳️‍⚧️', '♾️'])
			expect(chars).toContain(char);
	});

	it('leaves skin tones out', () => {
		expect(every.filter((e) => /\p{Emoji_Modifier}/u.test(e.char))).toEqual([]);
	});
});

describe('offered', () => {
	const e = (char: string, since = 0) => ({ char, names: ['x'], words: [], since });
	const group = (...emoji: Group['emoji']): Group[] => [{ id: 'faces', name: 'Faces', emoji }];
	const chars = (groups: Group[]) => groups.flatMap((g) => g.emoji.map((one) => one.char));

	it('keeps the lot where the browser draws them all', () => {
		const known = every.filter((one) => one.since <= KNOWN).map((one) => one.char);
		expect(chars(offered(all, () => true))).toEqual(known);
	});

	it('leaves out what the browser would not take for an emoji', () => {
		expect(chars(offered(group(e('😀'), e('hm')), () => true))).toEqual(['😀']);
	});

	it('leaves out a version the font has none of, asking once for each', () => {
		const asked: string[] = [];
		const draws = (char: string) => {
			asked.push(char);
			return char !== '🫠';
		};
		const groups = group(e('😀'), e('🥲', 13), e('🥸', 13), e('🫠', 14), e('🫡', 14));
		expect(chars(offered(groups, draws))).toEqual(['😀', '🥲', '🥸']);
		expect(asked).toEqual(['🥲', '🫠']);
	});

	it('leaves out one joined out of others that the font has only the parts of', () => {
		const groups = group(e('👨‍👩‍👧'), e('👩‍💻'), e('👩'));
		expect(chars(offered(groups, (char) => char !== '👨‍👩‍👧'))).toEqual(['👩‍💻', '👩']);
	});
});

describe('findEmoji', () => {
	const find = (query: string) => findEmoji(all, query);

	it('puts the one called just that first', () => {
		expect(find('fire')[0]).toBe('🔥');
		expect(find('fire')).toContain('❤️‍🔥');
		expect(find('  HEART ')[0]).toBe('❤️');
		expect(find('grinning cat')[0]).toBe('😺');
	});

	it('finds one by what people call it', () => {
		for (const [query, emoji] of [
			['lol', '😂'],
			['tada', '🎉'],
			['coffee', '☕'],
			['shrug', '🤷'],
			['+1', '👍'],
			['nz', '🇳🇿'],
			['new zealand', '🇳🇿'],
			['zealand flag', '🇳🇿']
		])
			expect(find(query), query).toContain(emoji);
		expect(find('lol')[0]).toBe('😂');
		expect(find('coffee')[0]).toBe('☕');
	});

	it('takes British and American words, and letters with or without their accents', () => {
		for (const [one, other, emoji] of [
			['lift', 'elevator', '🛗'],
			['aubergine', 'eggplant', '🍆'],
			['football', 'soccer', '⚽'],
			['Curaçao', 'curacao', '🇨🇼']
		]) {
			expect(find(one), one).toContain(emoji);
			expect(find(other), other).toContain(emoji);
		}
	});

	it('wants every word typed to fit', () => {
		expect(find('black cat')[0]).toBe('🐈‍⬛');
		expect(find('black cat')).not.toContain('🐈');
	});

	it('finds nothing for nothing, or for what nothing is called', () => {
		for (const query of ['', '  ', '#', 'zzzz']) expect(find(query), query).toEqual([]);
	});

	it('looks inside words only past two letters, and when nothing fits better', () => {
		expect(find('ir')).not.toContain('🔥');
		expect(find('etective')).toContain('🕵️');
		// A graduation cap is for education.
		expect(find('cat')).toContain('🐈');
		expect(find('cat')).not.toContain('🎓');
		expect(find('ducat')).toContain('🎓');
	});
});
