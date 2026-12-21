import { describe, expect, it } from 'vitest';
import { ANISOTA_POEM, COLLECTIONS } from '#lib/atproto/config.ts';
import { idOf, isAtUri, make, toDb, type PoemDraft, type Rec } from '#lib/atproto/records.ts';
import type { PoemTile } from '#lib/data/types.ts';
import { anisotaLink, anisotaRecord, anisotaUri, rkeyOf } from './anisota.ts';

const ADA = 'did:plc:ada';
const NOW = Date.parse('2026-12-21T12:00:00.000Z');
const names = (did: string) => ({ [ADA]: 'Ada' })[did] ?? did;
const SRC = 'at://did:plc:bo/app.bsky.feed.post/3kday';

const tile = (word: string, x: number, y: number, extra: Partial<PoemTile> = {}): PoemTile => ({
	word,
	fragment: false,
	x,
	y,
	rot: 0,
	src: [SRC],
	...extra
});

const draft: PoemDraft = {
	name: '  Moss\nat noon ',
	tiles: [
		tile('time', 600, 400),
		tile('moss', 200, 200, { rot: -2 }),
		tile('keep', 400, 210),
		tile('s', 500, 205, { fragment: true, src: [] })
	],
	board: { aspect: 1600, font: 4000, bx: 150, by: 170, bw: 500, bh: 260 },
	day: '2026-12-21'
};

function rec(repo: string, write: ReturnType<typeof make.poem>): Rec {
	if (!write) throw new Error('the record did not fit its lexicon');
	return { repo, collection: write.collection, rkey: write.rkey, value: write.record };
}

describe('a poem’s record', () => {
	it('keeps its tiles in reading order, its words as text, and where they came from', () => {
		const write = make.poem(draft, NOW)!;
		expect(write.collection).toBe(COLLECTIONS.poem);
		expect(write.record).toMatchObject({
			$type: COLLECTIONS.poem,
			name: 'Moss at noon',
			text: 'moss keeps\ntime',
			sources: [SRC],
			day: '2026-12-21',
			board: draft.board,
			createdAt: new Date(NOW).toISOString()
		});
		const tiles = (write.record as unknown as { tiles: { word: string }[] }).tiles;
		expect(tiles.map((t) => t.word)).toEqual(['moss', 'keep', 's', 'time']);
		expect(tiles[2]).toEqual({ word: 's', fragment: true, x: 500, y: 205 });
	});

	it('reads back as the poem the wall shows', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const db = toDb([r], names, NOW);
		expect(db.poems).toHaveLength(1);
		const poem = db.poems[0];
		expect(poem).toMatchObject({
			id: idOf(ADA, r.rkey),
			by: { id: ADA, name: 'Ada' },
			name: 'Moss at noon',
			text: 'moss keeps\ntime',
			board: draft.board,
			sources: [SRC],
			day: '2026-12-21',
			anisota: null,
			bluesky: null
		});
		expect(poem.tiles[0]).toEqual({
			word: 'moss',
			fragment: false,
			x: 200,
			y: 200,
			rot: -2,
			src: [SRC]
		});
	});

	it('notes where the poet shared it, keeping everything else', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const poem = toDb([r], names, NOW).poems[0];
		const bluesky = `at://${ADA}/app.bsky.feed.post/3kshare`;
		const again = make.repoem(
			r.rkey,
			{ ...poem, anisota: anisotaUri(ADA, r.rkey), bluesky },
			NOW + 5000
		)!;
		expect(again.rkey).toBe(r.rkey);
		const back = toDb([{ ...r, value: again.record }], names, NOW + 6000).poems[0];
		expect(back.anisota).toBe(`at://${ADA}/${ANISOTA_POEM}/${r.rkey}`);
		expect(back.bluesky).toBe(bluesky);
		expect(back.createdAt).toBe(poem.createdAt);
		expect(back.tiles).toEqual(poem.tiles);
		// Taken off again when the post goes.
		const off = make.repoem(r.rkey, { ...back, bluesky: '' }, NOW + 7000)!;
		expect(off.record).not.toHaveProperty('bluesky');
	});

	it('lays a poem out from its tiles alone when its box runs past the field', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const value = {
			...(r.value as object),
			board: { aspect: 1000, font: 1000, bx: 900, by: 0, bw: 500, bh: 100 }
		};
		const poem = toDb([{ ...r, value }], names, NOW).poems[0];
		expect(poem.board).toBeNull();
		expect(poem.tiles).toHaveLength(4);
	});

	it('is not shown when it names its sources or copies other than by at-uri, or has no tiles', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const shown = (value: object) => toDb([{ ...r, value }], names, NOW).poems.length;
		expect(shown({ ...(r.value as object), sources: ['https://example.com'] })).toBe(0);
		expect(shown({ ...(r.value as object), anisota: 'https://anisota.net' })).toBe(0);
		expect(shown({ ...(r.value as object), tiles: [] })).toBe(0);
		expect(make.poem({ ...draft, tiles: [] }, NOW)).toBeNull();
	});

	it('takes reactions like the other things written in the rooms', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const id = idOf(ADA, r.rkey);
		const vote = make.reaction('poem', id, '🌿', NOW + 1000)!;
		const db = toDb(
			[r, { repo: 'did:plc:bo', collection: vote.collection, rkey: vote.rkey, value: vote.record }],
			names,
			NOW + 2000
		);
		expect(db.reactions.map(({ on, subject, emoji }) => ({ on, subject, emoji }))).toEqual([
			{ on: 'poem', subject: id, emoji: '🌿' }
		]);
	});
});

describe('public addresses', () => {
	it('are at:// then a DID, a collection and a key', () => {
		expect(isAtUri(SRC)).toBe(true);
		expect(isAtUri(`at://${ADA}/${ANISOTA_POEM}/3k2`)).toBe(true);
		expect(isAtUri('at://ada.bsky.social/app.bsky.feed.post/3k')).toBe(false);
		expect(isAtUri(`at://${ADA}/app.bsky.feed.post`)).toBe(false);
		expect(isAtUri('at:space/did:plc:g/net.simcluster.rooms/self')).toBe(false);
	});
});

describe('a poem’s copy on Anisota', () => {
	it('is Anisota’s own poem record, under the same key, laid out from the same board', () => {
		const r = rec(ADA, make.poem(draft, NOW));
		const poem = toDb([r], names, NOW).poems[0];
		expect(rkeyOf(poem.id)).toBe(r.rkey);
		expect(anisotaRecord(poem)).toEqual({
			$type: ANISOTA_POEM,
			name: 'Moss at noon',
			text: 'moss keeps\ntime',
			tiles: poem.tiles.map((t) => ({
				word: t.word,
				fragment: t.fragment,
				x: t.x,
				y: t.y,
				rot: t.rot,
				...(t.src.length ? { src: t.src } : {})
			})),
			board: draft.board,
			sources: [SRC],
			createdAt: poem.createdAt
		});
		expect(anisotaLink(ADA, r.rkey)).toBe(
			`https://anisota.net/profile/${ADA}/${ANISOTA_POEM}/${r.rkey}`
		);
	});
});
