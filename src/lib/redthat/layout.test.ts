import { describe, expect, it } from 'vitest';
import type { Comment, Post } from './community.ts';
import {
	bestAnswer,
	DEEP,
	floorPlan,
	floorShape,
	heatOf,
	mostVotes,
	readView,
	saysComments,
	sheetCells,
	signedWith,
	splitBar,
	talkersOf,
	tileSays,
	tintOf,
	WIDE
} from './layout.ts';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const HOUR = 3_600_000;

const tally = (up: number, down = 0) => ({ up, down, score: up - down, mine: null, mineKey: null });

function post(id: string, up: number, hoursAgo: number, down = 0): Post {
	return {
		id,
		repo: 'did:plc:someone',
		rkey: id,
		uri: `at://did:plc:someone/at.redth.forum.post/${id}`,
		cid: 'bafy',
		by: { id: 'did:plc:someone', name: 'Someone' },
		at: NOW - hoursAgo * HOUR,
		text: '',
		facets: [],
		tally: tally(up, down),
		mine: false,
		warnings: [],
		title: id,
		embed: null,
		topics: [],
		comments: 0,
		last: NOW - hoursAgo * HOUR
	};
}

function comment(id: string, by: string, hoursAgo: number, more: Partial<Comment> = {}): Comment {
	return {
		id,
		repo: by,
		rkey: id,
		uri: `at://${by}/at.redth.forum.comment/${id}`,
		cid: 'bafy',
		by: { id: by, name: by.slice(8) },
		at: NOW - hoursAgo * HOUR,
		text: `What ${id} says`,
		facets: [],
		tally: tally(1),
		mine: false,
		warnings: [],
		post: 'p',
		parent: null,
		pictures: [],
		...more
	};
}

/** The cells a row of tiles takes, for each row the plan fills from left to right. */
const widths = (plan: ReturnType<typeof floorPlan>, from: number, to: number) =>
	plan.tiles.slice(from, to).reduce((sum, tile) => sum + tile.w, 0);

describe('the view a browser kept', () => {
	it('is the floor unless it kept the ledger', () => {
		expect(readView(null)).toBe('floor');
		expect(readView('ledger')).toBe('ledger');
		expect(readView('floor')).toBe('floor');
		expect(readView('cards')).toBe('floor');
	});
});

describe('how the sheet is shared out', () => {
	it('counts the whole cells between the page’s edges, up to 28', () => {
		expect(sheetCells(1440, false)).toBe(28);
		expect(sheetCells(1168, false)).toBe(28);
		expect(sheetCells(1167, false)).toBe(27);
		expect(sheetCells(1024, false)).toBe(24);
		expect(sheetCells(390, true)).toBe(8);
		expect(sheetCells(320, true)).toBe(7);
	});

	it('stands the picked post’s card beside the floor only where both fit', () => {
		expect(floorShape(28, false)).toEqual({ cols: 18, beside: true });
		expect(floorShape(24, false)).toEqual({ cols: 14, beside: true });
		expect(floorShape(23, false)).toEqual({ cols: 23, beside: false });
		expect(floorShape(18, true)).toEqual({ cols: 18, beside: false });
		expect(floorShape(8, true)).toEqual({ cols: 8, beside: false });
	});
});

describe('the floor’s plan', () => {
	it('is the one that was drawn, at 18 columns with nine posts and the plot', () => {
		const plan = floorPlan(9, 18, true);
		expect(plan.tiles.map((tile) => [tile.w, tile.h])).toEqual([
			[10, 6],
			[8, 3],
			[8, 3],
			[7, 4],
			[6, 4],
			[5, 4],
			[5, 3],
			[5, 3],
			[5, 3]
		]);
		expect(plan.plot).toEqual({ w: 3, h: 3, tier: 'rest' });
		expect(plan.tiles.map((tile) => tile.tier)).toEqual([
			'lead',
			'second',
			'second',
			'third',
			'third',
			'third',
			'rest',
			'rest',
			'rest'
		]);
	});

	it('fills every whole row from edge to edge, at every width a wide floor can have', () => {
		for (let cols = WIDE; cols <= 28; cols++) {
			const plan = floorPlan(12, cols, true);
			expect(plan.tiles[0].w + plan.tiles[1].w, `${cols}: beside the first`).toBe(cols);
			expect(plan.tiles[1].w, `${cols}: the two beside it match`).toBe(plan.tiles[2].w);
			expect(widths(plan, 3, 6), `${cols}: the second row`).toBe(cols);
			expect(widths(plan, 6, 9), `${cols}: a row of three`).toBe(cols);
			expect(widths(plan, 9, 12) + plan.plot!.w, `${cols}: the last row, with the plot`).toBe(cols);
			expect(Math.min(...plan.tiles.map((tile) => tile.w)), `${cols}: no sliver`).toBeGreaterThan(
				2
			);
		}
	});

	it('leaves the paper bare past a last row that is short, and never runs over', () => {
		for (let cols = WIDE; cols <= 28; cols++) {
			for (const count of [7, 8, 10, 11]) {
				const plan = floorPlan(count, cols, true);
				const from = 6 + Math.floor((count - 7) / 3) * 3;
				expect(widths(plan, from, count) + plan.plot!.w).toBeLessThanOrEqual(cols);
			}
		}
		// Without the plot, three in the last row have the floor's whole width.
		expect(widths(floorPlan(9, 18), 6, 9)).toBe(18);
		expect(floorPlan(9, 18).plot).toBeNull();
	});

	it('gives the first two the floor’s width on a phone, and the rest half each', () => {
		expect(floorPlan(6, 8).tiles.map((tile) => [tile.w, tile.h])).toEqual([
			[8, 4],
			[8, 3],
			[4, 4],
			[4, 4],
			[4, 4],
			[4, 4]
		]);
		// An odd width gives the left of a pair the cell to spare; one left over has a row of its own.
		expect(floorPlan(5, 7).tiles.map((tile) => [tile.w, tile.h])).toEqual([
			[7, 4],
			[7, 3],
			[4, 4],
			[3, 4],
			[7, 3]
		]);
	});

	it('has a tile for every post and none for no posts', () => {
		expect(floorPlan(0, 18, true).tiles).toEqual([]);
		expect(floorPlan(1, 18).tiles).toEqual([{ w: 10, h: 6, tier: 'lead' }]);
		expect(floorPlan(40, 18).tiles).toHaveLength(40);
		expect(floorPlan(40, 8).tiles).toHaveLength(40);
	});
});

describe('how a tile is signed along its foot', () => {
	it('has the author’s handle beside their disc where there is room, and the disc alone where there is less', () => {
		expect(signedWith(3, false)).toBe('disc');
		expect(signedWith(4, false)).toBe('disc');
		expect(signedWith(5, false)).toBe('handle');
		expect(signedWith(10, false)).toBe('handle');
	});

	it('has less room beside the arrows, and none on the narrowest tile', () => {
		expect(signedWith(3, true)).toBe('none');
		expect(signedWith(4, true)).toBe('disc');
		expect(signedWith(5, true)).toBe('disc');
		expect(signedWith(6, true)).toBe('handle');
		expect(signedWith(9, true)).toBe('handle');
	});
});

describe('what a tile says under its title', () => {
	const shots = {
		kind: 'images' as const,
		images: [1, 2, 3].map((n) => ({ repo: 'did:plc:someone', cid: `b${n}`, alt: '', aspect: null }))
	};
	const plain = { ...post('plain', 9, 2), comments: 1 };
	const pictured = { ...post('pictured', 4, 2, 1), comments: 12, embed: shots };

	it('is the points on a narrow tile, with the comments and then the pictures as it widens', () => {
		expect(tileSays(plain, 4, false)).toBe('9 points');
		expect(tileSays(plain, 5, false)).toBe('9 points · 1 comment');
		expect(tileSays(pictured, 7, false)).toBe('3 points · 12 comments');
		expect(tileSays(plain, 8, false)).toBe('9 points · 1 comment');
	});

	it('says the comments last, where the discs of whoever is talking follow them', () => {
		expect(tileSays(pictured, 8, false)).toBe('3 points · 3 pictures · 12 comments');
		expect(tileSays(pictured, 6, true)).toBe('3 pictures · 12 comments');
	});

	it('leaves the points to the arrows where the tile has them, and says the comments', () => {
		expect(tileSays(plain, 3, true)).toBe('1 comment');
		expect(tileSays(pictured, 5, true)).toBe('12 comments');
		expect(tileSays(plain, 9, true)).toBe('1 comment');
	});

	it('says only the comments on a stub, which has no votes or pictures to show', () => {
		expect(tileSays(pictured, 9, false, true)).toBe('12 comments');
		expect(tileSays(pictured, 9, true, true)).toBe('12 comments');
	});

	it('counts the comments on every tile but a narrow one with no arrows', () => {
		expect(saysComments(4, false)).toBe(false);
		expect(saysComments(5, false)).toBe(true);
		expect(saysComments(3, true)).toBe(true);
		expect(saysComments(3, false, true)).toBe(true);
		// Where the line counts them, it says so, and where it doesn't, it doesn't.
		for (const votes of [false, true])
			for (let w = 3; w <= 12; w++)
				expect(tileSays(pictured, w, votes).includes('comments')).toBe(saysComments(w, votes));
	});
});

describe('how hot a post is', () => {
	it('places the posts by Hot, whatever order they are given in', () => {
		const old = post('old', 40, 72);
		const fresh = post('fresh', 3, 1);
		const quiet = post('quiet', 1, 200);
		const heat = heatOf([quiet, old, fresh], NOW);
		expect(heat.get('fresh')).toBe(0);
		expect(heat.get('old')).toBe(1);
		expect(heat.get('quiet')).toBe(2);
	});

	it('tints the hottest deepest, and everything past the first few the same pale', () => {
		expect(tintOf(0)).toBeGreaterThan(tintOf(1));
		expect(tintOf(7)).toBeGreaterThan(tintOf(8));
		expect(tintOf(8)).toBe(tintOf(30));
		expect(tintOf(undefined)).toBe(tintOf(30));
	});

	it('never tints a post more than twice as deep as a room’s tile on Home, which the palettes are held to', () => {
		// src/lib/palettes.test.ts holds a name and the small words on a tile at one times --tile-mix.
		for (let place = 0; place < 12; place++) {
			expect(tintOf(place)).toBeLessThanOrEqual(2);
			expect(tintOf(place)).toBeGreaterThan(0);
		}
		// Past the few deepest, a post is no deeper than a room's tile is.
		expect(tintOf(DEEP + 1)).toBeLessThanOrEqual(1);
	});
});

describe('a post’s votes as a bar', () => {
	it('fills the track for the post with the most votes, and shares it out for the rest', () => {
		expect(splitBar({ up: 36, down: 4 }, 40)).toEqual({ up: 90, down: 10 });
		expect(splitBar({ up: 9, down: 1 }, 40)).toEqual({ up: 22.5, down: 2.5 });
	});

	it('has no bar where nobody has voted', () => {
		expect(splitBar({ up: 0, down: 0 }, 0)).toEqual({ up: 0, down: 0 });
		expect(splitBar({ up: 0, down: 0 }, 12)).toEqual({ up: 0, down: 0 });
	});

	it('finds the most votes any post has, up and down together', () => {
		expect(mostVotes([post('a', 3, 1, 1), post('b', 9, 2, 4), post('c', 2, 3)])).toBe(13);
		expect(mostVotes([])).toBe(0);
	});
});

describe('who is talking', () => {
	const comments = [
		comment('one', 'did:plc:ada', 5),
		comment('two', 'did:plc:kai', 3),
		comment('three', 'did:plc:ada', 1),
		comment('four', 'did:plc:hid', 0.5, { veil: 'block' })
	];

	it('names each person once, whoever spoke last first, and nobody who is hidden', () => {
		expect(talkersOf(comments).map((who) => who.id)).toEqual(['did:plc:ada', 'did:plc:kai']);
		expect(talkersOf(undefined)).toEqual([]);
	});

	it('quotes the best-liked comment that has words the viewer can read', () => {
		const liked = comment('liked', 'did:plc:kai', 2, { tally: tally(6) });
		const hidden = comment('hidden', 'did:plc:hid', 2, { tally: tally(9), veil: 'mute' });
		const picture = comment('picture', 'did:plc:ada', 2, { tally: tally(8), text: '  ' });
		expect(bestAnswer([...comments, picture, hidden, liked])?.id).toBe('liked');
		// Among equals, the oldest.
		expect(bestAnswer(comments)?.id).toBe('one');
		expect(bestAnswer([hidden])).toBeNull();
		expect(bestAnswer(undefined)).toBeNull();
	});
});
