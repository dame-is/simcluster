import { describe, expect, it } from 'vitest';
import {
	CORE_GLUE,
	countWords,
	FRAGMENTS,
	kitFromDay,
	kitFromPosts,
	seeded,
	tokenize,
	usableWords
} from './words.ts';

const POST = {
	uri: 'at://did:plc:ada/app.bsky.feed.post/3kday',
	text: 'The moss on the north side of every stone is quietly keeping time, moss after moss after moss.'
};

describe('tokenize', () => {
	it('drops links, handles and hashtags whole, and folds contractions', () => {
		expect(
			tokenize("Don't read @ada.bsky.social's #longread at https://example.com/x or example.com")
		).toEqual(['dont', 'read', 'at', 'or']);
	});

	it('brings what is left down to runs of letters', () => {
		expect(tokenize('half-past 3:30, já')).toEqual(['half', 'past', 'j']);
	});
});

describe('usableWords', () => {
	it('keeps two to fourteen letters, and no word of one letter over and over', () => {
		expect(usableWords('I saw a zzz and a supercalifragilistic owl')).toEqual([
			'saw',
			'and',
			'owl'
		]);
		expect(countWords(POST.text)).toBe(usableWords(POST.text).length);
	});
});

describe('kitFromDay', () => {
	const day = '2026-12-21';

	it('deals everyone the same tiles in the same heap on the same day', () => {
		expect(kitFromDay(POST, day)).toEqual(kitFromDay(POST, day));
		expect(kitFromDay(POST, '2026-12-22').map((t) => t.word)).not.toEqual(
			kitFromDay(POST, day).map((t) => t.word)
		);
	});

	it('has every word the post uses, up to two of each, from the post', () => {
		const kit = kitFromDay(POST, day);
		const from = kit.filter((t) => t.sources.length);
		const words = usableWords(POST.text);
		for (const word of new Set(words)) {
			const want = Math.min(2, words.filter((w) => w === word).length);
			expect(from.filter((t) => t.word === word)).toHaveLength(want);
		}
		expect(from.every((t) => t.sources[0] === POST.uri)).toBe(true);
	});

	it('adds staples the post lacks and endings, without a staple it has', () => {
		const kit = kitFromDay(POST, day);
		const staples = kit.filter((t) => !t.sources.length && !t.fragment).map((t) => t.word);
		expect(staples).not.toContain('the');
		expect(staples.some((w) => (CORE_GLUE as readonly string[]).includes(w))).toBe(true);
		const endings = kit.filter((t) => t.fragment).map((t) => t.word);
		expect(endings.length).toBeGreaterThan(0);
		expect(endings.every((w) => (FRAGMENTS as readonly string[]).includes(w))).toBe(true);
	});

	it('gives every tile an id of its own', () => {
		const ids = kitFromDay(POST, day).map((t) => t.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('kitFromPosts', () => {
	it('holds the posts’ words to the target, and no word to more than two tiles', () => {
		const posts = Array.from({ length: 30 }, (_, i) => ({
			uri: `at://did:plc:ada/app.bsky.feed.post/${i}`,
			text: `lantern harbour ${'word'.repeat(1)}${String.fromCharCode(97 + (i % 26))}x orchard`
		}));
		const kit = kitFromPosts(posts, { target: 12, rand: seeded(1) });
		expect(kit.filter((t) => t.sources.length).length).toBeLessThanOrEqual(12);
		const counts = new Map<string, number>();
		for (const t of kit) counts.set(t.word, (counts.get(t.word) ?? 0) + 1);
		expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
		// Words used in more than one post come first.
		expect(kit.some((t) => t.word === 'lantern')).toBe(true);
	});
});
