import { describe, expect, it } from 'vitest';
import {
	chickens,
	mergeCrowns,
	missedDays,
	parseCrown,
	postLink,
	records,
	reigns,
	type Crown
} from './topChicken.ts';

const WIN = 'at://did:plc:winner/app.bsky.feed.post/3abc';
const announcement = {
	text: "🐔 New Top Chicken! @1v.lc's post got 1,707 likes. #topchicken\n\nAll-time top chicken is still cee.wtf with a score of 6186 to beat.\n\nWindow stats: 270/811 people posted; 3122 posts overall.",
	createdAt: '2026-12-19T14:05:57Z',
	facets: [{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:winner' }] }],
	embed: { $type: 'app.bsky.embed.record', record: { uri: WIN } }
};

describe('parseCrown', () => {
	it('reads the winner, likes, winning post and window', () => {
		expect(parseCrown('at://bot/app.bsky.feed.post/1', announcement)).toEqual({
			at: '2026-12-19T14:05:57.000Z',
			post: 'at://bot/app.bsky.feed.post/1',
			did: 'did:plc:winner',
			handle: '1v.lc',
			likes: 1707,
			win: WIN,
			record: false,
			posted: 270,
			pool: 811,
			posts: 3122
		});
	});

	it('marks a new all-time high', () => {
		const text = announcement.text.replace('is still cee.wtf', 'is now @1v.lc');
		expect(parseCrown('u', { ...announcement, text })?.record).toBe(true);
	});

	it('takes the winner from the quoted post when the handle was not linked', () => {
		const crown = parseCrown('u', { ...announcement, facets: [] });
		expect(crown?.did).toBe('did:plc:winner');
	});

	it('reads announcements from before the window stats', () => {
		const text =
			"🐔 New Top Chicken! @dame.is's post got 94 likes.\n\nAll-time top chicken is still @gracekind.net with a score of 226 to beat.";
		const crown = parseCrown('u', { ...announcement, text });
		expect(crown?.likes).toBe(94);
		expect(crown?.posted).toBeUndefined();
	});

	it('ignores other posts', () => {
		expect(
			parseCrown('u', { ...announcement, text: '🏆 All-time Top Chicken leaderboard:' })
		).toBeNull();
		expect(parseCrown('u', { text: 'Bawk bawk!', createdAt: '2026-12-07T19:52:27Z' })).toBeNull();
		expect(parseCrown('u', { ...announcement, facets: [], embed: undefined })).toBeNull();
	});
});

const crown = (day: string, did: string, likes: number, hour = '14'): Crown => ({
	at: `${day}T${hour}:05:00.000Z`,
	post: `at://bot/app.bsky.feed.post/${day}${hour}`,
	did,
	handle: `${did}.test`,
	likes,
	win: null,
	record: false
});

describe('the tallies', () => {
	const list = [
		crown('2026-06-01', 'a', 100),
		crown('2026-06-02', 'a', 300),
		crown('2026-06-03', 'a', 50),
		crown('2026-06-04', 'b', 900),
		crown('2026-06-06', 'b', 200),
		crown('2026-06-07', 'c', 400)
	];

	it('merges lists without counting an announcement twice', () => {
		expect(mergeCrowns(list.slice(3), list.slice(0, 4))).toEqual(list);
		expect(mergeCrowns(list, list)).toHaveLength(6);
	});

	it('counts each chicken’s crowns, most first', () => {
		const ranked = chickens(list);
		expect(ranked.map((c) => [c.did, c.crowns.length, c.best.likes])).toEqual([
			['a', 3, 300],
			['b', 2, 900],
			['c', 1, 400]
		]);
	});

	it('finds back-to-back reigns', () => {
		expect(reigns(list).map((r) => [r.did, r.crowns.length])).toEqual([['a', 3]]);
	});

	it('follows the record as it is broken', () => {
		expect(records(list).map((c) => c.likes)).toEqual([100, 300, 900]);
	});

	it('lists the days with no crown', () => {
		expect(missedDays(list)).toEqual(['2026-06-05']);
	});

	it('links a post on bsky.app', () => {
		expect(postLink(WIN)).toBe('https://bsky.app/profile/did:plc:winner/post/3abc');
		expect(postLink('at://did:plc:x/app.bsky.feed.like/1')).toBeNull();
	});
});
