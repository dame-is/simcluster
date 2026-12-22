import { describe, expect, it } from 'vitest';
import { GRAIN, GROUP, LABEL } from '#lib/atproto/config.ts';
import { albumsFrom, blobOf, exifOf, ownedBy, parseAt, poolUri, type Raw } from './album.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const ME = 'did:plc:me';
const KAI = 'did:plc:kai';
const C = GRAIN.collections;
const CID = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';
let n = 0;

const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const uriOf = (raw: Raw) => `at://${raw.repo}/${raw.collection}/${raw.rkey}`;

function rec(repo: string, collection: string, value: Record<string, unknown>, rkey?: string): Raw {
	return {
		repo,
		collection,
		rkey: rkey ?? `3k${String(++n).padStart(4, 'a')}`,
		cid: CID,
		value: { $type: collection, createdAt: at(1), ...value }
	};
}

const gallery = (repo: string, title: string, hoursAgo = 2, more = {}) =>
	rec(repo, C.gallery, { title, createdAt: at(hoursAgo), ...more });

const photo = (repo: string, more = {}) =>
	rec(repo, C.photo, {
		photo: { $type: 'blob', ref: { $link: CID }, mimeType: 'image/jpeg', size: 1000 },
		alt: 'a heron',
		aspectRatio: { width: 4, height: 3 },
		...more
	});

const item = (repo: string, of: Raw, pic: Raw, position = 0) =>
	rec(repo, C.item, { gallery: uriOf(of), item: uriOf(pic), position });

/** An album of `count` photos by `repo`, every record of it. */
function album(repo: string, title: string, count = 1, hoursAgo = 2) {
	const g = gallery(repo, title, hoursAgo);
	const pics = Array.from({ length: count }, () => photo(repo));
	return { g, pics, recs: [g, ...pics, ...pics.map((p, i) => item(repo, g, p, i))] };
}

describe('albumsFrom', () => {
	it('puts each gallery together with its photos in order, newest album first', () => {
		const old = album(KAI, 'Old', 2, 5);
		const fresh = album(ME, 'Fresh', 1, 1);
		const albums = albumsFrom([...old.recs, ...fresh.recs], { viewer: ME, now: NOW });
		expect(albums.map((a) => a.title)).toEqual(['Fresh', 'Old']);
		expect(albums[1].photos.map((p) => p.rkey)).toEqual(old.pics.map((p) => p.rkey));
		expect(albums[1].photos[0]).toMatchObject({
			blob: CID,
			mime: 'image/jpeg',
			width: 4,
			height: 3
		});
		expect(albums[0].mine).toBe(true);
		expect(albums[1].mine).toBe(false);
	});

	it('orders photos by position, whatever order the items come in', () => {
		const g = gallery(KAI, 'Order');
		const [a, b, c] = [photo(KAI), photo(KAI), photo(KAI)];
		const recs = [g, a, b, c, item(KAI, g, c, 2), item(KAI, g, a, 0), item(KAI, g, b, 1)];
		const [one] = albumsFrom(recs, { viewer: null, now: NOW });
		expect(one.photos.map((p) => p.rkey)).toEqual([a.rkey, b.rkey, c.rkey]);
		expect(one.next).toBe(3);
	});

	it("never places someone else's photo, or places one by someone else", () => {
		const g = gallery(KAI, 'Mine only');
		const own = photo(KAI);
		const theirs = photo(ME);
		const recs = [
			g,
			own,
			theirs,
			item(KAI, g, own),
			item(KAI, g, theirs), // Kai placing my photo
			item(ME, g, theirs, 9) // me placing a photo in Kai's album
		];
		const [one] = albumsFrom(recs, { viewer: ME, now: NOW });
		expect(one.photos.map((p) => p.uri)).toEqual([uriOf(own)]);
		// What someone else wrote doesn't move where Kai's next photo goes.
		expect(one.next).toBe(1);
	});

	it('leaves out empty albums, except to their author', () => {
		const g = gallery(KAI, 'Empty');
		const mine = gallery(ME, 'Mine, empty');
		const albums = albumsFrom([g, mine], { viewer: ME, now: NOW });
		expect(albums.map((a) => a.title)).toEqual(['Mine, empty']);
		expect(albums[0].next).toBe(0);
	});

	it('checks what it reads', () => {
		const bad = [
			gallery(KAI, 'x'.repeat(101)),
			rec(KAI, C.gallery, { title: 3 }),
			rec(KAI, C.gallery, { title: 'No date', createdAt: 'soon' })
		];
		const noBlob = photo(KAI, { photo: { ref: { $link: CID }, mimeType: 'text/html' } });
		const noRatio = photo(KAI, { aspectRatio: { width: 0, height: 3 } });
		const g = gallery(KAI, 'Fine');
		const recs = [...bad, g, noBlob, noRatio, item(KAI, g, noBlob), item(KAI, g, noRatio)];
		expect(albumsFrom(recs, { viewer: null, now: NOW })).toEqual([]);
	});

	it('gives each photo the camera details written for it', () => {
		const { g, pics, recs } = album(KAI, 'Exif');
		const exif = rec(KAI, C.exif, {
			photo: uriOf(pics[0]),
			make: 'FUJIFILM',
			model: 'X100V',
			fNumber: 2_000_000,
			exposureTime: 4000,
			iSO: 400_000_000,
			focalLengthIn35mmFormat: 35_000_000
		});
		const [one] = albumsFrom([...recs, exif], { viewer: null, now: NOW });
		expect(one.photos[0].exif).toMatchObject({
			camera: 'FUJIFILM X100V',
			settings: ['35mm', 'f/2.0', '1/250s', 'ISO 400']
		});
		expect(g.rkey).toBeTruthy();
	});

	it('counts one favourite a member, and knows the viewer’s', () => {
		const { g, recs } = album(KAI, 'Liked');
		const faves = [
			rec(ME, C.favorite, { subject: uriOf(g), createdAt: at(1) }),
			rec(ME, C.favorite, { subject: uriOf(g), createdAt: at(0.5) }),
			rec(KAI, C.favorite, { subject: uriOf(g) })
		];
		const [one] = albumsFrom([...recs, ...faves], { viewer: ME, now: NOW });
		expect(one.faves).toHaveLength(2);
		expect(one.myFave?.rkey).toBe(faves[0].rkey);
	});

	it('reads comments, oldest first, with the photo they are about', () => {
		const { g, pics, recs } = album(KAI, 'Said', 2);
		const first = rec(ME, C.comment, { text: 'lovely', subject: uriOf(g), createdAt: at(1) });
		const second = rec(KAI, C.comment, {
			text: 'thanks',
			subject: uriOf(g),
			focus: uriOf(pics[1]),
			replyTo: uriOf(first),
			createdAt: at(0.5)
		});
		const elsewhere = rec(ME, C.comment, {
			text: 'a stray photo',
			subject: uriOf(g),
			focus: `at://${ME}/${C.photo}/nothere`
		});
		const tooLong = rec(ME, C.comment, { text: 'a'.repeat(301), subject: uriOf(g) });
		const [one] = albumsFrom([...recs, second, first, elsewhere, tooLong], {
			viewer: ME,
			now: NOW
		});
		expect(one.comments.map((c) => c.text)).toEqual(['lovely', 'a stray photo', 'thanks']);
		expect(one.comments[2]).toMatchObject({ focus: uriOf(pics[1]), replyTo: uriOf(first) });
		expect(one.comments[1].focus).toBeNull();
	});

	it('shows an album whole beside a comment that is not one', () => {
		const { g, pics, recs } = album(KAI, 'Whole');
		const about = { text: 'hi', subject: uriOf(g), focus: uriOf(pics[0]) };
		const kinds: unknown[] = [{}, [], null, 1, `${C.comment}#other`, Object.create(null)];
		const odd = kinds.map(($type) => rec(ME, C.comment, { ...about, $type }));
		const [one] = albumsFrom([...recs, ...odd, rec(ME, C.comment, about)], {
			viewer: ME,
			now: NOW
		});
		expect(one.photos).toEqual([
			expect.objectContaining({ uri: uriOf(pics[0]), blob: CID, alt: 'a heron' })
		]);
		expect(one.comments.map((c) => c.focus)).toEqual([uriOf(pics[0])]);
	});

	it("leaves out what the group took down, by either address or by account, and only the group's word counts", () => {
		const a = album(KAI, 'Taken down', 1, 3);
		const b = album(ME, 'Hidden', 1, 2);
		const c = album('did:plc:sam', 'Their account', 1, 1);
		const d = album('did:plc:lee', 'Kept', 1, 1);
		const label = (repo: string, uri: string, val = '!takedown') =>
			rec(repo, LABEL, { uri, val, cts: at(0.1) });
		const recs = [
			...a.recs,
			...b.recs,
			...c.recs,
			...d.recs,
			label(GROUP.did, poolUri(KAI, C.gallery, a.g.rkey)),
			label(GROUP.did, uriOf(b.g), '!hide'),
			label(GROUP.did, 'did:plc:sam'),
			label(KAI, uriOf(d.g))
		];
		expect(albumsFrom(recs, { viewer: ME, now: NOW }).map((x) => x.title)).toEqual(['Kept']);
	});

	it('reads its content warnings', () => {
		const g = gallery(KAI, 'Warned', 1, {
			labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'nudity' }] }
		});
		const p = photo(KAI);
		const [one] = albumsFrom([g, p, item(KAI, g, p)], { viewer: null, now: NOW });
		expect(one.warnings).toEqual(['nudity']);
	});

	it('never dates anything later than now', () => {
		const g = gallery(KAI, 'Future', -48);
		const p = photo(KAI);
		const [one] = albumsFrom([g, p, item(KAI, g, p)], { viewer: null, now: NOW });
		expect(one.at).toBe(NOW);
	});
});

describe('ownedBy', () => {
	it("lists what goes with one of the viewer's albums, the gallery last", () => {
		const { g, pics, recs } = album(ME, 'Going', 2);
		const exif = rec(ME, C.exif, { photo: uriOf(pics[0]) });
		const said = rec(ME, C.comment, { text: 'hi', subject: uriOf(g) });
		const theirs = rec(KAI, C.comment, { text: 'hi', subject: uriOf(g) });
		const other = album(ME, 'Staying', 1);
		const all = [...recs, exif, said, theirs, ...other.recs];
		const [going] = albumsFrom(all, { viewer: ME, now: NOW }).filter((a) => a.title === 'Going');
		const out = ownedBy(going, all);
		expect(out.at(-1)).toEqual({ collection: C.gallery, rkey: g.rkey });
		expect(out[0]).toEqual({ collection: C.comment, rkey: said.rkey });
		expect(out.filter((o) => o.collection === C.photo)).toHaveLength(2);
		expect(out.filter((o) => o.collection === C.item)).toHaveLength(2);
		expect(out.filter((o) => o.collection === C.exif)).toHaveLength(1);
		expect(out).toHaveLength(7);
	});
});

describe('small readers', () => {
	it('reads a blob in each form it comes in', () => {
		const cidObject = { toString: () => CID };
		expect(blobOf({ ref: { $link: CID }, mimeType: 'image/png' })).toEqual({
			cid: CID,
			mime: 'image/png'
		});
		expect(blobOf({ ref: cidObject, mimeType: 'image/jpeg' })?.cid).toBe(CID);
		expect(blobOf({ cid: CID, mimeType: 'image/jpeg' })?.cid).toBe(CID);
		expect(blobOf({ ref: { $link: 'nope' }, mimeType: 'image/jpeg' })).toBeNull();
		expect(blobOf({ ref: { $link: CID }, mimeType: 'video/mp4' })).toBeNull();
		expect(blobOf({ ref: Object.create(null), mimeType: 'image/jpeg' })).toBeNull();
		expect(blobOf({ ref: [Object.create(null)], mimeType: 'image/jpeg' })).toBeNull();
	});

	it('reads camera details as Grain does', () => {
		expect(exifOf({ iSO: 800, focalLengthIn35mmFormat: 50 })?.settings).toEqual([
			'50mm',
			'ISO 800'
		]);
		expect(exifOf({ exposureTime: 2_500_000 })?.settings).toEqual(['2.5s']);
		expect(exifOf({ make: 'Canon', model: 'Canon EOS R6' })?.camera).toBe('Canon EOS R6');
		expect(exifOf({ lensMake: 'Sigma', lensModel: '35mm F1.4' })?.lens).toBe('Sigma 35mm F1.4');
		expect(exifOf({})).toBeNull();
	});

	it('parses at:// addresses', () => {
		expect(parseAt(`at://${KAI}/${C.photo}/3kabc`)).toEqual({
			repo: KAI,
			collection: C.photo,
			rkey: '3kabc'
		});
		expect(parseAt('at://kai.example/x.y/1')).toBeNull();
		expect(parseAt(`at://${KAI}/${C.photo}`)).toBeNull();
	});
});
