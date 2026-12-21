import { describe, expect, it } from 'vitest';
import { GRAIN } from '#lib/atproto/config.ts';
import { albumsFrom, type Raw } from './album.ts';
import {
	addProblem,
	addWrites,
	albumProblem,
	albumWrites,
	commentProblem,
	commentRecord,
	faveRecord,
	MAX_PHOTOS
} from './draft.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const ME = 'did:plc:me';
const C = GRAIN.collections;
const CID = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';
const blob = { $type: 'blob' as const, ref: { $link: CID }, mimeType: 'image/jpeg', size: 1000 };

function keys() {
	let n = 0;
	return () => `3kkey${String(++n).padStart(3, '0')}`;
}

describe('albumWrites', () => {
	const photos = [
		{ blob, width: 4, height: 3, alt: ' a heron ' },
		{ blob, width: 3, height: 4, alt: '' }
	];

	it('writes the photos, the gallery, then an item placing each photo in order', () => {
		const { writes, rkey } = albumWrites(
			ME,
			{ title: ' Herons ', description: '', warnings: [], photos },
			NOW,
			keys()
		);
		expect(writes.map((w) => w.collection)).toEqual([C.photo, C.photo, C.gallery, C.item, C.item]);
		const [first, second, gallery, one, two] = writes as Extract<
			(typeof writes)[number],
			{ value: unknown }
		>[];
		expect(gallery.rkey).toBe(rkey);
		expect(gallery.value).toEqual({
			$type: C.gallery,
			title: 'Herons',
			createdAt: '2026-12-20T12:00:00.000Z'
		});
		expect(first.value).toMatchObject({ alt: 'a heron', aspectRatio: { width: 4, height: 3 } });
		expect(second.value).not.toHaveProperty('alt');
		expect(one.value).toMatchObject({
			gallery: `at://${ME}/${C.gallery}/${rkey}`,
			item: `at://${ME}/${C.photo}/${first.rkey}`,
			position: 0
		});
		expect(two.value).toMatchObject({ item: `at://${ME}/${C.photo}/${second.rkey}`, position: 1 });
	});

	it('puts content warnings on the gallery as self-labels', () => {
		const { writes } = albumWrites(
			ME,
			{ title: 'x', description: 'about', warnings: ['nudity'], photos },
			NOW,
			keys()
		);
		const gallery = writes.find((w) => w.collection === C.gallery);
		expect(gallery && 'value' in gallery && gallery.value).toMatchObject({
			description: 'about',
			labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'nudity' }] }
		});
	});

	it('reads back as the album it was', () => {
		const { writes } = albumWrites(
			ME,
			{ title: 'Round trip', description: '', warnings: [], photos },
			NOW,
			keys()
		);
		const recs: Raw[] = writes.flatMap((w) =>
			'value' in w
				? [{ repo: ME, collection: w.collection, rkey: w.rkey, value: w.value, cid: CID }]
				: []
		);
		const [album] = albumsFrom(recs, { viewer: ME, now: NOW });
		expect(album.title).toBe('Round trip');
		expect(album.photos.map((p) => p.alt)).toEqual(['a heron', '']);
	});
});

describe('addWrites', () => {
	const photos = [
		{ blob, width: 4, height: 3, alt: 'a heron' },
		{ blob, width: 3, height: 4, alt: ' a duck ' }
	];
	const records = (writes: ReturnType<typeof addWrites>): Raw[] =>
		writes.flatMap((w) =>
			'value' in w
				? [{ repo: ME, collection: w.collection, rkey: w.rkey, value: w.value, cid: CID }]
				: []
		);

	it('writes the photos, then items placing them from the album’s next position', () => {
		const gallery = `at://${ME}/${C.gallery}/3kalbum`;
		const writes = addWrites(ME, { uri: gallery, next: 3 }, photos, NOW, keys());
		expect(writes.map((w) => w.collection)).toEqual([C.photo, C.photo, C.item, C.item]);
		const [first, second, one, two] = writes as Extract<
			(typeof writes)[number],
			{ value: unknown }
		>[];
		expect(writes.some((w) => w.collection === C.gallery)).toBe(false);
		expect(second.value).toMatchObject({ alt: 'a duck', aspectRatio: { width: 3, height: 4 } });
		expect(one.value).toEqual({
			$type: C.item,
			gallery,
			item: `at://${ME}/${C.photo}/${first.rkey}`,
			position: 3,
			createdAt: '2026-12-20T12:00:00.000Z'
		});
		expect(two.value).toMatchObject({ item: `at://${ME}/${C.photo}/${second.rkey}`, position: 4 });
	});

	it('reads back with the new photos after the old, and moves the album’s next position on', () => {
		const made = albumWrites(
			ME,
			{ title: 'Pond', description: '', warnings: [], photos: [photos[0]] },
			NOW,
			keys()
		);
		const [before] = albumsFrom(records(made.writes), { viewer: ME, now: NOW });
		expect(before.next).toBe(1);
		let n = 0;
		const added = addWrites(ME, before, [photos[1]], NOW + 1000, () => `3kadd${++n}`);
		const [after] = albumsFrom(records([...made.writes, ...added]), { viewer: ME, now: NOW });
		expect(after.photos.map((p) => p.alt)).toEqual(['a heron', 'a duck']);
		expect(after.next).toBe(2);
	});
});

describe('addProblem', () => {
	it('asks for a photo, and keeps an album to as many as Grain takes', () => {
		expect(addProblem(3, 0)).toMatch(/at least one/);
		expect(addProblem(3, 17)).toBeNull();
		expect(addProblem(3, 18)).toMatch(/room for 17 more/);
		expect(addProblem(MAX_PHOTOS, 1)).toMatch(/as many as an album can/);
	});
});

describe('albumProblem', () => {
	it('asks for a title and at least one photo, and no more than Grain takes', () => {
		expect(albumProblem({ title: ' ', description: '', photos: 1 })).toMatch(/title/);
		expect(albumProblem({ title: 'é'.repeat(51), description: '', photos: 1 })).toMatch(/long/);
		expect(albumProblem({ title: 'ok', description: '', photos: 0 })).toMatch(/one photo/);
		expect(albumProblem({ title: 'ok', description: '', photos: MAX_PHOTOS + 1 })).toMatch(/20/);
		expect(albumProblem({ title: 'ok', description: '', photos: MAX_PHOTOS })).toBeNull();
	});
});

describe('comments and favourites', () => {
	const album = `at://${ME}/${C.gallery}/3kabc`;

	it('writes a comment with what it is about and answers', () => {
		expect(commentRecord(album, ' nice ', { focus: 'at://x', replyTo: null }, NOW)).toEqual({
			$type: C.comment,
			text: 'nice',
			subject: album,
			focus: 'at://x',
			createdAt: '2026-12-20T12:00:00.000Z'
		});
		expect(commentProblem('')).toMatch(/Write/);
		expect(commentProblem('a'.repeat(301))).toMatch(/300/);
		expect(commentProblem('👍🏽'.repeat(300))).toBeNull();
	});

	it('writes a favourite', () => {
		expect(faveRecord(album, NOW)).toEqual({
			$type: C.favorite,
			subject: album,
			createdAt: '2026-12-20T12:00:00.000Z'
		});
	});
});
