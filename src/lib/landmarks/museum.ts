/**
 * Norvid's museum: since February 2026 Norvid (norvid-studies.bsky.social)
 * has kept a Bluesky thread of the simcluster's art projects, one reply for
 * each piece, quoting the post it was shared in. The first thread grew past
 * a thousand replies, until it crashed the app on phones, and closed on
 * 8 October 2026 with a summary; the second ("2.0") opened the same day and
 * is still growing. Each thread is a wing here; each month a gallery in it.
 *
 * The file in static/landmarks/museum.json keeps only the threads' shape:
 * which post each reply quotes, when, and Norvid's note on it, if any. The
 * pieces themselves are read from Bluesky when they are looked at, so a post
 * its author deletes is gone here too (live.ts).
 *
 * Here: turning the threads' posts into wings (for the gather script), and
 * the lookups the room needs. Pure.
 */

/** A piece, as kept in the file. Short keys: there are nearly two thousand of them. */
export type Piece = {
	/** Rkey of Norvid's reply that hangs it. */
	r: string;
	/** When it was hung, in seconds since 1970. */
	t: number;
	/** Index of the quoted post's author in `artists`. */
	a?: number;
	/** Rkey of the quoted record. */
	q?: string;
	/** Its collection, when it is not a post (a feed, a list). */
	k?: string;
	/** Norvid's note on it. */
	c?: string;
	/** A link that is the piece, when it is not a Bluesky post. */
	x?: string;
	/** The piece is Norvid's reply itself (pictures or words in it). */
	o?: 1;
};

export type Wing = {
	n: 1 | 2;
	/** Rkey of the thread's first post. */
	root: string;
	pieces: Piece[];
};

/**
 * An artist: their DID, and their handle when the file was gathered. Null:
 * they ask not to be shown to signed-out visitors. Their DID again: Bluesky
 * has no account for them any more.
 */
export type Artist = [did: string, handle: string | null];

export type MuseumFile = {
	gathered: string;
	curator: string;
	artists: Artist[];
	wings: Wing[];
};

export const POST = 'app.bsky.feed.post';

/** The record a piece quotes. */
export function quotedUri(file: MuseumFile, piece: Piece): string | null {
	if (piece.a === undefined || !piece.q) return null;
	return `at://${file.artists[piece.a][0]}/${piece.k ?? POST}/${piece.q}`;
}

/** Norvid's reply that hangs a piece. */
export const hangingUri = (file: MuseumFile, piece: Piece) =>
	`at://${file.curator}/${POST}/${piece.r}`;

/** The record a piece shows: what it quotes, or the reply itself. */
export const shownUri = (file: MuseumFile, piece: Piece) =>
	quotedUri(file, piece) ?? (piece.o ? hangingUri(file, piece) : null);

// ——— Reading the threads (the gather script) ———

/** A post in a thread, as the AppView gives it, cut to what is read here. */
export type ThreadPost = {
	uri: string;
	author: string;
	createdAt: string;
	text: string;
	parent?: string;
	/** The quoted record and its author's DID and handle; `hidden` when they ask not to be shown. */
	quote?: { uri: string; author: string; handle: string; hidden: boolean };
	external?: string;
	links: string[];
	images: number;
};

const rkeyOf = (uri: string) => uri.split('/').pop()!;
const collectionOf = (uri: string) => uri.split('/')[3];

/**
 * A note without the link Bluesky prints for the post it quotes (a shortened
 * "bsky.app/profile/…" that says nothing on its own).
 */
export function noteOf(text: string): string {
	return text
		.replace(/(?:https?:\/\/)?(?:www\.)?bsky\.app\/profile\/\S+/g, '')
		.replace(/[ \t]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/**
 * One wing from the posts of its thread: Norvid's replies that continue his
 * own chain (to the thread's first post, `from`, or to another of his
 * replies in it), in the order he posted them. A reply that quotes a record
 * hangs that; one with a link out hangs the link; one with pictures hangs
 * itself. A reply with words only hangs nothing, though the chain still runs
 * through it. Called with the last reply already read as `from`, it gives
 * the pieces hung since.
 */
export function hangPieces(
	from: string,
	posts: readonly ThreadPost[],
	curator: string,
	artistIndex: (did: string, handle: string | null) => number
): Piece[] {
	const mine = new Set([from]);
	const chain = posts
		.filter((post) => post.author === curator && post.uri !== from)
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	const pieces: Piece[] = [];
	for (const post of chain) {
		if (!post.parent || !mine.has(post.parent)) continue;
		mine.add(post.uri);
		const piece: Piece = { r: rkeyOf(post.uri), t: Math.round(Date.parse(post.createdAt) / 1000) };
		const note = noteOf(post.text);
		if (post.quote) {
			piece.a = artistIndex(post.quote.author, post.quote.hidden ? null : post.quote.handle);
			piece.q = rkeyOf(post.quote.uri);
			const collection = collectionOf(post.quote.uri);
			if (collection !== POST) piece.k = collection;
		} else {
			const out = post.external ?? post.links.find((link) => !/bsky\.app\//.test(link));
			if (out) piece.x = out;
			else if (post.images) piece.o = 1;
			else continue;
		}
		const bare = (link: string) => link.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '');
		if (note && !(piece.x && bare(note) === bare(piece.x))) piece.c = note;
		pieces.push(piece);
	}
	return pieces;
}

// The AppView's JSON, read defensively: any field may be missing.
type Json = Record<string, any>;

const hiddenAuthor = (author: Json | undefined) =>
	!!(author?.labels as Json[] | undefined)?.some((l) => l.val === '!no-unauthenticated');

/** A post as the AppView gives it (a PostView, from getPosts or a thread), cut to what hanging pieces reads. */
export function threadPost(view: Json): ThreadPost {
	const record = view.record ?? {};
	const embed = view.embed ?? {};
	const quoted =
		embed.$type === 'app.bsky.embed.record#view'
			? embed.record
			: embed.$type === 'app.bsky.embed.recordWithMedia#view'
				? embed.record?.record
				: null;
	const own = record.embed ?? {};
	const quotedUri: string | undefined = quoted?.uri ?? own.record?.uri ?? own.record?.record?.uri;
	const quoteAuthor: Json | undefined = quoted?.author ?? quoted?.creator;
	const external = own.external?.uri ?? own.media?.external?.uri;
	const images = (own.images ?? own.media?.images ?? []).length;
	const links = ((record.facets ?? []) as Json[]).flatMap((f) =>
		((f.features ?? []) as Json[]).flatMap((x) => (x.uri ? [String(x.uri)] : []))
	);
	return {
		uri: view.uri,
		author: view.author?.did ?? '',
		createdAt: record.createdAt ?? view.indexedAt ?? '',
		text: record.text ?? '',
		parent: record.reply?.parent?.uri,
		...(quotedUri
			? {
					quote: {
						uri: quotedUri,
						author: quoteAuthor?.did ?? quotedUri.split('/')[2],
						handle: quoteAuthor?.handle ?? '',
						hidden: hiddenAuthor(quoteAuthor)
					}
				}
			: {}),
		...(external ? { external } : {}),
		links,
		images
	};
}

/** A list of artists that hands out each one's place in it, adding newcomers at the end. */
export function artistBook(artists: Artist[]) {
	const index = new Map(artists.map(([did], i) => [did, i]));
	return (did: string, handle: string | null) => {
		let i = index.get(did);
		if (i === undefined) {
			i = artists.push([did, handle]) - 1;
			index.set(did, i);
		} else if (handle === null) artists[i][1] = null;
		return i;
	};
}

// ——— Walking the museum (the room) ———

/** A piece with where it hangs. */
export type Hung = Piece & {
	wing: 1 | 2;
	/** Its number in its wing, from 1. */
	no: number;
	/** The gallery it hangs in ('2026-03'). */
	room: string;
};

/** Every piece, wing by wing, in the order they were hung. */
export function allPieces(file: MuseumFile): Hung[] {
	return file.wings.flatMap((wing) =>
		wing.pieces.map((piece, i) => ({ ...piece, wing: wing.n, no: i + 1, room: monthOf(piece.t) }))
	);
}

export const monthOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 7);

/** A gallery: a wing's pieces from one month. */
export type Gallery = {
	wing: 1 | 2;
	month: string;
	pieces: Hung[];
	artists: number;
};

/** The galleries of each wing, in order. A month the two wings share is a gallery in each. */
export function galleries(pieces: readonly Hung[]): Gallery[] {
	const out: Gallery[] = [];
	for (const piece of pieces) {
		let last = out.at(-1);
		if (!last || last.wing !== piece.wing || last.month !== piece.room) {
			last = { wing: piece.wing, month: piece.room, pieces: [], artists: 0 };
			out.push(last);
		}
		last.pieces.push(piece);
	}
	for (const gallery of out)
		gallery.artists = new Set(gallery.pieces.flatMap((p) => (p.a === undefined ? [] : [p.a]))).size;
	return out;
}

/** A gallery's key in the address: '1-2026-03'. */
export const galleryKey = (g: { wing: number; month: string }) => `${g.wing}-${g.month}`;

/** Each artist's pieces, most first, then by who was hung first. Artists who ask not to be shown, and accounts that are gone, are left out. */
export function oeuvres(file: MuseumFile, pieces: readonly Hung[]) {
	const by = new Map<number, Hung[]>();
	for (const piece of pieces) {
		const handle = piece.a === undefined ? null : file.artists[piece.a][1];
		// Not listed: those who ask not to be shown, and accounts Bluesky no longer has (kept by DID).
		if (piece.a === undefined || handle === null || handle.startsWith('did:')) continue;
		const list = by.get(piece.a);
		if (list) list.push(piece);
		else by.set(piece.a, [piece]);
	}
	return [...by.entries()]
		.map(([a, list]) => ({ a, did: file.artists[a][0], handle: file.artists[a][1]!, pieces: list }))
		.sort((x, y) => y.pieces.length - x.pieces.length || x.pieces[0].t - y.pieces[0].t);
}

/** How many pieces each artist (by DID) has in the museum. */
export function piecesByArtist(file: MuseumFile): Map<string, number> {
	const out = new Map<string, number>();
	for (const wing of file.wings)
		for (const piece of wing.pieces) {
			if (piece.a === undefined) continue;
			const did = file.artists[piece.a][0];
			out.set(did, (out.get(did) ?? 0) + 1);
		}
	return out;
}
