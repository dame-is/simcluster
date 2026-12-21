/**
 * The group's photos, put together from what was read from its pool
 * (src/lib/photos/space.svelte.ts): each album with its photos in order,
 * the camera details a photo carries, and favourites and comments. Pure, so
 * it can be tested.
 *
 * The records are Grain's (https://grain.social), each member's in their own
 * repo inside the group's pool, so an album here is a gallery on Grain and
 * the other way round. Grain's lexicons are in its repository
 * (lexicons/social/grain); what is checked here follows them. What another
 * member wrote is checked before it is used, and anything the group has
 * taken out with a label is left out.
 *
 * A gallery is put together only from its author's own records: an item in
 * someone else's repo can't put a picture in your album, nor an item of
 * yours a picture of theirs. Favourites and comments come from anyone in
 * the pool, about an album that is there.
 */

import { GRAIN, GROUP } from '#lib/atproto/config.ts';
import { labelsOf, REMOVES } from '#lib/atproto/labels.ts';
import { SELF_LABELS } from '#lib/bluesky/embed.ts';

/** A record as the space hands it back, its CID as text. */
export type Raw = { repo: string; collection: string; rkey: string; value: unknown; cid: string };

const C = GRAIN.collections;

/** What a photo's camera details say, as a photographer writes them. */
export type Exif = {
	/** Make and model, without the make twice ("Fujifilm X100V"). */
	camera: string | null;
	lens: string | null;
	/** Focal length, aperture, shutter and ISO, those given: "35mm", "f/2.0", "1/250s", "ISO 400". */
	settings: string[];
	/** When it was taken, as the camera said, as milliseconds. */
	taken: number | null;
};

export type Photo = {
	/** Its address, as Grain's items and comments name it: at://repo/social.grain.photo/rkey. */
	uri: string;
	repo: string;
	rkey: string;
	/** The picture itself: its CID, which the space hands it back by, and its type. */
	blob: string;
	mime: string;
	alt: string;
	width: number;
	height: number;
	exif: Exif | null;
};

export type Fave = { uri: string; repo: string; rkey: string; at: number };

export type Comment = {
	uri: string;
	/** `repo/rkey`, for its address in the room. */
	id: string;
	repo: string;
	rkey: string;
	text: string;
	at: number;
	/** The photo it is about, when it is about one in particular. */
	focus: string | null;
	/** The comment it answers, if it answers one. */
	replyTo: string | null;
};

export type Album = {
	/** `repo/rkey`, for its address in the room. */
	id: string;
	uri: string;
	repo: string;
	rkey: string;
	title: string;
	description: string;
	at: number;
	photos: Photo[];
	faves: Fave[];
	/** Whether it is the viewer's own. */
	mine: boolean;
	/** The viewer's favourite of it, to take back; null if they haven't given one. */
	myFave: Fave | null;
	comments: Comment[];
	/** The content warnings its author put on it (Bluesky's self-labels: sexual, nudity, porn, graphic-media). */
	warnings: string[];
	/** Where a photo added to it goes: the position after its last item's, 0 if it has none. */
	next: number;
};

/* ── Small checks ── */

const obj = (v: unknown) =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const encoder = new TextEncoder();
/** A string's length as the lexicons count it: in UTF-8 bytes. */
export const bytes = (s: string) => encoder.encode(s).length;

let segmenter: Intl.Segmenter | null = null;
/** How many characters a person sees in a string (graphemes), as `maxGraphemes` counts them. */
export function graphemes(s: string): number {
	segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
	let n = 0;
	for (const _ of segmenter.segment(s)) n++;
	return n;
}

const text = (v: unknown, maxBytes: number): string | null =>
	typeof v === 'string' && bytes(v) <= maxBytes ? v : null;

const isDid = (v: string) => /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/.test(v) && v.length <= 2048;
const isRkey = (v: string) => /^[A-Za-z0-9._:~-]{1,512}$/.test(v) && v !== '.' && v !== '..';

/** The parts of an at:// address of a record; null for anything else. */
export function parseAt(uri: unknown): { repo: string; collection: string; rkey: string } | null {
	if (typeof uri !== 'string' || !uri.startsWith('at://') || uri.length > 8192) return null;
	const parts = uri.slice(5).split('/');
	if (parts.length !== 3) return null;
	const [repo, collection, rkey] = parts;
	if (!isDid(repo) || !/^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/.test(collection)) return null;
	return isRkey(rkey) ? { repo, collection, rkey } : null;
}

/** A record's at:// address, as Grain's records name one another inside the pool. */
export const atUri = (repo: string, collection: string, rkey: string) =>
	`at://${repo}/${collection}/${rkey}`;

/** A record's address in the pool, as the group's labels name it. */
export const poolUri = (repo: string, collection: string, rkey: string) =>
	`${GRAIN.space}/${repo}/${collection}/${rkey}`;

/** A record's id in the room: its repo and key. */
export const idOf = (repo: string, rkey: string) => `${repo}/${rkey}`;

/** When something was written, as milliseconds: never later than now, and the key's time when the date is missing. */
function when(v: unknown, now: number): number | null {
	if (typeof v !== 'string') return null;
	const at = Date.parse(v);
	return Number.isFinite(at) ? Math.min(at, now) : null;
}

/**
 * A blob's CID and type, from a record as the space hands it back (its
 * `ref` a CID object), as JSON has it (`{ $link }`), or in the old form
 * (`cid`). Null for anything that isn't a picture.
 */
export function blobOf(v: unknown): { cid: string; mime: string } | null {
	const b = obj(v);
	if (!b) return null;
	const mime = typeof b.mimeType === 'string' ? b.mimeType : '';
	if (!/^image\/[a-z0-9.+-]+$/i.test(mime)) return null;
	let cid: string | null = null;
	const ref = b.ref;
	const link = obj(ref)?.$link;
	if (typeof link === 'string') cid = link;
	else if (typeof ref === 'string') cid = ref;
	else if (ref && typeof ref === 'object' && typeof ref.toString === 'function') {
		cid = String(ref);
	} else if (typeof b.cid === 'string') cid = b.cid;
	return cid && /^b[a-z2-7]{20,}$/.test(cid) ? { cid, mime } : null;
}

const positive = (v: unknown) =>
	typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1e6 ? v : null;

/**
 * The camera details Grain keeps for a photo. Its numbers are scaled by a
 * million in the record; an ISO or a focal length under a million was
 * written unscaled (as some apps have), and is read as it is, as Grain
 * reads it (grain-serve's exif_view).
 */
export function exifOf(v: Record<string, unknown>): Exif | null {
	const SCALE = 1_000_000;
	const num = (k: string) => {
		const n = v[k];
		return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
	};
	const word = (k: string) => {
		const s = v[k];
		return typeof s === 'string' && s.trim() && s.length <= 200 ? s.trim() : null;
	};
	const whole = (k: string) => {
		const n = num(k);
		return n === null ? null : n < SCALE ? Math.round(n) : Math.round(n / SCALE);
	};
	const make = word('make');
	const model = word('model');
	const camera =
		make && model
			? model.toLowerCase().startsWith(make.toLowerCase())
				? model
				: `${make} ${model}`
			: (model ?? make);
	const lensMake = word('lensMake');
	const lensModel = word('lensModel');
	const lens =
		lensModel && lensMake && !lensModel.toLowerCase().startsWith(lensMake.toLowerCase())
			? `${lensMake} ${lensModel}`
			: (lensModel ?? lensMake);

	const settings: string[] = [];
	const focal = whole('focalLengthIn35mmFormat');
	if (focal) settings.push(`${focal}mm`);
	const f = num('fNumber');
	if (f) settings.push(`f/${(f / SCALE).toFixed(1)}`);
	const exposure = num('exposureTime');
	if (exposure) {
		const s = exposure / SCALE;
		settings.push(s >= 1 ? `${+s.toFixed(1)}s` : `1/${Math.round(1 / s)}s`);
	}
	const iso = whole('iSO');
	if (iso) settings.push(`ISO ${iso}`);

	const takenAt = typeof v.dateTimeOriginal === 'string' ? Date.parse(v.dateTimeOriginal) : NaN;
	const taken = Number.isFinite(takenAt) ? takenAt : null;
	if (!camera && !lens && !settings.length && taken === null) return null;
	return { camera, lens, settings, taken };
}

/** The self-labels on a gallery, as content warnings. */
function warningsOf(v: unknown): string[] {
	const labels = obj(v);
	if (labels?.$type !== 'com.atproto.label.defs#selfLabels' || !Array.isArray(labels.values))
		return [];
	return labels.values.flatMap((one) => {
		const val = obj(one)?.val;
		return typeof val === 'string' && val.length <= 128 ? [val] : [];
	});
}

/* ── The albums ── */

type Item = { gallery: string; photo: string; position: number; at: number; rkey: string };

/**
 * The albums in the pool, newest first, from every record read there.
 * `viewer` is the signed-in member, whose own albums show even with no
 * photos left in them, so they can be deleted.
 */
export function albumsFrom(
	recs: Iterable<Raw>,
	{ viewer, now = Date.now() }: { viewer: string | null; now?: number }
): Album[] {
	const all = [...recs];

	// What the group has taken out: records by either address, or everything an account wrote.
	const out = new Set(
		labelsOf(all, now)
			.filter((label) => REMOVES.has(label.val))
			.map((label) => label.uri)
	);
	const gone = (repo: string, collection: string, rkey: string) =>
		out.has(repo) ||
		out.has(poolUri(repo, collection, rkey)) ||
		out.has(atUri(repo, collection, rkey));

	const photos = new Map<string, Photo>();
	const exifs = new Map<string, { rkey: string; exif: Exif }>();
	const items: Item[] = [];
	const galleries: Raw[] = [];
	const faves: (Fave & { subject: string })[] = [];
	const comments: (Comment & { subject: string })[] = [];

	for (const raw of all) {
		const v = obj(raw.value);
		if (!v || v.$type !== raw.collection || !isDid(raw.repo) || !isRkey(raw.rkey)) continue;
		if (raw.repo === GROUP.did) continue; // The group's own records here are its labels.
		if (gone(raw.repo, raw.collection, raw.rkey)) continue;
		const at = when(v.createdAt, now);
		if (at === null) continue;
		const uri = atUri(raw.repo, raw.collection, raw.rkey);
		switch (raw.collection) {
			case C.gallery: {
				if (text(v.title, 100) === null) break;
				if (v.description !== undefined && text(v.description, 1000) === null) break;
				galleries.push(raw);
				break;
			}
			case C.photo: {
				const blob = blobOf(v.photo);
				const ratio = obj(v.aspectRatio);
				const width = positive(ratio?.width);
				const height = positive(ratio?.height);
				if (!blob || !width || !height) break;
				photos.set(uri, {
					uri,
					repo: raw.repo,
					rkey: raw.rkey,
					blob: blob.cid,
					mime: blob.mime,
					alt: typeof v.alt === 'string' ? v.alt.slice(0, 5000) : '',
					width,
					height,
					exif: null
				});
				break;
			}
			case C.item: {
				const gallery = parseAt(v.gallery);
				const photo = parseAt(v.item);
				if (gallery?.collection !== C.gallery || photo?.collection !== C.photo) break;
				// Only the album's author places pictures in it, and only their own.
				if (gallery.repo !== raw.repo || photo.repo !== raw.repo) break;
				const position =
					typeof v.position === 'number' && Number.isInteger(v.position) ? v.position : 0;
				items.push({
					gallery: v.gallery as string,
					photo: v.item as string,
					position,
					at,
					rkey: raw.rkey
				});
				break;
			}
			case C.exif: {
				const photo = parseAt(v.photo);
				if (photo?.collection !== C.photo || photo.repo !== raw.repo) break;
				const exif = exifOf(v);
				const had = exifs.get(v.photo as string);
				// One a photo: the latest written, if there are more.
				if (exif && (!had || had.rkey < raw.rkey))
					exifs.set(v.photo as string, { rkey: raw.rkey, exif });
				break;
			}
			case C.favorite: {
				const subject = parseAt(v.subject);
				if (subject?.collection !== C.gallery) break;
				faves.push({ uri, repo: raw.repo, rkey: raw.rkey, at, subject: v.subject as string });
				break;
			}
			case C.comment: {
				const said = text(v.text, 3000);
				const subject = parseAt(v.subject);
				if (!said?.trim() || graphemes(said) > 300 || subject?.collection !== C.gallery) break;
				const focus = parseAt(v.focus)?.collection === C.photo ? (v.focus as string) : null;
				const replyTo = parseAt(v.replyTo)?.collection === C.comment ? (v.replyTo as string) : null;
				comments.push({
					uri,
					id: idOf(raw.repo, raw.rkey),
					repo: raw.repo,
					rkey: raw.rkey,
					text: said,
					at,
					focus,
					replyTo,
					subject: v.subject as string
				});
				break;
			}
		}
	}

	for (const [uri, { exif }] of exifs) {
		const photo = photos.get(uri);
		if (photo) photo.exif = exif;
	}

	// Each album's pictures, in the order its items give, each picture once.
	const inAlbum = new Map<string, Item[]>();
	for (const item of items) {
		const list = inAlbum.get(item.gallery) ?? [];
		list.push(item);
		inAlbum.set(item.gallery, list);
	}

	const albums: Album[] = [];
	for (const raw of galleries) {
		const v = raw.value as Record<string, unknown>;
		const uri = atUri(raw.repo, C.gallery, raw.rkey);
		const placed = (inAlbum.get(uri) ?? []).sort(
			(a, b) => a.position - b.position || a.at - b.at || (a.rkey < b.rkey ? -1 : 1)
		);
		const seen = new Set<string>();
		const pictures: Photo[] = [];
		for (const item of placed) {
			const photo = photos.get(item.photo);
			if (!photo || seen.has(photo.uri)) continue;
			seen.add(photo.uri);
			pictures.push(photo);
		}
		const mine = raw.repo === viewer;
		if (!pictures.length && !mine) continue;

		// A favourite each, the first each member gave.
		const byWhom = new Map<string, Fave>();
		for (const fave of faves) {
			if (fave.subject !== uri) continue;
			const had = byWhom.get(fave.repo);
			if (!had || fave.at < had.at)
				byWhom.set(fave.repo, { uri: fave.uri, repo: fave.repo, rkey: fave.rkey, at: fave.at });
		}
		const theirs = [...byWhom.values()].sort((a, b) => a.at - b.at);
		const photoUris = new Set(pictures.map((p) => p.uri));
		const said = comments
			.filter((c) => c.subject === uri)
			.map(({ subject: _, ...c }) => ({
				...c,
				focus: c.focus && photoUris.has(c.focus) ? c.focus : null
			}))
			.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

		albums.push({
			id: idOf(raw.repo, raw.rkey),
			uri,
			repo: raw.repo,
			rkey: raw.rkey,
			title: (v.title as string).trim(),
			description: typeof v.description === 'string' ? v.description.trim() : '',
			at: when(v.createdAt, now)!,
			photos: pictures,
			faves: theirs,
			mine,
			myFave: viewer ? (byWhom.get(viewer) ?? null) : null,
			comments: said,
			warnings: warningsOf(v.labels),
			next: placed.reduce((most, item) => Math.max(most, item.position + 1), 0)
		});
	}
	return albums.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}

/** Everything in the pool that hangs off one of the viewer's albums and is theirs to delete with it. */
export function ownedBy(album: Album, recs: Iterable<Raw>): { collection: string; rkey: string }[] {
	const mine = album.repo;
	const photoUris = new Set(album.photos.map((p) => p.uri));
	const said: { collection: string; rkey: string }[] = [];
	const hangs: { collection: string; rkey: string }[] = [];
	const photos: { collection: string; rkey: string }[] = [];
	for (const raw of recs) {
		if (raw.repo !== mine) continue;
		const v = obj(raw.value);
		if (!v) continue;
		switch (raw.collection) {
			case C.comment:
			case C.favorite:
				if (v.subject === album.uri) said.push(raw);
				break;
			case C.item:
				if (v.gallery === album.uri) hangs.push(raw);
				break;
			case C.exif:
				if (typeof v.photo === 'string' && photoUris.has(v.photo)) hangs.push(raw);
				break;
			case C.photo:
				if (photoUris.has(atUri(mine, C.photo, raw.rkey))) photos.push(raw);
				break;
		}
	}
	// What was said of it first, what hangs off it next, and the album itself last.
	return [...said, ...hangs, ...photos, { collection: C.gallery, rkey: album.rkey }].map(
		({ collection, rkey }) => ({ collection, rkey })
	);
}

/** What a content warning says: Bluesky's name for one the room knows, else the label itself. */
export const warningName = (val: string) =>
	SELF_LABELS.find((label) => label.val === val)?.name ?? val.replace(/^!/, '');
