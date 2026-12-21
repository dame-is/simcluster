import { describe, expect, it } from 'vitest';
import { dayOf } from '#lib/data/prompts.ts';
import daily from './daily.json';
import { DAILY_START, dayName, dayNumber, MIN_WORDS, postsFor, type DailyFile } from './daily.ts';

const file = daily as DailyFile;
const posts = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		uri: `at://did:plc:ada/app.bsky.feed.post/${i}`,
		crowned: '',
		words: 20
	}));

describe('the schedule', () => {
	it('starts when the room says, holds posts to the room’s minimum, and has each once', () => {
		expect(file.start).toBe(DAILY_START);
		expect(file.minWords).toBe(MIN_WORDS);
		expect(file.posts.length).toBeGreaterThan(30);
		expect(file.posts.every((p) => p.words >= MIN_WORDS)).toBe(true);
		expect(
			file.posts.every((p) => /^at:\/\/did:[a-z]+:[^/]+\/app\.bsky\.feed\.post\/[^/]+$/.test(p.uri))
		).toBe(true);
		expect(new Set(file.posts.map((p) => p.uri)).size).toBe(file.posts.length);
	});

	it('names dates and counts days the same way back', () => {
		expect(dayName(dayNumber('2026-12-21'))).toBe('2026-12-21');
		expect(dayNumber('2027-01-01') - dayNumber('2026-12-31')).toBe(1);
	});

	it('gives the first date its first post, each date the next, and goes round', () => {
		const sched = { start: '2026-12-21', posts: posts(3) };
		const start = dayNumber('2026-12-21');
		expect(postsFor(start, sched).map((p) => p.uri.at(-1))).toEqual(['0', '1', '2']);
		expect(postsFor(start + 1, sched).map((p) => p.uri.at(-1))).toEqual(['1', '2', '0']);
		expect(postsFor(start + 3, sched)[0]).toBe(sched.posts[0]);
		expect(postsFor(start - 1, sched)[0]).toBe(sched.posts[2]);
		expect(postsFor(start, { start: '2026-12-21', posts: [] })).toEqual([]);
	});

	it('reads a day as the icebreakers do, by the visitor’s own date', () => {
		const noon = new Date(2026, 11, 21, 12).getTime();
		expect(dayName(dayOf(noon))).toBe('2026-12-21');
	});
});
