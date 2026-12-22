/**
 * The group's redth.at community, put together from what was read from its
 * space (./space.svelte.ts): each post, with its votes and its comments,
 * and the topics the group files posts under. Pure, so it can be tested.
 *
 * The records are redth.at's (https://redth.at), in each member's own repo
 * inside the group's `at.redth.forum` space, so redth.at shows the same
 * community to members signed in there. Their shapes are the lexicons
 * redth.at publishes (`at.redth.forum.post`, `.comment`, `.vote` and
 * `.topics`). Anyone in the space can write any record, so what another
 * member wrote is checked before it is used, and anything the group has
 * taken out with a label is left out, as in the rooms.
 *
 * A record in the space is addressed `at:space/<group>/at.redth.forum/self/
 * <repo>/<collection>/<rkey>` (atproto's Spaces guide). Comments and votes
 * point at what they answer with that address and its CID. One that points
 * with a plain `at://<repo>/<collection>/<rkey>` instead is read the same,
 * in case another app writes them that way.
 */

import { GROUP, REDTHAT } from '#lib/atproto/config.ts';
import { labelsOf, REMOVES } from '#lib/atproto/labels.ts';
import { detect, facets as facetsFor, graphemes } from '#lib/bluesky/richtext.ts';
import type { Sight } from '#lib/blocks/hidden.ts';
import type { Author, Veil } from '#lib/data/types.ts';
import { isContentLabel, selfLabels, warningsOf } from '#lib/labels/labels.ts';
import type { RichFacet } from '#lib/talk/richtext.ts';

/** A record as the space hands it back, its CID as text. */
export type Raw = { repo: string; collection: string; rkey: string; value: unknown; cid: string };

const C = REDTHAT.collections;

/** How far a vote goes. A vote taken back is deleted, so there is no third value. */
export type Direction = 'up' | 'down';

/** A picture in a post or comment: a blob in its author's repo, fetched from the space. */
export type Picture = {
	/** Whose repo it is in, which is who wrote the record. */
	repo: string;
	cid: string;
	alt: string;
	/** Its shape, if the record says, so its room can be kept before it loads. */
	aspect: { width: number; height: number } | null;
};

/** What a post shares, beside its words. */
export type Embed =
	| { kind: 'images'; images: Picture[] }
	| { kind: 'link'; uri: string; title: string; description: string }
	| { kind: 'article'; uri: string; title: string; description: string };

/** The votes on a post or comment, and the viewer's own. */
export type Tally = {
	up: number;
	down: number;
	/** Ups less downs. */
	score: number;
	mine: Direction | null;
	/** The key of the viewer's vote record, to take it back or change it. */
	mineKey: string | null;
};

/** What every post and comment has: where it is, who wrote it, and its words. */
type Written = {
	/** `repo/rkey`, its id in the room. */
	id: string;
	repo: string;
	rkey: string;
	/** Its address in the space, as comments and votes point at it. */
	uri: string;
	cid: string;
	by: Author;
	at: number;
	text: string;
	facets: RichFacet[];
	tally: Tally;
	mine: boolean;
	/** The content warnings on its pictures: its author's, and any the group has added (src/lib/labels). */
	warnings: string[];
	/** Why it stands as a stub for the viewer, if it does (src/lib/blocks). */
	veil?: Veil;
};

export type Post = Written & {
	title: string;
	embed: Embed | null;
	/** The topics it is filed under, its main one first. */
	topics: string[];
	/** How many comments it has that the viewer can see, or see a stub of. */
	comments: number;
	/** When it or a comment on it was last written. */
	last: number;
};

export type Comment = Written & {
	/** The post it is under, by id. */
	post: string;
	/** The comment it answers, by id, or null when it answers the post. */
	parent: string | null;
	pictures: Picture[];
};

export type Community = {
	/** Newest first. */
	posts: Post[];
	/** Each post's comments, by the post's id, oldest first. */
	comments: ReadonlyMap<string, Comment[]>;
	/** The topics the group has set out, in its order. */
	topics: string[];
	/** The collection the group keeps as its reading list, if it names one. */
	readingList: string | null;
};

/* ── Addresses ── */

/** A record's address in the group's redth.at space. */
export const recordUri = (repo: string, collection: string, rkey: string) =>
	`${REDTHAT.space}/${repo}/${collection}/${rkey}`;

/** `repo/rkey`, a post's or comment's id in the room. */
export const idOf = (raw: { repo: string; rkey: string }) => `${raw.repo}/${raw.rkey}`;

/** The repo and key of an id. */
export function splitId(id: string): { repo: string; rkey: string } | null {
	const at = id.lastIndexOf('/');
	return at > 0 && at < id.length - 1 ? { repo: id.slice(0, at), rkey: id.slice(at + 1) } : null;
}

const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;
const okKey = (rkey: string) => RKEY.test(rkey) && rkey !== '.' && rkey !== '..';

/** The parts of an address in this space, or of a plain at:// one; null for anything else. */
export function parseUri(uri: string): { repo: string; collection: string; rkey: string } | null {
	const rest = uri.startsWith(`${REDTHAT.space}/`)
		? uri.slice(REDTHAT.space.length + 1)
		: uri.startsWith('at://')
			? uri.slice('at://'.length)
			: null;
	if (rest === null) return null;
	const parts = rest.split('/');
	if (parts.length !== 3) return null;
	const [repo, collection, rkey] = parts;
	return repo.startsWith('did:') && collection && okKey(rkey) ? { repo, collection, rkey } : null;
}

/**
 * The key of a vote on something: its author's DID, a colon and its own
 * key, as redth.at's lexicon has it, so each person has one vote on each
 * post or comment. Null when that would not be a key a record can have.
 */
export function voteKey(subject: { repo: string; rkey: string }): string | null {
	const key = `${subject.repo}:${subject.rkey}`;
	return okKey(key) ? key : null;
}

/* ── Reading what is written ── */

const obj = (v: unknown) =>
	v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);

/** When something was written, as milliseconds, never later than now. */
function when(iso: unknown, now: number): number {
	const at = typeof iso === 'string' ? Date.parse(iso) : NaN;
	return Number.isFinite(at) ? Math.min(at, now) : now;
}

/** An http(s) address a record gives, if it is one; anything else is null. */
function web(v: unknown): string | null {
	const raw = str(v, 8192);
	if (!raw || !/^https?:\/\//i.test(raw)) return null;
	try {
		const url = new URL(raw);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/** What a strong reference points at, in this space or as a plain at:// address. */
function refOf(v: unknown): { repo: string; collection: string; rkey: string; cid: string } | null {
	const ref = obj(v);
	const uri = str(ref?.uri, 2048);
	const cid = str(ref?.cid, 256);
	if (!uri || !cid) return null;
	const at = parseUri(uri);
	return at ? { ...at, cid } : null;
}

/**
 * The CID of a picture's blob, however the record came: as the space hands
 * it back (its `ref` a CID), as JSON (`{ $link }`), or in the old shape
 * with a bare `cid`. Null for anything that isn't a picture.
 */
export function blobCid(v: unknown): string | null {
	const blob = obj(v);
	if (!blob) return null;
	const mime = str(blob.mimeType, 128);
	if (!mime || !mime.startsWith('image/')) return null;
	if (blob.$type === 'blob') {
		const ref = blob.ref;
		const link = obj(ref)?.$link;
		if (typeof link === 'string') return /^b[a-z2-7]{8,}$/.test(link) ? link : null;
		if (ref && typeof ref === 'object') {
			const text = String(ref);
			return /^b[a-z2-7]{8,}$/.test(text) ? text : null;
		}
		return null;
	}
	const cid = str(blob.cid, 256);
	return cid && /^b[a-z2-7]{8,}$/.test(cid) ? cid : null;
}

function pictureOf(repo: string, v: unknown): Picture | null {
	const image = obj(v);
	const cid = blobCid(image?.image);
	if (!image || !cid) return null;
	const ratio = obj(image.aspectRatio);
	const width = ratio?.width;
	const height = ratio?.height;
	const aspect =
		Number.isInteger(width) && Number.isInteger(height) && Number(width) > 0 && Number(height) > 0
			? { width: Number(width), height: Number(height) }
			: null;
	return { repo, cid, alt: str(image.alt, 20000) ?? '', aspect };
}

function picturesOf(repo: string, v: unknown, max: number): Picture[] {
	const images = obj(v)?.images;
	if (!Array.isArray(images)) return [];
	return images
		.slice(0, max)
		.map((image) => pictureOf(repo, image))
		.filter((p): p is Picture => p !== null);
}

/** What a post's `embed` shares, if it is one of the three redth.at knows. */
function embedOf(repo: string, v: unknown): Embed | null {
	const embed = obj(v);
	if (!embed) return null;
	const title = str(embed.title, 3000) ?? '';
	const description = str(embed.description, 4000) ?? '';
	switch (embed.$type) {
		case `${C.post}#images`: {
			const images = picturesOf(repo, embed, 8);
			return images.length ? { kind: 'images', images } : null;
		}
		case `${C.post}#link`: {
			const uri = web(embed.uri);
			return uri ? { kind: 'link', uri, title, description } : null;
		}
		case `${C.post}#article`: {
			const uri = web(embed.uri);
			return uri && obj(embed.article) ? { kind: 'article', uri, title, description } : null;
		}
		default:
			return null;
	}
}

const FEATURES = new Set([
	'app.bsky.richtext.facet#link',
	'app.bsky.richtext.facet#mention',
	'app.bsky.richtext.facet#tag'
]);

/** A record's facets, as far as they are well made; the rest are dropped. */
export function facetsOf(v: unknown): RichFacet[] {
	if (!Array.isArray(v)) return [];
	const out: RichFacet[] = [];
	for (const item of v.slice(0, 1000)) {
		const facet = obj(item);
		const index = obj(facet?.index);
		const start = index?.byteStart;
		const end = index?.byteEnd;
		if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
		if (Number(start) < 0 || Number(end) <= Number(start)) continue;
		const features = (Array.isArray(facet?.features) ? facet.features : []).filter((f) => {
			const feature = obj(f);
			if (!feature || !FEATURES.has(String(feature.$type))) return false;
			return (
				typeof feature.uri === 'string' ||
				typeof feature.did === 'string' ||
				typeof feature.tag === 'string'
			);
		}) as RichFacet['features'][number][];
		if (features.length)
			out.push({ index: { byteStart: Number(start), byteEnd: Number(end) }, features });
	}
	return out;
}

/** A topic's name as it is kept: trimmed, at most 64 characters as a reader counts them. */
function topicName(v: unknown): string | null {
	const name = str(v, 640)?.trim();
	return name && graphemes(name) <= 64 ? name : null;
}

/** The topics a post is filed under, its main one first, each once. */
function topicsOf(value: Record<string, unknown>): string[] {
	const out: string[] = [];
	const add = (v: unknown) => {
		const name = topicName(v);
		if (name && !out.some((t) => t.toLowerCase() === name.toLowerCase())) out.push(name);
	};
	add(value.topic);
	if (Array.isArray(value.topics)) for (const t of value.topics.slice(0, 10)) add(t);
	return out;
}

/** The group's topics and reading list, from its record (key `self`, in the group's repo). */
function topicsRecord(raw: Raw | undefined): { topics: string[]; readingList: string | null } {
	const value = obj(raw?.value);
	const out: string[] = [];
	if (value && Array.isArray(value.topics)) {
		for (const t of value.topics.slice(0, 50)) {
			const name = topicName(obj(t)?.name);
			if (name && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
		}
	}
	const list = str(value?.readingList, 2048);
	return { topics: out, readingList: list?.startsWith('at://') ? list : null };
}

/* ── Putting it together ── */

export type Options = {
	/** The member looking: their own posts, comments and votes are marked. */
	viewer: string;
	/** A member's name, by DID. */
	name: (did: string) => string;
	now: number;
	/**
	 * How much of each author the viewer sees (src/lib/blocks): everything,
	 * a stub, or nothing yet. Left out, everyone is seen.
	 */
	sight?: (did: string) => Sight;
};

const NO_VOTES: Tally = { up: 0, down: 0, score: 0, mine: null, mineKey: null };

/** The community, from every record read from the space. */
export function communityFrom(
	records: Iterable<Raw>,
	{ viewer, name, now, sight = () => null }: Options
): Community {
	const all = [...records];
	const removed = new Set(
		labelsOf(all, now)
			.filter((label) => REMOVES.has(label.val))
			.map((label) => label.uri)
	);
	/** Content warnings the group has put on something someone wrote, by its address. */
	const added = new Map<string, string[]>();
	for (const { uri, val } of labelsOf(all, now)) {
		if (isContentLabel(val)) added.set(uri, [...(added.get(uri) ?? []), val]);
	}
	const warningsFor = (raw: Raw, own: unknown) => [
		...new Set([
			...warningsOf(own),
			...(added.get(recordUri(raw.repo, raw.collection, raw.rkey)) ?? []),
			...(added.get(`at://${raw.repo}/${raw.collection}/${raw.rkey}`) ?? [])
		])
	];

	const isOut = (raw: Raw) =>
		removed.has(raw.repo) ||
		removed.has(recordUri(raw.repo, raw.collection, raw.rkey)) ||
		removed.has(`at://${raw.repo}/${raw.collection}/${raw.rkey}`);

	// Votes, one for each person and thing: their latest, if they wrote more than one.
	const votes = new Map<string, Map<string, { direction: Direction; at: number; rkey: string }>>();
	for (const raw of all) {
		if (raw.collection !== C.vote) continue;
		const value = obj(raw.value);
		if (!value || value.$type !== C.vote) continue;
		const direction = value.direction;
		if (direction !== 'up' && direction !== 'down') continue;
		const subject = refOf(value.subject);
		if (!subject || (subject.collection !== C.post && subject.collection !== C.comment)) continue;
		const target = `${subject.repo} ${subject.collection} ${subject.rkey}`;
		const at = when(value.createdAt, now);
		const by = votes.get(target) ?? new Map();
		const before = by.get(raw.repo);
		if (!before || at > before.at || (at === before.at && raw.rkey > before.rkey))
			by.set(raw.repo, { direction, at, rkey: raw.rkey });
		votes.set(target, by);
	}
	const tallyOf = (repo: string, collection: string, rkey: string): Tally => {
		const by = votes.get(`${repo} ${collection} ${rkey}`);
		if (!by) return NO_VOTES;
		let up = 0;
		let down = 0;
		for (const vote of by.values()) {
			if (vote.direction === 'up') up++;
			else down++;
		}
		const mine = by.get(viewer) ?? null;
		return {
			up,
			down,
			score: up - down,
			mine: mine?.direction ?? null,
			mineKey: mine?.rkey ?? null
		};
	};

	/** What the viewer sees of whoever wrote something: the item, a stub of it, or nothing yet. */
	const screened = <T extends Written>(item: T, blank: Partial<T>): T | null => {
		const seen = sight(item.repo);
		if (seen === 'wait') return null;
		if (seen === null) return item;
		if (seen === 'mute') return { ...item, veil: 'mute' };
		return { ...item, ...blank, by: { id: item.repo, name: '' }, veil: 'block' };
	};

	const posts = new Map<string, Post>();
	for (const raw of all) {
		if (raw.collection !== C.post || isOut(raw)) continue;
		const value = obj(raw.value);
		if (!value || value.$type !== C.post || !str(value.createdAt, 64)) continue;
		const title = str(value.title, 3000)?.trim();
		if (!title) continue;
		const text = value.text === undefined ? '' : str(value.text, 400_000);
		if (text === null) continue;
		const at = when(value.createdAt, now);
		const post: Post = {
			id: idOf(raw),
			repo: raw.repo,
			rkey: raw.rkey,
			uri: recordUri(raw.repo, raw.collection, raw.rkey),
			cid: raw.cid,
			by: { id: raw.repo, name: name(raw.repo) },
			at,
			title,
			text,
			facets: facetsOf(value.facets),
			embed: embedOf(raw.repo, value.embed),
			topics: topicsOf(value),
			tally: tallyOf(raw.repo, raw.collection, raw.rkey),
			mine: raw.repo === viewer,
			warnings: warningsFor(raw, value.labels),
			comments: 0,
			last: at
		};
		const kept = screened(post, { title: '', text: '', facets: [], embed: null, warnings: [] });
		if (kept) posts.set(post.id, kept);
	}

	const comments = new Map<string, Comment[]>();
	for (const raw of all) {
		if (raw.collection !== C.comment || isOut(raw)) continue;
		const value = obj(raw.value);
		if (!value || value.$type !== C.comment || !str(value.createdAt, 64)) continue;
		const reply = obj(value.reply);
		const root = refOf(reply?.root);
		const parent = refOf(reply?.parent);
		if (!root || !parent || root.collection !== C.post) continue;
		const post = posts.get(idOf(root));
		if (!post) continue;
		const text = str(value.text, 100_000) ?? (value.text === undefined ? '' : null);
		if (text === null) continue;
		const pictures = picturesOf(raw.repo, value.embed, 4);
		if (!text.trim() && !pictures.length) continue;
		const answers =
			parent.collection === C.comment
				? idOf(parent)
				: parent.collection === C.post && idOf(parent) === post.id
					? null
					: undefined;
		if (answers === undefined) continue;
		const comment: Comment = {
			id: idOf(raw),
			repo: raw.repo,
			rkey: raw.rkey,
			uri: recordUri(raw.repo, raw.collection, raw.rkey),
			cid: raw.cid,
			by: { id: raw.repo, name: name(raw.repo) },
			at: when(value.createdAt, now),
			text,
			facets: facetsOf(value.facets),
			tally: tallyOf(raw.repo, raw.collection, raw.rkey),
			mine: raw.repo === viewer,
			warnings: warningsFor(raw, value.labels),
			post: post.id,
			parent: answers === idOf(raw) ? null : answers,
			pictures
		};
		const kept = screened(comment, { text: '', facets: [], pictures: [], warnings: [] });
		if (!kept) continue;
		const list = comments.get(post.id);
		if (list) list.push(kept);
		else comments.set(post.id, [kept]);
	}

	for (const [id, list] of comments) {
		list.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
		const post = posts.get(id)!;
		post.comments = list.length;
		post.last = Math.max(post.last, ...list.map((c) => c.at));
	}

	const group = all.find(
		(raw) => raw.repo === GROUP.did && raw.collection === REDTHAT.topics && raw.rkey === 'self'
	);
	return {
		posts: [...posts.values()].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1)),
		comments,
		...topicsRecord(group)
	};
}

/* ── Ordering ── */

export type Sort = 'hot' | 'new' | 'top';

export const SORTS: readonly { id: Sort; name: string }[] = [
	{ id: 'hot', name: 'Hot' },
	{ id: 'new', name: 'New' },
	{ id: 'top', name: 'Top' }
];

/**
 * How a post ranks under Hot: its score, plus one, worn down by its age in
 * hours (as Hacker News ranks). A new post with a vote or two goes above an
 * old one with more, and a day's worth of age counts for a lot. redth.at's
 * own Hot may rank differently: its code isn't public, so this is the
 * room's own.
 */
export function hotness(post: Pick<Post, 'tally' | 'at'>, now: number): number {
	const hours = Math.max(0, now - post.at) / 3_600_000;
	return (post.tally.score + 1) / (hours + 2) ** 1.5;
}

/** Posts in the order `sort` gives, filed under `topic` if one is named. */
export function ordered(
	posts: readonly Post[],
	sort: Sort,
	now: number,
	topic: string | null = null
): Post[] {
	const wanted = topic?.toLowerCase();
	const list = wanted
		? posts.filter((post) => post.topics.some((t) => t.toLowerCase() === wanted))
		: [...posts];
	const newest = (a: Post, b: Post) => b.at - a.at || (a.id < b.id ? 1 : -1);
	if (sort === 'new') return list.sort(newest);
	if (sort === 'top')
		return list.sort(
			(a, b) => b.tally.score - a.tally.score || b.tally.up - a.tally.up || newest(a, b)
		);
	return list.sort((a, b) => hotness(b, now) - hotness(a, now) || newest(a, b));
}

/**
 * The order comments go in under each other: the best-liked first, and
 * among equals the oldest, so a conversation still reads in order.
 */
export const byScore = (a: Comment, b: Comment) =>
	b.tally.score - a.tally.score || a.at - b.at || (a.id < b.id ? -1 : 1);

/* ── Writing ── */

/** What a post or comment answers or votes on: its address and CID. */
export type Ref = { uri: string; cid: string };

export const refTo = (item: Pick<Written, 'uri' | 'cid'>): Ref => ({
	uri: item.uri,
	cid: item.cid
});

/** The limits redth.at's lexicons set, in characters as a reader counts them. */
export const LIMITS = {
	title: 300,
	post: 40_000,
	comment: 10_000,
	alt: 2000,
	postPictures: 8,
	commentPictures: 4
} as const;

/**
 * The facets for words written here: links, and mentions of members by
 * handle (`members` maps handles, in lower case, to DIDs). Tags stay plain,
 * as they do everywhere on the site.
 */
export function facetsForText(text: string, members: ReadonlyMap<string, string>): RichFacet[] {
	const spans = detect(text).filter((span) => span.kind !== 'tag');
	return facetsFor(text, spans, members) as RichFacet[];
}

/** A picture to put in a record: its uploaded blob (as the space library takes it), and what it shows. */
export type PictureInput = {
	blob: unknown;
	alt: string;
	width?: number;
	height?: number;
};

function imagesEmbed(pictures: readonly PictureInput[], max: number) {
	return {
		$type: `${C.post}#images`,
		images: pictures.slice(0, max).map(({ blob, alt, width, height }) => ({
			image: blob,
			alt: alt.trim(),
			...(width && height ? { aspectRatio: { width, height } } : {})
		}))
	};
}

/**
 * The warnings on what someone writes, kept the way Bluesky posts and Grain's
 * albums keep theirs. redth.at's lexicons have no field for them (read on 21
 * December 2026), and a record may carry one its lexicon doesn't name, so this
 * uses the name the others do. Only pictures are covered, so without any
 * there is nothing to warn of.
 */
const labelled = (warnings: readonly string[] | undefined, pictures: readonly unknown[] = []) =>
	warnings?.length && pictures.length ? { labels: selfLabels(warnings) } : {};

/** The record for a new post. Fields with nothing in them are left out. */
export function postRecord(input: {
	title: string;
	text: string;
	members: ReadonlyMap<string, string>;
	link?: { uri: string; title?: string; description?: string } | null;
	topic?: string | null;
	pictures?: readonly PictureInput[];
	/** Content warnings for the pictures, as SELF_LABELS names them. */
	warnings?: readonly string[];
	now?: number;
}): Record<string, unknown> {
	const text = input.text.trim();
	const facets = text ? facetsForText(text, input.members) : [];
	const embed = input.pictures?.length
		? imagesEmbed(input.pictures, LIMITS.postPictures)
		: input.link
			? {
					$type: `${C.post}#link`,
					uri: input.link.uri,
					...(input.link.title?.trim() ? { title: input.link.title.trim() } : {}),
					...(input.link.description?.trim() ? { description: input.link.description.trim() } : {})
				}
			: null;
	const topic = input.topic?.trim();
	return {
		$type: C.post,
		title: input.title.trim(),
		...(text ? { text } : {}),
		...(facets.length ? { facets } : {}),
		...(embed ? { embed } : {}),
		...labelled(input.warnings, input.pictures),
		...(topic ? { topic, topics: [topic] } : {}),
		createdAt: new Date(input.now ?? Date.now()).toISOString()
	};
}

/** The record for a comment: on a post (`parent` the post), or on a comment under it. */
export function commentRecord(input: {
	root: Ref;
	parent: Ref;
	text: string;
	members: ReadonlyMap<string, string>;
	pictures?: readonly PictureInput[];
	warnings?: readonly string[];
	now?: number;
}): Record<string, unknown> {
	const text = input.text.trim();
	const facets = text ? facetsForText(text, input.members) : [];
	return {
		$type: C.comment,
		reply: { root: input.root, parent: input.parent },
		text,
		...(facets.length ? { facets } : {}),
		...(input.pictures?.length
			? { embed: imagesEmbed(input.pictures, LIMITS.commentPictures) }
			: {}),
		...labelled(input.warnings, input.pictures),
		createdAt: new Date(input.now ?? Date.now()).toISOString()
	};
}

/** The record for a vote, kept under voteKey(subject). */
export function voteRecord(subject: Ref, direction: Direction, now = Date.now()) {
	return {
		$type: C.vote,
		subject,
		direction,
		createdAt: new Date(now).toISOString()
	};
}

/**
 * Whether a new post has something under its title: words, a link, or both.
 * The site asks for one of them, since a title alone looks bare in the list.
 * The rule is the site's own: redth.at takes a title by itself, so one posted
 * on redth.at may have neither.
 */
export const hasSubstance = (input: { text: string; link: string | null }) =>
	!!input.text.trim() || !!input.link;

/** Whether a title, or words, are within what redth.at takes. */
export const fits = (text: string, limit: number) => graphemes(text.trim()) <= limit;
