import { describe, expect, it } from 'vitest';
import { PASSAGES, pickPassage, pickSentences, SENTENCES, SITE, SOURCES } from './texts.ts';

const ALL = [...SENTENCES, ...PASSAGES.map((passage) => passage.text)];

describe('what there is to type', () => {
	it('can all be typed on an ordinary keyboard, with one space between words', () => {
		for (const text of ALL) {
			expect(text, text).toMatch(/^[A-Z][A-Za-z ,.;:?!'-]*[.?!]$/);
			expect(text, text).not.toMatch(/ {2}|--/);
		}
	});

	it('has no word too long for the field', () => {
		const longest = Math.max(...ALL.flatMap((text) => text.split(' ').map((w) => w.length)));
		expect(longest).toBeLessThanOrEqual(20);
	});

	it('has nothing twice, and enough that a run seldom sees the last one again', () => {
		expect(new Set(ALL).size).toBe(ALL.length);
		expect(SENTENCES.length).toBeGreaterThanOrEqual(100);
		expect(PASSAGES.length).toBeGreaterThanOrEqual(20);
	});

	it('has passages long enough to get going in, and short enough to finish', () => {
		for (const { text } of PASSAGES) {
			expect(text.length, text).toBeGreaterThanOrEqual(200);
			expect(text.length, text).toBeLessThanOrEqual(400);
		}
	});

	it('says who wrote each, and where it is, as its licence asks', () => {
		for (const source of SOURCES) {
			expect(source.title).not.toBe('');
			expect(source.by).not.toBe('');
			expect(new URL(source.path, SITE).href, source.title).toMatch(
				/^https:\/\/atproto\.com\/(articles|blog|guides)\/[a-z0-9-]+$/
			);
			expect(source.sentences.length + source.passages.length).toBeGreaterThan(0);
		}
		expect(new Set(SOURCES.map((source) => source.path)).size).toBe(SOURCES.length);
	});
});

describe('pickSentences', () => {
	it('gives sentences until there are enough words', () => {
		const some = pickSentences(60);
		expect(some.join(' ').split(' ').length).toBeGreaterThanOrEqual(60);
		expect(some.slice(0, -1).join(' ').split(' ').length).toBeLessThan(60);
		for (const sentence of some) expect(SENTENCES).toContain(sentence);
	});

	it('gives none twice, nor any already used', () => {
		const first = pickSentences(100, () => 0);
		const next = pickSentences(100, () => 0, first);
		expect(new Set([...first, ...next]).size).toBe(first.length + next.length);
	});

	it('starts again once they have all been used', () => {
		expect(pickSentences(5, () => 0, SENTENCES)).toEqual([SENTENCES[0]]);
	});

	it('stays in the list whatever the die says', () => {
		expect(pickSentences(1, () => 1)).toEqual([SENTENCES.at(-1)]);
	});
});

describe('pickPassage', () => {
	it('gives a passage and its source, and not the last one again', () => {
		const first = pickPassage(() => 0);
		expect(first.source.passages).toContain(first.text);
		expect(pickPassage(() => 0, first.text).text).not.toBe(first.text);
		expect(pickPassage(() => 1).text).toBe(PASSAGES.at(-1)!.text);
	});
});
